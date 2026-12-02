import { useCallback, useEffect, useMemo, useState } from "react";
import { useUser } from "@clerk/react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/components/ui/use-toast";

export interface SocialMemberProfile {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  background: string | null;
  about_me: string | null;
  expertise: string[] | null;
  location: string | null;
}

export interface FollowCounts {
  followers: number;
  following: number;
}

export function useSocialGraph() {
  const { user, isLoaded, isSignedIn } = useUser();
  const { toast } = useToast();
  const userId = user?.id ?? null;

  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [followerIds, setFollowerIds] = useState<Set<string>>(new Set());
  const [profilesById, setProfilesById] = useState<Record<string, SocialMemberProfile>>({});
  const [loading, setLoading] = useState(true);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  const loadGraph = useCallback(async () => {
    if (!isLoaded) return;
    if (!isSignedIn || !userId) {
      setFollowingIds(new Set());
      setFollowerIds(new Set());
      setProfilesById({});
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [{ data: followRows }, { data: profileRows }] = await Promise.all([
        supabase
          .from("user_follows")
          .select("follower_id, following_id")
          .or(`follower_id.eq.${userId},following_id.eq.${userId}`),
        supabase
          .from("public_profiles")
          .select("user_id, display_name, avatar_url, background, about_me, expertise, location")
          .limit(200),
      ]);

      const nextFollowing = new Set<string>();
      const nextFollowers = new Set<string>();
      for (const row of followRows ?? []) {
        if (row.follower_id === userId) nextFollowing.add(row.following_id);
        if (row.following_id === userId) nextFollowers.add(row.follower_id);
      }

      const nextProfiles: Record<string, SocialMemberProfile> = {};
      for (const p of (profileRows ?? []) as SocialMemberProfile[]) {
        if (p.user_id) nextProfiles[p.user_id] = p;
      }

      setFollowingIds(nextFollowing);
      setFollowerIds(nextFollowers);
      setProfilesById(nextProfiles);
    } catch (err) {
      console.error("[useSocialGraph] loadGraph failed", err);
    } finally {
      setLoading(false);
    }
  }, [isLoaded, isSignedIn, userId]);

  useEffect(() => {
    void loadGraph();
  }, [loadGraph]);

  // Realtime sync on user_follows for the signed-in user
  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`social-follows-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "user_follows" },
        (payload) => {
          const row = (payload.new || payload.old) as {
            follower_id?: string;
            following_id?: string;
          } | null;
          if (!row) return;
          if (row.follower_id !== userId && row.following_id !== userId) return;

          if (payload.eventType === "INSERT") {
            if (row.follower_id === userId && row.following_id) {
              setFollowingIds((prev) => new Set(prev).add(row.following_id!));
            }
            if (row.following_id === userId && row.follower_id) {
              setFollowerIds((prev) => new Set(prev).add(row.follower_id!));
            }
          } else if (payload.eventType === "DELETE") {
            if (row.follower_id === userId && row.following_id) {
              setFollowingIds((prev) => {
                const copy = new Set(prev);
                copy.delete(row.following_id!);
                return copy;
              });
            }
            if (row.following_id === userId && row.follower_id) {
              setFollowerIds((prev) => {
                const copy = new Set(prev);
                copy.delete(row.follower_id!);
                return copy;
              });
            }
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  const isFollowing = useCallback(
    (targetUserId: string) => followingIds.has(targetUserId),
    [followingIds],
  );

  const isFollower = useCallback(
    (targetUserId: string) => followerIds.has(targetUserId),
    [followerIds],
  );

  const toggleFollow = useCallback(
    async (targetUserId: string) => {
      if (!userId || !targetUserId || targetUserId === userId) {
        if (!userId) {
          toast({
            title: "Sign in required",
            description: "Please sign in to follow members.",
            variant: "destructive",
          });
        }
        return false;
      }

      const currentlyFollowing = followingIds.has(targetUserId);
      setTogglingUserId(targetUserId);

      // Optimistic toggle with rollback on error
      setFollowingIds((prev) => {
        const next = new Set(prev);
        if (currentlyFollowing) next.delete(targetUserId);
        else next.add(targetUserId);
        return next;
      });

      try {
        if (currentlyFollowing) {
          const { error } = await supabase
            .from("user_follows")
            .delete()
            .eq("follower_id", userId)
            .eq("following_id", targetUserId);
          if (error) throw error;
        } else {
          const { error } = await supabase.from("user_follows").insert({
            follower_id: userId,
            following_id: targetUserId,
          });
          if (error && error.code !== "23505") throw error;
        }
        return !currentlyFollowing;
      } catch (err) {
        // Rollback optimistic change
        setFollowingIds((prev) => {
          const next = new Set(prev);
          if (currentlyFollowing) next.add(targetUserId);
          else next.delete(targetUserId);
          return next;
        });
        toast({
          title: "Could not update follow status",
          description: err instanceof Error ? err.message : "Please try again.",
          variant: "destructive",
        });
        return currentlyFollowing;
      } finally {
        setTogglingUserId(null);
      }
    },
    [userId, followingIds, toast],
  );

  const fetchUserFollowCounts = useCallback(async (targetId: string): Promise<FollowCounts> => {
    const [{ count: followers }, { count: following }] = await Promise.all([
      supabase
        .from("user_follows")
        .select("*", { count: "exact", head: true })
        .eq("following_id", targetId),
      supabase
        .from("user_follows")
        .select("*", { count: "exact", head: true })
        .eq("follower_id", targetId),
    ]);
    return {
      followers: followers ?? 0,
      following: following ?? 0,
    };
  }, []);

  const fetchProfilesByIds = useCallback(
    async (ids: string[]) => {
      const missing = Array.from(new Set(ids)).filter((id) => id && !profilesById[id]);
      if (missing.length === 0) return;
      const { data } = await supabase
        .from("public_profiles")
        .select("user_id, display_name, avatar_url, background, about_me, expertise, location")
        .in("user_id", missing);
      if (data?.length) {
        setProfilesById((prev) => {
          const merged = { ...prev };
          for (const row of data as SocialMemberProfile[]) {
            if (row.user_id) merged[row.user_id] = row;
          }
          return merged;
        });
      }
    },
    [profilesById],
  );

  const memberDirectory = useMemo(
    () =>
      Object.values(profilesById)
        .filter((p) => p.user_id !== userId)
        .sort((a, b) => (a.display_name || "Member").localeCompare(b.display_name || "Member")),
    [profilesById, userId],
  );

  return {
    loading,
    togglingUserId,
    followingIds,
    followerIds,
    followingCount: followingIds.size,
    followersCount: followerIds.size,
    profilesById,
    memberDirectory,
    isFollowing,
    isFollower,
    toggleFollow,
    fetchUserFollowCounts,
    fetchProfilesByIds,
    refresh: loadGraph,
  };
}
