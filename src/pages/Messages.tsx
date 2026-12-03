import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useUser } from "@clerk/react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import AIchatbot from "@/components/AIchatbot";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useSocialGraph } from "@/hooks/useSocialGraph";
import { useDirectMessages } from "@/hooks/useDirectMessages";
import { useChatPreferences } from "@/hooks/useChatPreferences";
import { useOfficialGuidelinesGroup } from "@/hooks/useOfficialGuidelinesGroup";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useClerkTokenReady } from "@/integrations/supabase/clerkToken";
import { WhatsAppChatPane } from "@/components/social/WhatsAppChatPane";
import { QuoraQaFeed } from "@/components/social/QuoraQaFeed";
import {
  AlertCircle,
  BookOpenCheck,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  MessageSquare,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  Video,
} from "lucide-react";
import socialMigrationSql from "../../supabase/migrations/20260824000000_quora_whatsapp_social.sql?raw";
import chatFeaturesMigrationSql from "../../supabase/migrations/20260825000000_chat_requests_media_voice_meetings.sql?raw";
import fullQuoraWhatsappSql from "../../supabase/migrations/20260826000000_quora_full_whatsapp_ux.sql?raw";
import docsMeetAdminLockSql from "../../supabase/migrations/20260827000000_docs_meet_admin_chat_lock.sql?raw";
import deleteChatCommunityMeetGroupSql from "../../supabase/migrations/20260828000000_delete_chat_community_meet_guidelines_group.sql?raw";
import { useToast } from "@/components/ui/use-toast";

type ConnectTab = "chats" | "qa" | "people";

