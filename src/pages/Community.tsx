import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Header from '@/components/Header';
import Background3D from '@/components/Background3D';
import Footer from '@/components/Footer';
import AIchatbot from '@/components/AIchatbot';
import CommunitySettingsDialog from '@/components/CommunitySettingsDialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useToast } from '@/components/ui/use-toast';
import { useUser } from '@clerk/clerk-react';
import { supabase } from '@/integrations/supabase/client';
import { postSchema } from '@/lib/validations';
import { 
  Users, 
  Crown, 
  MessageSquare, 
  Heart, 
  Send, 
  ArrowLeft,
  Settings,
  UserPlus,
  Calendar,
  Hash,
  Shield,
  Image as ImageIcon,
  Video
} from 'lucide-react';

interface CommunityData {
  id: string;
  name: string;
  description: string;
  banner_url: string | null;
  member_count: number;
  admin_user_id: string;
  created_at: string;
  theme_color: string;
  join_cost_coins: number;
  guidelines: string | null;
  contributor_settings: any;
  moderator_settings: any;
  interest_categories: {
    name: string;
    color: string;
  };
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
  };
}

interface Member {
  id: string;
  role: string;
  joined_at: string;
  profiles: {
    display_name: string | null;
    avatar_url: string | null;
  };
}

const Community = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useUser();
  const { toast } = useToast();

  const [community, setCommunity] = useState<CommunityData | null>(null);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [newPost, setNewPost] = useState('');
  const [pendingMedia, setPendingMedia] = useState<PostMediaItem[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const mediaInputRef = React.useRef<HTMLInputElement>(null);

  const MAX_MEDIA = 4;
  const MAX_MEDIA_BYTES = 25 * 1024 * 1024; // 25MB per file
  const SIGNED_URL_TTL_SECONDS = 60 * 60 * 24 * 365; // 1 year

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
        const ext = file.name.split('.').pop() || (isImage ? 'jpg' : 'mp4');
        const path = `${id}/${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('post-media')
          .upload(path, file, { contentType: file.type, upsert: false });
        if (upErr) {
          console.error('Media upload failed');
          toast({ title: 'Upload failed', description: file.name, variant: 'destructive' });
          continue;
        }
        const { data: signed, error: signErr } = await supabase.storage
          .from('post-media')
          .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
        if (signErr || !signed?.signedUrl) {
          console.error('Signing failed');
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
    // Best-effort cleanup from storage; ignore errors.
    if (item?.path) {
      await supabase.storage.from('post-media').remove([item.path]);
    }
  };
  const [loading, setLoading] = useState(true);
  const [postLoading, setPostLoading] = useState(false);
  const [isMember, setIsMember] = useState(false);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Client-side mirror of has_community_role (rank ordering).
  // Server-side has_community_role() is still authoritative — RLS enforces it.
  const roleRank = (role: string | null | undefined): number => {
    switch (role) {
      case 'admin': return 4;
      case 'moderator': return 3;
      case 'contributor': return 2;
      case 'follower':
      case 'member': return 1;
      default: return 0;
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
      fetchCommunityData();
    }
  }, [id, user]);

  const fetchCommunityData = async () => {
    if (!id) return;

    try {
      // Fetch community details
      const { data: communityData, error: communityError } = await supabase
        .from('communities')
        .select(`
          *,
          interest_categories (name, color)
        `)
        .eq('id', id)
        .single();

      if (communityError) throw communityError;
      setCommunity(communityData);

      // Check if user is a member and get their role
      if (user) {
        const { data: membershipData, error: membershipError } = await supabase
          .from('community_members')
          .select('role')
          .eq('community_id', id)
          .eq('user_id', user.id)
          .single();

        if (!membershipError && membershipData) {
          setIsMember(true);
          setUserRole(membershipData.role);
        }
      }

      // Fetch posts if user is a member
      if (user && (isMember || userRole)) {
        fetchPosts();
        fetchMembers();
      }
    } catch {
      console.error('Error fetching community');
      toast({
        title: "Error",
        description: "Failed to load community. Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const fetchPosts = async () => {
    if (!id || !user) return;

    try {
      const { data: postsData, error } = await supabase
        .from('community_posts')
        .select(`
          *,
          profiles (display_name, avatar_url)
        `)
        .eq('community_id', id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      const normalized: CommunityPost[] = (postsData || []).map((p: any) => ({
        ...p,
        media: Array.isArray(p.media) ? (p.media as PostMediaItem[]) : null,
      }));
      setPosts(normalized);
    } catch {
      console.error('Error fetching posts');
    }
  };

  const fetchMembers = async () => {
    if (!id) return;

    try {
      const { data: membersData, error } = await supabase
        .from('community_members')
        .select(`
          *,
          profiles (display_name, avatar_url)
        `)
        .eq('community_id', id)
        .order('joined_at', { ascending: true });

      if (error) throw error;
      setMembers(membersData || []);
    } catch {
      console.error('Error fetching members');
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (!confirm('Delete this post?')) return;
    const { error } = await supabase.from('community_posts').delete().eq('id', postId);
    if (error) {
      toast({ title: 'Error', description: 'Could not delete post.', variant: 'destructive' });
    } else {
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      toast({ title: 'Post deleted' });
    }
  };

  const handleEditPost = async (postId: string) => {
    const post = posts.find((p) => p.id === postId);
    if (!post) return;
    const next = prompt('Edit post content:', post.content);
    if (next == null || next.trim() === '' || next === post.content) return;
    const { error } = await supabase
      .from('community_posts')
      .update({ content: next })
      .eq('id', postId);
    if (error) {
      toast({ title: 'Error', description: 'Could not edit post.', variant: 'destructive' });
    } else {
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, content: next } : p)));
    }
  };

  const handleBlockUser = async (targetUserId: string) => {
    if (!id) return;
    if (!confirm('Block this user from the community?')) return;
    const { error } = await supabase
      .from('community_members')
      .delete()
      .eq('community_id', id)
      .eq('user_id', targetUserId);
    if (error) {
      toast({ title: 'Error', description: 'Could not block user.', variant: 'destructive' });
    } else {
      toast({ title: 'User blocked' });
      fetchMembers();
    }
  };

  const handleCreatePost = async () => {
    if ((!newPost.trim() && pendingMedia.length === 0) || !user || !id) return;

    // Validate text if present
    if (newPost.trim()) {
      const validation = postSchema.safeParse({ content: newPost });
      if (!validation.success) {
        toast({
          title: "Validation Error",
          description: validation.error.issues[0].message,
          variant: "destructive",
        });
        return;
      }
    }

    setPostLoading(true);
    try {
      const hasMedia = pendingMedia.length > 0;
      const { error } = await supabase
        .from('community_posts')
        .insert({
          community_id: id,
          user_id: user.id,
          content: newPost,
          post_type: hasMedia
            ? (pendingMedia.every((m) => m.type === 'image') ? 'image' : 'media')
            : 'text',
          media: hasMedia ? (pendingMedia as unknown as any) : null,
        });

      if (error) throw error;

      setNewPost('');
      setPendingMedia([]);
      fetchPosts();
      toast({
        title: "Post Created",
        description: "Your post has been shared with the community.",
      });
    } catch {
      console.error('Error creating post');
      toast({
        title: "Error",
        description: "Failed to create post. Please try again.",
        variant: "destructive",
      });
    } finally {
      setPostLoading(false);
    }
  };

  const joinCommunity = async () => {
    if (!user || !id) return;

    try {
      // Ensure user profile exists
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', user.id)
        .single();

      if (profileError && profileError.code === 'PGRST116') {
        const { error: createProfileError } = await supabase
          .from('profiles')
          .insert({
            user_id: user.id,
            display_name: user.fullName || user.firstName || 'User',
            email: user.primaryEmailAddress?.emailAddress,
            avatar_url: user.imageUrl,
          });

        if (createProfileError) throw createProfileError;
      }

      const { error } = await supabase
        .from('community_members')
        .insert({
          community_id: id,
          user_id: user.id,
          role: 'member',
        });

      if (error) throw error;

      setIsMember(true);
      setUserRole('member');
      fetchCommunityData();
      toast({
        title: "Welcome!",
        description: "You've successfully joined the community.",
      });
    } catch {
      console.error('Error joining community');
      toast({
        title: "Error",
        description: "Failed to join community. Please try again.",
        variant: "destructive",
      });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen relative">
        <Background3D />
        <Header />
        <div className="container mx-auto px-4 py-8">
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
          </div>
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
          <div className="text-center">
            <h1 className="text-2xl font-bold mb-4">Community Not Found</h1>
            <Button onClick={() => navigate('/')} className="hover:scale-110 transition-transform">Go Home</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative">
      <Background3D />
      <Header />
      
      <main className="container mx-auto px-4 py-8">
        <div className="mb-6">
          <Button
            variant="ghost"
            onClick={() => navigate(-1)}
            className="mb-4 hover:scale-110 transition-transform"
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>

          {/* Community Header */}
          <div className="bg-gradient-to-r from-primary/10 to-secondary/10 rounded-lg p-6 mb-6 backdrop-blur-sm">
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-2">
                  <h1 className="text-3xl font-bold">{community.name}</h1>
                  <Badge 
                    variant="secondary"
                    style={{ backgroundColor: `${community.interest_categories.color}20`, color: community.interest_categories.color }}
                  >
                    <Hash className="h-3 w-3 mr-1" />
                    {community.interest_categories.name}
                  </Badge>
                </div>
                <p className="text-muted-foreground mb-4">{community.description}</p>
                
                <div className="flex items-center gap-6 text-sm text-muted-foreground">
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
              
              {!isMember ? (
                <Button onClick={joinCommunity} className="hover:scale-110 transition-transform">
                  <UserPlus className="h-4 w-4 mr-2" />
                  Join Community
                </Button>
              ) : (
                <div className="flex items-center gap-2">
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
                      className="hover:scale-110 transition-transform"
                      onClick={() => setSettingsOpen(true)}
                    >
                      <Settings className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>

          {!isMember ? (
            <Card className="backdrop-blur-sm bg-card/50">
              <CardHeader>
                <CardTitle>Join to Participate</CardTitle>
                <CardDescription>
                  You need to be a member of this community to view posts and participate in discussions.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button onClick={joinCommunity} className="w-full hover:scale-105 transition-transform">
                  <UserPlus className="h-4 w-4 mr-2" />
                  Join {community.name}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Main Content */}
              <div className="lg:col-span-2 space-y-6">
                {/* Create Post — Contributors and above */}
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
                        />

                        {/* Pending media previews */}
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
                              onClick={() => mediaInputRef.current?.click()}
                              disabled={uploadingMedia || pendingMedia.length >= MAX_MEDIA}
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
                            disabled={(!newPost.trim() && pendingMedia.length === 0) || postLoading || uploadingMedia}
                            className="hover:scale-105 transition-transform"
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
                      Followers can view discussions. Reach Contributor to post.
                    </CardContent>
                  </Card>
                ) : null}

                {/* Posts Feed */}
                <div className="space-y-4">
                  {posts.length === 0 ? (
                    <Card className="backdrop-blur-sm bg-card/50">
                      <CardContent className="py-8 text-center text-muted-foreground">
                        No posts yet. Be the first to share something!
                      </CardContent>
                    </Card>
                  ) : (
                    posts.map((post) => (
                      <Card key={post.id} className="backdrop-blur-sm bg-card/50 hover:shadow-glow transition-all duration-300">
                        <CardHeader>
                          <div className="flex items-start gap-3">
                            <Avatar>
                              <AvatarImage src={post.profiles.avatar_url || ''} />
                              <AvatarFallback>
                                {post.profiles.display_name?.[0] || 'U'}
                              </AvatarFallback>
                            </Avatar>
                            <div className="flex-1">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold">
                                  {post.profiles.display_name || 'Anonymous'}
                                </span>
                                <span className="text-sm text-muted-foreground">
                                  {new Date(post.created_at).toLocaleDateString()}
                                </span>
                              </div>
                              {post.title && (
                                <h3 className="font-medium mt-1">{post.title}</h3>
                              )}
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent>
                          {post.content && (
                            <p className="whitespace-pre-wrap mb-4">{post.content}</p>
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
                          <div className="flex items-center gap-4 text-sm text-muted-foreground">
                            <button
                              disabled={!canDiscuss}
                              className="flex items-center gap-1 hover:text-primary hover:scale-110 transition-all disabled:opacity-50 disabled:hover:scale-100"
                            >
                              <Heart className="h-4 w-4" />
                              {post.likes_count}
                            </button>
                            <button
                              disabled={!canDiscuss}
                              className="flex items-center gap-1 hover:text-primary hover:scale-110 transition-all disabled:opacity-50 disabled:hover:scale-100"
                            >
                              <MessageSquare className="h-4 w-4" />
                              {post.comments_count}
                            </button>
                            {/* Author or contributor+ can edit their own post */}
                            {post.user_id === user?.id && canContribute && (
                              <button
                                onClick={() => handleEditPost(post.id)}
                                className="ml-auto text-xs hover:text-primary"
                              >
                                Edit
                              </button>
                            )}
                            {/* Moderator+ can delete/block any post */}
                            {canModerate && (
                              <>
                                <button
                                  onClick={() => handleDeletePost(post.id)}
                                  className="text-xs hover:text-destructive"
                                >
                                  Delete
                                </button>
                                <button
                                  onClick={() => handleBlockUser(post.user_id)}
                                  className="text-xs hover:text-destructive"
                                >
                                  Block
                                </button>
                              </>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    ))
                  )}
                </div>
              </div>

              {/* Sidebar */}
              <div className="space-y-6">
                {/* Role Categories */}
                <Card className="backdrop-blur-sm bg-card/50">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Users className="h-5 w-5" />
                      Community Roles
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {/* Admins */}
                    {members.filter(m => m.role === 'admin').length > 0 && (
                      <div>
                        <h4 className="text-sm font-semibold mb-2 flex items-center gap-1">
                          <Crown className="w-4 h-4 text-yellow-600" />
                          Admins ({members.filter(m => m.role === 'admin').length})
                        </h4>
                        <div className="space-y-2">
                          {members.filter(m => m.role === 'admin').slice(0, 3).map((member) => (
                            <div key={member.id} className="flex items-center gap-2">
                              <Avatar className="h-6 w-6">
                                <AvatarImage src={member.profiles.avatar_url || ''} />
                                <AvatarFallback className="text-xs">
                                  {member.profiles.display_name?.[0] || 'U'}
                                </AvatarFallback>
                              </Avatar>
                              <p className="text-xs truncate">{member.profiles.display_name || 'Anonymous'}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Moderators */}
                    {members.filter(m => m.role === 'moderator').length > 0 && (
                      <div>
                        <h4 className="text-sm font-semibold mb-2 flex items-center gap-1">
                          <Shield className="w-4 h-4 text-blue-600" />
                          Moderators ({members.filter(m => m.role === 'moderator').length})
                        </h4>
                        <div className="space-y-2">
                          {members.filter(m => m.role === 'moderator').slice(0, 3).map((member) => (
                            <div key={member.id} className="flex items-center gap-2">
                              <Avatar className="h-6 w-6">
                                <AvatarImage src={member.profiles.avatar_url || ''} />
                                <AvatarFallback className="text-xs">
                                  {member.profiles.display_name?.[0] || 'U'}
                                </AvatarFallback>
                              </Avatar>
                              <p className="text-xs truncate">{member.profiles.display_name || 'Anonymous'}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Contributors */}
                    {members.filter(m => m.role === 'contributor').length > 0 && (
                      <div>
                        <h4 className="text-sm font-semibold mb-2 flex items-center gap-1">
                          <Users className="w-4 h-4 text-green-600" />
                          Contributors ({members.filter(m => m.role === 'contributor').length})
                        </h4>
                        <div className="space-y-2">
                          {members.filter(m => m.role === 'contributor').slice(0, 3).map((member) => (
                            <div key={member.id} className="flex items-center gap-2">
                              <Avatar className="h-6 w-6">
                                <AvatarImage src={member.profiles.avatar_url || ''} />
                                <AvatarFallback className="text-xs">
                                  {member.profiles.display_name?.[0] || 'U'}
                                </AvatarFallback>
                              </Avatar>
                              <p className="text-xs truncate">{member.profiles.display_name || 'Anonymous'}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Members/Followers */}
                    <div>
                      <h4 className="text-sm font-semibold mb-2 flex items-center gap-1">
                        <Users className="w-4 h-4 text-gray-600" />
                        Followers ({members.filter(m => m.role === 'member').length})
                      </h4>
                      <div className="space-y-2">
                        {members.filter(m => m.role === 'member').slice(0, 3).map((member) => (
                          <div key={member.id} className="flex items-center gap-2">
                            <Avatar className="h-6 w-6">
                              <AvatarImage src={member.profiles.avatar_url || ''} />
                              <AvatarFallback className="text-xs">
                                {member.profiles.display_name?.[0] || 'U'}
                              </AvatarFallback>
                            </Avatar>
                            <p className="text-xs truncate">{member.profiles.display_name || 'Anonymous'}</p>
                          </div>
                        ))}
                        {members.filter(m => m.role === 'member').length > 3 && (
                          <p className="text-xs text-muted-foreground">
                            +{members.filter(m => m.role === 'member').length - 3} more
                          </p>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}
        </div>
      </main>
      
      {/* Settings Dialog */}
      {community && userRole === 'admin' && (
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
          onSuccess={() => fetchCommunityData()}
        />
      )}
      
      <Footer />
      <AIchatbot />
    </div>
  );
};

export default Community;