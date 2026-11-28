import { useUser } from "@clerk/clerk-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";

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

type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
type ProfileInsert = Database["public"]["Tables"]["profiles"]["Insert"];
type ProfileUpdate = Database["public"]["Tables"]["profiles"]["Update"];

export function useOnboardingProfile() {
  const { user } = useUser();
  const qc = useQueryClient();
  const { invokeFunction } = useClerkSupabase();

  const profile = useQuery({
    queryKey: ["onboarding-profile", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      if (!user?.id) return null;
      const { data: existing, error: fetchError } = await supabase
        .from("profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (fetchError) throw fetchError;

      const clerkEmail = user.primaryEmailAddress?.emailAddress?.trim().toLowerCase() ?? null;
      const clerkEmailVerified = user.primaryEmailAddress?.verification?.status === "verified";
      const needsServerSync =
        clerkEmailVerified &&
        (!existing ||
          (clerkEmail !== null && existing.email?.toLowerCase() !== clerkEmail) ||
          !existing.email_verified);

      if (needsServerSync) {
        const { data: synced } = await invokeFunction<{
          success: boolean;
          profile?: ProfileRow;
        }>("sync-verification");
        if (synced?.success && synced.profile) {
          return synced.profile;
        }
      }

      if (existing) return existing;

      // Fallback profile row creation without protected email or verification columns
      const insertPayload: ProfileInsert = {
        user_id: user.id,
        display_name: user.fullName ?? user.username ?? "",
        avatar_url: user.imageUrl ?? null,
      };
      const { data, error } = await supabase
        .from("profiles")
        .insert(insertPayload)
        .select("*")
        .single();
      if (error) throw error;
      return data;
    },
  });

  const update = useMutation({
    mutationFn: async (patch: ProfileUpdate) => {
      if (!user?.id) throw new Error("Not signed in");
      const { data, error } = await supabase
        .from("profiles")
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
