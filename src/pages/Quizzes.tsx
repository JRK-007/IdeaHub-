import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useUser } from "@clerk/clerk-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import {
  AdminQuizManager,
} from "@/components/quizzes/AdminQuizManager";
import {
  QuizRunner,
  type GradedQuestionResult,
  type PublicQuizSummary,
  type QuizSubmitResponse,
} from "@/components/quizzes/QuizRunner";
import {
  QUIZ_CATEGORIES,
  QUIZ_DIFFICULTIES,
  formatDuration,
} from "@/lib/quizzes";
import {
  BookOpen,
  CheckCircle2,
  Coins,
  Eye,
  History,
  Play,
  RotateCcw,
  Search,
  Settings2,
  Trophy,
  X,
  XCircle,
} from "lucide-react";

interface AttemptHistoryRow {
  id: string;
  quiz_id: string;
  quiz_title: string;
  quiz_category: string;
  quiz_difficulty: string;
  correct_count: number;
  total_questions: number;
  score_percent: number;
  coins_awarded: number;
  duration_seconds: number | null;
  created_at: string;
  answers: GradedQuestionResult[];
}

interface LeaderboardRow {
  rank: number;
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  quizzes_completed: number;
  avg_score_percent: number;
  best_score_percent: number;
  total_points: number;
  best_duration_seconds: number | null;
  coins_earned: number;
  last_attempt_at: string;
}

