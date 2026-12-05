import { useState, useCallback, useEffect } from "react";
import { useAuth, useUser } from "@clerk/react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { canonicalEmailKey } from "@/lib/emailValidation";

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

export interface DuplicateProfileRecord {
  user_id: string;
  display_name: string | null;
  email: string | null;
  user_type: string | null;
  updated_at: string | null;
}

export interface DuplicateEmailNotice {
  email: string;
  foundProfiles: DuplicateProfileRecord[];
  deletedCount: number;
  remainingProfiles: DuplicateProfileRecord[];
}

type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
type ProfileInsert = Database["public"]["Tables"]["profiles"]["Insert"];
type ProfileUpdate = Database["public"]["Tables"]["profiles"]["Update"];

function purgeLocalStorageForDuplicateIds(dupIds: string[]) {
  try {
    for (const id of dupIds) {
      if (!id) continue;
      localStorage.removeItem(`profile_${id}`);
      localStorage.removeItem(`loginHistory_${id}`);
      localStorage.removeItem(`streak_${id}`);
      localStorage.removeItem(`coins_${id}`);
      localStorage.removeItem(`goals_${id}`);
      localStorage.removeItem(`ideahub_appearance_v2_${id}`);
      localStorage.removeItem(`ideahub_settings_prefs_${id}`);
    }
  } catch {
    /* ignore localStorage errors */
  }
}

export function useOnboardingProfile() {
  const { user } = useUser();
  const { getToken } = useAuth();
  const qc = useQueryClient();
  const { invokeFunction } = useClerkSupabase();
  const [duplicateNotice, setDuplicateNotice] = useState<DuplicateEmailNotice | null>(null);
  const [cleaningDuplicates, setCleaningDuplicates] = useState(false);

  const clerkEmail = user?.primaryEmailAddress?.emailAddress?.trim().toLowerCase() ?? null;
  const clerkEmailVerified = user?.primaryEmailAddress?.verification?.status === "verified";

  const checkAndCleanDuplicateEmailProfiles = useCallback(async () => {
    if (!user?.id || !clerkEmail) return null;
    setCleaningDuplicates(true);
    try {
      const canonical = canonicalEmailKey(clerkEmail);
      const emailDomain = canonical.split("@")[1] ?? "";
      const { data: beforeRows } = emailDomain
        ? await supabase
            .from("profiles")
            .select("user_id, display_name, email, user_type, updated_at")
            .ilike("email", `%@${emailDomain}`)
            .neq("user_id", user.id)
        : await supabase
            .from("profiles")
            .select("user_id, display_name, email, user_type, updated_at")
            .ilike("email", clerkEmail)
            .neq("user_id", user.id);

      const foundProfiles = ((beforeRows ?? []) as DuplicateProfileRecord[]).filter(
        (r) => r.email && canonicalEmailKey(r.email) === canonical,
      );
      let deletedCount = 0;

      if (foundProfiles.length > 0) {
        purgeLocalStorageForDuplicateIds(foundProfiles.map((r) => r.user_id));

        if (clerkEmailVerified) {
          const { data: synced } = await invokeFunction<{
            success: boolean;
            duplicate_profiles_deleted?: number;
          }>("sync-verification");
          if (typeof synced?.duplicate_profiles_deleted === "number") {
            deletedCount = Math.max(deletedCount, synced.duplicate_profiles_deleted);
          }

          const token = await getToken().catch(() => null);
          if (token) {
            const serverResp = await fetch("/api/auth/deduplicate", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ email: clerkEmail }),
            }).catch(() => null);
            const serverData = serverResp?.ok
              ? ((await serverResp.json().catch(() => null)) as { deletedCount?: number } | null)
              : null;
            if (typeof serverData?.deletedCount === "number") {
              deletedCount = Math.max(deletedCount, serverData.deletedCount);
            }
          }
        }

        // Fallback 1: SECURITY DEFINER RPC cleanup
        const { data: rpcRes } = await supabase.rpc(
          "delete_duplicate_profiles_by_email" as never,
        );
        const rpcPayload = rpcRes as { deleted?: number } | null;
        if (typeof rpcPayload?.deleted === "number") {
          deletedCount = Math.max(deletedCount, rpcPayload.deleted);
        }

        // Fallback 2: Direct client cleanup in case RLS permits removing stale entries
        const dupIds = foundProfiles.map((p) => p.user_id);
        await supabase.from("profiles").delete().in("user_id", dupIds);

        // Re-check remaining duplicates after cleanup attempts
        const { data: afterRows } = emailDomain
          ? await supabase
              .from("profiles")
              .select("user_id, display_name, email, user_type, updated_at")
              .ilike("email", `%@${emailDomain}`)
              .neq("user_id", user.id)
          : await supabase
              .from("profiles")
              .select("user_id, display_name, email, user_type, updated_at")
              .ilike("email", clerkEmail)
              .neq("user_id", user.id);

        const remainingProfiles = ((afterRows ?? []) as DuplicateProfileRecord[]).filter(
          (r) => r.email && canonicalEmailKey(r.email) === canonical,
        );
        const actualDeleted = Math.max(
          deletedCount,
          foundProfiles.length - remainingProfiles.length,
        );

        const notice: DuplicateEmailNotice = {
          email: clerkEmail,
          foundProfiles,
          deletedCount: actualDeleted,
          remainingProfiles,
        };
        setDuplicateNotice(notice);
        return notice;
      }

      setDuplicateNotice(null);
      return null;
    } catch {
      return null;
    } finally {
      setCleaningDuplicates(false);
    }
  }, [user?.id, clerkEmail, clerkEmailVerified, invokeFunction, getToken]);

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

      const needsServerSync =
        clerkEmailVerified &&
        (!existing ||
          (clerkEmail !== null && existing.email?.toLowerCase() !== clerkEmail) ||
          !existing.email_verified);

      if (needsServerSync) {
        const { data: synced } = await invokeFunction<{
          success: boolean;
          profile?: ProfileRow;
          duplicate_profiles_found?: number;
          duplicate_profiles_deleted?: number;
          duplicate_profiles?: DuplicateProfileRecord[];
        }>("sync-verification");
        if (synced?.success && synced.profile) {
          if ((synced.duplicate_profiles_found ?? 0) > 0 && clerkEmail) {
            const found = synced.duplicate_profiles ?? [];
            purgeLocalStorageForDuplicateIds(found.map((f) => f.user_id));
            setDuplicateNotice({
              email: clerkEmail,
              foundProfiles: found,
              deletedCount: synced.duplicate_profiles_deleted ?? 0,
              remainingProfiles: found.slice(synced.duplicate_profiles_deleted ?? 0),
            });
          }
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

  useEffect(() => {
    if (!user?.id || !clerkEmail) return;
    void checkAndCleanDuplicateEmailProfiles();
  }, [user?.id, clerkEmail, checkAndCleanDuplicateEmailProfiles]);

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

  return {
    profile,
    update,
    userId: user?.id,
    duplicateNotice,
    cleaningDuplicates,
    cleanupDuplicatesNow: checkAndCleanDuplicateEmailProfiles,
    dismissDuplicateNotice: () => setDuplicateNotice(null),
  };
}

