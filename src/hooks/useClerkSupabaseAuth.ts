import { useEffect, useLayoutEffect } from "react";
import { useAuth } from "@clerk/react";
import { setClerkTokenProvider } from "@/integrations/supabase/clerkToken";
import { supabase } from "@/integrations/supabase/client";

/**
 * Bridges Clerk's session token into the Supabase JS client (both HTTP REST
 * requests and Realtime WebSockets) so RLS policies can identify the caller
 * via auth.jwt() ->> 'sub'. Mount once near the app root.
 */
export function useClerkSupabaseAuth() {
  const { getToken, isLoaded, isSignedIn } = useAuth();

  // Register synchronously before child useEffects fire so initial queries
  // never go out without a Clerk Bearer token.
  useLayoutEffect(() => {
    if (!isLoaded) return;
    if (isSignedIn) {
      setClerkTokenProvider(() => getToken());
    } else {
      setClerkTokenProvider(null);
      void supabase.realtime.setAuth("");
    }
    return () => {
      setClerkTokenProvider(null);
    };
  }, [getToken, isLoaded, isSignedIn]);

  // Keep Supabase Realtime WebSocket authenticated with fresh Clerk JWTs.
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    let active = true;

    const syncRealtimeAuth = async () => {
      try {
        const token = await getToken();
        if (active && token) {
          await supabase.realtime.setAuth(token);
        }
      } catch {
        // ignore transient token fetch issues
      }
    };

    void syncRealtimeAuth();
    const interval = window.setInterval(() => {
      void syncRealtimeAuth();
    }, 45_000);
    const onFocus = () => {
      void syncRealtimeAuth();
    };
    window.addEventListener("focus", onFocus);

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [getToken, isLoaded, isSignedIn]);
}
