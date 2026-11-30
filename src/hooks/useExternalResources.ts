import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import { supabase } from "@/integrations/supabase/client";
import { usePortalAccess } from "@/hooks/usePortalAccess";
import { useOnboardingProfile, type UserType } from "@/hooks/useOnboardingProfile";
import {
  isAllowedForSchoolStudent,
  isSafeHttpsUrl,
  rankExternalResources,
  type ExternalResourceAudience,
  type ExternalResourceKind,
  type RankableExternalResource,
} from "@/lib/recommend";

const VALID_KINDS = new Set<ExternalResourceKind>([
  "forum",
  "community",
  "course",
  "website",
  "social",
]);

const VALID_AUDIENCES = new Set<ExternalResourceAudience>(["all", "college_and_above"]);

export function useExternalResources(interests: string[]) {
  const { user, isSignedIn } = useUser();
  const { portalKey } = usePortalAccess();
  const { profile } = useOnboardingProfile();

  const userType = (profile.data as { user_type?: UserType | null } | null | undefined)?.user_type;
  const isSchoolStudent = portalKey === "school" || userType === "school_student";

  const resourcesQuery = useQuery({
    queryKey: ["external-resources", user?.id ?? "anon", isSchoolStudent ? "school" : "general"],
    enabled: Boolean(isSignedIn && user?.id),
    queryFn: async (): Promise<RankableExternalResource[]> => {
      const { data, error } = await supabase
        .from("external_resources")
        .select("id, title, url, kind, topic_keywords, description, audience, active")
        .eq("active", true)
        .order("title", { ascending: true });

      if (error) throw error;

      return (data ?? []).flatMap((row) => {
        const safeUrl = isSafeHttpsUrl(row.url);
        if (!safeUrl) return [];
        const kind = VALID_KINDS.has(row.kind as ExternalResourceKind)
          ? (row.kind as ExternalResourceKind)
          : "website";
        const audience = VALID_AUDIENCES.has(row.audience as ExternalResourceAudience)
          ? (row.audience as ExternalResourceAudience)
          : "college_and_above";
        return [
          {
            id: row.id,
            title: row.title,
            url: safeUrl,
            kind,
            topic_keywords: Array.isArray(row.topic_keywords) ? row.topic_keywords : [],
            description: row.description,
            audience,
            active: row.active,
          },
        ];
      });
    },
  });

  const ranked = useMemo(() => {
    const safeRows = (resourcesQuery.data ?? []).filter((item) =>
      isSchoolStudent ? isAllowedForSchoolStudent(item) : true,
    );
    return rankExternalResources(safeRows, interests);
  }, [resourcesQuery.data, interests, isSchoolStudent]);

  return {
    ranked,
    isSchoolStudent,
    isLoading: resourcesQuery.isLoading,
    isError: resourcesQuery.isError,
    refetch: resourcesQuery.refetch,
  };
}
