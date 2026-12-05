import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Header from '@/components/Header';
import Background3D from '@/components/Background3D';
import Footer from '@/components/Footer';
import AIchatbot from '@/components/AIchatbot';
import { PostReactions } from '@/components/PostReactions';
import CommunitySettingsDialog from '@/components/CommunitySettingsDialog';
import JoinCommunityDialog from '@/components/JoinCommunityDialog';
import { PolicyAcceptanceDialog } from '@/components/safety/PolicyAcceptanceDialog';
import { ReportDialog, type ReportTarget } from '@/components/safety/ReportDialog';
import { usePolicyAcceptance } from '@/hooks/usePolicyAcceptance';
import { useUserBlocks } from '@/hooks/useUserBlocks';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { SAFETY_CONTACT_EMAIL } from '@/lib/policies';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/components/ui/use-toast';
import { useAuth, useUser } from '@clerk/react';
import { supabase } from '@/integrations/supabase/client';
import { postSchema } from '@/lib/validations';
import type { Json } from '@/integrations/supabase/types';
import {
  checkTextSafety,
  useLiveContentModeration,
  verifyContentBeforeSend,
} from '@/lib/contentSafety';
import { SafetyWarningBanner } from '@/components/safety/SafetyWarningBanner';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Calendar,
  Crown,
  Edit3,
  Flag,
  Hash,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Phone,
  Send,
  Settings,
  Shield,
  Trash2,
  UserPlus,
  Users,
  Video,
} from 'lucide-react';
import { generateMeetRoomCode } from '@/components/social/chatCalendarUtils';

interface CommunityData {
  id: string;
  name: string;
  description: string | null;
  banner_url: string | null;
  member_count: number;
  admin_user_id: string;
  created_at: string;
  theme_color: string | null;
  join_cost_coins: number;
  guidelines: string | null;
  contributor_settings: Json;
  moderator_settings: Json;
  interest_categories: {
    name: string;
    color: string;
  } | null;
}

interface PostMediaItem {
  path: string;
  url: string;
  type: 'image' | 'video';
  mime: string;
}

interface CommunityPost {
  id: string;
  title: string | null;
  content: string;
  post_type: string;
  likes_count: number;
  comments_count: number;
  created_at: string;
  user_id: string;
  media: PostMediaItem[] | null;
  profiles: {
    display_name: string | null;
    avatar_url: string | null;
  } | null;
}

interface PostComment {
  id: string;
  post_id: string;
  community_id: string;
  user_id: string;
  content: string;
  created_at: string;
  profiles: {
    display_name: string | null;
    avatar_url: string | null;
  } | null;
}

interface Member {
  id: string;
  user_id: string;
  role: string;
  joined_at: string;
  profiles: {
    display_name: string | null;
    avatar_url: string | null;
  } | null;
}

