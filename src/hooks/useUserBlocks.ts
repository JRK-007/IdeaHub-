import { useCallback, useMemo } from "react";
import { useUser } from "@clerk/clerk-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/components/ui/use-toast";

export interface UserBlockRow {
  blocker_user_id: string;
  blocked_user_id: string;
  created_at: string;
}

export function useUserBlocks() {
  const { user, isSignedIn } = useUser();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const queryKey = useMemo(
    () => ["user-blocks", user?.id ?? "anon"] as const,
    [user?.id],
  );

  const { data: blocks = [], isLoading } = useQuery<UserBlockRow[]>({
    queryKey,
    enabled: Boolean(isSignedIn && user?.id),
    staleTime: 30_000,
    queryFn: async (): Promise<UserBlockRow[]> => {
      if (!user?.id) return [];
      const { data, error } = await supabase
        .from("user_blocks")
        .select("blocker_user_id, blocked_user_id, created_at")
        .eq("blocker_user_id", user.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const blockedSet = useMemo(
    () => new Set(blocks.map((b) => b.blocked_user_id)),
    [blocks],
  );

  const invalidateContentQueries = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({ queryKey: ["feed-items"] }),
      queryClient.invalidateQueries({ queryKey: ["community"] }),
    ]);
  }, [queryClient, queryKey]);

  const blockMutation = useMutation({
    mutationFn: async ({
      targetUserId,
    }: {
      targetUserId: string;
      displayName?: string | null;
    }) => {
      if (!user?.id) throw new Error("Sign in required to block users.");
      if (targetUserId === user.id) {
        throw new Error("You cannot block your own account.");
      }
      const { error } = await supabase.from("user_blocks").upsert(
        {
          blocker_user_id: user.id,
          blocked_user_id: targetUserId,
        },
        { onConflict: "blocker_user_id,blocked_user_id" },
      );
      if (error) throw error;
    },
    onSuccess: async (_res, vars) => {
      await invalidateContentQueries();
      toast({
        title: "User blocked",
        description: `${vars.displayName || "This member"}'s posts, comments, and profile are now hidden both ways.`,
      });
    },
    onError: (err) => {
      toast({
        title: "Could not block user",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    },
  });

  const unblockMutation = useMutation({
    mutationFn: async (targetUserId: string) => {
      if (!user?.id) throw new Error("Sign in required.");
      const { error } = await supabase
        .from("user_blocks")
        .delete()
        .eq("blocker_user_id", user.id)
        .eq("blocked_user_id", targetUserId);
      if (error) throw error;
    },
    onSuccess: async () => {
      await invalidateContentQueries();
      toast({
        title: "User unblocked",
        description: "Their content can now appear again.",
      });
    },
    onError: (err) => {
      toast({
        title: "Could not unblock user",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    },
  });

  return {
    blocks,
    blockedSet,
    isLoading,
    isBlocked: (targetUserId: string | null | undefined) =>
      Boolean(targetUserId && blockedSet.has(targetUserId)),
    blockUser: (targetUserId: string, displayName?: string | null) =>
      blockMutation.mutateAsync({ targetUserId, displayName }),
    unblockUser: (targetUserId: string) => unblockMutation.mutateAsync(targetUserId),
    isBlocking: blockMutation.isPending,
    isUnblocking: unblockMutation.isPending,
  };
}
