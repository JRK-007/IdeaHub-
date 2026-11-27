import { useEffect } from "react";
import { useAuth } from "@clerk/clerk-react";
import { setClerkTokenProvider } from "@/integrations/supabase/clerkToken";

/**
 * Bridges Clerk's session token into the Supabase JS client so RLS can
 * identify the caller via auth.jwt() ->> 'sub'. Mount once near the app root.
 */
export function useClerkSupabaseAuth() {
  const { getToken, isLoaded, isSignedIn } = useAuth();

  useEffect(() => {
    if (!isLoaded) return;
    if (isSignedIn) {
      setClerkTokenProvider(() => getToken());
    } else {
      setClerkTokenProvider(null);
    }
    return () => setClerkTokenProvider(null);
  }, [getToken, isLoaded, isSignedIn]);
}