const Community = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useUser();
  const viewerIsAdmin = useIsAdmin();
  const { getToken } = useAuth();
  const { toast } = useToast();

  const {
    gateOpen,
    setGateOpen,
    pendingActionLabel,
    acceptPolicies,
    isAccepting,
    requirePolicyAcceptance,
    isSuspended,
    suspensionReason,
  } = usePolicyAcceptance();

  const { isBlocked, blockUser } = useUserBlocks();

  const [community, setCommunity] = useState<CommunityData | null>(null);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [newPost, setNewPost] = useState('');
  const [pendingMedia, setPendingMedia] = useState<PostMediaItem[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const mediaInputRef = React.useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [postsError, setPostsError] = useState<string | null>(null);
  const [postLoading, setPostLoading] = useState(false);
  const [isMember, setIsMember] = useState(false);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Comments state keyed by post_id
  const [expandedPostIds, setExpandedPostIds] = useState<Record<string, boolean>>({});
  const [commentsByPost, setCommentsByPost] = useState<Record<string, PostComment[]>>({});
  const [loadingComments, setLoadingComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [submittingCommentFor, setSubmittingCommentFor] = useState<string | null>(null);

  // Report & dialog states
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [editingPost, setEditingPost] = useState<CommunityPost | null>(null);
  const [editPostText, setEditPostText] = useState('');
  const [deletePostId, setDeletePostId] = useState<string | null>(null);
  const [deleteCommentTarget, setDeleteCommentTarget] = useState<{
    postId: string;
    commentId: string;
  } | null>(null);
  const [blockConfirmTarget, setBlockConfirmTarget] = useState<{
    userId: string;
    name: string;
  } | null>(null);
  const [startingCallMode, setStartingCallMode] = useState<'video' | 'audio' | null>(null);

  const postSafety = useLiveContentModeration({
    text: newPost,
    enabled: isMember && !isSuspended,
    toastOnFlag: true,
  });
  const editPostSafety = useLiveContentModeration({
    text: editPostText,
    enabled: Boolean(editingPost),
    toastOnFlag: true,
  });

  const MAX_MEDIA = 4;
  const MAX_MEDIA_BYTES = 25 * 1024 * 1024;
  const SIGNED_URL_TTL_SECONDS = 60 * 60 * 24 * 365;

  const roleRank = (role: string | null | undefined): number => {
    switch (role) {
      case 'admin':
        return 4;
      case 'moderator':
        return 3;
      case 'contributor':
        return 2;
      case 'follower':
      case 'member':
        return 1;
      default:
        return 0;
    }
  };
  const isAdminUser = community?.admin_user_id === user?.id;
  const effectiveRank = Math.max(roleRank(userRole), isAdminUser ? 4 : 0);
  const canAdmin = effectiveRank >= 4;
  const canModerate = effectiveRank >= 3;
  const canContribute = effectiveRank >= 2;
  const canDiscuss = effectiveRank >= 1;

  useEffect(() => {
    if (id) {
      void fetchCommunityData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, user?.id]);

  const fetchCommunityData = async () => {
    if (!id) return;
    setLoading(true);
    setFetchError(null);
    try {
      const { data: communityData, error: communityError } = await supabase
        .from('communities')
        .select(
          `
          *,
          interest_categories (name, color)
        `,
        )
        .eq('id', id)
        .maybeSingle();

      if (communityError) throw communityError;
      if (!communityData) {
        setCommunity(null);
        return;
      }
      setCommunity(communityData as unknown as CommunityData);

      let memberFound = communityData.admin_user_id === user?.id;
      let resolvedRole: string | null = memberFound ? 'admin' : null;

      if (user) {
        const { data: membershipData } = await supabase
          .from('community_members')
          .select('role')
          .eq('community_id', id)
          .eq('user_id', user.id)
          .maybeSingle();

        if (membershipData) {
          memberFound = true;
          resolvedRole = membershipData.role;
        }
      }

      setIsMember(memberFound);
      setUserRole(resolvedRole);

      if (user && memberFound) {
        await Promise.all([fetchPosts(), fetchMembers()]);
      }
    } catch {
      console.error('Error fetching community');
      setFetchError('Failed to load community. Please check your connection and try again.');
      toast({
        title: 'Error',
        description: 'Failed to load community. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const fetchPosts = async () => {
    if (!id || !user) return;
    setPostsError(null);
    try {
      const { data: postsData, error } = await supabase
        .from('community_posts')
        .select(
          `
          *,
          profiles:public_profiles (display_name, avatar_url)
        `,
        )
        .eq('community_id', id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      const normalized: CommunityPost[] = (postsData ?? []).map((p) => ({
        id: p.id,
        title: p.title,
        content: p.content,
        post_type: p.post_type,
        likes_count: p.likes_count,
        comments_count: p.comments_count,
        created_at: p.created_at,
        user_id: p.user_id,
        media: Array.isArray(p.media) ? (p.media as unknown as PostMediaItem[]) : null,
        profiles: (p.profiles as CommunityPost['profiles']) ?? null,
      }));
      setPosts(normalized);
    } catch {
      console.error('Error fetching posts');
      setPostsError('Could not load community posts. Please try again.');
    }
  };

  const fetchMembers = async () => {
    if (!id) return;
    try {
      const { data: membersData, error } = await supabase
        .from('community_members')
        .select(
          `
          id,
          user_id,
          role,
          joined_at,
          profiles:public_profiles (display_name, avatar_url)
        `,
        )
        .eq('community_id', id)
        .order('joined_at', { ascending: true });

      if (error) throw error;
      setMembers((membersData ?? []) as unknown as Member[]);
    } catch {
      console.error('Error fetching members');
    }
  };

  const fetchCommentsForPost = async (postId: string) => {
    setLoadingComments((prev) => ({ ...prev, [postId]: true }));
    try {
      const { data, error } = await supabase
        .from('post_comments')
        .select(
          `
          id,
          post_id,
          community_id,
          user_id,
          content,
          created_at,
          profiles:public_profiles (display_name, avatar_url)
        `,
        )
        .eq('post_id', postId)
        .order('created_at', { ascending: true });

      if (error) throw error;
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: (data ?? []) as unknown as PostComment[],
      }));
    } catch {
      toast({
        title: 'Could not load comments',
        description: 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setLoadingComments((prev) => ({ ...prev, [postId]: false }));
    }
  };

  const toggleComments = (postId: string) => {
    const nextOpen = !expandedPostIds[postId];
    setExpandedPostIds((prev) => ({ ...prev, [postId]: nextOpen }));
    if (nextOpen && !commentsByPost[postId]) {
      void fetchCommentsForPost(postId);
    }
  };

  const handleMediaSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    if (!files.length || !user || !id) return;
    if (pendingMedia.length + files.length > MAX_MEDIA) {
      toast({
        title: 'Too many files',
        description: `Attach at most ${MAX_MEDIA} media items per post.`,
        variant: 'destructive',
      });
      return;
    }

    setUploadingMedia(true);
    const uploaded: PostMediaItem[] = [];
    try {
      for (const file of files) {
        if (file.size > MAX_MEDIA_BYTES) {
          toast({
            title: 'File too large',
            description: `${file.name} exceeds 25MB.`,
            variant: 'destructive',
          });
          continue;
        }
        const isImage = file.type.startsWith('image/');
        const isVideo = file.type.startsWith('video/');
        if (!isImage && !isVideo) {
          toast({
            title: 'Unsupported file',
            description: `${file.name} is not an image or video.`,
            variant: 'destructive',
          });
          continue;
        }
        const token = await getToken().catch(() => null);
        const mediaCheck = await verifyContentBeforeSend({
          file,
          authToken: token,
        });
        if (!mediaCheck.safe) {
          toast({
            title: 'Attachment blocked — unwanted content detected',
            description:
              mediaCheck.reason ||
              `${file.name} was flagged for unsafe content and cannot be attached.`,
            variant: 'destructive',
          });
          continue;
        }
        const ext = file.name.split('.').pop() || (isImage ? 'jpg' : 'mp4');
        const path = `${id}/${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('post-media')
          .upload(path, file, { contentType: file.type, upsert: false });
        if (upErr) {
          toast({
            title: 'Upload failed',
            description: upErr.message || file.name,
            variant: 'destructive',
          });
          continue;
        }
        const { data: signed, error: signErr } = await supabase.storage
          .from('post-media')
          .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
        if (signErr || !signed?.signedUrl) {
          continue;
        }
        uploaded.push({
          path,
          url: signed.signedUrl,
          type: isImage ? 'image' : 'video',
          mime: file.type,
        });
      }
      if (uploaded.length) {
        setPendingMedia((prev) => [...prev, ...uploaded]);
      }
    } finally {
      setUploadingMedia(false);
      if (mediaInputRef.current) mediaInputRef.current.value = '';
    }
  };

  const removePendingMedia = async (idx: number) => {
    const item = pendingMedia[idx];
    setPendingMedia((prev) => prev.filter((_, i) => i !== idx));
    if (item?.path) {
      await supabase.storage.from('post-media').remove([item.path]);
    }
  };

  const executeCreatePost = async () => {
    if ((!newPost.trim() && pendingMedia.length === 0) || !user || !id) return;

    setPostLoading(true);
    try {
      const hasMedia = pendingMedia.length > 0;
      const { error } = await supabase.from('community_posts').insert({
        community_id: id,
        user_id: user.id,
        content: newPost,
        post_type: hasMedia
          ? pendingMedia.every((m) => m.type === 'image')
            ? 'image'
            : 'media'
          : 'text',
        media: hasMedia ? (pendingMedia as unknown as Json) : [],
      });

      if (error) throw error;

      setNewPost('');
      setPendingMedia([]);
      await fetchPosts();
      toast({
        title: 'Post Created',
        description: 'Your post has been shared with the community.',
      });
    } catch (err) {
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to create post. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setPostLoading(false);
    }
  };

  const handleCreatePost = async () => {
    if ((!newPost.trim() && pendingMedia.length === 0) || !user || !id) return;

    if (newPost.trim()) {
      const validation = postSchema.safeParse({ content: newPost });
      if (!validation.success) {
        toast({
          title: 'Validation Error',
          description: validation.error.issues[0].message,
          variant: 'destructive',
        });
        return;
      }

      const token = await getToken().catch(() => null);
      const safety = await verifyContentBeforeSend({
        text: newPost,
        authToken: token,
      });
      if (!safety.safe) {
        toast({
          title: 'Posting disabled — unwanted content detected',
          description:
            safety.reason || 'Please revise or delete the flagged text before posting.',
          variant: 'destructive',
        });
        return;
      }
    }

    await requirePolicyAcceptance('publish a post', async () => {
      await executeCreatePost();
    });
  };

  const executeCreateComment = async (postId: string) => {
    if (!user || !id) return;
    const text = (commentDrafts[postId] ?? '').trim();
    if (!text) return;

    setSubmittingCommentFor(postId);
    try {
      const { error } = await supabase.from('post_comments').insert({
        post_id: postId,
        community_id: id,
        user_id: user.id,
        content: text,
      });
      if (error) throw error;

      setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
      await Promise.all([fetchCommentsForPost(postId), fetchPosts()]);
      toast({ title: 'Comment posted' });
    } catch (err) {
      toast({
        title: 'Could not post comment',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setSubmittingCommentFor(null);
    }
  };

  const handleCreateComment = async (postId: string) => {
    const text = (commentDrafts[postId] ?? '').trim();
    if (!text) return;
    if (text.length > 2000) {
      toast({
        title: 'Comment too long',
        description: 'Comments must be 2000 characters or fewer.',
        variant: 'destructive',
      });
      return;
    }

    const token = await getToken().catch(() => null);
    const safety = await verifyContentBeforeSend({
      text,
      authToken: token,
    });
    if (!safety.safe) {
      toast({
        title: 'Sending disabled — unwanted content detected',
        description:
          safety.reason || 'Please revise or delete the flagged text before commenting.',
        variant: 'destructive',
      });
      return;
    }

    await requirePolicyAcceptance('post a comment', async () => {
      await executeCreateComment(postId);
    });
  };

  const confirmDeletePost = async () => {
    if (!deletePostId) return;
    const { error } = await supabase.from('community_posts').delete().eq('id', deletePostId);
    if (error) {
      toast({ title: 'Error', description: 'Could not delete post.', variant: 'destructive' });
    } else {
      setPosts((prev) => prev.filter((p) => p.id !== deletePostId));
      toast({ title: 'Post deleted' });
    }
    setDeletePostId(null);
  };

  const confirmSaveEditPost = async () => {
    if (!editingPost) return;
    const trimmed = editPostText.trim();
    if (!trimmed) return;
    const token = await getToken().catch(() => null);
    const safety = await verifyContentBeforeSend({
      text: trimmed,
      authToken: token,
    });
    if (!safety.safe) {
      toast({
        title: 'Saving disabled — unwanted content detected',
        description:
          safety.reason || 'Please revise or delete the flagged text before saving.',
        variant: 'destructive',
      });
      return;
    }
    const { error } = await supabase
      .from('community_posts')
      .update({ content: trimmed })
      .eq('id', editingPost.id);
    if (error) {
      toast({ title: 'Error', description: 'Could not edit post.', variant: 'destructive' });
    } else {
      setPosts((prev) =>
        prev.map((p) => (p.id === editingPost.id ? { ...p, content: trimmed } : p)),
      );
      toast({ title: 'Post updated' });
    }
    setEditingPost(null);
  };

  const confirmDeleteComment = async () => {
    if (!deleteCommentTarget) return;
    const { postId, commentId } = deleteCommentTarget;
    const { error } = await supabase.from('post_comments').delete().eq('id', commentId);
    if (error) {
      toast({ title: 'Error', description: 'Could not delete comment.', variant: 'destructive' });
    } else {
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: (prev[postId] ?? []).filter((c) => c.id !== commentId),
      }));
      await fetchPosts();
      toast({ title: 'Comment deleted' });
    }
    setDeleteCommentTarget(null);
  };

  const confirmBlockUser = async () => {
    if (!blockConfirmTarget) return;
    await blockUser(blockConfirmTarget.userId, blockConfirmTarget.name);
    setPosts((prev) => prev.filter((p) => p.user_id !== blockConfirmTarget.userId));
    setMembers((prev) => prev.filter((m) => m.user_id !== blockConfirmTarget.userId));
    setCommentsByPost((prev) => {
      const next: Record<string, PostComment[]> = {};
      for (const [pid, list] of Object.entries(prev)) {
        next[pid] = list.filter((c) => c.user_id !== blockConfirmTarget.userId);
      }
      return next;
    });
    setBlockConfirmTarget(null);
  };

  const joinCommunity = async () => {
    if (!id) return;
    if (!user) {
      navigate('/sign-in');
      return;
    }
    if (isSuspended) {
      toast({
        title: 'Account suspended',
        description: `Suspended accounts cannot join communities. Contact ${SAFETY_CONTACT_EMAIL} to appeal.`,
        variant: 'destructive',
      });
      return;
    }

    try {
      const { data, error } = await supabase.rpc('join_community', {
        p_community_id: id,
      });

      if (error) throw error;

      const result = data as {
        success?: boolean;
        error?: string;
        cost_paid?: number;
      } | null;

      if (!result?.success) {
        const msg = result?.error || 'Failed to join community.';
        if (msg === 'Already a member') {
          await fetchCommunityData();
          return;
        }
        toast({
          title: msg === 'Insufficient coins' ? 'Insufficient Coins' : 'Unable to join',
          description: msg,
          variant: 'destructive',
        });
        return;
      }

      setIsMember(true);
      setUserRole('member');
      await fetchCommunityData();
      toast({
        title: 'Welcome!',
        description:
          result.cost_paid && result.cost_paid > 0
            ? `You've successfully joined the community (${result.cost_paid} coins deducted).`
            : "You've successfully joined the community.",
      });
    } catch {
      toast({
        title: 'Error',
        description: 'Failed to join community. Please try again.',
        variant: 'destructive',
      });
    }
  };

  const handleStartCommunityCall = async (mode: 'video' | 'audio') => {
    if (!community || !user || !isMember || isSuspended) return;
    await requirePolicyAcceptance(
      mode === 'audio' ? 'start a community voice call' : 'start a community video call',
      async () => {
        setStartingCallMode(mode);
        try {
          const code = generateMeetRoomCode(community.id);
          const roomTitle = `${community.name} ${mode === 'audio' ? 'Voice Call' : 'Video Meet'}`.slice(
            0,
            140,
          );
          let { error } = await supabase.rpc('create_community_meet_room', {
            p_room_id: code,
            p_community_id: community.id,
            p_title: roomTitle,
            p_call_type: mode,
          });
          if (error && (error.code === 'PGRST202' || error.code === '42883')) {
            const direct = await supabase.from('meet_rooms').upsert({
              id: code,
              community_id: community.id,
              title: roomTitle,
              call_type: mode,
              created_by: user.id,
            } as never);
            error = direct.error;
          }
          if (
            error &&
            !error.message?.toLowerCase().includes('function') &&
            !error.message?.toLowerCase().includes('does not exist')
          ) {
            throw error;
          }
          navigate(`/meet/${code}?mode=${mode}`);
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : typeof (err as { message?: unknown })?.message === 'string'
                ? String((err as { message: string }).message)
                : 'Please try again.';
          toast({
            title: 'Could not start community call',
            description: msg,
            variant: 'destructive',
          });
        } finally {
          setStartingCallMode(null);
        }
      },
    );
  };

  const visiblePosts = posts.filter((p) => !isBlocked(p.user_id));
  const visibleMembers = members.filter((m) => !isBlocked(m.user_id));

  if (loading) {
    return (
      <div className="min-h-screen relative">
        <Background3D />
        <Header />
        <div className="container mx-auto px-4 py-8">
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary" />
          </div>
        </div>
      </div>
    );
  }

  if (fetchError) {
    return (
      <div className="min-h-screen relative">
        <Background3D />
        <Header />
        <div className="container mx-auto px-4 py-12">
          <Card className="max-w-md mx-auto p-6 text-center space-y-4 border-destructive/40 bg-card/60">
            <h1 className="text-xl font-bold">Could not load community</h1>
            <p className="text-sm text-muted-foreground">{fetchError}</p>
            <div className="flex flex-wrap gap-2 justify-center">
              <Button onClick={() => void fetchCommunityData()}>Retry</Button>
              <Button variant="outline" onClick={() => navigate('/explore')}>
                Explore Communities
              </Button>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  if (!community) {
    return (
      <div className="min-h-screen relative">
        <Background3D />
        <Header />
        <div className="container mx-auto px-4 py-8">
          <div className="text-center space-y-4">
            <h1 className="text-2xl font-bold">Community Not Found</h1>
            <p className="text-sm text-muted-foreground">
              This community may have been deleted, hidden by moderation, or is unavailable due to
              a user block.
            </p>
            <Button onClick={() => navigate('/explore')}>Explore Communities</Button>
          </div>
        </div>
      </div>
    );
  }

  const categoryColor = community.interest_categories?.color || '#3B82F6';
  const categoryName = community.interest_categories?.name || 'General';

  return (
    <div className="min-h-screen relative">
      <Background3D />
      <Header />

      <main className="container mx-auto px-4 py-8">
        <div className="mb-6">
          <Button variant="ghost" onClick={() => navigate(-1)} className="mb-4">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>

          {isSuspended && (
            <div className="mb-6 rounded-lg border border-destructive/40 bg-destructive/10 p-4 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
              <div className="text-sm space-y-1">
                <p className="font-semibold text-destructive">Account Suspended</p>
                <p className="text-muted-foreground">
                  {suspensionReason
                    ? `Reason: ${suspensionReason}. `
                    : 'Your account is currently suspended. '}
                  You cannot create posts, comment, upload files, or join communities while
                  suspended. Email {SAFETY_CONTACT_EMAIL} to appeal.
                </p>
              </div>
            </div>
          )}

          {/* Community Header */}
          <div className="bg-gradient-to-r from-primary/10 to-secondary/10 rounded-lg p-4 sm:p-6 mb-6 backdrop-blur-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 mb-2 flex-wrap">
                  <h1 className="text-2xl sm:text-3xl font-bold break-words">{community.name}</h1>
                  <Badge
                    variant="secondary"
                    style={{
                      backgroundColor: `${categoryColor}20`,
                      color: categoryColor,
                    }}
                  >
                    <Hash className="h-3 w-3 mr-1" />
                    {categoryName}
                  </Badge>
                </div>
                <p className="text-muted-foreground mb-4 break-words">{community.description}</p>

                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Users className="h-4 w-4" />
                    {community.member_count} members
                  </span>
                  <span className="flex items-center gap-1">
                    <Calendar className="h-4 w-4" />
                    Created {new Date(community.created_at).toLocaleDateString()}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {user && !isAdminUser && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setReportTarget({
                        targetType: 'community',
                        targetId: community.id,
                        targetUserId: community.admin_user_id,
                        communityId: community.id,
                        label: community.name,
                      })
                    }
                    className="gap-1.5"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    Report Community
                  </Button>
                )}

                {!isMember ? (
                  !user ? (
                    <Button asChild>
                      <Link to="/sign-in">
                        <UserPlus className="h-4 w-4 mr-2" />
                        Sign in to Join
                      </Link>
                    </Button>
                  ) : community.join_cost_coins > 0 && !isSuspended ? (
                    <JoinCommunityDialog
                      community={{
                        id: community.id,
                        name: community.name,
                        join_cost_coins: community.join_cost_coins,
                      }}
                      onJoined={() => void fetchCommunityData()}
                    >
                      <Button>
                        <UserPlus className="h-4 w-4 mr-2" />
                        Join ({community.join_cost_coins} coins)
                      </Button>
                    </JoinCommunityDialog>
                  ) : (
                    <Button onClick={joinCommunity} disabled={isSuspended}>
                      <UserPlus className="h-4 w-4 mr-2" />
                      Join Community
                    </Button>
                  )
                ) : (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isSuspended || startingCallMode !== null}
                      onClick={() => void handleStartCommunityCall('video')}
                      className="gap-1.5"
                    >
                      {startingCallMode === 'video' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Video className="h-3.5 w-3.5 text-emerald-500" />
                      )}
                      Video Meet
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isSuspended || startingCallMode !== null}
                      onClick={() => void handleStartCommunityCall('audio')}
                      className="gap-1.5"
                    >
                      {startingCallMode === 'audio' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Phone className="h-3.5 w-3.5 text-emerald-500" />
                      )}
                      Voice Call
                    </Button>
                    {canAdmin && (
                      <Badge className="bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-400 dark:border-yellow-800">
                        <Crown className="h-3 w-3 mr-1" />
                        Admin
                      </Badge>
                    )}
                    {!canAdmin && canModerate && (
                      <Badge variant="secondary">
                        <Shield className="h-3 w-3 mr-1" />
                        Moderator
                      </Badge>
                    )}
                    {!canModerate && canContribute && (
                      <Badge variant="outline">Contributor</Badge>
                    )}
                    {canAdmin && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSettingsOpen(true)}
                        aria-label="Community settings"
                      >
                        <Settings className="h-4 w-4" />
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          {!isMember ? (
            <Card className="backdrop-blur-sm bg-card/50">
              <CardHeader>
                <CardTitle>Join to Participate</CardTitle>
                <CardDescription>
                  You need to be a member of this community to view posts and participate in
                  discussions.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!user ? (
                  <Button asChild className="w-full">
                    <Link to="/sign-in">
                      <UserPlus className="h-4 w-4 mr-2" />
                      Sign in to Join {community.name}
                    </Link>
                  </Button>
                ) : community.join_cost_coins > 0 && !isSuspended ? (
                  <JoinCommunityDialog
                    community={{
                      id: community.id,
                      name: community.name,
                      join_cost_coins: community.join_cost_coins,
                    }}
                    onJoined={() => void fetchCommunityData()}
                  >
                    <Button className="w-full">
                      <UserPlus className="h-4 w-4 mr-2" />
                      Join {community.name} ({community.join_cost_coins} coins)
                    </Button>
                  </JoinCommunityDialog>
                ) : (
                  <Button onClick={joinCommunity} disabled={isSuspended} className="w-full">
                    <UserPlus className="h-4 w-4 mr-2" />
                    Join {community.name}
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Main Content */}
              <div className="lg:col-span-2 space-y-6">
                {canContribute ? (
                  <Card className="backdrop-blur-sm bg-card/50">
                    <CardHeader>
                      <CardTitle>Share with Community</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-4">
                        <Textarea
                          placeholder="What would you like to share with the community? (Max 2000 characters)"
                          value={newPost}
                          onChange={(e) => setNewPost(e.target.value)}
                          rows={3}
                          maxLength={2000}
                          disabled={isSuspended}
                        />

                        <SafetyWarningBanner
                          blocked={postSafety.blocked}
                          checking={postSafety.checking}
                          reason={postSafety.reason}
                          compact
                        />

                        {pendingMedia.length > 0 && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {pendingMedia.map((m, idx) => (
                              <div
                                key={m.path}
                                className="relative aspect-square rounded-lg overflow-hidden border border-border bg-muted"
                              >
                                {m.type === 'image' ? (
                                  <img
                                    src={m.url}
                                    alt="Attached media preview"
                                    className="size-full object-cover"
                                  />
                                ) : (
                                  <video
                                    src={m.url}
                                    className="size-full object-cover"
                                    muted
                                    playsInline
                                  />
                                )}
                                <button
                                  type="button"
                                  onClick={() => removePendingMedia(idx)}
                                  aria-label="Remove attachment"
                                  className="absolute top-1 right-1 rounded-full bg-black/70 text-white w-6 h-6 flex items-center justify-center text-xs hover:bg-black"
                                >
                                  ×
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        <input
                          ref={mediaInputRef}
                          type="file"
                          accept="image/*,video/*"
                          multiple
                          className="hidden"
                          onChange={handleMediaSelected}
                        />

                        <div className="flex flex-wrap justify-between items-center gap-2">
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                void requirePolicyAcceptance('upload media', () => {
                                  mediaInputRef.current?.click();
                                })
                              }
                              disabled={
                                isSuspended ||
                                uploadingMedia ||
                                pendingMedia.length >= MAX_MEDIA
                              }
                              aria-label="Attach photos or videos"
                            >
                              <ImageIcon className="h-4 w-4 mr-2" aria-hidden="true" />
                              {uploadingMedia
                                ? 'Uploading…'
                                : `Attach media${pendingMedia.length ? ` (${pendingMedia.length}/${MAX_MEDIA})` : ''}`}
                            </Button>
                            <span className="text-xs text-muted-foreground">
                              {newPost.length}/2000
                            </span>
                          </div>
                          <Button
                            onClick={handleCreatePost}
                            disabled={
                              isSuspended ||
                              (!newPost.trim() && pendingMedia.length === 0) ||
                              postLoading ||
                              uploadingMedia ||
                              postSafety.blocked ||
                              postSafety.checking
                            }
                          >
                            <Send className="h-4 w-4 mr-2" />
                            {postLoading ? 'Posting...' : 'Post'}
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ) : canDiscuss ? (
                  <Card className="backdrop-blur-sm bg-card/50">
                    <CardContent className="py-6 text-center text-sm text-muted-foreground">
                      Members can view posts and comment on discussions. Reach Contributor to create
                      new posts.
                    </CardContent>
                  </Card>
                ) : null}

                {/* Posts Feed */}
                <div className="space-y-4">
                  {postsError ? (
                    <Card className="backdrop-blur-sm bg-card/50 border-destructive/40">
                      <CardContent className="py-6 text-center space-y-3">
                        <p className="text-sm text-destructive">{postsError}</p>
                        <Button variant="outline" size="sm" onClick={() => void fetchPosts()}>
                          Retry Loading Posts
                        </Button>
                      </CardContent>
                    </Card>
                  ) : visiblePosts.length === 0 ? (
                    <Card className="backdrop-blur-sm bg-card/50">
                      <CardContent className="py-8 text-center text-muted-foreground">
                        No posts yet. Be the first to share something!
                      </CardContent>
                    </Card>
                  ) : (
                    visiblePosts.map((post) => {
                      const authorName = post.profiles?.display_name || 'Member';
                      const commentsExpanded = Boolean(expandedPostIds[post.id]);
                      const rawComments = commentsByPost[post.id] ?? [];
                      const visibleComments = rawComments.filter((c) => !isBlocked(c.user_id));

                      return (
                        <Card
                          key={post.id}
                          className="backdrop-blur-sm bg-card/50 transition-all duration-300 min-w-0"
                        >
                          <CardHeader>
                            <div className="flex items-start gap-3">
                              <Avatar className="shrink-0">
                                <AvatarImage src={post.profiles?.avatar_url || ''} />
                                <AvatarFallback>{authorName[0] || 'U'}</AvatarFallback>
                              </Avatar>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold break-words">{authorName}</span>
                                  <span className="text-xs text-muted-foreground">
                                    {new Date(post.created_at).toLocaleDateString()}
                                  </span>
                                </div>
                                {post.title && <h3 className="font-medium mt-1 break-words [overflow-wrap:anywhere]">{post.title}</h3>}
                              </div>
                            </div>
                          </CardHeader>

                          <CardContent>
                            {post.content && (
                              <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] mb-4">{post.content}</p>
                            )}
                            {post.media && post.media.length > 0 && (
                              <div
                                className={`grid gap-2 mb-4 ${
                                  post.media.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                                }`}
                              >
                                {post.media.map((m, i) => (
                                  <div
                                    key={`${post.id}-${i}`}
                                    className="rounded-lg overflow-hidden border border-border bg-muted"
                                  >
                                    {m.type === 'image' ? (
                                      <img
                                        src={m.url}
                                        alt={`Post attachment ${i + 1}`}
                                        loading="lazy"
                                        className="w-full h-auto object-cover"
                                      />
                                    ) : (
                                      <video
                                        src={m.url}
                                        controls
                                        playsInline
                                        className="w-full h-auto"
                                      />
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Post action bar */}
                            <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                              <PostReactions postId={post.id} text={post.content} disabled={!canDiscuss} />
                              <button
                                type="button"
                                disabled={!canDiscuss}
                                onClick={() => toggleComments(post.id)}
                                className="flex items-center gap-1 hover:text-primary transition-colors disabled:opacity-50"
                              >
                                <MessageSquare className="h-4 w-4" />
                                {post.comments_count} Comments
                              </button>

                              <div className="ml-auto flex flex-wrap items-center gap-3">
                                {post.user_id === user?.id && canContribute && !isSuspended && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingPost(post);
                                      setEditPostText(post.content);
                                    }}
                                    className="inline-flex items-center gap-1 text-xs hover:text-primary"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                    Edit
                                  </button>
                                )}

                                {(post.user_id === user?.id || canModerate) && !isSuspended && (
                                  <button
                                    type="button"
                                    onClick={() => setDeletePostId(post.id)}
                                    className="inline-flex items-center gap-1 text-xs hover:text-destructive"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Delete
                                  </button>
                                )}

                                {user && viewerIsAdmin && post.user_id !== user.id && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setReportTarget({
                                          targetType: 'post',
                                          targetId: post.id,
                                          targetUserId: post.user_id,
                                          communityId: id,
                                          label: `${authorName}'s post`,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 text-xs hover:text-destructive"
                                    >
                                      <Flag className="h-3.5 w-3.5" />
                                      Report
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setBlockConfirmTarget({
                                          userId: post.user_id,
                                          name: authorName,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 text-xs hover:text-destructive"
                                    >
                                      <Ban className="h-3.5 w-3.5" />
                                      Block
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>

                            {/* Comments thread */}
                            {commentsExpanded && (
                              <div className="mt-4 pt-4 border-t border-border/60 space-y-3">
                                {loadingComments[post.id] ? (
                                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    Loading comments...
                                  </div>
                                ) : visibleComments.length === 0 ? (
                                  <p className="text-xs text-muted-foreground">
                                    No comments yet. Start the discussion!
                                  </p>
                                ) : (
                                  <div className="space-y-2.5">
                                    {visibleComments.map((comment) => {
                                      const cAuthor = comment.profiles?.display_name || 'Member';
                                      return (
                                        <div
                                          key={comment.id}
                                          className="rounded-md bg-muted/40 p-3 text-sm space-y-1.5"
                                        >
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                              <Avatar className="h-5 w-5 shrink-0">
                                                <AvatarImage
                                                  src={comment.profiles?.avatar_url || ''}
                                                />
                                                <AvatarFallback className="text-[10px]">
                                                  {cAuthor[0] || 'U'}
                                                </AvatarFallback>
                                              </Avatar>
                                              <span className="font-medium text-xs break-words">{cAuthor}</span>
                                              <span className="text-[11px] text-muted-foreground">
                                                {new Date(comment.created_at).toLocaleDateString()}
                                              </span>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                                              {(comment.user_id === user?.id || canModerate) &&
                                                !isSuspended && (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setDeleteCommentTarget({
                                                        postId: post.id,
                                                        commentId: comment.id,
                                                      })
                                                    }
                                                    className="hover:text-destructive"
                                                  >
                                                    Delete
                                                  </button>
                                                )}
                                              {user && viewerIsAdmin && comment.user_id !== user.id && (
                                                <>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setReportTarget({
                                                        targetType: 'comment',
                                                        targetId: comment.id,
                                                        targetUserId: comment.user_id,
                                                        communityId: id,
                                                        label: `${cAuthor}'s comment`,
                                                      })
                                                    }
                                                    className="hover:text-destructive inline-flex items-center gap-0.5"
                                                  >
                                                    <Flag className="h-3 w-3" />
                                                    Report
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setBlockConfirmTarget({
                                                        userId: comment.user_id,
                                                        name: cAuthor,
                                                      })
                                                    }
                                                    className="hover:text-destructive inline-flex items-center gap-0.5"
                                                  >
                                                    <Ban className="h-3 w-3" />
                                                    Block
                                                  </button>
                                                </>
                                              )}
                                            </div>
                                          </div>
                                          <p className="text-sm whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                                            {comment.content}
                                          </p>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                {canDiscuss && (() => {
                                  const commentDraft = commentDrafts[post.id] ?? '';
                                  const commentSafety = checkTextSafety(commentDraft);
                                  return (
                                    <div className="space-y-2 pt-1">
                                      {!commentSafety.safe && (
                                        <SafetyWarningBanner
                                          blocked
                                          reason={commentSafety.reason}
                                          compact
                                        />
                                      )}
                                      <div className="flex gap-2">
                                        <Input
                                          value={commentDraft}
                                          onChange={(e) =>
                                            setCommentDrafts((prev) => ({
                                              ...prev,
                                              [post.id]: e.target.value,
                                            }))
                                          }
                                          placeholder="Write a comment..."
                                          maxLength={2000}
                                          disabled={isSuspended || submittingCommentFor === post.id}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter' && !e.shiftKey) {
                                              e.preventDefault();
                                              if (commentSafety.safe) {
                                                void handleCreateComment(post.id);
                                              }
                                            }
                                          }}
                                        />
                                        <Button
                                          type="button"
                                          size="sm"
                                          onClick={() => void handleCreateComment(post.id)}
                                          disabled={
                                            isSuspended ||
                                            !commentDraft.trim() ||
                                            !commentSafety.safe ||
                                            submittingCommentFor === post.id
                                          }
                                        >
                                          {submittingCommentFor === post.id ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                          ) : (
                                            <Send className="h-4 w-4" />
                                          )}
                                        </Button>
                                      </div>
                                    </div>
                                  );
                                })()}
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Sidebar */}
              <div className="space-y-6">
                <Card className="backdrop-blur-sm bg-card/50">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Users className="h-5 w-5" />
                      Community Roles
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {(
                      [
                        {
                          roleKey: 'admin',
                          label: 'Admins',
                          icon: <Crown className="w-4 h-4 text-yellow-600" />,
                        },
                        {
                          roleKey: 'moderator',
                          label: 'Moderators',
                          icon: <Shield className="w-4 h-4 text-blue-600" />,
                        },
                        {
                          roleKey: 'contributor',
                          label: 'Contributors',
                          icon: <Users className="w-4 h-4 text-green-600" />,
                        },
                        {
                          roleKey: 'member',
                          label: 'Followers',
                          icon: <Users className="w-4 h-4 text-muted-foreground" />,
                        },
                      ] as const
                    )
                      .map(({ roleKey, label, icon }) => {
                      const list = visibleMembers.filter((m) =>
                        roleKey === 'member'
                          ? m.role === 'member' || m.role === 'follower'
                          : m.role === roleKey,
                      );
                      if (list.length === 0 && roleKey === 'contributor') return null;

                      return (
                        <div key={roleKey}>
                          <h4 className="text-sm font-semibold mb-2 flex items-center gap-1">
                            {icon}
                            {label} ({list.length})
                          </h4>
                          <div className="space-y-2">
                            {list.length === 0 && <p className="text-xs text-muted-foreground">None yet</p>}
                            {list.map((member) => {
                              const mName = member.profiles?.display_name || 'Member';
                              const isSelf = member.user_id === user?.id;
                              return (
                                <div
                                  key={member.id}
                                  className="flex items-center justify-between gap-2"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <Avatar className="h-6 w-6 shrink-0">
                                      <AvatarImage src={member.profiles?.avatar_url || ''} />
                                      <AvatarFallback className="text-xs">
                                        {mName[0] || 'U'}
                                      </AvatarFallback>
                                    </Avatar>
                                    <Link to={`/user/${member.user_id}`} className="text-xs truncate hover:underline">{mName}</Link>
                                  </div>
                                  {user && viewerIsAdmin && !isSelf && (
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        title={`Report ${mName}`}
                                        aria-label={`Report ${mName}`}
                                        onClick={() =>
                                          setReportTarget({
                                            targetType: 'user',
                                            targetId: member.user_id,
                                            targetUserId: member.user_id,
                                            communityId: id,
                                            label: mName,
                                          })
                                        }
                                        className="p-1 rounded text-muted-foreground hover:text-destructive"
                                      >
                                        <Flag className="h-3 w-3" />
                                      </button>
                                      <button
                                        type="button"
                                        title={`Block ${mName}`}
                                        aria-label={`Block ${mName}`}
                                        onClick={() =>
                                          setBlockConfirmTarget({
                                            userId: member.user_id,
                                            name: mName,
                                          })
                                        }
                                        className="p-1 rounded text-muted-foreground hover:text-destructive"
                                      >
                                        <Ban className="h-3 w-3" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                            {list.length > 6 && (
                              <p className="text-xs text-muted-foreground">
                                +{list.length - 6} more
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Community Settings Dialog */}
      {community && canAdmin && (
        <CommunitySettingsDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          community={{
            id: community.id,
            name: community.name,
            description: community.description || '',
            join_cost_coins: community.join_cost_coins || 25,
            theme_color: community.theme_color || '#3B82F6',
            guidelines: community.guidelines || '',
            contributor_settings: community.contributor_settings,
            moderator_settings: community.moderator_settings,
          }}
          onSuccess={() => void fetchCommunityData()}
        />
      )}

      {/* Policy Acceptance Gate */}
      <PolicyAcceptanceDialog
        open={gateOpen}
        onOpenChange={setGateOpen}
        actionLabel={pendingActionLabel}
        isSubmitting={isAccepting}
        onAccept={acceptPolicies}
      />

      {/* Report Dialog (Admin-only) */}
      {viewerIsAdmin && (
        <ReportDialog
          target={reportTarget}
          onOpenChange={(open) => {
            if (!open) setReportTarget(null);
          }}
          onReported={(t, alsoBlocked) => {
            if (alsoBlocked && t.targetUserId) {
              setPosts((prev) => prev.filter((p) => p.user_id !== t.targetUserId));
              setMembers((prev) => prev.filter((m) => m.user_id !== t.targetUserId));
            }
          }}
        />
      )}

      {/* Edit Post Dialog */}
      <Dialog
        open={Boolean(editingPost)}
        onOpenChange={(open) => {
          if (!open) setEditingPost(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Post</DialogTitle>
            <DialogDescription>Update your post content.</DialogDescription>
          </DialogHeader>
          <Textarea
            value={editPostText}
            onChange={(e) => setEditPostText(e.target.value)}
            rows={4}
            maxLength={2000}
          />
          <SafetyWarningBanner
            blocked={editPostSafety.blocked}
            checking={editPostSafety.checking}
            reason={editPostSafety.reason}
            compact
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingPost(null)}>
              Cancel
            </Button>
            <Button
              onClick={confirmSaveEditPost}
              disabled={!editPostText.trim() || editPostSafety.blocked || editPostSafety.checking}
            >
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Post Confirmation */}
      <AlertDialog
        open={Boolean(deletePostId)}
        onOpenChange={(open) => {
          if (!open) setDeletePostId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete post?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the post and its comments.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDeletePost}
              className="bg-destructive hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Comment Confirmation */}
      <AlertDialog
        open={Boolean(deleteCommentTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteCommentTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete comment?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the comment from the thread.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDeleteComment}
              className="bg-destructive hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Block User Confirmation (Admin-only) */}
      {viewerIsAdmin && (
        <AlertDialog
          open={Boolean(blockConfirmTarget)}
          onOpenChange={(open) => {
            if (!open) setBlockConfirmTarget(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Block {blockConfirmTarget?.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                Blocking hides all posts, comments, profiles, and communities between you and{' '}
                {blockConfirmTarget?.name} in both directions. You can unblock them later in
                Settings.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={confirmBlockUser}
                className="bg-destructive hover:bg-destructive/90"
              >
                Block User
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}

      <Footer />
      <AIchatbot />
    </div>
  );
};

export default Community;