export default function Quizzes() {
  const { user, isSignedIn } = useUser();
  const { invokeFunction } = useClerkSupabase();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<string>("browse");
  const [activeQuiz, setActiveQuiz] = useState<PublicQuizSummary | null>(null);

  // Catalog filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>("all");

  // Leaderboard scope
  const [leaderboardQuizId, setLeaderboardQuizId] = useState<string>("all");

  // Review dialog for past attempt
  const [reviewAttempt, setReviewAttempt] = useState<AttemptHistoryRow | null>(null);

  // Check admin status for showing Admin Quiz Studio tab (server enforces has_role too)
  const { data: isAdmin = false } = useQuery<boolean>({
    queryKey: ["quiz-is-admin", user?.id ?? "anon"],
    enabled: Boolean(isSignedIn && user?.id),
    queryFn: async () => {
      if (!user?.id) return false;
      const { data } = await supabase.rpc("has_role", {
        _user_id: user.id,
        _role: "admin",
      });
      return Boolean(data);
    },
  });

  // Live coin balance
  const { data: userCoins = 0 } = useQuery<number>({
    queryKey: ["user-coins-balance", user?.id ?? "anon"],
    enabled: Boolean(isSignedIn && user?.id),
    queryFn: async () => {
      const { data } = await invokeFunction<{ coins: number }>("get-user-coins");
      return Number(data?.coins ?? 0);
    },
  });

  // Published quizzes + caller's completion/claim state
  const {
    data: quizzes = [],
    isLoading: loadingQuizzes,
    isError: errorQuizzes,
    refetch: refetchQuizzes,
  } = useQuery<PublicQuizSummary[]>({
    queryKey: ["public-quizzes", user?.id ?? "anon"],
    queryFn: async () => {
      const { data: quizRows, error: qErr } = await supabase
        .from("quizzes")
        .select("id, title, description, category, difficulty, reward_coins, time_limit_seconds")
        .eq("is_published", true)
        .order("created_at", { ascending: false });

      if (qErr) throw qErr;
      const list = quizRows ?? [];
      if (list.length === 0) return [];

      const quizIds = list.map((q) => q.id);

      const { data: questionRows, error: qqErr } = await supabase
        .from("quiz_questions")
        .select("quiz_id")
        .in("quiz_id", quizIds);

      if (qqErr) throw qqErr;

      const countMap = new Map<string, number>();
      for (const row of questionRows ?? []) {
        countMap.set(row.quiz_id, (countMap.get(row.quiz_id) ?? 0) + 1);
      }

      const claimedSet = new Set<string>();
      const bestScoreMap = new Map<string, number>();

      if (user?.id) {
        const [{ data: awardRows }, { data: attemptRows }] = await Promise.all([
          supabase
            .from("quiz_coin_awards")
            .select("quiz_id")
            .eq("user_id", user.id),
          supabase
            .from("quiz_attempts")
            .select("quiz_id, score_percent")
            .eq("user_id", user.id),
        ]);

        for (const a of awardRows ?? []) claimedSet.add(a.quiz_id);
        for (const att of attemptRows ?? []) {
          const prev = bestScoreMap.get(att.quiz_id) ?? -1;
          if (att.score_percent > prev) bestScoreMap.set(att.quiz_id, att.score_percent);
        }
      }

      return list
        .filter((q) => (countMap.get(q.id) ?? 0) > 0)
        .map((q) => ({
          ...q,
          question_count: countMap.get(q.id) ?? 0,
          already_claimed_coins: claimedSet.has(q.id),
          best_score_percent: bestScoreMap.get(q.id) ?? null,
        }));
    },
  });

  // Attempt history for current user
  const {
    data: attempts = [],
    isLoading: loadingAttempts,
    refetch: refetchAttempts,
  } = useQuery<AttemptHistoryRow[]>({
    queryKey: ["quiz-attempts", user?.id ?? "anon"],
    enabled: Boolean(isSignedIn && user?.id),
    queryFn: async () => {
      if (!user?.id) return [];
      const { data: rows, error } = await supabase
        .from("quiz_attempts")
        .select(
          "id, quiz_id, answers, correct_count, total_questions, score_percent, coins_awarded, duration_seconds, created_at",
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(100);

      if (error) throw error;
      const attemptList = rows ?? [];
      if (attemptList.length === 0) return [];

      const qIds = Array.from(new Set(attemptList.map((a) => a.quiz_id)));
      const { data: qMeta } = await supabase
        .from("quizzes")
        .select("id, title, category, difficulty")
        .in("id", qIds);

      const metaMap = new Map<string, { title: string; category: string; difficulty: string }>();
      for (const m of qMeta ?? []) {
        metaMap.set(m.id, { title: m.title, category: m.category, difficulty: m.difficulty });
      }

      return attemptList.map((a) => {
        const meta = metaMap.get(a.quiz_id);
        return {
          id: a.id,
          quiz_id: a.quiz_id,
          quiz_title: meta?.title ?? "Quiz",
          quiz_category: meta?.category ?? "General",
          quiz_difficulty: meta?.difficulty ?? "—",
          correct_count: a.correct_count,
          total_questions: a.total_questions,
          score_percent: a.score_percent,
          coins_awarded: a.coins_awarded,
          duration_seconds: a.duration_seconds,
          created_at: a.created_at,
          answers: Array.isArray(a.answers) ? (a.answers as unknown as GradedQuestionResult[]) : [],
        };
      });
    },
  });

  // Leaderboard via SECURITY DEFINER RPC
  const {
    data: leaderboard = [],
    isLoading: loadingLeaderboard,
    refetch: refetchLeaderboard,
  } = useQuery<LeaderboardRow[]>({
    queryKey: ["quiz-leaderboard", leaderboardQuizId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_quiz_leaderboard", {
        p_quiz_id: leaderboardQuizId === "all" ? null : leaderboardQuizId,
        p_limit: 50,
      });
      if (error) throw error;
      return (data ?? []) as LeaderboardRow[];
    },
  });

  const filteredQuizzes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return quizzes.filter((item) => {
      if (selectedCategory !== "all" && item.category !== selectedCategory) return false;
      if (selectedDifficulty !== "all" && item.difficulty !== selectedDifficulty) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.description ?? "").toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [quizzes, searchQuery, selectedCategory, selectedDifficulty]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    selectedCategory !== "all" ||
    selectedDifficulty !== "all";

  const clearFilters = () => {
    setSearchQuery("");
    setSelectedCategory("all");
    setSelectedDifficulty("all");
  };

  const handleQuizCompleted = (result: QuizSubmitResponse) => {
    queryClient.setQueryData<number>(["user-coins-balance", user?.id ?? "anon"], result.totalCoins);
    void refetchQuizzes();
    void refetchAttempts();
    void refetchLeaderboard();
  };

  const handleAdminQuizzesChanged = () => {
    void refetchQuizzes();
    void refetchLeaderboard();
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="flex-1 container mx-auto px-4 py-8 max-w-6xl space-y-6">
        {activeQuiz ? (
          <QuizRunner
            quiz={activeQuiz}
            onExit={() => setActiveQuiz(null)}
            onCompleted={handleQuizCompleted}
            onViewLeaderboard={() => {
              setActiveQuiz(null);
              setActiveTab("leaderboard");
            }}
          />
        ) : (
          <>
            {/* Top Bar */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border pb-6">
              <div className="space-y-1.5">
                <p className="text-xs uppercase tracking-widest text-muted-foreground">
                  IdeaHub+ · Assessments
                </p>
                <h1 className="text-3xl font-bold tracking-tight">Interactive Quizzes</h1>
                <p className="text-sm text-muted-foreground max-w-2xl">
                  Test your knowledge across categories and difficulty levels. Answers are scored
                  server-side, and each quiz awards coins once per account.
                </p>
              </div>

              {isSignedIn && (
                <div className="flex items-center gap-4 rounded-lg border border-border bg-card px-4 py-2.5 text-sm tabular-nums shrink-0">
                  <div className="flex items-center gap-1.5">
                    <Coins className="h-4 w-4 text-amber-500" />
                    <span className="font-semibold">{userCoins}</span>
                    <span className="text-xs text-muted-foreground">coins</span>
                  </div>
                  <span className="text-border">|</span>
                  <div className="text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">{attempts.length}</span>{" "}
                    {attempts.length === 1 ? "attempt" : "attempts"}
                  </div>
                </div>
              )}
            </div>

            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
              <TabsList className="flex-wrap h-auto">
                <TabsTrigger value="browse" className="gap-1.5">
                  <BookOpen className="h-4 w-4" />
                  Browse Quizzes
                </TabsTrigger>
                <TabsTrigger value="history" className="gap-1.5">
                  <History className="h-4 w-4" />
                  Attempt History
                </TabsTrigger>
                <TabsTrigger value="leaderboard" className="gap-1.5">
                  <Trophy className="h-4 w-4" />
                  Leaderboard
                </TabsTrigger>
                {isAdmin && (
                  <TabsTrigger value="admin" className="gap-1.5">
                    <Settings2 className="h-4 w-4" />
                    Admin Quiz Studio
                  </TabsTrigger>
                )}
              </TabsList>

              {/* 1. Browse Quizzes Tab */}
              <TabsContent value="browse" className="space-y-5">
                <div className="rounded-lg border border-border bg-card p-4 space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="relative md:col-span-5">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search quizzes by title or topic…"
                        className="pl-9"
                        aria-label="Search quizzes"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                        <SelectTrigger aria-label="Filter by category">
                          <SelectValue placeholder="All Categories" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Categories</SelectItem>
                          {QUIZ_CATEGORIES.map((cat) => (
                            <SelectItem key={cat} value={cat}>
                              {cat}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="md:col-span-3">
                      <Select value={selectedDifficulty} onValueChange={setSelectedDifficulty}>
                        <SelectTrigger aria-label="Filter by difficulty">
                          <SelectValue placeholder="All Difficulties" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Difficulties</SelectItem>
                          {QUIZ_DIFFICULTIES.map((diff) => (
                            <SelectItem key={diff} value={diff}>
                              {diff}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="md:col-span-1 flex items-center justify-end">
                      {hasActiveFilters && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={clearFilters}
                          className="w-full md:w-auto text-muted-foreground"
                        >
                          <X className="h-4 w-4 mr-1" />
                          Reset
                        </Button>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-muted-foreground tabular-nums">
                    {loadingQuizzes
                      ? "Loading quizzes…"
                      : `${filteredQuizzes.length} ${
                          filteredQuizzes.length === 1 ? "quiz" : "quizzes"
                        } available`}
                  </p>
                </div>

                {loadingQuizzes ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {Array.from({ length: 4 }).map((_, idx) => (
                      <div key={idx} className="rounded-lg border border-border bg-card p-5 space-y-3">
                        <Skeleton className="h-5 w-3/4" />
                        <Skeleton className="h-3.5 w-1/2" />
                        <Skeleton className="h-10 w-full" />
                        <Skeleton className="h-8 w-32" />
                      </div>
                    ))}
                  </div>
                ) : errorQuizzes ? (
                  <div className="rounded-lg border border-border bg-card p-8 text-center space-y-3">
                    <p className="text-sm text-muted-foreground">
                      Could not load quizzes right now.
                    </p>
                    <Button variant="outline" size="sm" onClick={() => void refetchQuizzes()}>
                      Try Again
                    </Button>
                  </div>
                ) : filteredQuizzes.length === 0 ? (
                  <div className="rounded-lg border border-border bg-card p-10 text-center space-y-3">
                    <BookOpen className="h-8 w-8 text-muted-foreground mx-auto" />
                    <div className="space-y-1">
                      <h2 className="text-base font-semibold">
                        {hasActiveFilters
                          ? "No quizzes match these filters"
                          : "No published quizzes yet"}
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        {hasActiveFilters
                          ? "Try clearing your search or selecting another category/difficulty."
                          : "Administrators can publish new quizzes in the Admin Quiz Studio."}
                      </p>
                    </div>
                    {hasActiveFilters && (
                      <Button variant="outline" size="sm" onClick={clearFilters}>
                        Clear Filters
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredQuizzes.map((qz) => (
                      <article
                        key={qz.id}
                        className="rounded-lg border border-border bg-card p-5 flex flex-col justify-between gap-4 transition-colors hover:border-foreground/25"
                      >
                        <div className="space-y-2">
                          <h2 className="text-lg font-semibold leading-snug text-foreground">
                            {qz.title}
                          </h2>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            <span className="font-medium text-foreground">{qz.category}</span>
                            {" · "}
                            <span>{qz.difficulty}</span>
                            {" · "}
                            <span>{qz.question_count} questions</span>
                            {qz.time_limit_seconds ? (
                              <>
                                {" · "}
                                <span>{formatDuration(qz.time_limit_seconds)}</span>
                              </>
                            ) : null}
                          </p>
                          {qz.description && (
                            <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
                              {qz.description}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
                          <div className="text-xs text-muted-foreground tabular-nums space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <Coins className="h-3.5 w-3.5 text-amber-500" />
                              {qz.already_claimed_coins ? (
                                <span>+{qz.reward_coins} coins claimed</span>
                              ) : (
                                <span className="font-medium text-foreground">
                                  +{qz.reward_coins} coins on first completion
                                </span>
                              )}
                            </div>
                            {qz.best_score_percent !== null && (
                              <p>
                                Best score:{" "}
                                <span className="font-medium text-foreground">
                                  {qz.best_score_percent}%
                                </span>
                              </p>
                            )}
                          </div>

                          <Button
                            size="sm"
                            onClick={() => setActiveQuiz(qz)}
                            className="gap-1.5 shrink-0"
                          >
                            {qz.best_score_percent !== null ? (
                              <RotateCcw className="h-3.5 w-3.5" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                            {qz.best_score_percent !== null ? "Retake Quiz" : "Start Quiz"}
                          </Button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </TabsContent>

              {/* 2. Attempt History Tab */}
              <TabsContent value="history" className="space-y-4">
                {!isSignedIn ? (
                  <div className="rounded-lg border border-border bg-card p-8 text-center space-y-3">
                    <History className="h-8 w-8 text-muted-foreground mx-auto" />
                    <p className="text-sm text-muted-foreground">
                      Sign in to view your server-scored quiz attempts and earned coin history.
                    </p>
                    <Link to="/sign-in">
                      <Button size="sm">Sign In</Button>
                    </Link>
                  </div>
                ) : loadingAttempts ? (
                  <div className="space-y-3">
                    {Array.from({ length: 4 }).map((_, idx) => (
                      <Skeleton key={idx} className="h-16 w-full rounded-lg" />
                    ))}
                  </div>
                ) : attempts.length === 0 ? (
                  <div className="rounded-lg border border-border bg-card p-10 text-center space-y-3">
                    <History className="h-8 w-8 text-muted-foreground mx-auto" />
                    <div className="space-y-1">
                      <h2 className="text-base font-semibold">No quiz attempts yet</h2>
                      <p className="text-sm text-muted-foreground">
                        Complete a quiz to record your score and earn one-time coin rewards.
                      </p>
                    </div>
                    <Button size="sm" onClick={() => setActiveTab("browse")}>
                      Browse Quizzes
                    </Button>
                  </div>
                ) : (
                  <div className="rounded-lg border border-border bg-card overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="border-b border-border bg-muted/30 text-xs text-muted-foreground">
                          <tr>
                            <th className="text-left font-medium px-4 py-3">Quiz</th>
                            <th className="text-left font-medium px-4 py-3">Category · Level</th>
                            <th className="text-right font-medium px-4 py-3">Score</th>
                            <th className="text-right font-medium px-4 py-3">Duration</th>
                            <th className="text-right font-medium px-4 py-3">Coins</th>
                            <th className="text-right font-medium px-4 py-3">Completed</th>
                            <th className="text-right font-medium px-4 py-3">Review</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border tabular-nums">
                          {attempts.map((att) => (
                            <tr key={att.id} className="hover:bg-muted/20">
                              <td className="px-4 py-3 font-medium text-foreground">
                                {att.quiz_title}
                              </td>
                              <td className="px-4 py-3 text-xs text-muted-foreground">
                                {att.quiz_category} · {att.quiz_difficulty}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold">
                                {att.score_percent}% ({att.correct_count}/{att.total_questions})
                              </td>
                              <td className="px-4 py-3 text-right text-muted-foreground">
                                {formatDuration(att.duration_seconds)}
                              </td>
                              <td className="px-4 py-3 text-right">
                                {att.coins_awarded > 0 ? `+${att.coins_awarded}` : "0"}
                              </td>
                              <td className="px-4 py-3 text-right text-xs text-muted-foreground">
                                {new Date(att.created_at).toLocaleDateString()}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setReviewAttempt(att)}
                                  className="gap-1"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  Review
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </TabsContent>

              {/* 3. Leaderboard Tab */}
              <TabsContent value="leaderboard" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
                  <div>
                    <h2 className="text-base font-semibold">Leaderboard</h2>
                    <p className="text-xs text-muted-foreground">
                      Rankings use each learner&apos;s best verified score per published quiz.
                    </p>
                  </div>

                  <div className="w-full sm:w-72">
                    <Select value={leaderboardQuizId} onValueChange={setLeaderboardQuizId}>
                      <SelectTrigger aria-label="Select leaderboard scope">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Overall Leaderboard (All Quizzes)</SelectItem>
                        {quizzes.map((qz) => (
                          <SelectItem key={qz.id} value={qz.id}>
                            {qz.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {loadingLeaderboard ? (
                  <div className="space-y-3">
                    {Array.from({ length: 5 }).map((_, idx) => (
                      <Skeleton key={idx} className="h-14 w-full rounded-lg" />
                    ))}
                  </div>
                ) : leaderboard.length === 0 ? (
                  <div className="rounded-lg border border-border bg-card p-10 text-center space-y-3">
                    <Trophy className="h-8 w-8 text-muted-foreground mx-auto" />
                    <div className="space-y-1">
                      <h3 className="text-base font-semibold">No leaderboard entries yet</h3>
                      <p className="text-sm text-muted-foreground">
                        Be the first to complete a quiz and claim the top spot.
                      </p>
                    </div>
                    <Button size="sm" onClick={() => setActiveTab("browse")}>
                      Take a Quiz
                    </Button>
                  </div>
                ) : (
                  <div className="rounded-lg border border-border bg-card overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="border-b border-border bg-muted/30 text-xs text-muted-foreground">
                          <tr>
                            <th className="text-left font-medium px-4 py-3 w-16">Rank</th>
                            <th className="text-left font-medium px-4 py-3">Learner</th>
                            <th className="text-right font-medium px-4 py-3">
                              {leaderboardQuizId === "all" ? "Quizzes" : "Best Score"}
                            </th>
                            <th className="text-right font-medium px-4 py-3">Avg Accuracy</th>
                            <th className="text-right font-medium px-4 py-3">Points</th>
                            <th className="text-right font-medium px-4 py-3">Quiz Coins</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border tabular-nums">
                          {leaderboard.map((row) => {
                            const isSelf = Boolean(user?.id && row.user_id === user.id);
                            return (
                              <tr
                                key={row.user_id}
                                className={
                                  isSelf ? "bg-primary/5 font-medium" : "hover:bg-muted/20"
                                }
                              >
                                <td className="px-4 py-3 font-semibold">#{row.rank}</td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-2.5">
                                    <Avatar className="h-7 w-7">
                                      <AvatarImage src={row.avatar_url ?? undefined} alt={row.display_name} />
                                      <AvatarFallback className="text-xs">
                                        {row.display_name.slice(0, 2).toUpperCase()}
                                      </AvatarFallback>
                                    </Avatar>
                                    <span className="truncate max-w-[200px]">
                                      {row.display_name}
                                      {isSelf ? " (You)" : ""}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-right">
                                  {leaderboardQuizId === "all"
                                    ? row.quizzes_completed
                                    : `${row.best_score_percent}%`}
                                </td>
                                <td className="px-4 py-3 text-right">{row.avg_score_percent}%</td>
                                <td className="px-4 py-3 text-right font-semibold">
                                  {row.total_points}
                                </td>
                                <td className="px-4 py-3 text-right text-muted-foreground">
                                  {row.coins_earned}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </TabsContent>

              {/* 4. Admin Quiz Studio Tab */}
              {isAdmin && (
                <TabsContent value="admin">
                  <AdminQuizManager onChanged={handleAdminQuizzesChanged} />
                </TabsContent>
              )}
            </Tabs>
          </>
        )}
      </main>

      <Footer />

      {/* Past Attempt Review Modal */}
      <Dialog
        open={Boolean(reviewAttempt)}
        onOpenChange={(open) => {
          if (!open) setReviewAttempt(null);
        }}
      >
        <DialogContent className="sm:max-w-[680px] max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{reviewAttempt?.quiz_title}</DialogTitle>
            <DialogDescription className="tabular-nums">
              Scored {reviewAttempt?.score_percent}% ({reviewAttempt?.correct_count}/
              {reviewAttempt?.total_questions} correct) ·{" "}
              {formatDuration(reviewAttempt?.duration_seconds)} ·{" "}
              {reviewAttempt ? new Date(reviewAttempt.created_at).toLocaleString() : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {(reviewAttempt?.answers ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Detailed question breakdown unavailable for this attempt.
              </p>
            ) : (
              reviewAttempt?.answers.map((r, idx) => (
                <div
                  key={r.questionId ?? idx}
                  className="rounded-md border border-border bg-muted/20 p-4 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium text-sm text-foreground">
                      Q{idx + 1}. {r.prompt}
                    </p>
                    {r.isCorrect ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 shrink-0 font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Correct
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-destructive shrink-0 font-medium">
                        <XCircle className="h-3.5 w-3.5" />
                        Incorrect
                      </span>
                    )}
                  </div>
                  <p className="text-muted-foreground">
                    <span className="font-medium text-foreground">Your answer:</span>{" "}
                    {r.options?.[r.selectedIndex] ?? "—"}
                  </p>
                  {!r.isCorrect && (
                    <p className="text-muted-foreground">
                      <span className="font-medium text-foreground">Correct answer:</span>{" "}
                      {r.options?.[r.correctIndex] ?? "—"}
                    </p>
                  )}
                  {r.explanation && (
                    <p className="text-muted-foreground pt-1 border-t border-border">
                      {r.explanation}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
