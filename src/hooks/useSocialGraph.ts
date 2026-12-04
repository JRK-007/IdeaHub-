import { useCallback, useEffect, useMemo, useState } from "react";
import { useUser } from "@clerk/react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/components/ui/use-toast";
import { useClerkTokenReady } from "@/integrations/supabase/clerkToken";

export interface SocialMemberProfile {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  background: string | null;
  about_me: string | null;
  expertise: string[] | null;
  location: string | null;
  is_admin?: boolean | null;
}

export interface FollowCounts {
  followers: number;
  following: number;
}

export function isMissingRelationError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = err.message ?? "";
  return (
    err.code === "PGRST205" ||
    err.code === "PGRST202" ||
    err.code === "42P01" ||
    err.code === "42883" ||
    err.code === "42703" ||
    msg.includes("Could not find the table") ||
    msg.includes("Could not find the function") ||
    msg.includes("schema cache") ||
    msg.includes("does not exist")
  );
}

export function useSocialGraph() {
  const { user, isLoaded, isSignedIn } = useUser();
  const tokenReady = useClerkTokenReady();
  const { toast } = useToast();
  const userId = user?.id ?? null;

  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [followerIds, setFollowerIds] = useState<Set<string>>(new Set());
  const [profilesById, setProfilesById] = useState<Record<string, SocialMemberProfile>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  const loadGraph = useCallback(async () => {
    if (!isLoaded) return;
    if (!isSignedIn || !userId) {
      setFollowingIds(new Set());
      setFollowerIds(new Set());
      setProfilesById({});
      setError(null);
      setSchemaMissing(false);
      setLoading(false);
      return;
    }
    if (!tokenReady) return;

    setLoading(true);
    setError(null);
    try {
      const [{ data: followRows, error: followErr }, { data: profileRows, error: profErr }] =
        await Promise.all([
          supabase
            .from("user_follows")
            .select("follower_id, following_id")
            .or(`follower_id.eq.${userId},following_id.eq.${userId}`),
          supabase
            .from("public_profiles")
            .select(
              "user_id, display_name, avatar_url, background, about_me, expertise, location, is_admin",
            )
            .limit(200),
        ]);

      if (followErr) {
        if (isMissingRelationError(followErr)) {
          setSchemaMissing(true);
          setError("Social database tables are not applied in Supabase yet.");
        } else {
          setError(followErr.message);
        }
      } else if (profErr && isMissingRelationError(profErr)) {
        setSchemaMissing(true);
        setError("Social database tables are not applied in Supabase yet.");
      } else {
        setSchemaMissing(false);
      }

      if (profErr && !followErr && !isMissingRelationError(profErr)) {
        setError(profErr.message);
      }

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
      setProfilesById((prev) => ({ ...prev, ...nextProfiles }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not load network";
      setError(msg);
      console.error("[useSocialGraph] loadGraph failed", err);
    } finally {
      setLoading(false);
    }
  }, [isLoaded, isSignedIn, tokenReady, userId]);

  useEffect(() => {
    void loadGraph();
  }, [loadGraph]);

  // Realtime sync on user_follows for the signed-in user
  useEffect(() => {
    if (!userId || !tokenReady || schemaMissing) return;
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
  }, [userId, tokenReady, schemaMissing]);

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
      if (schemaMissing) {
        toast({
          title: "Database setup needed",
          description: "Apply the social migration in Connect & Q&A to enable following.",
        });
        return currentlyFollowing;
      }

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
          const { error: delErr } = await supabase
            .from("user_follows")
            .delete()
            .eq("follower_id", userId)
            .eq("following_id", targetUserId);
          if (delErr) throw delErr;
        } else {
          const { error: insErr } = await supabase.from("user_follows").insert({
            follower_id: userId,
            following_id: targetUserId,
          });
          if (insErr && insErr.code !== "23505") throw insErr;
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
        const typedErr = err as { code?: string; message?: string };
        if (isMissingRelationError(typedErr)) {
          setSchemaMissing(true);
          toast({
            title: "Database setup needed",
            description: "Apply the social migration in Connect & Q&A to enable following.",
          });
        } else {
          const msg =
            err instanceof Error
              ? err.message
              : typedErr?.message || "Please try again.";
          toast({
            title: "Could not update follow status",
            description: msg,
            variant: "destructive",
          });
        }
        return currentlyFollowing;
      } finally {
        setTogglingUserId(null);
      }
    },
    [userId, followingIds, schemaMissing, toast],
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

  const fetchFollowList = useCallback(
    async (targetId: string, kind: "followers" | "following"): Promise<SocialMemberProfile[]> => {
      if (!targetId) return [];
      const { data: rows, error: listErr } =
        kind === "followers"
          ? await supabase
              .from("user_follows")
              .select("follower_id")
              .eq("following_id", targetId)
              .order("created_at", { ascending: false })
              .limit(100)
          : await supabase
              .from("user_follows")
              .select("following_id")
              .eq("follower_id", targetId)
              .order("created_at", { ascending: false })
              .limit(100);

      if (listErr || !rows?.length) return [];

      const ids = Array.from(
        new Set(
          rows
            .map((r) =>
              kind === "followers"
                ? (r as { follower_id?: string }).follower_id
                : (r as { following_id?: string }).following_id,
            )
            .filter((v): v is string => Boolean(v)),
        ),
      );
      if (ids.length === 0) return [];

      const { data: profiles } = await supabase
        .from("public_profiles")
        .select("user_id, display_name, avatar_url, background, about_me, expertise, location, is_admin")
        .in("user_id", ids);

      const list = (profiles ?? []) as SocialMemberProfile[];
      if (list.length > 0) {
        setProfilesById((prev) => {
          const merged = { ...prev };
          for (const p of list) {
            if (p.user_id) merged[p.user_id] = p;
          }
          return merged;
        });
      }
      return list;
    },
    [],
  );

  const fetchProfilesByIds = useCallback(
    async (ids: string[]) => {
      const missing = Array.from(new Set(ids)).filter((id) => id && !profilesById[id]);
      if (missing.length === 0) return;
      const { data } = await supabase
        .from("public_profiles")
        .select("user_id, display_name, avatar_url, background, about_me, expertise, location, is_admin")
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

  const searchMembers = useCallback(
    async (term: string) => {
      const clean = term.trim().replace(/[%_,()]/g, " ").trim();
      if (!isSignedIn || !tokenReady || clean.length < 2) return;
      const { data } = await supabase
        .from("public_profiles")
        .select("user_id, display_name, avatar_url, background, about_me, expertise, location, is_admin")
        .or(`display_name.ilike.%${clean}%,background.ilike.%${clean}%`)
        .limit(50);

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
    [isSignedIn, tokenReady],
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
    error,
    schemaMissing,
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
    fetchFollowList,
    fetchProfilesByIds,
    searchMembers,
    refresh: loadGraph,
  };
}
