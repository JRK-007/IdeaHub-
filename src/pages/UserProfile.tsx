import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useUser } from "@clerk/react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import AIchatbot from "@/components/AIchatbot";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import { ProfileBadges } from "@/components/badges/ProfileBadges";
import { toEducation, toExperience, toLinks } from "../../supabase/functions/_shared/profileShape";
import { useSocialGraph } from "@/hooks/useSocialGraph";
import { useUserBlocks } from "@/hooks/useUserBlocks";
import { ReportDialog, type ReportTarget } from "@/components/safety/ReportDialog";
import {
  Flag,
  MessageSquare,
  MoreVertical,
  ShieldBan,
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
  const { isFollowing, toggleFollow, togglingUserId, fetchUserFollowCounts } = useSocialGraph();
  const { blockUser, isBlocked } = useUserBlocks();

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState({ followers: 0, following: 0 });
  const [questions, setQuestions] = useState<UserQuestionSummary[]>([]);
  const [answers, setAnswers] = useState<UserAnswerSummary[]>([]);
  const [activeTab, setActiveTab] = useState<"profile" | "qa">("profile");
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  const isOwnProfile = Boolean(user?.id && userId && user.id === userId);
  const followed = userId ? isFollowing(userId) : false;

  useEffect(() => {
    if (!isLoaded) return;
    let active = true;
    setLoading(true);
    (async () => {
      const targetId = userId ?? "";
      const [{ data }, followStats, { data: qRows }, { data: aRows }] = await Promise.all([
        supabase.from("public_profiles").select("*").eq("user_id", targetId).maybeSingle(),
        targetId && isSignedIn
          ? fetchUserFollowCounts(targetId)
          : Promise.resolve({ followers: 0, following: 0 }),
        targetId && isSignedIn
          ? supabase
              .from("qa_questions")
              .select("id, title, topic, answers_count, upvotes_count, created_at")
              .eq("author_id", targetId)
              .eq("is_hidden", false)
              .order("created_at", { ascending: false })
              .limit(20)
          : Promise.resolve({ data: [] }),
        targetId && isSignedIn
          ? supabase
              .from("qa_answers")
              .select("id, question_id, body, upvotes_count, is_accepted, created_at")
              .eq("author_id", targetId)
              .eq("is_hidden", false)
              .order("created_at", { ascending: false })
              .limit(20)
          : Promise.resolve({ data: [] }),
      ]);
      if (!active) return;
      setProfile(data as PublicProfile | null);
      setCounts(followStats);
      setQuestions((qRows ?? []) as UserQuestionSummary[]);
      setAnswers((aRows ?? []) as UserAnswerSummary[]);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [userId, isLoaded, isSignedIn, fetchUserFollowCounts]);

  const handleToggleFollow = async () => {
    if (!userId) return;
    const nextFollowed = await toggleFollow(userId);
    setCounts((prev) => ({
      ...prev,
      followers: Math.max(0, prev.followers + (nextFollowed === followed ? 0 : nextFollowed ? 1 : -1)),
    }));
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
                      <AvatarImage src={profile.avatar_url || ""} />
                      <AvatarFallback>{name[0]}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <h1 className="text-2xl font-bold break-words">{name}</h1>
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
                          <Button
                            size="sm"
                            className="gap-1.5"
                            onClick={() => navigate(`/messages?chat=${encodeURIComponent(userId)}`)}
                          >
                            <MessageSquare className="w-4 h-4" /> Message
                          </Button>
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
                  <div>
                    <span className="font-semibold text-foreground">{counts.followers}</span>{" "}
                    <span className="text-muted-foreground">
                      {counts.followers === 1 ? "Follower" : "Followers"}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-foreground">{counts.following}</span>{" "}
                    <span className="text-muted-foreground">Following</span>
                  </div>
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
    </div>
  );
};

export default UserProfile;
