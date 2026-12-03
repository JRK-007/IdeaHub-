import { useCallback, useEffect, useState } from "react";
import { useUser } from "@clerk/react";
import { supabase } from "@/integrations/supabase/client";
import { useClerkTokenReady } from "@/integrations/supabase/clerkToken";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useToast } from "@/components/ui/use-toast";
import { isMissingRelationError } from "@/hooks/useSocialGraph";

export const OFFICIAL_GUIDELINES_GROUP_ID = "00000000-0000-0000-0000-000000000001";

export type OfficialGroupCategory = "guidelines" | "rules" | "safety" | "update";

export interface OfficialGroupInfo {
  id: string;
  slug: string;
  name: string;
  description: string;
  created_at: string;
}

export interface OfficialGroupOwner {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  background: string;
}

export interface OfficialGroupPost {
  id: string;
  group_id: string;
  author_id: string;
  category: OfficialGroupCategory;
  title: string;
  body: string;
  is_pinned: boolean;
  created_at: string;
  author_name?: string;
  author_avatar?: string | null;
}

const FALLBACK_GROUP: OfficialGroupInfo = {
  id: OFFICIAL_GUIDELINES_GROUP_ID,
  slug: "community-guidelines-safety",
  name: "IdeaHub+ Guidelines, Rules & Safety",
  description:
    "Official group owned by all IdeaHub+ administrators. Follow to receive Community Guidelines, Community Rules, safety notices, and platform updates.",
  created_at: "2026-01-01T00:00:00Z",
};

const FALLBACK_POSTS: OfficialGroupPost[] = [
  {
    id: "00000000-0000-0000-0000-000000000101",
    group_id: OFFICIAL_GUIDELINES_GROUP_ID,
    author_id: "system_admin",
    category: "guidelines",
    title: "1. Welcome & Core Community Guidelines",
    body: [
      "All IdeaHub+ Administrators are joint owners of this official group. Follow this group to stay notified whenever Community Guidelines or safety rules are updated.",
      "",
      "• Be Respectful & Constructive: Debate ideas, never attack people. Harassment, slurs, threats, ridicule, or intimidation are strictly prohibited.",
      "• Keep Academic & Career Spaces Honest: No plagiarism, impersonation of faculty/employers/admins, exam answer selling, or fabricated resume claims.",
      "• Zero Tolerance for Unsafe or Illegal Content: Sexually explicit material, graphic violence, self-harm encouragement, hate speech, and illegal content lead to immediate removal and suspension.",
      "• Admin Accounts Are Follow-Only: Platform administrator profiles can be followed for updates, and direct 1-on-1 chatting with admin accounts is disabled for all users.",
    ].join("\n"),
    is_pinned: true,
    created_at: "2026-01-01T00:00:00Z",
    author_name: "IdeaHub+ Admins",
  },
  {
    id: "00000000-0000-0000-0000-000000000102",
    group_id: OFFICIAL_GUIDELINES_GROUP_ID,
    author_id: "system_admin",
    category: "rules",
    title: "2. Community Rules: Chats, Calls & File Sharing",
    body: [
      "• Consent-First Messaging: Direct chats require recipient acceptance before messages, photos, voice notes, documents, or meeting invites can be exchanged.",
      "• Community-Only Voice Calls & IdeaHub Meet: Voice calls and video meetings must comply with Community Guidelines and are restricted strictly to members who belong to the same community — calls cannot connect across different communities.",
      "• Safe File & Document Uploads: Only upload documents (PDF, Office files, TXT/CSV/RTF, ZIP up to 25 MB) and images that you have the right to share and that contain no malware, spam, or private data belonging to others.",
      "• Deleting Chats: You can delete any direct chat from your WhatsApp chat menu at any time.",
    ].join("\n"),
    is_pinned: true,
    created_at: "2026-01-01T00:01:00Z",
    author_name: "IdeaHub+ Admins",
  },
  {
    id: "00000000-0000-0000-0000-000000000103",
    group_id: OFFICIAL_GUIDELINES_GROUP_ID,
    author_id: "system_admin",
    category: "safety",
    title: "3. User Safety, Privacy, Reporting & Blocking Guide",
    body: [
      "• Protect Your Privacy: Never share phone numbers, passwords, confidential institutional records, or someone else's private resume or contact details in public threads or chats.",
      "• Two-Way User Blocking: Blocking an account from a profile, post, or chat immediately hides posts, comments, profiles, and messages in both directions. Manage blocked users in Settings.",
      "• Confidential Reporting: Use the Report button on any message, post, comment, or profile to alert administrators immediately. Reports are confidential.",
      "• Moderation & Appeals: Administrators may hide or remove violating content or suspend accounts. For safety escalations or appeals, email ideahubplus@zohomail.in.",
    ].join("\n"),
    is_pinned: true,
    created_at: "2026-01-01T00:02:00Z",
    author_name: "IdeaHub+ Admins",
  },
];

