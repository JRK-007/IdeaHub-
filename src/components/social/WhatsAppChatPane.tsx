import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useUser } from "@clerk/react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  ExternalLink,
  Flag,
  Loader2,
  MessageSquare,
  MoreVertical,
  Search,
  Send,
  ShieldBan,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { formatDistanceToNow, isToday, isYesterday, format } from "date-fns";
import type { DirectConversationItem, DirectMessageItem } from "@/hooks/useDirectMessages";
import type { SocialMemberProfile } from "@/hooks/useSocialGraph";
import { ReportDialog, type ReportTarget } from "@/components/safety/ReportDialog";
import { useUserBlocks } from "@/hooks/useUserBlocks";
import { supabase } from "@/integrations/supabase/client";

interface WhatsAppChatPaneProps {
  conversations: DirectConversationItem[];
  messages: DirectMessageItem[];
  activeConversationId: string | null;
  onSelectConversation: (conversationId: string | null) => void;
  onOpenChatWithUser: (userId: string) => Promise<void>;
  onSendMessage: (args: {
    conversationId: string;
    recipientId: string;
    body: string;
    sharedQuestionId?: string | null;
  }) => Promise<boolean>;
  loadingConversations: boolean;
  loadingMessages: boolean;
  sending: boolean;
  memberDirectory: SocialMemberProfile[];
  followingIds: Set<string>;
  isFollowing: (userId: string) => boolean;
  onToggleFollow: (userId: string) => Promise<boolean>;
  togglingUserId: string | null;
  pendingShareQuestionId: string | null;
  onClearPendingShare: () => void;
  onOpenQuestion: (questionId: string) => void;
}

type RailTab = "chats" | "following" | "people";

function formatShortTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  if (isToday(date)) return format(date, "p");
  if (isYesterday(date)) return "Yesterday";
  return format(date, "MMM d");
}

function formatDayGroup(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  if (isToday(date)) return "Today";
  if (isYesterday(date)) return "Yesterday";
  return format(date, "MMMM d, yyyy");
}

