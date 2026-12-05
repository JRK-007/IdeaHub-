import { useEffect, useRef } from "react";
import { useAuth, useClerk, useUser } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useClerkTokenReady } from "@/integrations/supabase/clerkToken";
import { validateSignupEmail } from "@/lib/emailValidation";

/**
 * Watches the authenticated Clerk user. When the user id changes
 * (login, logout, account switch) we clear ALL cached React Query data
 * and any profile-scoped local/session storage keys so no data from a
 * previous account can leak into the new session.
 * Rejects disposable/temporary email providers and automatically triggers
 * duplicate-profile cleanup for accounts sharing the same email ID.
 */
export function useClerkUserSync() {
  const { user, isLoaded, isSignedIn } = useUser();
  const { getToken } = useAuth();
  const { signOut } = useClerk();
  const tokenReady = useClerkTokenReady();
  const queryClient = useQueryClient();
  const previousUserIdRef = useRef<string | null | undefined>(undefined);
  const ensuredUserIdRef = useRef<string | null>(null);
  const blockedDisposableRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isLoaded) return;
    const currentUserId = user?.id ?? null;
    const previous = previousUserIdRef.current;

    if (previous !== undefined && previous !== currentUserId) {
      // Account switch or sign-out: purge caches
      queryClient.clear();
      ensuredUserIdRef.current = null;
      blockedDisposableRef.current = null;

      try {
        // Clear profile / coin scoped local + session storage from prior user
        const keys = Object.keys(localStorage);
        for (const k of keys) {
          if (
            k.startsWith("loginHistory_") ||
            k.startsWith("streak_") ||
            k.startsWith("profile_") ||
            k.startsWith("coins_") ||
            k.startsWith("goals_")
          ) {
            localStorage.removeItem(k);
          }
        }
        sessionStorage.clear();
      } catch {
        // ignore
      }
    }
    previousUserIdRef.current = currentUserId;
  }, [user?.id, isLoaded, queryClient]);

  // Enforce permanent/valid email resource policy across all signup methods
  useEffect(() => {
    if (!isLoaded || !isSignedIn || !user?.id) return;
    const primaryEmail = user.primaryEmailAddress?.emailAddress ?? "";
    if (!primaryEmail) return;
    const check = validateSignupEmail(primaryEmail);
    if (!check.disposable) return;
    if (blockedDisposableRef.current === user.id) return;
    blockedDisposableRef.current = user.id;

    toast.error(
      check.message ||
        "This email ID is not accepted because temporary or disposable mail services are not allowed.",
      { duration: 8000 },
    );
    void signOut({ redirectUrl: "/sign-up" });
  }, [isLoaded, isSignedIn, user?.id, user?.primaryEmailAddress?.emailAddress, signOut]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !tokenReady || !user?.id) return;
    const primaryEmail = user.primaryEmailAddress?.emailAddress ?? "";
    if (primaryEmail && validateSignupEmail(primaryEmail).disposable) return;
    if (ensuredUserIdRef.current === user.id) return;

    let cancelled = false;
    (async () => {
      try {
        const { data: existing, error: selectErr } = await supabase
          .from("profiles")
          .select("user_id")
          .eq("user_id", user.id)
          .maybeSingle();

        if (cancelled || selectErr) return;
        if (!existing) {
          const displayName =
            user.fullName || user.firstName || user.username || "Member";
          await supabase.from("profiles").insert({
            user_id: user.id,
            display_name: displayName,
            avatar_url: user.imageUrl ?? null,
          });
        }

        const verified = user.primaryEmailAddress?.verification?.status === "verified";
        if (verified && primaryEmail) {
          const token = await getToken().catch(() => null);
          if (token) {
            void fetch("/api/auth/deduplicate", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ email: primaryEmail }),
            }).catch(() => undefined);
          }
        }

        if (!cancelled) {
          ensuredUserIdRef.current = user.id;
        }
      } catch {
        // ignore; Profile/Onboarding also create the row
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    isLoaded,
    isSignedIn,
    tokenReady,
    user?.id,
    user?.fullName,
    user?.firstName,
    user?.username,
    user?.imageUrl,
    user?.primaryEmailAddress?.emailAddress,
    user?.primaryEmailAddress?.verification?.status,
    getToken,
  ]);
}