function normalizeCategory(raw: string): OfficialGroupCategory {
  if (raw === "guidelines" || raw === "rules" || raw === "safety" || raw === "update") {
    return raw;
  }
  return "update";
}

export function useOfficialGuidelinesGroup() {
  const { user, isSignedIn } = useUser();
  const tokenReady = useClerkTokenReady();
  const isAdmin = useIsAdmin();
  const { toast } = useToast();
  const userId = user?.id ?? null;

  const [group, setGroup] = useState<OfficialGroupInfo>(FALLBACK_GROUP);
  const [owners, setOwners] = useState<OfficialGroupOwner[]>([]);
  const [posts, setPosts] = useState<OfficialGroupPost[]>(FALLBACK_POSTS);
  const [followerCount, setFollowerCount] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [togglingFollow, setTogglingFollow] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const load = useCallback(async () => {
    if (!isSignedIn || !userId) {
      setGroup(FALLBACK_GROUP);
      setPosts(FALLBACK_POSTS);
      setOwners([]);
      setFollowerCount(0);
      setIsFollowing(false);
      setLoading(false);
      return;
    }
    if (!tokenReady) return;

    try {
      const [
        { data: groupRow, error: groupErr },
        { data: postRows, error: postsErr },
        { count: fCount },
        { data: myFollowRow },
        { data: ownerRows },
      ] = await Promise.all([
        supabase
          .from("official_groups")
          .select("id, slug, name, description, created_at")
          .eq("id", OFFICIAL_GUIDELINES_GROUP_ID)
          .maybeSingle(),
        supabase
          .from("official_group_posts")
          .select("id, group_id, author_id, category, title, body, is_pinned, created_at")
          .eq("group_id", OFFICIAL_GUIDELINES_GROUP_ID)
          .order("is_pinned", { ascending: false })
          .order("created_at", { ascending: true }),
        supabase
          .from("official_group_followers")
          .select("*", { count: "exact", head: true })
          .eq("group_id", OFFICIAL_GUIDELINES_GROUP_ID),
        supabase
          .from("official_group_followers")
          .select("user_id")
          .eq("group_id", OFFICIAL_GUIDELINES_GROUP_ID)
          .eq("user_id", userId)
          .maybeSingle(),
        supabase.rpc("get_official_group_owners"),
      ]);

      if (groupErr || postsErr) {
        const firstErr = groupErr || postsErr;
        if (isMissingRelationError(firstErr)) {
          setSchemaMissing(true);
          setGroup(FALLBACK_GROUP);
          setPosts(FALLBACK_POSTS);
          setLoading(false);
          return;
        }
      }

      setSchemaMissing(false);
      if (groupRow) setGroup(groupRow);

      const safeOwners: OfficialGroupOwner[] = (ownerRows ?? []) as OfficialGroupOwner[];
      setOwners(safeOwners);

      const ownerMap = new Map(safeOwners.map((o) => [o.user_id, o]));
      const loadedPosts: OfficialGroupPost[] = (postRows ?? []).map((row) => {
        const owner = ownerMap.get(row.author_id);
        return {
          ...row,
          category: normalizeCategory(row.category),
          author_name:
            row.author_id === "system_admin"
              ? "IdeaHub+ Admins"
              : owner?.display_name || "Administrator",
          author_avatar: owner?.avatar_url ?? null,
        };
      });

      setPosts(loadedPosts.length > 0 ? loadedPosts : FALLBACK_POSTS);
      setFollowerCount(fCount ?? 0);
      setIsFollowing(Boolean(myFollowRow));
    } catch (err) {
      console.error("[useOfficialGuidelinesGroup] load failed", err);
    } finally {
      setLoading(false);
    }
  }, [isSignedIn, userId, tokenReady]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!userId || !tokenReady || schemaMissing) return;
    const channel = supabase
      .channel(`official-group-${OFFICIAL_GUIDELINES_GROUP_ID}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "official_group_posts",
          filter: `group_id=eq.${OFFICIAL_GUIDELINES_GROUP_ID}`,
        },
        () => {
          void load();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "official_group_followers",
          filter: `group_id=eq.${OFFICIAL_GUIDELINES_GROUP_ID}`,
        },
        () => {
          void load();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, tokenReady, schemaMissing, load]);

  const toggleFollow = useCallback(async () => {
    if (!userId || !tokenReady) return false;
    if (schemaMissing) {
      toast({
        title: "Migration needed",
        description: "Apply the latest SQL migration to follow the Official Guidelines group.",
        variant: "destructive",
      });
      return false;
    }

    const nextFollow = !isFollowing;
    setIsFollowing(nextFollow);
    setFollowerCount((c) => Math.max(0, c + (nextFollow ? 1 : -1)));
    setTogglingFollow(true);

    try {
      if (nextFollow) {
        const { error } = await supabase.from("official_group_followers").insert({
          group_id: OFFICIAL_GUIDELINES_GROUP_ID,
          user_id: userId,
        });
        if (error) throw error;
        toast({
          title: "Following Guidelines & Safety Group",
          description: "You will receive notifications whenever admins post rule or safety updates.",
        });
      } else {
        const { error } = await supabase
          .from("official_group_followers")
          .delete()
          .eq("group_id", OFFICIAL_GUIDELINES_GROUP_ID)
          .eq("user_id", userId);
        if (error) throw error;
        toast({
          title: "Unfollowed Official Group",
          description: "You can re-follow anytime for notifications.",
        });
      }
      return true;
    } catch (err) {
      setIsFollowing(!nextFollow);
      setFollowerCount((c) => Math.max(0, c + (nextFollow ? -1 : 1)));
      toast({
        title: "Could not update follow status",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
      return false;
    } finally {
      setTogglingFollow(false);
    }
  }, [userId, tokenReady, schemaMissing, isFollowing, toast]);

  const publishPost = useCallback(
    async ({
      category,
      title,
      body,
      isPinned = false,
    }: {
      category: OfficialGroupCategory;
      title: string;
      body: string;
      isPinned?: boolean;
    }) => {
      if (!userId || !tokenReady || !isAdmin) return false;
      const cleanTitle = title.trim();
      const cleanBody = body.trim();
      if (cleanTitle.length < 2 || cleanBody.length < 5) {
        toast({
          title: "Complete post details",
          description: "Provide a title (2+ chars) and message body (5+ chars).",
          variant: "destructive",
        });
        return false;
      }
      if (schemaMissing) {
        toast({
          title: "Migration needed",
          description: "Apply the latest SQL migration before posting updates.",
          variant: "destructive",
        });
        return false;
      }

      setPublishing(true);
      try {
        const { error } = await supabase.from("official_group_posts").insert({
          group_id: OFFICIAL_GUIDELINES_GROUP_ID,
          author_id: userId,
          category,
          title: cleanTitle,
          body: cleanBody,
          is_pinned: isPinned,
        });
        if (error) throw error;

        toast({
          title: "Official update published",
          description: "All followers of this group have been notified.",
        });
        await load();
        return true;
      } catch (err) {
        toast({
          title: "Could not publish update",
          description: err instanceof Error ? err.message : "Please try again.",
          variant: "destructive",
        });
        return false;
      } finally {
        setPublishing(false);
      }
    },
    [userId, tokenReady, isAdmin, schemaMissing, toast, load],
  );

  const deletePost = useCallback(
    async (postId: string) => {
      if (!userId || !tokenReady || !isAdmin || schemaMissing) return false;
      try {
        const { error } = await supabase
          .from("official_group_posts")
          .delete()
          .eq("id", postId);
        if (error) throw error;
        setPosts((prev) => prev.filter((p) => p.id !== postId));
        toast({ title: "Post removed" });
        return true;
      } catch (err) {
        toast({
          title: "Could not remove post",
          description: err instanceof Error ? err.message : "Please try again.",
          variant: "destructive",
        });
        return false;
      }
    },
    [userId, tokenReady, isAdmin, schemaMissing, toast],
  );

  return {
    group,
    owners,
    posts,
    followerCount,
    isFollowing,
    isAdmin,
    loading,
    togglingFollow,
    publishing,
    schemaMissing,
    toggleFollow,
    publishPost,
    deletePost,
    refresh: load,
  };
}
