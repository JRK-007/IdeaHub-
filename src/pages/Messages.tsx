import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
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
import { WhatsAppChatPane } from "@/components/social/WhatsAppChatPane";
import { QuoraQaFeed } from "@/components/social/QuoraQaFeed";
import {
  BookOpenCheck,
  Loader2,
  MessageSquare,
  Search,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";

type ConnectTab = "chats" | "qa" | "people";

const Messages = () => {
  const { isLoaded, isSignedIn } = useUser();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = (() => {
    const t = searchParams.get("tab");
    if (t === "qa" || t === "people" || t === "chats") return t;
    if (searchParams.get("q")) return "qa";
    return "chats";
  })();

  const [activeTab, setActiveTab] = useState<ConnectTab>(initialTab);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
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
  } = useSocialGraph();

  const {
    conversations,
    messages,
    totalUnreadCount,
    loadingConversations,
    loadingMessages,
    sending,
    openConversationWith,
    sendMessage,
  } = useDirectMessages(activeConversationId);

  const handleOpenChatWithUser = useCallback(
    async (targetUserId: string) => {
      setActiveTab("chats");
      const convo = await openConversationWith(targetUserId);
      if (convo) {
        setActiveConversationId(convo.id);
      }
    },
    [openConversationWith],
  );

  // Sync URL query params (?tab=..., ?chat=<userId>, ?q=<questionId>, ?shareQuestion=<questionId>)
  useEffect(() => {
    const t = searchParams.get("tab");
    if (t === "chats" || t === "qa" || t === "people") {
      setActiveTab(t);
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
    }
  }, [searchParams]);

  // Auto-open chat when ?chat=<userId> is provided
  const chatTargetParam = searchParams.get("chat");
  useEffect(() => {
    if (!isLoaded || !isSignedIn || !chatTargetParam) return;
    let cancelled = false;
    (async () => {
      setActiveTab("chats");
      const convo = await openConversationWith(chatTargetParam);
      if (!cancelled && convo) {
        setActiveConversationId(convo.id);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, chatTargetParam, openConversationWith]);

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

      <main className="flex-1 container mx-auto max-w-6xl px-4 py-6 space-y-5">
        {/* Compact Workspace Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              Connect &amp; Q&amp;A
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Real-time 1-on-1 messaging, peer Q&amp;A threads, and your follower network.
              {isSignedIn && (
                <span className="ml-2 tabular-nums">
                  · {followersCount} {followersCount === 1 ? "follower" : "followers"} ·{" "}
                  {followingCount} following
                </span>
              )}
            </p>
          </div>

          {isSignedIn && (
            <div
              role="tablist"
              aria-label="Connect views"
              className="inline-flex rounded-lg bg-muted p-1 self-start md:self-auto"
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
          )}
        </div>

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
            onSelectConversation={setActiveConversationId}
            onOpenChatWithUser={handleOpenChatWithUser}
            onSendMessage={sendMessage}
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
            fetchProfilesByIds={fetchProfilesByIds}
            onMessageAuthor={(authorId) => void handleOpenChatWithUser(authorId)}
            onDiscussInChat={handleDiscussInChat}
            selectedQuestionId={selectedQuestionId}
            onSelectQuestionId={setSelectedQuestionId}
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
                              className="font-semibold text-base text-foreground hover:underline block truncate"
                            >
                              {name}
                            </Link>
                            <p className="text-xs text-muted-foreground truncate">
                              {member.background || "IdeaHub+ Member"}
                              {followsBack ? " · Follows you" : ""}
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
                          <Button
                            size="sm"
                            className="flex-1 h-8 text-xs gap-1.5"
                            onClick={() => void handleOpenChatWithUser(member.user_id)}
                          >
                            <MessageSquare className="w-3.5 h-3.5" /> Message
                          </Button>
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
