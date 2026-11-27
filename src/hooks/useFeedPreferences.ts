import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@clerk/clerk-react";
import { supabase } from "@/integrations/supabase/client";
import { ALL_MODULE_KEYS, type FeedModuleKey } from "@/lib/feedModules";

export type FeedPreferences = {
  enabled_modules: FeedModuleKey[];
  notify_modules: FeedModuleKey[];
};

const DEFAULTS: FeedPreferences = {
  enabled_modules: [...ALL_MODULE_KEYS],
  notify_modules: [...ALL_MODULE_KEYS],
};

export function useFeedPreferences() {
  const { user, isLoaded } = useUser();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["feed-preferences", userId],
    enabled: isLoaded,
    queryFn: async (): Promise<FeedPreferences> => {
      if (!userId) return DEFAULTS;
      const { data, error } = await supabase
        .from("feed_preferences")
        .select("enabled_modules, notify_modules")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      if (!data) return DEFAULTS;
      return {
        enabled_modules: (data.enabled_modules ?? []) as FeedModuleKey[],
        notify_modules: (data.notify_modules ?? []) as FeedModuleKey[],
      };
    },
  });

  const save = useMutation({
    mutationFn: async (prefs: FeedPreferences) => {
      if (!userId) throw new Error("You need to sign in to save feed preferences.");
      const { error } = await supabase
        .from("feed_preferences")
        .upsert(
          {
            user_id: userId,
            enabled_modules: prefs.enabled_modules,
            notify_modules: prefs.notify_modules,
          },
          { onConflict: "user_id" },
        );
      if (error) throw error;
      return prefs;
    },
    onSuccess: (prefs) => {
      queryClient.setQueryData(["feed-preferences", userId], prefs);
      queryClient.invalidateQueries({ queryKey: ["feed-items"] });
    },
  });

  return {
    preferences: query.data ?? DEFAULTS,
    isLoading: query.isLoading,
    save,
    isSignedIn: !!userId,
  };
}
