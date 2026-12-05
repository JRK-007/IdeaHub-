import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth, useUser } from "@clerk/react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import AIchatbot from "@/components/AIchatbot";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import { useClerkTokenReady } from "@/integrations/supabase/clerkToken";
import { ProfileBadges } from "@/components/badges/ProfileBadges";
import { toEducation, toExperience, toLinks } from "../../supabase/functions/_shared/profileShape";
import { useSocialGraph, type SocialMemberProfile } from "@/hooks/useSocialGraph";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useUserBlocks } from "@/hooks/useUserBlocks";
import { ReportDialog, type ReportTarget } from "@/components/safety/ReportDialog";
import { SafetyWarningBanner } from "@/components/safety/SafetyWarningBanner";
import { useLiveContentModeration, verifyContentBeforeSend } from "@/lib/contentSafety";
import { IdeaHubAdminBadge, getEffectiveAvatarUrl } from "@/components/social/IdeaHubAdminBadge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/use-toast";
import {
  Check,
  Clock,
  Flag,
  Loader2,
  MessageSquare,
  MoreVertical,
  ShieldBan,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface PublicProfile {
  display_name: string | null;
  avatar_url: string | null;
  about_me: string | null;
  expertise: string[] | null;
  background?: string | null;
  education?: unknown;
  experience?: unknown;
  professional_links?: unknown;
  social_links?: unknown;
  location?: string | null;
  is_admin?: boolean | null;
}

interface UserQuestionSummary {
  id: string;
  title: string;
  topic: string;
  answers_count: number;
  upvotes_count: number;
  created_at: string;
}

interface UserAnswerSummary {
  id: string;
  question_id: string;
  body: string;
  upvotes_count: number;
  is_accepted: boolean;
  created_at: string;
}

const UserProfile = () => {
  const { userId } = useParams();
  const navigate = useNavigate();
  const { user, isLoaded, isSignedIn } = useUser();
  const tokenReady = useClerkTokenReady();
  const {
    isFollowing,
    toggleFollow,
    togglingUserId,
    fetchUserFollowCounts,
    fetchFollowList,
    schemaMissing,
  } = useSocialGraph();
  const { blockUser, isBlocked } = useUserBlocks();
  const viewerIsAdmin = useIsAdmin();
  const { toast } = useToast();

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState({ followers: 0, following: 0 });
  const [questions, setQuestions] = useState<UserQuestionSummary[]>([]);
  const [answers, setAnswers] = useState<UserAnswerSummary[]>([]);
  const [activeTab, setActiveTab] = useState<"profile" | "qa">("profile");
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  const [chatConvo, setChatConvo] = useState<{
    id: string;
    status: string;
    requested_by: string | null;
  } | null>(null);
  const [chatRequestOpen, setChatRequestOpen] = useState(false);
  const [chatRequestNote, setChatRequestNote] = useState("");
  const [chatRequestBusy, setChatRequestBusy] = useState(false);

  const [followModalKind, setFollowModalKind] = useState<"followers" | "following" | null>(null);
  const [followModalMembers, setFollowModalMembers] = useState<SocialMemberProfile[]>([]);
  const [followModalLoading, setFollowModalLoading] = useState(false);

  const isOwnProfile = Boolean(user?.id && userId && user.id === userId);
  const followed = userId ? isFollowing(userId) : false;

  useEffect(() => {
    if (!isLoaded) return;
    if (isSignedIn && !tokenReady) return;

    let active = true;
    setLoading(true);
    (async () => {
      const targetId = userId ?? "";
      if (!isSignedIn || !targetId) {
        if (active) {
          setProfile(null);
          setLoading(false);
        }
        return;
      }

      const pairMin = user?.id && targetId ? (user.id < targetId ? user.id : targetId) : "";
      const pairMax = user?.id && targetId ? (user.id < targetId ? targetId : user.id) : "";

      const [{ data }, followStats, { data: qRows }, { data: aRows }, convoRes] = await Promise.all([
        supabase.from("public_profiles").select("*").eq("user_id", targetId).maybeSingle(),
        fetchUserFollowCounts(targetId),
        supabase
          .from("qa_questions")
          .select("id, title, topic, answers_count, upvotes_count, created_at")
          .eq("author_id", targetId)
          .eq("is_hidden", false)
          .order("created_at", { ascending: false })
          .limit(20),
        supabase
          .from("qa_answers")
          .select("id, question_id, body, upvotes_count, is_accepted, created_at")
          .eq("author_id", targetId)
          .eq("is_hidden", false)
          .order("created_at", { ascending: false })
          .limit(20),
        user?.id && user.id !== targetId
          ? supabase
              .from("direct_conversations")
              .select("id, status, requested_by")
              .eq("participant_a", pairMin)
              .eq("participant_b", pairMax)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      if (!active) return;
      setProfile(data as PublicProfile | null);
      setCounts(followStats);
      setQuestions((qRows ?? []) as UserQuestionSummary[]);
      setAnswers((aRows ?? []) as UserAnswerSummary[]);
      setChatConvo(
        (convoRes.data as { id: string; status: string; requested_by: string | null } | null) ??
          null,
      );
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [userId, user?.id, isLoaded, isSignedIn, tokenReady, fetchUserFollowCounts]);

  const extractErrMsg = (err: unknown, fallback: string) => {
    if (err instanceof Error && err.message.trim()) return err.message.trim();
    if (err && typeof err === "object") {
      const m = (err as { message?: unknown }).message;
      if (typeof m === "string" && m.trim()) return m.trim();
    }
    return fallback;
  };

  const { getToken } = useAuth();
  const chatRequestSafety = useLiveContentModeration({
    text: chatRequestNote,
    enabled: chatRequestOpen,
  });

  const handleSendChatRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !user?.id) return;
    if (schemaMissing) {
      setChatRequestOpen(false);
      navigate("/messages");
      return;
    }
    const token = await getToken();
    const safety = await verifyContentBeforeSend({
      text: chatRequestNote,
      authToken: token,
    });
    if (!safety.safe) {
      toast({
        title: "Chat request blocked",
        description: safety.reason || "Remove unwanted or abusive words before sending.",
        variant: "destructive",
      });
      return;
    }
    setChatRequestBusy(true);
    try {
      const note = chatRequestNote.trim() || null;
      let { data, error } = await supabase.rpc("get_or_create_direct_conversation", {
        p_other_user_id: userId,
        p_request_note: note,
      });
      if (error && (error.code === "PGRST202" || error.code === "42883")) {
        const retry = await supabase.rpc("get_or_create_direct_conversation", {
          p_other_user_id: userId,
        });
        data = retry.data;
        error = retry.error;
      }
      if (
        error &&
        (error.code === "PGRST203" ||
          error.code === "PGRST202" ||
          error.code === "42883" ||
          (error.message ?? "").includes("Could not choose the best candidate"))
      ) {
        const minId = user.id < userId ? user.id : userId;
        const maxId = user.id < userId ? userId : user.id;
        const pair = `${minId}:${maxId}`;
        const existing = await supabase
          .from("direct_conversations")
          .select("id, status, requested_by")
          .eq("participant_pair", pair)
          .maybeSingle();
        if (existing.data) {
          data = existing.data as never;
          error = null;
        } else {
          const inserted = await supabase
            .from("direct_conversations")
            .insert({
              participant_a: minId,
              participant_b: maxId,
              participant_pair: pair,
              status: viewerIsAdmin ? "accepted" : "pending",
              accepted_at: viewerIsAdmin ? new Date().toISOString() : null,
              requested_by: user.id,
              request_note: note,
              last_message_text: note || (viewerIsAdmin ? "Official thread opened" : "Chat request sent"),
              last_message_sender_id: user.id,
              last_message_at: new Date().toISOString(),
            } as never)
            .select("id, status, requested_by")
            .single();
          data = inserted.data as never;
          error = inserted.error;
        }
      }
      if (error) throw error;
      if (data) {
        setChatConvo({
          id: data.id,
          status: data.status,
          requested_by: data.requested_by,
        });
      }
      setChatRequestOpen(false);
      setChatRequestNote("");
      navigate(`/messages?chat=${encodeURIComponent(userId)}`);
    } catch (err) {
      toast({
        title: "Could not send chat request",
        description: extractErrMsg(err, "Please try again."),
        variant: "destructive",
      });
    } finally {
      setChatRequestBusy(false);
    }
  };

  const handleRespondToIncomingChat = async (accept: boolean) => {
    if (!chatConvo?.id || !userId) return;
    setChatRequestBusy(true);
    try {
      const { data, error } = await supabase.rpc("respond_to_chat_request", {
        p_conversation_id: chatConvo.id,
        p_accept: accept,
      });
      if (error) throw error;
      if (data) {
        setChatConvo({
          id: data.id,
          status: data.status,
          requested_by: data.requested_by,
        });
      }
      if (accept) {
        toast({ title: "Chat accepted", description: "Opening your conversation." });
        navigate(`/messages?chat=${encodeURIComponent(userId)}`);
      } else {
        toast({ title: "Chat request declined" });
      }
    } catch (err) {
      toast({
        title: "Could not update chat request",
        description: extractErrMsg(err, "Please try again."),
        variant: "destructive",
      });
    } finally {
      setChatRequestBusy(false);
    }
  };

  const handleToggleFollow = async () => {
    if (!userId) return;
    const nextFollowed = await toggleFollow(userId);
    setCounts((prev) => ({
      ...prev,
      followers: Math.max(0, prev.followers + (nextFollowed === followed ? 0 : nextFollowed ? 1 : -1)),
    }));
  };

  const openFollowModal = async (kind: "followers" | "following") => {
    if (!userId || !isSignedIn) return;
    setFollowModalKind(kind);
    setFollowModalLoading(true);
    try {
      const list = await fetchFollowList(userId, kind);
      setFollowModalMembers(list);
    } finally {
      setFollowModalLoading(false);
    }
  };

  const name = profile?.display_name || "Member";
  const experience = toExperience(profile?.experience);
  const education = toEducation(profile?.education);
  const linkGroups = [
    { title: "Professional links", links: toLinks(profile?.professional_links) },
    { title: "Social links", links: toLinks(profile?.social_links) },
  ].filter((g) => g.links.length);
  const period = (start: string, end: string) => [start, end].filter(Boolean).join(" – ");

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Header />
      <main className="flex-1 container mx-auto max-w-3xl px-4 py-8 space-y-5">
        {loading ? (
          <p className="text-muted-foreground">Loading profile…</p>
        ) : !profile ? (
          <div className="space-y-3">
            <p className="text-muted-foreground">
              {isSignedIn ? "This profile is not available." : "Sign in to view profiles."}
            </p>
            <Link to={isSignedIn ? "/explore" : "/sign-in"}>
              <Button>{isSignedIn ? "Back to Explore" : "Sign in"}</Button>
            </Link>
          </div>
        ) : (
          <>
            <Card>
              <CardContent className="space-y-5 pt-6">
                {/* Identity & Follow / Message Actions */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <Avatar className="h-16 w-16 shrink-0">
                      <AvatarImage
                        src={getEffectiveAvatarUrl(profile.avatar_url, profile.is_admin)}
                      />
                      <AvatarFallback>{name[0]}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h1 className="text-2xl font-bold break-words">{name}</h1>
                        {profile.is_admin && <IdeaHubAdminBadge size="sm" />}
                      </div>
                      {profile.background && (
                        <p className="text-sm text-muted-foreground">{profile.background}</p>
                      )}
                      {profile.location && (
                        <p className="text-xs text-muted-foreground mt-0.5">{profile.location}</p>
                      )}
                    </div>
                  </div>

                  {isSignedIn && userId && (
                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      {isOwnProfile ? (
                        <>
                          <Link to="/profile">
                            <Button variant="outline" size="sm">
                              Edit Profile
                            </Button>
                          </Link>
                          <Link to="/messages">
                            <Button size="sm" className="gap-1.5">
                              <MessageSquare className="w-4 h-4" /> Messages
                            </Button>
                          </Link>
                        </>
                      ) : (
                        <>
                          <Button
                            variant={followed ? "secondary" : "outline"}
                            size="sm"
                            className="gap-1.5"
                            disabled={togglingUserId === userId}
                            onClick={() => void handleToggleFollow()}
                          >
                            {followed ? (
                              <>
                                <UserCheck className="w-4 h-4" /> Following
                              </>
                            ) : (
                              <>
                                <UserPlus className="w-4 h-4" /> Follow
                              </>
                            )}
                          </Button>
                          {profile.is_admin ? (
                            <span className="text-xs text-muted-foreground px-2.5 py-1 rounded-md border border-border bg-muted/40">
                              Follow only
                            </span>
                          ) : viewerIsAdmin ? (
                            <Button
                              size="sm"
                              className="gap-1.5"
                              onClick={() => navigate(`/messages?chat=${encodeURIComponent(userId)}`)}
                            >
                              <MessageSquare className="w-4 h-4" /> Message
                            </Button>
                          ) : chatConvo?.status === "pending" && chatConvo.requested_by !== user?.id ? (
                            <>
                              <Button
                                size="sm"
                                className="gap-1.5"
                                disabled={chatRequestBusy}
                                onClick={() => void handleRespondToIncomingChat(true)}
                              >
                                {chatRequestBusy ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <Check className="w-4 h-4" />
                                )}
                                Accept Chat
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={chatRequestBusy}
                                onClick={() => void handleRespondToIncomingChat(false)}
                              >
                                Decline
                              </Button>
                            </>
                          ) : chatConvo?.status === "accepted" ? (
                            <Button
                              size="sm"
                              className="gap-1.5"
                              onClick={() => navigate(`/messages?chat=${encodeURIComponent(userId)}`)}
                            >
                              <MessageSquare className="w-4 h-4" /> Message
                            </Button>
                          ) : chatConvo?.status === "pending" ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              className="gap-1.5"
                              onClick={() => navigate(`/messages?chat=${encodeURIComponent(userId)}`)}
                            >
                              <Clock className="w-4 h-4" /> Request Sent
                            </Button>
                          ) : chatConvo?.status === "declined" && chatConvo.requested_by === user?.id ? (
                            <Button variant="outline" size="sm" disabled>
                              Request Declined
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              className="gap-1.5"
                              onClick={() => {
                                if (schemaMissing) {
                                  navigate("/messages");
                                  return;
                                }
                                setChatRequestOpen(true);
                              }}
                            >
                              <MessageSquare className="w-4 h-4" /> Chat
                            </Button>
                          )}
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-9 w-9" aria-label="Member actions">
                                <MoreVertical className="w-4 h-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onClick={() =>
                                  setReportTarget({
                                    targetType: "user",
                                    targetId: userId,
                                    targetUserId: userId,
                                    label: name,
                                  })
                                }
                              >
                                <Flag className="w-4 h-4 mr-2 text-destructive" /> Report member
                              </DropdownMenuItem>
                              {!isBlocked(userId) && (
                                <DropdownMenuItem
                                  className="text-destructive focus:text-destructive"
                                  onClick={async () => {
                                    await blockUser(userId, name);
                                    navigate("/messages");
                                  }}
                                >
                                  <ShieldBan className="w-4 h-4 mr-2" /> Block member
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Messaging & Q&A Network Stats */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-border py-3 text-sm tabular-nums">
                  <button
                    type="button"
                    onClick={() => void openFollowModal("followers")}
                    className="hover:text-primary transition-colors text-left"
                  >
                    <span className="font-semibold text-foreground">{counts.followers}</span>{" "}
                    <span className="text-muted-foreground">
                      {counts.followers === 1 ? "Follower" : "Followers"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void openFollowModal("following")}
                    className="hover:text-primary transition-colors text-left"
                  >
                    <span className="font-semibold text-foreground">{counts.following}</span>{" "}
                    <span className="text-muted-foreground">Following</span>
                  </button>
                  <div>
                    <span className="font-semibold text-foreground">{questions.length}</span>{" "}
                    <span className="text-muted-foreground">
                      {questions.length === 1 ? "Question" : "Questions"}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-foreground">{answers.length}</span>{" "}
                    <span className="text-muted-foreground">
                      {answers.length === 1 ? "Answer" : "Answers"}
                    </span>
                  </div>
                </div>

                {/* Profile vs Q&A Activity Segmented Switch */}
                <div className="inline-flex rounded-lg bg-muted p-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab("profile")}
                    className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                      activeTab === "profile"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("qa")}
                    className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap tabular-nums ${
                      activeTab === "qa"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Q&amp;A Activity ({questions.length + answers.length})
                  </button>
                </div>

                {activeTab === "profile" ? (
                  <div className="space-y-4">
                    {profile.about_me && <p className="whitespace-pre-wrap">{profile.about_me}</p>}
                    {!!profile.expertise?.length && (
                      <div className="flex flex-wrap gap-2">
                        {profile.expertise.map((item) => (
                          <Badge key={item} variant="secondary">
                            {item}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {!!experience.length && (
                      <section className="space-y-3">
                        <h2 className="text-lg font-semibold">Experience</h2>
                        {experience.map((item, i) => (
                          <div key={i} className="break-words">
                            <p className="font-medium">
                              {[item.title, item.company].filter(Boolean).join(" · ")}
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {period(item.start, item.end)}
                            </p>
                            {item.description && (
                              <p className="text-sm whitespace-pre-wrap">{item.description}</p>
                            )}
                          </div>
                        ))}
                      </section>
                    )}
                    {!!education.length && (
                      <section className="space-y-3">
                        <h2 className="text-lg font-semibold">Education</h2>
                        {education.map((item, i) => (
                          <div key={i} className="break-words">
                            <p className="font-medium">{item.school}</p>
                            <p className="text-sm text-muted-foreground">
                              {[item.degree, item.field, period(item.start, item.end)]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </div>
                        ))}
                      </section>
                    )}
                    <ProfileBadges userId={userId ?? ""} />
                    {linkGroups.map((group) => (
                      <section key={group.title} className="space-y-1">
                        <h2 className="text-lg font-semibold">{group.title}</h2>
                        {group.links.map((link) => (
                          <a
                            key={link.url}
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            className="block break-all text-primary hover:underline"
                          >
                            {link.label}: {link.url}
                          </a>
                        ))}
                      </section>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-6">
                    <section className="space-y-2.5">
                      <h2 className="text-base font-semibold">Questions Asked</h2>
                      {questions.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No questions posted yet.</p>
                      ) : (
                        <div className="space-y-2">
                          {questions.map((q) => (
                            <Link
                              key={q.id}
                              to={`/messages?tab=qa&q=${q.id}`}
                              className="block rounded-lg border border-border p-3 hover:border-primary/40 transition-colors"
                            >
                              <p className="font-medium text-sm text-foreground">{q.title}</p>
                              <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                                {q.topic} · {q.upvotes_count} upvotes · {q.answers_count} answers ·{" "}
                                {formatDistanceToNow(new Date(q.created_at), { addSuffix: true })}
                              </p>
                            </Link>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className="space-y-2.5">
                      <h2 className="text-base font-semibold">Answers Contributed</h2>
                      {answers.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No answers contributed yet.</p>
                      ) : (
                        <div className="space-y-2">
                          {answers.map((a) => (
                            <Link
                              key={a.id}
                              to={`/messages?tab=qa&q=${a.question_id}`}
                              className="block rounded-lg border border-border p-3 hover:border-primary/40 transition-colors"
                            >
                              <p className="text-sm text-foreground line-clamp-2">{a.body}</p>
                              <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                                {a.is_accepted ? "Best Answer · " : ""}
                                {a.upvotes_count} helpful votes ·{" "}
                                {formatDistanceToNow(new Date(a.created_at), { addSuffix: true })}
                              </p>
                            </Link>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </main>
      <Footer />
      <AIchatbot />
      <ReportDialog target={reportTarget} onOpenChange={(open) => !open && setReportTarget(null)} />

      {/* Followers / Following Modal */}
      <Dialog open={followModalKind !== null} onOpenChange={(open) => !open && setFollowModalKind(null)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="capitalize">
              {followModalKind === "followers" ? "Followers" : "Following"}
            </DialogTitle>
            <DialogDescription>
              {followModalKind === "followers"
                ? `Members following ${name}.`
                : `Members ${name} follows.`}
            </DialogDescription>
          </DialogHeader>
          {followModalLoading ? (
            <div className="flex items-center justify-center py-8 text-sm text-muted-foreground gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading…
            </div>
          ) : followModalMembers.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {followModalKind === "followers" ? "No followers yet." : "Not following anyone yet."}
            </p>
          ) : (
            <div className="max-h-80 overflow-y-auto divide-y divide-border/60">
              {followModalMembers.map((m) => {
                const mName = m.display_name || "Member";
                const isSelf = m.user_id === user?.id;
                const mFollowed = isFollowing(m.user_id);
                return (
                  <div key={m.user_id} className="py-2.5 flex items-center justify-between gap-2">
                    <Link
                      to={`/user/${m.user_id}`}
                      onClick={() => setFollowModalKind(null)}
                      className="flex items-center gap-2.5 min-w-0 flex-1"
                    >
                      <Avatar className="h-9 w-9 shrink-0">
                        <AvatarImage src={getEffectiveAvatarUrl(m.avatar_url, m.is_admin)} />
                        <AvatarFallback>{mName[0] || "M"}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate hover:underline flex items-center gap-1.5">
                          <span className="truncate">{mName}</span>
                          {m.is_admin && <IdeaHubAdminBadge size="xs" showLabel={false} />}
                        </p>
                        {m.background && (
                          <p className="text-xs text-muted-foreground truncate">{m.background}</p>
                        )}
                      </div>
                    </Link>
                    {!isSelf && (
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant={mFollowed ? "secondary" : "outline"}
                          size="sm"
                          className="h-7 px-2 text-xs"
                          disabled={togglingUserId === m.user_id}
                          onClick={() => void toggleFollow(m.user_id)}
                        >
                          {mFollowed ? "Following" : "Follow"}
                        </Button>
                        {!m.is_admin && (
                          <Button
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => {
                              setFollowModalKind(null);
                              navigate(`/messages?chat=${encodeURIComponent(m.user_id)}`);
                            }}
                            aria-label={`Message ${mName}`}
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </DialogContent>
      </Dialog>
      {/* Start Chat Request Dialog */}
      <Dialog open={chatRequestOpen} onOpenChange={setChatRequestOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Request chat with {name}</DialogTitle>
            <DialogDescription>
              Messages, photos, voice notes, and meeting or calendar invites can be sent once {name} accepts your chat request.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSendChatRequest} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="chat-request-note">Optional greeting note</Label>
              <Textarea
                id="chat-request-note"
                value={chatRequestNote}
                onChange={(e) => setChatRequestNote(e.target.value.slice(0, 280))}
                placeholder={`Hi ${name}, I'd love to connect and chat!`}
                rows={3}
                maxLength={280}
              />
            </div>
            <SafetyWarningBanner
              blocked={chatRequestSafety.blocked}
              checking={chatRequestSafety.checking}
              reason={chatRequestSafety.reason}
              compact
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setChatRequestOpen(false)}
                disabled={chatRequestBusy}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={chatRequestBusy || chatRequestSafety.blocked || chatRequestSafety.checking}
                className="gap-1.5"
              >
                {chatRequestBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                Send Chat Request
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default UserProfile;
