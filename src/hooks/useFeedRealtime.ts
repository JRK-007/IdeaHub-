import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useUser } from "@clerk/clerk-react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Subscribes to realtime inserts on feed_items and notifications so the Home
 * feed and unread badges update without a refresh.
 */
export function useFeedRealtime() {
  const { user } = useUser();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();

  useEffect(() => {
    const channel = supabase
      .channel("feed-realtime")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "feed_items" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["feed-items"] });
          if (userId) {
            queryClient.invalidateQueries({ queryKey: ["notifications", userId] });
          }
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications" },
        () => {
          if (userId) {
            queryClient.invalidateQueries({ queryKey: ["notifications", userId] });
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient, userId]);
}
