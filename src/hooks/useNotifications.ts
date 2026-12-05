import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import { supabase } from "@/integrations/supabase/client";

export type AppNotification = {
  id: string;
  module: string | null;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  feed_item_id: string | null;
  read_at: string | null;
  created_at: string;
};

export function useNotifications() {
  const { user, isLoaded } = useUser();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["notifications", userId],
    enabled: isLoaded && !!userId,
    refetchInterval: 60_000,
    queryFn: async (): Promise<AppNotification[]> => {
      const { data, error } = await supabase
        .from("notifications")
        .select("id, module, kind, title, body, link, feed_item_id, read_at, created_at")
        .eq("user_id", userId!)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as AppNotification[];
    },
  });

  const notifications = query.data ?? [];
  const unreadCount = notifications.filter((n) => !n.read_at).length;
  const unreadByModule = notifications.reduce<Record<string, number>>((acc, n) => {
    if (n.read_at || !n.module) return acc;
    acc[n.module] = (acc[n.module] ?? 0) + 1;
    return acc;
  }, {});


  const markRead = useMutation({
    mutationFn: async (ids?: string[]) => {
      const { error } = await supabase.rpc("mark_notifications_read", {
        p_ids: ids ?? undefined,
      });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications", userId] }),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("notifications").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications", userId] }),
  });

  const clearAll = useMutation({
    mutationFn: async () => {
      if (!userId) return;
      const { error } = await supabase.from("notifications").delete().eq("user_id", userId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications", userId] }),
  });

  return {
    notifications,
    unreadCount,
    unreadByModule,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,

    isSignedIn: !!userId,
    markRead,
    remove,
    clearAll,
  };
}
