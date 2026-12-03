import { useEffect, useRef } from "react";
import { useUser } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useClerkTokenReady } from "@/integrations/supabase/clerkToken";

/**
 * Watches the authenticated Clerk user. When the user id changes
 * (login, logout, account switch) we clear ALL cached React Query data
 * and any profile-scoped local/session storage keys so no data from a
 * previous account can leak into the new session.
 * Also ensures a minimal profile row exists so every signed-in member
 * is immediately discoverable for messaging and following.
 */
export function useClerkUserSync() {
  const { user, isLoaded, isSignedIn } = useUser();
  const tokenReady = useClerkTokenReady();
  const queryClient = useQueryClient();
  const previousUserIdRef = useRef<string | null | undefined>(undefined);
  const ensuredUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isLoaded) return;
    const currentUserId = user?.id ?? null;
    const previous = previousUserIdRef.current;

    if (previous !== undefined && previous !== currentUserId) {
      // Account switch or sign-out: purge caches
      queryClient.clear();
      ensuredUserIdRef.current = null;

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

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !tokenReady || !user?.id) return;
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
  }, [isLoaded, isSignedIn, tokenReady, user?.id, user?.fullName, user?.firstName, user?.username, user?.imageUrl]);
}
