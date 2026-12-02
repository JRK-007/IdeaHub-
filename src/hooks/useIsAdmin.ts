import { useUser } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// Admin status always comes from the database role; the server re-checks it on every admin action.
export function useIsAdmin(): boolean {
  const { user, isSignedIn } = useUser();
  const { data } = useQuery<boolean>({
    queryKey: ["is-admin", user?.id ?? "anon"],
    enabled: Boolean(isSignedIn && user?.id),
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      if (!user?.id) return false;
      const { data: ok } = await supabase.rpc("has_role", { _user_id: user.id, _role: "admin" });
      return Boolean(ok);
    },
  });
  return Boolean(data);
}
