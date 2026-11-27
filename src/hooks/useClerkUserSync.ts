import { useEffect, useRef } from "react";
import { useUser } from "@clerk/clerk-react";
import { useQueryClient } from "@tanstack/react-query";

/**
 * Watches the authenticated Clerk user. When the user id changes
 * (login, logout, account switch) we clear ALL cached React Query data
 * and any profile-scoped local/session storage keys so no data from a
 * previous account can leak into the new session.
 */
export function useClerkUserSync() {
  const { user, isLoaded } = useUser();
  const queryClient = useQueryClient();
  const previousUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (!isLoaded) return;
    const currentUserId = user?.id ?? null;
    const previous = previousUserIdRef.current;

    if (previous !== undefined && previous !== currentUserId) {
      // Account switch or sign-out: purge caches
      queryClient.clear();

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
}
