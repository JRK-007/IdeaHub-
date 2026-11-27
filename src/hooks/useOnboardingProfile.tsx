import { useUser } from "@clerk/clerk-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type UserType =
  | "school_student"
  | "college_student"
  | "professional"
  | "faculty"
  | "research_scholar"
  | "industry_mentor"
  | "recruiter"
  | "startup_founder"
  | "institution"
  | "organization"
  | "other";


export function useOnboardingProfile() {
  const { user } = useUser();
  const qc = useQueryClient();

  const profile = useQuery({
    queryKey: ["onboarding-profile", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      if (!user?.id) return null;
      // Ensure a profile row exists
      const { data: existing } = await supabase
        .from("profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();
      if (existing) return existing;
      const insertPayload = {
        user_id: user.id,
        full_name: user.fullName ?? user.username ?? "",
        email: user.primaryEmailAddress?.emailAddress ?? "",
      };
      const { data, error } = await (supabase.from("profiles") as any)
        .insert(insertPayload)
        .select("*")
        .single();
      if (error) throw error;
      return data;
    },
  });

  const update = useMutation({
    mutationFn: async (patch: Record<string, unknown>) => {
      if (!user?.id) throw new Error("Not signed in");
      const { data, error } = await (supabase.from("profiles") as any)
        .update(patch)
        .eq("user_id", user.id)
        .select("*")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      qc.setQueryData(["onboarding-profile", user?.id], data);
    },
  });

  return { profile, update, userId: user?.id };
}
