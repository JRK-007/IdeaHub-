import { useEffect } from "react";
import { useUser } from "@clerk/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getPortal, PORTAL_BY_USER_TYPE, type PortalConfig, type PortalKey } from "@/lib/portals";
import { useOnboardingProfile, type UserType } from "@/hooks/useOnboardingProfile";

export interface PortalAccess {
  portal: PortalKey;
  elevated: boolean;
  verified_domain: string | null;
  domain_kind: string | null;
  source: string;
  reason: string | null;
}

/**
 * Resolves which portal experience the signed-in member gets.
 * Portal = declared user_type. Elevated features = verified email domain,
 * decided server-side by refresh_portal_access().
 */
export function usePortalAccess() {
  const { user, isSignedIn } = useUser();
  const qc = useQueryClient();
  const { profile } = useOnboardingProfile();
  const profileData = profile.data as { user_type?: UserType | null; email_verified?: boolean } | null | undefined;

  const access = useQuery({
    queryKey: ["portal-access", user?.id],
    enabled: !!user?.id && !!profileData,
    staleTime: 60_000,
    queryFn: async (): Promise<PortalAccess | null> => {
      // Recompute server-side from the profile's verified email, then read back.
      const rpc = supabase.rpc.bind(supabase) as unknown as (
        fn: string,
      ) => Promise<{ data: unknown; error: Error | null }>;
      const { data, error } = await rpc("refresh_portal_access");
      if (error) throw error;
      const row = data as Record<string, unknown> | null;
      if (!row || row.success !== true) return null;
      return {
        portal: (row.portal as PortalKey) ?? "explorer",
        elevated: Boolean(row.elevated),
        verified_domain: (row.verified_domain as string) ?? null,
        domain_kind: null,
        source: (row.source as string) ?? "self_declared",
        reason: (row.reason as string) ?? null,
      };
    },
  });

  // Re-evaluate whenever the declared user type changes.
  useEffect(() => {
    if (profileData?.user_type) {
      qc.invalidateQueries({ queryKey: ["portal-access", user?.id] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileData?.user_type, profileData?.email_verified, user?.id]);

  const fallbackKey: PortalKey = profileData?.user_type
    ? PORTAL_BY_USER_TYPE[profileData.user_type] ?? "explorer"
    : "explorer";

  const portalKey: PortalKey = access.data?.portal ?? fallbackKey;
  const config: PortalConfig = getPortal(portalKey);

  return {
    isSignedIn: !!isSignedIn,
    isLoading: profile.isLoading || access.isLoading,
    portalKey,
    config,
    elevated: access.data?.elevated ?? false,
    verifiedDomain: access.data?.verified_domain ?? null,
    reason: access.data?.reason ?? null,
    refresh: () => qc.invalidateQueries({ queryKey: ["portal-access", user?.id] }),
  };
}