export function WhatsAppChatPane({
  conversations,
  messages,
  activeConversationId,
  onSelectConversation,
  onOpenChatWithUser,
  onSendMessage,
  loadingConversations,
  loadingMessages,
  sending,
  memberDirectory,
  followingIds,
  isFollowing,
  onToggleFollow,
  togglingUserId,
  pendingShareQuestionId,
  onClearPendingShare,
  onOpenQuestion,
}: WhatsAppChatPaneProps) {
  const { user } = useUser();
  const { blockUser, isBlocked } = useUserBlocks();
  const userId = user?.id ?? "";

  const [railTab, setRailTab] = useState<RailTab>("chats");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [pendingSharePreview, setPendingSharePreview] = useState<{
    id: string;
    title: string;
    topic: string;
  } | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId],
  );

  // Hydrate pending shared question preview if a user came from Q&A "Discuss in Chat"
  useEffect(() => {
    if (!pendingShareQuestionId) {
      setPendingSharePreview(null);
      return;
    }
    let active = true;
    (async () => {
      const { data } = await supabase
        .from("qa_questions")
        .select("id, title, topic")
        .eq("id", pendingShareQuestionId)
        .maybeSingle();
      if (active && data) {
        setPendingSharePreview(data);
      }
    })();
    return () => {
      active = false;
    };
  }, [pendingShareQuestionId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeConversationId]);

  const query = search.trim().toLowerCase();

  const filteredConversations = useMemo(() => {
    if (!query) return conversations;
    return conversations.filter((c) => {
      const name = (c.otherProfile?.display_name || "Member").toLowerCase();
      const preview = (c.last_message_text || "").toLowerCase();
      return name.includes(query) || preview.includes(query);
    });
  }, [conversations, query]);

  const filteredPeople = useMemo(() => {
    const base =
      railTab === "following"
        ? memberDirectory.filter((m) => followingIds.has(m.user_id))
        : memberDirectory;
    if (!query) return base;
    return base.filter((m) => {
      const name = (m.display_name || "Member").toLowerCase();
      const bg = (m.background || "").toLowerCase();
      const skills = (m.expertise || []).join(" ").toLowerCase();
      return name.includes(query) || bg.includes(query) || skills.includes(query);
    });
  }, [memberDirectory, followingIds, railTab, query]);

  const groupedMessages = useMemo(() => {
    const groups: Array<{ day: string; items: DirectMessageItem[] }> = [];
    for (const msg of messages) {
      const day = formatDayGroup(msg.created_at);
      const lastGroup = groups[groups.length - 1];
      if (!lastGroup || lastGroup.day !== day) {
        groups.push({ day, items: [msg] });
      } else {
        lastGroup.items.push(msg);
      }
    }
    return groups;
  }, [messages]);

  const handleSend = async () => {
    if (!activeConversation) return;
    const text =
      draft.trim() ||
      (pendingSharePreview ? `Sharing this question to discuss: ${pendingSharePreview.title}` : "");
    if (!text || sending) return;
    const ok = await onSendMessage({
      conversationId: activeConversation.id,
      recipientId: activeConversation.otherUserId,
      body: text,
      sharedQuestionId: pendingSharePreview?.id ?? null,
    });
    if (ok) {
      setDraft("");
      if (pendingSharePreview) onClearPendingShare();
    }
  };

  const recipient = activeConversation?.otherProfile;
  const recipientName = recipient?.display_name || "Member";
  const recipientId = activeConversation?.otherUserId || "";
  const recipientBlocked = recipientId ? isBlocked(recipientId) : false;

  return (
    <div className="grid grid-cols-1 md:grid-cols-[320px_1fr] border border-border rounded-xl bg-card overflow-hidden min-h-[540px] h-[min(700px,calc(100dvh-13.5rem))]">
      {/* Left Rail: Conversations & People */}
      <aside
        className={`flex flex-col border-b md:border-b-0 md:border-r border-border bg-muted/20 min-h-0 ${
          activeConversationId ? "hidden md:flex" : "flex"
        }`}
      >
        <div className="p-3 border-b border-border space-y-2.5 bg-card">
          <div className="relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chats or people..."
              className="pl-9 h-9 text-sm"
              aria-label="Search chats or people"
            />
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
            {(
              [
                { id: "chats", label: "Chats" },
                { id: "following", label: "Following" },
                { id: "people", label: "People" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setRailTab(item.id)}
                className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  railTab === item.id
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {pendingSharePreview && !activeConversationId && (
          <div className="px-3 py-2 bg-primary/10 border-b border-primary/20 flex items-center justify-between gap-2 text-xs">
            <span className="truncate font-medium text-foreground">
              Select a chat to share: {pendingSharePreview.title}
            </span>
            <button
              type="button"
              onClick={onClearPendingShare}
              aria-label="Cancel sharing question"
              className="text-muted-foreground hover:text-foreground shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <ScrollArea className="flex-1">
          {railTab === "chats" ? (
            loadingConversations ? (
              <div className="flex items-center justify-center py-12 text-sm text-muted-foreground gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading chats…
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-sm text-muted-foreground">
                  {query
                    ? "No matching conversations."
                    : "No direct messages yet. Pick someone from People or Following to start chatting."}
                </p>
                <Button variant="outline" size="sm" onClick={() => setRailTab("people")}>
                  Browse Members
                </Button>
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {filteredConversations.map((convo) => {
                  const name = convo.otherProfile?.display_name || "Member";
                  const isSelected = convo.id === activeConversationId;
                  return (
                    <button
                      key={convo.id}
                      type="button"
                      onClick={() => onSelectConversation(convo.id)}
                      className={`w-full text-left px-3.5 py-3 flex items-center gap-3 transition-colors hover:bg-muted/50 ${
                        isSelected ? "bg-primary/10" : ""
                      }`}
                    >
                      <Avatar className="h-10 w-10 shrink-0">
                        <AvatarImage src={convo.otherProfile?.avatar_url || ""} />
                        <AvatarFallback>{name[0] || "M"}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-sm text-foreground truncate">
                            {name}
                          </span>
                          <span className="text-[11px] tabular-nums text-muted-foreground shrink-0">
                            {formatShortTime(convo.last_message_at)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p className="text-xs text-muted-foreground truncate">
                            {convo.last_message_sender_id === userId ? "You: " : ""}
                            {convo.last_message_text || "Started a conversation"}
                          </p>
                          {convo.unreadCount > 0 && (
                            <span className="min-w-[1.25rem] h-5 px-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-semibold flex items-center justify-center tabular-nums shrink-0">
                              {convo.unreadCount > 99 ? "99+" : convo.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : filteredPeople.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">
              {railTab === "following"
                ? "You are not following anyone yet. Explore People or Q&A authors to follow."
                : "No members found matching your search."}
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {filteredPeople.map((member) => {
                const name = member.display_name || "Member";
                const followed = isFollowing(member.user_id);
                return (
                  <div
                    key={member.user_id}
                    className="px-3.5 py-3 flex items-center justify-between gap-2.5 hover:bg-muted/40 transition-colors"
                  >
                    <Link
                      to={`/user/${member.user_id}`}
                      className="flex items-center gap-2.5 min-w-0 flex-1"
                    >
                      <Avatar className="h-9 w-9 shrink-0">
                        <AvatarImage src={member.avatar_url || ""} />
                        <AvatarFallback>{name[0] || "M"}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground truncate hover:underline">
                          {name}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {member.background || member.expertise?.slice(0, 2).join(" · ") || "IdeaHub+ member"}
                        </p>
                      </div>
                    </Link>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant={followed ? "secondary" : "outline"}
                        size="icon"
                        className="h-8 w-8"
                        disabled={togglingUserId === member.user_id}
                        onClick={() => void onToggleFollow(member.user_id)}
                        title={followed ? "Unfollow" : "Follow"}
                        aria-label={followed ? `Unfollow ${name}` : `Follow ${name}`}
                      >
                        {followed ? (
                          <UserCheck className="w-3.5 h-3.5" />
                        ) : (
                          <UserPlus className="w-3.5 h-3.5" />
                        )}
                      </Button>
                      <Button
                        variant="default"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => {
                          setRailTab("chats");
                          void onOpenChatWithUser(member.user_id);
                        }}
                        title={`Message ${name}`}
                        aria-label={`Message ${name}`}
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>
      </aside>

      {/* Right Pane: Active WhatsApp-style Thread */}
      <section
        className={`flex flex-col min-h-0 bg-background ${
          activeConversationId ? "flex" : "hidden md:flex"
        }`}
      >
        {!activeConversation ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
              <MessageSquare className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-semibold text-foreground">Direct Messaging</h2>
            <p className="text-sm text-muted-foreground max-w-sm">
              Select a conversation on the left or pick a member to chat 1-on-1 in real time, follow peers, and discuss Q&amp;A threads together.
            </p>
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <header className="px-4 py-3 border-b border-border bg-card flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <Button
                  variant="ghost"
                  size="icon"
                  className="md:hidden h-9 w-9 shrink-0"
                  onClick={() => onSelectConversation(null)}
                  aria-label="Back to chat list"
                >
                  <ArrowLeft className="w-4 h-4" />
                </Button>
                <Link to={`/user/${recipientId}`} className="flex items-center gap-3 min-w-0 group">
                  <Avatar className="h-10 w-10 shrink-0">
                    <AvatarImage src={recipient?.avatar_url || ""} />
                    <AvatarFallback>{recipientName[0] || "M"}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-foreground truncate group-hover:underline">
                      {recipientName}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {recipient?.background || "View messaging profile"}
                    </p>
                  </div>
                </Link>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  variant={isFollowing(recipientId) ? "secondary" : "outline"}
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  disabled={togglingUserId === recipientId}
                  onClick={() => void onToggleFollow(recipientId)}
                >
                  {isFollowing(recipientId) ? (
                    <>
                      <UserCheck className="w-3.5 h-3.5" />
                      Following
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-3.5 h-3.5" />
                      Follow
                    </>
                  )}
                </Button>
                <Link to={`/user/${recipientId}`}>
                  <Button variant="ghost" size="sm" className="h-8 text-xs hidden sm:inline-flex">
                    Profile
                  </Button>
                </Link>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Chat actions">
                      <MoreVertical className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem asChild>
                      <Link to={`/user/${recipientId}`}>View full profile</Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        setReportTarget({
                          targetType: "user",
                          targetId: recipientId,
                          targetUserId: recipientId,
                          label: recipientName,
                        })
                      }
                    >
                      <Flag className="w-4 h-4 mr-2 text-destructive" />
                      Report user
                    </DropdownMenuItem>
                    {!recipientBlocked && (
                      <DropdownMenuItem
                        className="text-destructive focus:text-destructive"
                        onClick={async () => {
                          await blockUser(recipientId, recipientName);
                          onSelectConversation(null);
                        }}
                      >
                        <ShieldBan className="w-4 h-4 mr-2" />
                        Block user
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </header>

            {/* Message Feed */}
            <ScrollArea className="flex-1 px-4 py-4 bg-muted/15">
              {loadingMessages ? (
                <div className="flex items-center justify-center py-16 text-sm text-muted-foreground gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading messages…
                </div>
              ) : messages.length === 0 ? (
                <div className="py-12 text-center text-sm text-muted-foreground">
                  No messages with {recipientName} yet. Say hello below!
                </div>
              ) : (
                <div className="space-y-4">
                  {groupedMessages.map((group) => (
                    <div key={group.day} className="space-y-2.5">
                      <div className="flex justify-center my-2">
                        <span className="text-[11px] font-medium text-muted-foreground bg-background border border-border px-2.5 py-0.5 rounded-md">
                          {group.day}
                        </span>
                      </div>
                      {group.items.map((msg) => {
                        const mine = msg.sender_id === userId;
                        return (
                          <div
                            key={msg.id}
                            className={`flex ${mine ? "justify-end" : "justify-start"}`}
                          >
                            <div
                              className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 text-sm shadow-xs border ${
                                mine
                                  ? "bg-primary text-primary-foreground border-primary/80 rounded-br-sm"
                                  : "bg-card text-foreground border-border rounded-bl-sm"
                              }`}
                            >
                              {msg.shared_question && (
                                <button
                                  type="button"
                                  onClick={() => onOpenQuestion(msg.shared_question!.id)}
                                  className={`mb-2 w-full text-left rounded-lg p-2.5 border transition-colors ${
                                    mine
                                      ? "bg-primary-foreground/10 border-primary-foreground/20 hover:bg-primary-foreground/15"
                                      : "bg-muted/50 border-border hover:bg-muted"
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2 text-[11px] opacity-85 mb-1">
                                    <span>Q&amp;A Thread · {msg.shared_question.topic}</span>
                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                  </div>
                                  <p className="font-semibold text-xs leading-snug line-clamp-2">
                                    {msg.shared_question.title}
                                  </p>
                                  <p className="text-[11px] opacity-80 mt-1 tabular-nums">
                                    {msg.shared_question.answers_count} answers ·{" "}
                                    {msg.shared_question.upvotes_count} upvotes
                                  </p>
                                </button>
                              )}

                              <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                                {msg.body}
                              </p>

                              <div
                                className={`flex items-center justify-end gap-1 mt-1 text-[10px] tabular-nums ${
                                  mine ? "text-primary-foreground/80" : "text-muted-foreground"
                                }`}
                                title={formatDistanceToNow(new Date(msg.created_at), { addSuffix: true })}
                              >
                                <span>{format(new Date(msg.created_at), "p")}</span>
                                {mine &&
                                  (msg.read_at ? (
                                    <CheckCheck className="w-3.5 h-3.5 text-sky-300" aria-label="Read" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5 opacity-80" aria-label="Sent" />
                                  ))}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                  <div ref={bottomRef} />
                </div>
              )}
            </ScrollArea>

            {/* Pending Shared Question Preview */}
            {pendingSharePreview && (
              <div className="px-4 py-2 bg-primary/8 border-t border-primary/20 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-primary">
                    Attaching Q&amp;A thread · {pendingSharePreview.topic}
                  </p>
                  <p className="text-xs font-medium text-foreground truncate">
                    {pendingSharePreview.title}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0"
                  onClick={onClearPendingShare}
                  aria-label="Remove attached question"
                >
                  <X className="w-3.5 h-3.5" />
                </Button>
              </div>
            )}

            {/* Message Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="p-3 border-t border-border bg-card flex items-end gap-2 shrink-0"
            >
              <Textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value.slice(0, 4000))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={`Message ${recipientName}…`}
                rows={1}
                maxLength={4000}
                className="min-h-[42px] max-h-32 resize-none flex-1 text-sm py-2.5"
              />
              <Button
                type="submit"
                size="icon"
                className="h-[42px] w-[42px] shrink-0"
                disabled={sending || (!draft.trim() && !pendingSharePreview)}
                aria-label="Send message"
              >
                {sending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </Button>
            </form>
          </>
        )}
      </section>

      <ReportDialog target={reportTarget} onOpenChange={(open) => !open && setReportTarget(null)} />
    </div>
  );
}