const Messages = () => {
  const { isLoaded, isSignedIn } = useUser();
  const viewerIsAdmin = useIsAdmin();
  const { toast } = useToast();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [copiedSql, setCopiedSql] = useState(false);
  const [qaSchemaMissing, setQaSchemaMissing] = useState(false);

  const initialTab = (() => {
    const t = searchParams.get("tab");
    if (t === "qa" || t === "people" || t === "chats") return t;
    if (searchParams.get("q") || location.pathname === "/qa") return "qa";
    return "chats";
  })();

  const [activeTab, setActiveTab] = useState<ConnectTab>(initialTab);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [selectedOfficialChannel, setSelectedOfficialChannel] = useState(
    searchParams.get("channel") === "guidelines",
  );
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(
    searchParams.get("q"),
  );
  const [pendingShareQuestionId, setPendingShareQuestionId] = useState<string | null>(
    searchParams.get("shareQuestion"),
  );
  const [peopleSearch, setPeopleSearch] = useState("");
  const [peopleFilter, setPeopleFilter] = useState<"all" | "following" | "followers">("all");

  const {
    loading: graphLoading,
    error: graphError,
    schemaMissing: graphSchemaMissing,
    togglingUserId,
    followingIds,
    followerIds,
    followingCount,
    followersCount,
    profilesById,
    memberDirectory,
    isFollowing,
    isFollower,
    toggleFollow,
    fetchProfilesByIds,
    searchMembers,
    refresh: refreshGraph,
  } = useSocialGraph();

  const chatPrefs = useChatPreferences();
  const officialGroup = useOfficialGuidelinesGroup();

  const {
    conversations,
    messages,
    totalUnreadCount,
    loadingConversations,
    loadingMessages,
    sending,
    respondingRequestId,
    deletingConversationId,
    error: dmError,
    schemaMissing: dmSchemaMissing,
    onlineUserIds,
    typingFromUserIds,
    setTypingTo,
    openConversationWith,
    respondToChatRequest,
    deleteConversation,
    sendMessage,
    sendImageMessage,
    sendVoiceMessage,
    sendDocumentMessage,
    sendMeetingInvite,
    respondToMeetingInvite,
    toggleReaction,
    toggleStar,
    deleteMessage,
    refreshConversations,
  } = useDirectMessages(activeConversationId, {
    showOnlineStatus: chatPrefs.prefs.show_online_status,
    readReceiptsEnabled: chatPrefs.prefs.read_receipts_enabled,
  });

  const tokenReady = useClerkTokenReady();
  const hasSchemaMissing =
    graphSchemaMissing ||
    dmSchemaMissing ||
    qaSchemaMissing ||
    chatPrefs.schemaMissing ||
    officialGroup.schemaMissing;
  const activeError = graphError || dmError;

  const handleOpenChatWithUser = useCallback(
    async (targetUserId: string) => {
      if (viewerIsAdmin) {
        toast({
          title: "Follow-only admin account",
          description: "Admin accounts are follow-only and cannot start direct chats.",
        });
        return;
      }
      if (dmSchemaMissing) {
        toast({
          title: "Database setup needed",
          description: "Click Copy SQL above, run it in your Supabase SQL Editor, then click Retry.",
        });
        return;
      }
      setActiveTab("chats");
      setSelectedOfficialChannel(false);
      const convo = await openConversationWith(targetUserId);
      if (convo) {
        setActiveConversationId(convo.id);
      }
    },
    [viewerIsAdmin, dmSchemaMissing, openConversationWith, toast],
  );

  // Sync URL query params (?tab=..., ?chat=<userId>, ?channel=guidelines, ?q=<questionId>, ?shareQuestion=<questionId>)
  useEffect(() => {
    const t = searchParams.get("tab");
    if (t === "chats" || t === "qa" || t === "people") {
      setActiveTab(t);
    }
    const channelParam = searchParams.get("channel");
    if (channelParam === "guidelines") {
      setActiveTab("chats");
      setSelectedOfficialChannel(true);
      setActiveConversationId(null);
    }
    const qParam = searchParams.get("q");
    if (qParam) {
      setSelectedQuestionId(qParam);
      if (!t) setActiveTab("qa");
    }
    const shareParam = searchParams.get("shareQuestion");
    if (shareParam) {
      setPendingShareQuestionId(shareParam);
      setActiveTab("chats");
      setSelectedOfficialChannel(false);
    }
  }, [searchParams]);

  const supabaseSqlEditorUrl = useMemo(() => {
    const rawUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    const match = rawUrl?.match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co/i);
    if (match?.[1]) {
      return `https://supabase.com/dashboard/project/${match[1]}/sql/new`;
    }
    return "https://supabase.com/dashboard";
  }, []);

  const handleCopyMigrationSql = useCallback(async () => {
    try {
      const combinedSql = `${socialMigrationSql.trim()}\n\n${chatFeaturesMigrationSql.trim()}\n\n${fullQuoraWhatsappSql.trim()}\n\n${docsMeetAdminLockSql.trim()}\n\n${deleteChatCommunityMeetGroupSql.trim()}\n`;
      await navigator.clipboard.writeText(combinedSql);
      setCopiedSql(true);
      toast({
        title: "Migration SQL copied",
        description: "Paste it into the Supabase SQL Editor, click Run, then return here and click Retry.",
      });
      window.setTimeout(() => setCopiedSql(false), 3000);
    } catch {
      toast({
        title: "Could not copy automatically",
        description:
          "Run supabase/migrations/20260824000000 through 20260828000000 in Supabase SQL Editor.",
      });
    }
  }, [toast]);

  // Auto-open chat when ?chat=<userId> is provided (only after initial schema check succeeds)
  const chatTargetParam = searchParams.get("chat");
  useEffect(() => {
    if (
      !isLoaded ||
      !isSignedIn ||
      !tokenReady ||
      loadingConversations ||
      dmSchemaMissing ||
      !chatTargetParam
    ) {
      return;
    }
    let cancelled = false;
    (async () => {
      setActiveTab("chats");
      setSelectedOfficialChannel(false);
      const convo = await openConversationWith(chatTargetParam);
      if (!cancelled && convo) {
        setActiveConversationId(convo.id);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    isLoaded,
    isSignedIn,
    tokenReady,
    loadingConversations,
    dmSchemaMissing,
    chatTargetParam,
    openConversationWith,
  ]);

  useEffect(() => {
    if (peopleSearch.trim().length < 2) return;
    const timer = window.setTimeout(() => {
      void searchMembers(peopleSearch);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [peopleSearch, searchMembers]);

  const switchTab = (next: ConnectTab) => {
    setActiveTab(next);
    const params = new URLSearchParams(searchParams);
    params.set("tab", next);
    if (next !== "chats") params.delete("chat");
    if (next !== "qa") params.delete("q");
    setSearchParams(params, { replace: true });
  };

  const handleDiscussInChat = (questionId: string) => {
    setPendingShareQuestionId(questionId);
    setActiveTab("chats");
    const params = new URLSearchParams(searchParams);
    params.set("tab", "chats");
    params.set("shareQuestion", questionId);
    setSearchParams(params, { replace: true });
  };

  const handleOpenQuestionFromChat = (questionId: string) => {
    setSelectedQuestionId(questionId);
    setActiveTab("qa");
    const params = new URLSearchParams(searchParams);
    params.set("tab", "qa");
    params.set("q", questionId);
    setSearchParams(params, { replace: true });
  };

  const filteredPeople = useMemo(() => {
    const q = peopleSearch.trim().toLowerCase();
    return memberDirectory.filter((m) => {
      if (peopleFilter === "following" && !followingIds.has(m.user_id)) return false;
      if (peopleFilter === "followers" && !followerIds.has(m.user_id)) return false;
      if (!q) return true;
      const name = (m.display_name || "").toLowerCase();
      const bg = (m.background || "").toLowerCase();
      const skills = (m.expertise || []).join(" ").toLowerCase();
      return name.includes(q) || bg.includes(q) || skills.includes(q);
    });
  }, [memberDirectory, peopleFilter, peopleSearch, followingIds, followerIds]);

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Header />

      <main className="flex-1 container mx-auto max-w-6xl px-4 py-6 pb-24 space-y-5">
        {/* Compact Workspace Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              Messages
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Direct chats, photo &amp; voice sharing, scheduled meetings, and peer Q&amp;A.
              {isSignedIn && (
                <span className="ml-2 tabular-nums">
                  · {followersCount} {followersCount === 1 ? "follower" : "followers"} ·{" "}
                  {followingCount} following
                </span>
              )}
            </p>
          </div>

          {isSignedIn && (
            <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
              <div
                role="tablist"
                aria-label="Messaging views"
                className="inline-flex rounded-lg bg-muted p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "chats"}
                  onClick={() => switchTab("chats")}
                  className={`px-3 py-1.5 text-sm font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    activeTab === "chats"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <MessageSquare className="w-4 h-4" />
                  Messages
                  {totalUnreadCount > 0 && (
                    <span className="ml-0.5 min-w-[1.25rem] h-5 px-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-semibold inline-flex items-center justify-center tabular-nums">
                      {totalUnreadCount > 99 ? "99+" : totalUnreadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "qa"}
                  onClick={() => switchTab("qa")}
                  className={`px-3 py-1.5 text-sm font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    activeTab === "qa"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <BookOpenCheck className="w-4 h-4" />
                  Q&amp;A Feed
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "people"}
                  onClick={() => switchTab("people")}
                  className={`px-3 py-1.5 text-sm font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    activeTab === "people"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Users className="w-4 h-4" />
                  People
                </button>
              </div>
              <Link to="/meet">
                <Button variant="outline" size="sm" className="h-9 gap-1.5">
                  <Video className="w-4 h-4 text-[#00a884]" />
                  IdeaHub Meet
                </Button>
              </Link>
            </div>
          )}
        </div>

        {isSignedIn && (hasSchemaMissing || activeError) && (
          <Card className="border-amber-500/40 bg-amber-500/5">
            <CardContent className="py-3.5 px-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-sm">
                <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-foreground">
                    {hasSchemaMissing
                      ? "Database setup required for Messaging, Follow & Q&A"
                      : "Could not sync messaging or follower data"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {hasSchemaMissing
                      ? "Run the social migration once in your Supabase SQL Editor (Copy SQL → paste & Run → Retry). Member profiles in the People tab are already available."
                      : activeError}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {hasSchemaMissing && (
                  <>
                    <Button
                      variant="default"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => void handleCopyMigrationSql()}
                    >
                      {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedSql ? "SQL Copied" : "Copy SQL"}
                    </Button>
                    <Button variant="outline" size="sm" className="gap-1.5" asChild>
                      <a href={supabaseSqlEditorUrl} target="_blank" rel="noopener noreferrer">
                        Open SQL Editor
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </Button>
                  </>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setQaSchemaMissing(false);
                    void refreshGraph();
                    void refreshConversations();
                    void chatPrefs.refresh();
                    void officialGroup.refresh();
                  }}
                >
                  Retry
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {!isLoaded ? (
          <div className="flex items-center justify-center py-20 text-sm text-muted-foreground gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-primary" /> Loading…
          </div>
        ) : !isSignedIn ? (
          <Card>
            <CardContent className="py-12 text-center space-y-4">
              <MessageSquare className="w-10 h-10 text-primary mx-auto" />
              <div className="space-y-1">
                <h2 className="text-lg font-semibold">Sign in to message &amp; follow peers</h2>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  Chat directly with students and mentors, follow people you learn from, and ask or answer Q&amp;A questions.
                </p>
              </div>
              <Link to="/sign-in">
                <Button>Sign in to continue</Button>
              </Link>
            </CardContent>
          </Card>
        ) : activeTab === "chats" ? (
          <WhatsAppChatPane
            conversations={conversations}
            messages={messages}
            activeConversationId={activeConversationId}
            onSelectConversation={(id) => {
              if (id) setSelectedOfficialChannel(false);
              setActiveConversationId(id);
            }}
            onOpenChatWithUser={handleOpenChatWithUser}
            onRespondToChatRequest={respondToChatRequest}
            respondingRequestId={respondingRequestId}
            onDeleteConversation={deleteConversation}
            deletingConversationId={deletingConversationId}
            selectedOfficialChannel={selectedOfficialChannel}
            onSelectOfficialChannel={(selected) => {
              setSelectedOfficialChannel(selected);
              if (selected) setActiveConversationId(null);
            }}
            chatPrefsProps={{
              prefs: chatPrefs.prefs,
              profile: chatPrefs.profile,
              savingPrefs: chatPrefs.savingPrefs,
              savingProfile: chatPrefs.savingProfile,
              onUpdateChatPrefs: chatPrefs.updateChatPrefs,
              onUpdateProfileDetails: chatPrefs.updateProfileDetails,
              onUpdateProfileAvatar: chatPrefs.updateProfileAvatar,
            }}
            officialGroupProps={{
              group: officialGroup.group,
              owners: officialGroup.owners,
              posts: officialGroup.posts,
              followerCount: officialGroup.followerCount,
              isFollowing: officialGroup.isFollowing,
              isAdmin: officialGroup.isAdmin,
              loading: officialGroup.loading,
              togglingFollow: officialGroup.togglingFollow,
              publishing: officialGroup.publishing,
              schemaMissing: officialGroup.schemaMissing,
              onToggleFollow: officialGroup.toggleFollow,
              onPublishPost: officialGroup.publishPost,
              onDeletePost: officialGroup.deletePost,
            }}
            onSendMessage={sendMessage}
            onSendImageMessage={sendImageMessage}
            onSendVoiceMessage={sendVoiceMessage}
            onSendDocumentMessage={sendDocumentMessage}
            onSendMeetingInvite={sendMeetingInvite}
            onRespondToMeetingInvite={respondToMeetingInvite}
            onToggleReaction={toggleReaction}
            onToggleStar={toggleStar}
            onDeleteMessage={deleteMessage}
            onSearchMembers={searchMembers}
            onlineUserIds={onlineUserIds}
            typingFromUserIds={typingFromUserIds}
            onTypingChange={setTypingTo}
            loadingConversations={loadingConversations}
            loadingMessages={loadingMessages}
            sending={sending}
            memberDirectory={memberDirectory}
            followingIds={followingIds}
            isFollowing={isFollowing}
            onToggleFollow={toggleFollow}
            togglingUserId={togglingUserId}
            pendingShareQuestionId={pendingShareQuestionId}
            onClearPendingShare={() => {
              setPendingShareQuestionId(null);
              const params = new URLSearchParams(searchParams);
              params.delete("shareQuestion");
              setSearchParams(params, { replace: true });
            }}
            onOpenQuestion={handleOpenQuestionFromChat}
          />
        ) : activeTab === "qa" ? (
          <QuoraQaFeed
            followingIds={followingIds}
            isFollowing={isFollowing}
            onToggleFollow={toggleFollow}
            togglingUserId={togglingUserId}
            profilesById={profilesById}
            memberDirectory={memberDirectory}
            fetchProfilesByIds={fetchProfilesByIds}
            onMessageAuthor={(authorId) => void handleOpenChatWithUser(authorId)}
            onDiscussInChat={handleDiscussInChat}
            selectedQuestionId={selectedQuestionId}
            onSelectQuestionId={setSelectedQuestionId}
            schemaMissing={hasSchemaMissing}
            onSchemaMissingDetected={() => setQaSchemaMissing(true)}
          />
        ) : (
          /* People & Follower Network Tab */
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-border rounded-xl p-3.5">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={peopleSearch}
                  onChange={(e) => setPeopleSearch(e.target.value)}
                  placeholder="Search members by name, skills, or background..."
                  className="pl-9 h-9 text-sm"
                />
              </div>

              <div className="inline-flex rounded-lg bg-muted p-1 self-start sm:self-auto">
                {(
                  [
                    { id: "all", label: `All (${memberDirectory.length})` },
                    { id: "following", label: `Following (${followingCount})` },
                    { id: "followers", label: `Followers (${followersCount})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPeopleFilter(item.id)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums ${
                      peopleFilter === item.id
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {graphLoading ? (
              <div className="flex items-center justify-center py-12 text-sm text-muted-foreground gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading members…
              </div>
            ) : filteredPeople.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center text-sm text-muted-foreground">
                  No members match this filter.
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredPeople.map((member) => {
                  const name = member.display_name || "Member";
                  const followed = isFollowing(member.user_id);
                  const followsBack = isFollower(member.user_id);

                  return (
                    <Card key={member.user_id} className="flex flex-col justify-between">
                      <CardContent className="p-4 space-y-3">
                        <div className="flex items-start gap-3">
                          <Link to={`/user/${member.user_id}`} className="shrink-0">
                            <Avatar className="h-12 w-12">
                              <AvatarImage src={member.avatar_url || ""} />
                              <AvatarFallback>{name[0] || "M"}</AvatarFallback>
                            </Avatar>
                          </Link>
                          <div className="min-w-0 flex-1">
                            <Link
                              to={`/user/${member.user_id}`}
                              className="font-semibold text-base text-foreground hover:underline flex items-center gap-1.5 min-w-0"
                            >
                              <span className="truncate">{name}</span>
                              {member.is_admin && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-primary/10 text-primary shrink-0">
                                  <ShieldCheck className="w-3 h-3" /> Admin
                                </span>
                              )}
                            </Link>
                            <p className="text-xs text-muted-foreground truncate">
                              {member.is_admin
                                ? "Follow only · no direct chat"
                                : `${member.background || "IdeaHub+ Member"}${followsBack ? " · Follows you" : ""}`}
                            </p>
                          </div>
                        </div>

                        {(member.about_me || member.expertise?.length) && (
                          <div className="space-y-1.5">
                            {member.about_me && (
                              <p className="text-xs text-muted-foreground line-clamp-2">
                                {member.about_me}
                              </p>
                            )}
                            {member.expertise && member.expertise.length > 0 && (
                              <p className="text-xs text-foreground/80 truncate">
                                {member.expertise.slice(0, 4).join(" · ")}
                              </p>
                            )}
                          </div>
                        )}

                        <div className="flex items-center gap-2 pt-1">
                          <Button
                            variant={followed ? "secondary" : "outline"}
                            size="sm"
                            className="flex-1 h-8 text-xs gap-1.5"
                            disabled={togglingUserId === member.user_id}
                            onClick={() => void toggleFollow(member.user_id)}
                          >
                            {followed ? (
                              <>
                                <UserCheck className="w-3.5 h-3.5" /> Following
                              </>
                            ) : (
                              <>
                                <UserPlus className="w-3.5 h-3.5" /> Follow
                              </>
                            )}
                          </Button>
                          {!member.is_admin && !viewerIsAdmin && (
                            <Button
                              size="sm"
                              className="flex-1 h-8 text-xs gap-1.5"
                              onClick={() => void handleOpenChatWithUser(member.user_id)}
                            >
                              <MessageSquare className="w-3.5 h-3.5" /> Message
                            </Button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      <Footer />
      <AIchatbot />
    </div>
  );
};

export default Messages;
