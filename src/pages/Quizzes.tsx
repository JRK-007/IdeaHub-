import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useUser, useAuth } from "@clerk/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/components/ui/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { useAiQuota } from "@/hooks/useAiQuota";
import { AdminQuizManager } from "@/components/quizzes/AdminQuizManager";
import { CreateAiQuizDialog } from "@/components/quizzes/CreateAiQuizDialog";
import {
  ProctorEventsLog,
  type ProctorEventRecord,
} from "@/components/proctoring/ProctoredExamWrapper";
import {
  QuizRunner,
  type GradedQuestionResult,
  type PublicQuizSummary,
  type QuizSubmitResponse,
} from "@/components/quizzes/QuizRunner";
import {
  AI_QUIZ_DISCLAIMER,
  QUIZ_CATEGORIES,
  QUIZ_DIFFICULTIES,
  formatDuration,
  rankQuizzesByInterests,
  splitExplanationAndSource,
} from "@/lib/quizzes";
import { FlashcardStudyMode, type StudyCardItem } from "@/components/quizzes/FlashcardStudyMode";
import {
  buildQuizStudyNotesText,
  loadBookmarkedQuestions,
  loadMasteredMistakeIds,
  saveMasteredMistakeIds,
  toggleBookmarkedQuestion,
  triggerTextDownload,
  type BookmarkedQuizQuestion,
} from "@/lib/quizBookmarks";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Brain,
  CheckCircle2,
  Coins,
  Download,
  Eye,
  Flag,
  History,
  Loader2,
  Lock,
  Play,
  RotateCcw,
  Search,
  Settings2,
  Sparkles,
  Trash2,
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
  is_ai_generated: boolean;
  correct_count: number;
  total_questions: number;
  score_percent: number;
  coins_awarded: number;
  duration_seconds: number | null;
  created_at: string;
  submission_reason: string | null;
  violation_count: number;
  proctor_events: ProctorEventRecord[];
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
  const { getToken } = useAuth();
  const { invokeFunction } = useClerkSupabase();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const aiQuizQuota = useAiQuota("quiz_generate");

  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<string>("browse");
  const [activeQuiz, setActiveQuiz] = useState<PublicQuizSummary | null>(null);
  const [createAiOpen, setCreateAiOpen] = useState(false);
  const [prefillAiTopic, setPrefillAiTopic] = useState<string>("");
  const autoRestoredSessionRef = useRef(false);

  const openAiQuizForTopic = useCallback((topicText: string) => {
    setPrefillAiTopic(topicText.trim());
    setCreateAiOpen(true);
  }, []);

  const openQuiz = useCallback(
    (qz: PublicQuizSummary) => {
      setActiveQuiz(qz);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set("quiz", qz.id);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const closeQuiz = useCallback(() => {
    setActiveQuiz(null);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("quiz");
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  // Catalog filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDomain, setSelectedDomain] = useState<string>("all");
  const [selectedLevel, setSelectedLevel] = useState<string>("all");
  const [onlyMatchedInterests, setOnlyMatchedInterests] = useState(false);

  // Private AI quiz delete confirmation
  const [deleteAiTarget, setDeleteAiTarget] = useState<PublicQuizSummary | null>(null);
  const [deletingAi, setDeletingAi] = useState(false);

  // Leaderboard scope
  const [leaderboardQuizId, setLeaderboardQuizId] = useState<string>("all");

  // Review dialog for past attempt + reporting from review modal
  const [reviewAttempt, setReviewAttempt] = useState<AttemptHistoryRow | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    quizId: string;
    questionId: string;
    prompt: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState("Marked answer key is incorrect");
  const [reporting, setReporting] = useState(false);
  const [reportedIds, setReportedIds] = useState<Record<string, boolean>>({});

  // Study Lab state (bookmarks, mastered mistakes, flashcard view)
  const [bookmarks, setBookmarks] = useState<BookmarkedQuizQuestion[]>(() =>
    loadBookmarkedQuestions(user?.id),
  );
  const [masteredIds, setMasteredIds] = useState<string[]>(() =>
    loadMasteredMistakeIds(user?.id),
  );
  const [studyLabMode, setStudyLabMode] = useState<"mistakes" | "bookmarks">("mistakes");

  useEffect(() => {
    setBookmarks(loadBookmarkedQuestions(user?.id));
    setMasteredIds(loadMasteredMistakeIds(user?.id));
  }, [user?.id]);

  // Member interests from profiles.expertise
  const { data: userInterests = [] } = useQuery<string[]>({
    queryKey: ["quiz-user-interests", user?.id ?? "anon"],
    enabled: Boolean(isSignedIn && user?.id),
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await supabase
        .from("profiles")
        .select("expertise")
        .eq("user_id", user.id)
        .maybeSingle();
      return Array.isArray(data?.expertise)
        ? data.expertise.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        : [];
    },
  });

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

  // Curated published quizzes + caller's private AI quizzes (strictly enforced by RLS)
  const {
    data: allAccessibleQuizzes = [],
    isLoading: loadingQuizzes,
    isError: errorQuizzes,
    refetch: refetchQuizzes,
  } = useQuery<PublicQuizSummary[]>({
    queryKey: ["public-quizzes", user?.id ?? "anon"],
    queryFn: async () => {
      let query = supabase
        .from("quizzes")
        .select(
          "id, title, description, category, difficulty, domain_tags, reward_coins, time_limit_seconds, is_published, is_ai_generated, source_type, source_label, created_by",
        )
        .neq("quiz_kind", "placement_mock")
        .order("created_at", { ascending: false });

      if (user?.id) {
        query = query.or(
          `and(is_published.eq.true,is_ai_generated.eq.false),and(is_ai_generated.eq.true,created_by.eq.${user.id})`,
        );
      } else {
        query = query.eq("is_published", true).eq("is_ai_generated", false);
      }

      const { data: quizRows, error: qErr } = await query;
      if (qErr) throw qErr;
      const list = quizRows ?? [];
      let remoteList: PublicQuizSummary[] = [];
      if (quizIds.length > 0) {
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
            supabase.from("quiz_coin_awards").select("quiz_id").eq("user_id", user.id),
            supabase.from("quiz_attempts").select("quiz_id, score_percent").eq("user_id", user.id),
          ]);

          for (const a of awardRows ?? []) claimedSet.add(a.quiz_id);
          for (const att of attemptRows ?? []) {
            const prev = bestScoreMap.get(att.quiz_id) ?? -1;
            if (att.score_percent > prev) bestScoreMap.set(att.quiz_id, att.score_percent);
          }
        }

        remoteList = list
          .filter((q) => (countMap.get(q.id) ?? 0) > 0)
          .map((q) => ({
            id: q.id,
            title: q.title,
            description: q.description,
            category: q.category,
            difficulty: q.difficulty,
            domain_tags: Array.isArray(q.domain_tags) ? q.domain_tags : [],
            reward_coins: q.reward_coins,
            time_limit_seconds: q.time_limit_seconds,
            is_ai_generated: Boolean(q.is_ai_generated),
            source_type: q.source_type,
            source_label: q.source_label,
            question_count: countMap.get(q.id) ?? 0,
            already_claimed_coins: claimedSet.has(q.id),
            best_score_percent: bestScoreMap.get(q.id) ?? null,
          }));
      }

      let localAiList: PublicQuizSummary[] = [];
      if (user?.id) {
        try {
          const token = await getToken();
          if (token) {
            const localRes = await fetch("/api/quizzes/local", {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (localRes.ok) {
              const localPayload = (await localRes.json()) as {
                quizzes?: PublicQuizSummary[];
              };
              if (Array.isArray(localPayload.quizzes)) {
                localAiList = localPayload.quizzes;
              }
            }
          }
        } catch {
          // Best-effort local private quizzes
        }
      }

      return [...localAiList, ...remoteList];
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

      let localAttempts: AttemptHistoryRow[] = [];
      try {
        const token = await getToken();
        if (token) {
          const localRes = await fetch("/api/quizzes/local", {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (localRes.ok) {
            const payload = (await localRes.json()) as {
              attempts?: AttemptHistoryRow[];
            };
            if (Array.isArray(payload.attempts)) {
              localAttempts = payload.attempts;
            }
          }
        }
      } catch {
        // Ignore local attempt fetch failure
      }

      const { data: rows, error } = await supabase
        .from("quiz_attempts")
        .select(
          "id, quiz_id, answers, correct_count, total_questions, score_percent, coins_awarded, duration_seconds, created_at, submission_reason, violation_count, proctor_events",
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(100);

      if (error) throw error;
      const attemptList = rows ?? [];
      if (attemptList.length === 0) return localAttempts;

      const qIds = Array.from(new Set(attemptList.map((a) => a.quiz_id)));
      const { data: qMeta } = await supabase
        .from("quizzes")
        .select("id, title, category, difficulty, is_ai_generated")
        .in("id", qIds);

      const metaMap = new Map<
        string,
        { title: string; category: string; difficulty: string; is_ai_generated: boolean }
      >();
      for (const m of qMeta ?? []) {
        metaMap.set(m.id, {
          title: m.title,
          category: m.category,
          difficulty: m.difficulty,
          is_ai_generated: Boolean(m.is_ai_generated),
        });
      }

      const remoteAttempts = attemptList.map((a) => {
        const meta = metaMap.get(a.quiz_id);
        return {
          id: a.id,
          quiz_id: a.quiz_id,
          quiz_title: meta?.title ?? "Quiz",
          quiz_category: meta?.category ?? "General",
          quiz_difficulty: meta?.difficulty ?? "—",
          is_ai_generated: Boolean(meta?.is_ai_generated),
          correct_count: a.correct_count,
          total_questions: a.total_questions,
          score_percent: a.score_percent,
          coins_awarded: a.coins_awarded,
          duration_seconds: a.duration_seconds,
          created_at: a.created_at,
          submission_reason: a.submission_reason ?? "manual",
          violation_count: typeof a.violation_count === "number" ? a.violation_count : 0,
          proctor_events: Array.isArray(a.proctor_events)
            ? (a.proctor_events as unknown as ProctorEventRecord[])
            : [],
          answers: Array.isArray(a.answers) ? (a.answers as unknown as GradedQuestionResult[]) : [],
        };
      });

      return [...localAttempts, ...remoteAttempts].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
    },
  });

  // Look up any live in-progress proctored session so page refresh always resumes it
  const { data: activeInProgressQuizId = null } = useQuery<string | null>({
    queryKey: ["quiz-active-session-id", user?.id ?? "anon"],
    enabled: Boolean(isSignedIn && user?.id),
    queryFn: async () => {
      if (!user?.id) return null;
      try {
        const token = await getToken();
        if (token) {
          const localRes = await fetch("/api/quizzes/local", {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (localRes.ok) {
            const payload = (await localRes.json()) as { activeQuizId?: string | null };
            if (payload.activeQuizId) return payload.activeQuizId;
          }
        }
      } catch {
        // Fallback to Supabase check
      }
      const { data } = await supabase
        .from("quiz_sessions")
        .select("quiz_id")
        .eq("user_id", user.id)
        .eq("status", "in_progress")
        .gt("ends_at", new Date().toISOString())
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data?.quiz_id ?? null;
    },
  });

  const urlQuizId = searchParams.get("quiz");

  useEffect(() => {
    if (activeQuiz || allAccessibleQuizzes.length === 0) return;

    if (urlQuizId) {
      const matchedFromUrl = allAccessibleQuizzes.find((q) => q.id === urlQuizId);
      if (matchedFromUrl) {
        setActiveQuiz(matchedFromUrl);
        return;
      }
    }

    if (activeInProgressQuizId && !autoRestoredSessionRef.current) {
      const matchedActive = allAccessibleQuizzes.find((q) => q.id === activeInProgressQuizId);
      if (matchedActive) {
        autoRestoredSessionRef.current = true;
        openQuiz(matchedActive);
      }
    }
  }, [activeQuiz, allAccessibleQuizzes, urlQuizId, activeInProgressQuizId, openQuiz]);

  // Leaderboard via SECURITY DEFINER RPC (excludes AI quizzes)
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

  const publishedQuizzes = useMemo(
    () => allAccessibleQuizzes.filter((q) => !q.is_ai_generated),
    [allAccessibleQuizzes],
  );

  const privateAiQuizzes = useMemo(
    () => allAccessibleQuizzes.filter((q) => q.is_ai_generated),
    [allAccessibleQuizzes],
  );

  // Rank published quizzes with member's profile interests first
  const rankedPublishedQuizzes = useMemo(
    () => rankQuizzesByInterests(publishedQuizzes, userInterests),
    [publishedQuizzes, userInterests],
  );

  const rankedPrivateAiQuizzes = useMemo(
    () => rankQuizzesByInterests(privateAiQuizzes, userInterests),
    [privateAiQuizzes, userInterests],
  );

  const filterQuizList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return <
      T extends PublicQuizSummary & { interestScore: number; matchedInterests: string[] },
    >(
      list: T[],
    ) =>
      list.filter((item) => {
        if (selectedDomain !== "all" && item.category !== selectedDomain) return false;
        if (selectedLevel !== "all" && item.difficulty !== selectedLevel) return false;
        if (onlyMatchedInterests && item.interestScore <= 0) return false;
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          (item.description ?? "").toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          (item.source_label ?? "").toLowerCase().includes(q) ||
          (item.domain_tags ?? []).some((tag) => tag.toLowerCase().includes(q))
        );
      });
  }, [searchQuery, selectedDomain, selectedLevel, onlyMatchedInterests]);

  const filteredPublished = useMemo(
    () => filterQuizList(rankedPublishedQuizzes),
    [filterQuizList, rankedPublishedQuizzes],
  );

  const filteredPrivateAi = useMemo(
    () => filterQuizList(rankedPrivateAiQuizzes),
    [filterQuizList, rankedPrivateAiQuizzes],
  );

  const hasInterestMatches = rankedPublishedQuizzes.some((q) => q.interestScore > 0);
  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    selectedDomain !== "all" ||
    selectedLevel !== "all" ||
    onlyMatchedInterests;

  const clearFilters = () => {
    setSearchQuery("");
    setSelectedDomain("all");
    setSelectedLevel("all");
    setOnlyMatchedInterests(false);
  };

  const handleQuizCompleted = (result: QuizSubmitResponse) => {
    queryClient.setQueryData<number>(["user-coins-balance", user?.id ?? "anon"], result.totalCoins);
    setBookmarks(loadBookmarkedQuestions(user?.id));
    void refetchQuizzes();
    void refetchAttempts();
    void queryClient.invalidateQueries({ queryKey: ["quiz-active-session-id"] });
    if (!result.isAiGenerated) {
      void refetchLeaderboard();
    }
  };

  // Compute weak-topic analytics & unique mistake flashcards from attempt history
  const { mistakeCards, domainStats, weakestDomain, overallAccuracy } = useMemo(() => {
    const masteredSet = new Set(masteredIds);
    const seenPrompts = new Set<string>();
    const mistakes: StudyCardItem[] = [];
    const byDomain = new Map<string, { attempts: number; totalCorrect: number; totalQuestions: number }>();

    for (const att of attempts) {
      const cat = att.quiz_category || "General";
      const cur = byDomain.get(cat) ?? { attempts: 0, totalCorrect: 0, totalQuestions: 0 };
      cur.attempts += 1;
      cur.totalCorrect += Number(att.correct_count || 0);
      cur.totalQuestions += Number(att.total_questions || 0);
      byDomain.set(cat, cur);

      for (const ans of att.answers ?? []) {
        if (!ans.isCorrect) {
          const id = ans.questionId || `${att.quiz_id}-${ans.prompt.slice(0, 32)}`;
          const promptKey = ans.prompt.trim().toLowerCase();
          if (!masteredSet.has(id) && !seenPrompts.has(promptKey)) {
            seenPrompts.add(promptKey);
            mistakes.push({
              id,
              quizTitle: att.quiz_title,
              category: cat,
              prompt: ans.prompt,
              options: ans.options ?? [],
              correctIndex: ans.correctIndex,
              explanation: ans.explanation,
            });
          }
        }
      }
    }

    const stats = Array.from(byDomain.entries())
      .map(([domain, v]) => ({
        domain,
        attempts: v.attempts,
        accuracy: v.totalQuestions > 0 ? Math.round((v.totalCorrect / v.totalQuestions) * 100) : 0,
        totalQuestions: v.totalQuestions,
      }))
      .sort((a, b) => a.accuracy - b.accuracy);

    const totalQ = stats.reduce((s, d) => s + d.totalQuestions, 0);
    const totalCorrect = Array.from(byDomain.values()).reduce((s, d) => s + d.totalCorrect, 0);
    const overall = totalQ > 0 ? Math.round((totalCorrect / totalQ) * 100) : 0;

    return {
      mistakeCards: mistakes,
      domainStats: stats,
      weakestDomain: stats[0] && stats[0].accuracy < 85 ? stats[0] : null,
      overallAccuracy: overall,
    };
  }, [attempts, masteredIds]);

  const bookmarkCards: StudyCardItem[] = useMemo(
    () =>
      bookmarks.map((b) => ({
        id: b.id,
        quizTitle: b.quizTitle,
        category: b.category,
        prompt: b.prompt,
        options: b.options,
        correctIndex: b.correctIndex,
        explanation: b.explanation,
      })),
    [bookmarks],
  );

  const handleAdminQuizzesChanged = () => {
    void refetchQuizzes();
    void refetchLeaderboard();
  };

  const handleAiQuizCreated = (created: PublicQuizSummary) => {
    void refetchQuizzes();
    void aiQuizQuota.refresh();
    openQuiz(created);
  };

  const handleDeletePrivateAiQuiz = async () => {
    if (!deleteAiTarget) return;
    setDeletingAi(true);
    try {
      if (deleteAiTarget.id.startsWith("local-ai-")) {
        const token = await getToken();
        if (!token) throw new Error("Sign in required.");
        const res = await fetch(`/api/quizzes/local/${encodeURIComponent(deleteAiTarget.id)}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });
        const payload = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
        if (!res.ok || !payload.success) {
          throw new Error(payload.error || "Could not delete private quiz.");
        }
      } else {
        const { data, error } = await invokeFunction<{ success?: boolean; error?: string }>(
          "quizzes",
          {
            body: {
              action: "delete_ai_quiz",
              quizId: deleteAiTarget.id,
            },
          },
        );
        if (error || !data?.success) {
          throw new Error(error?.message || data?.error || "Could not delete private quiz.");
        }
      }
      toast({
        title: "Private quiz deleted",
        description: `"${deleteAiTarget.title}" was removed.`,
      });
      setDeleteAiTarget(null);
      void refetchQuizzes();
      void refetchAttempts();
    } catch (err) {
      toast({
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setDeletingAi(false);
    }
  };

  const handleReportFromReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget) return;
    const trimmed = reportReason.trim();
    if (trimmed.length < 3) {
      toast({
        title: "Reason required",
        description: "Please provide at least 3 characters.",
        variant: "destructive",
      });
      return;
    }

    setReporting(true);
    try {
      if (reportTarget.quizId.startsWith("local-ai-")) {
        const token = await getToken();
        if (!token) throw new Error("Sign in required.");
        const res = await fetch("/api/quizzes/local/session", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: "report_question",
            quizId: reportTarget.quizId,
            questionId: reportTarget.questionId,
            reason: trimmed,
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
        if (!res.ok || !payload.success) {
          throw new Error(payload.error || "Could not submit report.");
        }
      } else {
        const { data, error } = await invokeFunction<{ success?: boolean; error?: string }>(
          "quizzes",
          {
            body: {
              action: "report_question",
              quizId: reportTarget.quizId,
              questionId: reportTarget.questionId,
              reason: trimmed,
            },
          },
        );
        if (error || !data?.success) {
          throw new Error(error?.message || data?.error || "Could not submit report.");
        }
      }
      setReportedIds((prev) => ({ ...prev, [reportTarget.questionId]: true }));
      setReportTarget(null);
      toast({
        title: "Question reported",
        description: "Thank you. Your report has been saved for review.",
      });
    } catch (err) {
      toast({
        title: "Report failed",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setReporting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="flex-1 container mx-auto px-4 py-8 max-w-6xl space-y-6">
        {activeQuiz ? (
          <QuizRunner
            quiz={activeQuiz}
            onExit={closeQuiz}
            onCompleted={handleQuizCompleted}
            onViewLeaderboard={() => {
              closeQuiz();
              setActiveTab("leaderboard");
            }}
          />
        ) : (
          <>
            {/* Top Bar */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-border pb-6">
              <div className="space-y-1.5">
                <p className="text-xs uppercase tracking-widest text-muted-foreground">
                  IdeaHub+ · Assessments
                </p>
                <h1 className="text-3xl font-bold tracking-tight">Interactive Quizzes</h1>
                <p className="text-sm text-muted-foreground max-w-2xl">
                  Browse quizzes by domain and level, matched to your profile interests first, or
                  create a private AI practice quiz from any topic, PDF, or DOCX.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <Link to="/mock-tests">
                  <Button type="button" variant="outline" size="sm" className="gap-1.5">
                    Placement Mock Tests
                  </Button>
                </Link>

                <Button
                  type="button"
                  size="sm"
                  onClick={() => setCreateAiOpen(true)}
                  className="gap-1.5"
                >
                  <Sparkles className="h-4 w-4" />
                  Create AI Quiz
                </Button>

                {isSignedIn && (
                  <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-2 text-sm tabular-nums">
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
            </div>

            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
              <TabsList className="flex-wrap h-auto">
                <TabsTrigger value="browse" className="gap-1.5">
                  <BookOpen className="h-4 w-4" />
                  Browse Quizzes
                </TabsTrigger>
                <TabsTrigger value="study-lab" className="gap-1.5">
                  <Brain className="h-4 w-4" />
                  Study Lab
                  {mistakeCards.length + bookmarkCards.length > 0 && (
                    <span className="ml-1 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary tabular-nums">
                      {mistakeCards.length + bookmarkCards.length}
                    </span>
                  )}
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
              <TabsContent value="browse" className="space-y-6">
                <div className="rounded-lg border border-border bg-card p-4 space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="relative md:col-span-5">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search quizzes by title, domain, or topic…"
                        className="pl-9"
                        aria-label="Search quizzes"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <Select value={selectedDomain} onValueChange={setSelectedDomain}>
                        <SelectTrigger aria-label="Filter by domain">
                          <SelectValue placeholder="All Domains" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Domains</SelectItem>
                          {QUIZ_CATEGORIES.map((cat) => (
                            <SelectItem key={cat} value={cat}>
                              {cat}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="md:col-span-3">
                      <Select value={selectedLevel} onValueChange={setSelectedLevel}>
                        <SelectTrigger aria-label="Filter by level">
                          <SelectValue placeholder="All Levels" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Levels</SelectItem>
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

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-3 tabular-nums">
                      <span>
                        {loadingQuizzes
                          ? "Loading quizzes…"
                          : `${filteredPublished.length} ${
                              filteredPublished.length === 1 ? "quiz" : "quizzes"
                            } available`}
                      </span>
                      {isSignedIn && userInterests.length > 0 && hasInterestMatches && (
                        <Button
                          type="button"
                          size="sm"
                          variant={onlyMatchedInterests ? "secondary" : "outline"}
                          onClick={() => setOnlyMatchedInterests((v) => !v)}
                          className="h-7 px-2.5 text-xs"
                        >
                          {onlyMatchedInterests ? "Showing interest matches" : "Only match my interests"}
                        </Button>
                      )}
                    </div>

                    {isSignedIn && (
                      <span className="tabular-nums">
                        AI quiz quota: {aiQuizQuota.remaining}/{aiQuizQuota.limit} left today
                      </span>
                    )}
                  </div>

                  {/* Quick Any-Topic Global Chips */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border/60">
                    <span className="text-[11px] text-muted-foreground mr-1">
                      Explore any topic:
                    </span>
                    {[
                      "Quantum Computing",
                      "Constitutional Law",
                      "Macroeconomics",
                      "Organic Chemistry",
                      "World History",
                      "Linear Algebra",
                      "Human Anatomy",
                      "Embedded Systems",
                      "Artificial Intelligence",
                      "System Design",
                    ].map((sampleTopic) => (
                      <Button
                        key={sampleTopic}
                        type="button"
                        variant={searchQuery.toLowerCase() === sampleTopic.toLowerCase() ? "secondary" : "ghost"}
                        size="sm"
                        className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                        onClick={() => setSearchQuery(sampleTopic)}
                      >
                        {sampleTopic}
                      </Button>
                    ))}
                  </div>
                </div>

                {/* Universal Any-Topic Quiz Generator CTA when searching */}
                {searchQuery.trim().length >= 2 && (
                  <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-sm font-semibold text-foreground">
                        Attempt an analytical quiz on &ldquo;{searchQuery.trim()}&rdquo;
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Generate thought-provoking questions on any topic worldwide and enter fullscreen audio/video proctored mode.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => openAiQuizForTopic(searchQuery)}
                      className="gap-1.5 shrink-0"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Generate &amp; Start Quiz
                    </Button>
                  </div>
                )}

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
                ) : (
                  <>
                    {/* Curated Quizzes (Interest-matched first) */}
                    {filteredPublished.length === 0 ? (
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
                              ? "Try clearing your search or selecting another domain/level."
                              : "You can also generate a private AI practice quiz from a topic or PDF/DOCX."}
                          </p>
                        </div>
                        <div className="flex flex-wrap justify-center gap-2">
                          {hasActiveFilters && (
                            <Button variant="outline" size="sm" onClick={clearFilters}>
                              Clear Filters
                            </Button>
                          )}
                          <Button
                            size="sm"
                            onClick={() => openAiQuizForTopic(searchQuery)}
                            className="gap-1.5"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            {searchQuery.trim().length >= 2
                              ? `Generate Quiz on "${searchQuery.trim()}"`
                              : "Create AI Quiz"}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {filteredPublished.map((qz) => (
                          <article
                            key={qz.id}
                            className="rounded-lg border border-border bg-card p-5 flex flex-col justify-between gap-4 transition-colors hover:border-foreground/25"
                          >
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <h2 className="text-lg font-semibold leading-snug text-foreground">
                                  {qz.title}
                                </h2>
                                {qz.interestScore > 0 && (
                                  <span className="text-[11px] font-medium text-primary shrink-0">
                                    Matches your interests
                                  </span>
                                )}
                              </div>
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
                                onClick={() => openQuiz(qz)}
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

                    {/* Private AI Quizzes Section (only visible to their creator) */}
                    {isSignedIn && (
                      <section className="space-y-3 pt-4 border-t border-border">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h2 className="text-lg font-semibold flex items-center gap-2">
                              <Lock className="h-4 w-4 text-muted-foreground" />
                              My Private AI Quizzes
                            </h2>
                            <p className="text-xs text-muted-foreground">
                              Only visible to you. {AI_QUIZ_DISCLAIMER}. Gives no coins or badges.
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setCreateAiOpen(true)}
                            className="gap-1.5"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            New AI Quiz
                          </Button>
                        </div>

                        {filteredPrivateAi.length === 0 ? (
                          <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
                            {privateAiQuizzes.length === 0
                              ? "You haven't created any AI practice quizzes yet."
                              : "No private AI quizzes match your current filters."}
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {filteredPrivateAi.map((qz) => (
                              <article
                                key={qz.id}
                                className="rounded-lg border border-border bg-card p-5 flex flex-col justify-between gap-4"
                              >
                                <div className="space-y-2">
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <h3 className="text-base font-semibold leading-snug text-foreground">
                                      {qz.title}
                                    </h3>
                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400 shrink-0">
                                      <AlertTriangle className="h-3 w-3" />
                                      {AI_QUIZ_DISCLAIMER}
                                    </span>
                                  </div>

                                  <p className="text-xs text-muted-foreground tabular-nums">
                                    <span className="font-medium text-foreground">
                                      {qz.category}
                                    </span>
                                    {" · "}
                                    <span>{qz.difficulty}</span>
                                    {" · "}
                                    <span>{qz.question_count} questions</span>
                                    {qz.source_label ? (
                                      <>
                                        {" · "}
                                        <span>
                                          {qz.source_type === "file" ? "File: " : "Topic: "}
                                          {qz.source_label}
                                        </span>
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
                                    <p>Private · 0 coins · No badges</p>
                                    {qz.best_score_percent !== null && (
                                      <p>
                                        Best score:{" "}
                                        <span className="font-medium text-foreground">
                                          {qz.best_score_percent}%
                                        </span>
                                      </p>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-2 shrink-0">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => setDeleteAiTarget(qz)}
                                      aria-label={`Delete ${qz.title}`}
                                      className="text-destructive hover:text-destructive"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      onClick={() => openQuiz(qz)}
                                      className="gap-1.5"
                                    >
                                      {qz.best_score_percent !== null ? (
                                        <RotateCcw className="h-3.5 w-3.5" />
                                      ) : (
                                        <Play className="h-3.5 w-3.5" />
                                      )}
                                      {qz.best_score_percent !== null ? "Retake" : "Start Quiz"}
                                    </Button>
                                  </div>
                                </div>
                              </article>
                            ))}
                          </div>
                        )}
                      </section>
                    )}
                  </>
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
                            <th className="text-left font-medium px-4 py-3">Domain · Level</th>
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
                                <div>{att.quiz_title}</div>
                                {att.is_ai_generated && (
                                  <div className="text-[11px] font-normal text-amber-600 dark:text-amber-400">
                                    {AI_QUIZ_DISCLAIMER}
                                  </div>
                                )}
                                {(att.submission_reason === "auto_violation" ||
                                  att.submission_reason === "time_up" ||
                                  att.violation_count > 0) && (
                                  <div className="text-[11px] font-normal text-muted-foreground">
                                    {att.submission_reason === "auto_violation"
                                      ? "Auto-submitted (3rd warning)"
                                      : att.submission_reason === "time_up"
                                        ? "Auto-submitted (time up)"
                                        : ""}
                                    {att.violation_count > 0
                                      ? `${att.submission_reason === "manual" ? "" : " · "}${att.violation_count} ${
                                          att.violation_count === 1 ? "warning" : "warnings"
                                        }`
                                      : ""}
                                  </div>
                                )}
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
                                {att.is_ai_generated
                                  ? "0 (AI)"
                                  : att.coins_awarded > 0
                                    ? `+${att.coins_awarded}`
                                    : "0"}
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
                      Rankings use each learner&apos;s best verified score per published quiz (AI
                      practice quizzes are excluded).
                    </p>
                  </div>

                  <div className="w-full sm:w-72">
                    <Select value={leaderboardQuizId} onValueChange={setLeaderboardQuizId}>
                      <SelectTrigger aria-label="Select leaderboard scope">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Overall Leaderboard (All Quizzes)</SelectItem>
                        {publishedQuizzes.map((qz) => (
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
                        Be the first to complete a published quiz and claim the top spot.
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
                                      <AvatarImage
                                        src={row.avatar_url ?? undefined}
                                        alt={row.display_name}
                                      />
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

              {/* 3b. Productive Study Lab Tab (Analytics + Mistake Drills + Flashcards + Bookmarks) */}
              <TabsContent value="study-lab" className="space-y-6">
                {!isSignedIn ? (
                  <div className="rounded-lg border border-border bg-card p-8 text-center space-y-3">
                    <Brain className="h-8 w-8 text-muted-foreground mx-auto" />
                    <p className="text-sm text-muted-foreground">
                      Sign in to unlock weak-topic analytics, mistake practice flashcards, and bookmarked revision notes.
                    </p>
                    <Link to="/sign-in">
                      <Button size="sm">Sign In</Button>
                    </Link>
                  </div>
                ) : (
                  <>
                    {/* Domain Mastery Overview */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                      <div className="rounded-lg border border-border bg-card p-5 space-y-3">
                        <div className="flex items-center gap-2 text-sm font-semibold">
                          <BarChart3 className="h-4 w-4 text-primary" />
                          Performance Summary
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                          <div className="rounded border border-border p-2">
                            <p className="text-lg font-bold">{attempts.length}</p>
                            <p className="text-[11px] text-muted-foreground">Quizzes</p>
                          </div>
                          <div className="rounded border border-border p-2">
                            <p className="text-lg font-bold">{overallAccuracy}%</p>
                            <p className="text-[11px] text-muted-foreground">Accuracy</p>
                          </div>
                          <div className="rounded border border-border p-2">
                            <p className="text-lg font-bold">{mistakeCards.length}</p>
                            <p className="text-[11px] text-muted-foreground">To Review</p>
                          </div>
                        </div>
                        {weakestDomain && (
                          <div className="rounded-md border border-primary/30 bg-primary/5 p-3 space-y-2">
                            <p className="text-xs text-foreground">
                              Weakest area:{" "}
                              <span className="font-semibold">
                                {weakestDomain.domain} ({weakestDomain.accuracy}%)
                              </span>
                            </p>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => openAiQuizForTopic(weakestDomain.domain)}
                              className="w-full h-8 text-xs gap-1.5"
                            >
                              <Sparkles className="h-3.5 w-3.5" />
                              Practice {weakestDomain.domain} Quiz
                            </Button>
                          </div>
                        )}
                      </div>

                      <div className="lg:col-span-2 rounded-lg border border-border bg-card p-5 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="text-sm font-semibold">Domain Accuracy Breakdown</h2>
                          {masteredIds.length > 0 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setMasteredIds([]);
                                saveMasteredMistakeIds(user?.id, []);
                              }}
                              className="h-7 px-2 text-xs text-muted-foreground"
                            >
                              Restore {masteredIds.length} Mastered Mistakes
                            </Button>
                          )}
                        </div>
                        {domainStats.length === 0 ? (
                          <p className="text-xs text-muted-foreground py-4">
                            Complete at least one quiz to see per-domain accuracy and targeted recommendations.
                          </p>
                        ) : (
                          <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
                            {domainStats.map((d) => (
                              <div key={d.domain} className="space-y-1 text-xs">
                                <div className="flex items-center justify-between tabular-nums">
                                  <span className="font-medium text-foreground">{d.domain}</span>
                                  <span className="text-muted-foreground">
                                    {d.accuracy}% · {d.totalQuestions} Qs
                                  </span>
                                </div>
                                <div className="h-2 rounded-full bg-muted overflow-hidden">
                                  <div
                                    className="h-full bg-primary rounded-full transition-all"
                                    style={{ width: `${d.accuracy}%` }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Interactive Flashcards Switcher */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex rounded-md border border-border bg-muted/30 p-0.5 text-xs">
                          <button
                            type="button"
                            onClick={() => setStudyLabMode("mistakes")}
                            className={`rounded px-3 py-1.5 font-medium transition-colors ${
                              studyLabMode === "mistakes"
                                ? "bg-background text-foreground shadow-xs"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            Missed Questions ({mistakeCards.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setStudyLabMode("bookmarks")}
                            className={`rounded px-3 py-1.5 font-medium transition-colors ${
                              studyLabMode === "bookmarks"
                                ? "bg-background text-foreground shadow-xs"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            Saved Bookmarks ({bookmarkCards.length})
                          </button>
                        </div>
                      </div>

                      {studyLabMode === "mistakes" ? (
                        <FlashcardStudyMode
                          cards={mistakeCards}
                          modeLabel="Mistake Drill"
                          onMarkMastered={(id) => {
                            const next = Array.from(new Set([...masteredIds, id]));
                            setMasteredIds(next);
                            saveMasteredMistakeIds(user?.id, next);
                            toast({ title: "Marked as mastered" });
                          }}
                          onGenerateFocusedQuiz={(topic) => openAiQuizForTopic(topic)}
                        />
                      ) : (
                        <FlashcardStudyMode
                          cards={bookmarkCards}
                          modeLabel="Saved Flashcards"
                          onRemoveBookmark={(id) => {
                            const found = bookmarks.find((b) => b.id === id);
                            if (!found) return;
                            const { bookmarks: next } = toggleBookmarkedQuestion(user?.id, found);
                            setBookmarks(next);
                            toast({ title: "Bookmark removed" });
                          }}
                          onGenerateFocusedQuiz={(topic) => openAiQuizForTopic(topic)}
                        />
                      )}
                    </div>
                  </>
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

      {/* Create AI Quiz Dialog */}
      <CreateAiQuizDialog
        open={createAiOpen}
        onOpenChange={(next) => {
          setCreateAiOpen(next);
          if (!next) setPrefillAiTopic("");
        }}
        defaultDomain={selectedDomain !== "all" ? selectedDomain : undefined}
        initialTopic={prefillAiTopic}
        onCreated={handleAiQuizCreated}
      />

      {/* Delete Private AI Quiz Confirmation */}
      <AlertDialog
        open={Boolean(deleteAiTarget)}
        onOpenChange={(open) => {
          if (!open && !deletingAi) setDeleteAiTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete private AI quiz?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes &ldquo;{deleteAiTarget?.title}&rdquo; and its practice
              attempt history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingAi}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deletingAi}
              onClick={(e) => {
                e.preventDefault();
                void handleDeletePrivateAiQuiz();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingAi && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete Quiz
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Past Attempt Review Modal */}
      <Dialog
        open={Boolean(reviewAttempt)}
        onOpenChange={(open) => {
          if (!open) setReviewAttempt(null);
        }}
      >
        <DialogContent className="sm:max-w-[680px] max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <DialogTitle>{reviewAttempt?.quiz_title}</DialogTitle>
              {reviewAttempt && (reviewAttempt.answers ?? []).length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const txt = buildQuizStudyNotesText(
                      reviewAttempt.quiz_title,
                      reviewAttempt.score_percent,
                      reviewAttempt.answers,
                    );
                    triggerTextDownload(
                      `${reviewAttempt.quiz_title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-notes.txt`,
                      txt,
                    );
                  }}
                  className="h-7 px-2.5 text-xs gap-1.5"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Notes (.txt)
                </Button>
              )}
            </div>
            <DialogDescription className="tabular-nums">
              Scored {reviewAttempt?.score_percent}% ({reviewAttempt?.correct_count}/
              {reviewAttempt?.total_questions} correct) ·{" "}
              {formatDuration(reviewAttempt?.duration_seconds)} ·{" "}
              {reviewAttempt ? new Date(reviewAttempt.created_at).toLocaleString() : ""}
            </DialogDescription>
          </DialogHeader>

          {reviewAttempt?.is_ai_generated && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
              <span>{AI_QUIZ_DISCLAIMER} · No coins or badges awarded</span>
            </div>
          )}

          {reviewAttempt && (
            <ProctorEventsLog
              events={reviewAttempt.proctor_events}
              submissionReason={reviewAttempt.submission_reason}
            />
          )}

          <div className="space-y-3">
            {(reviewAttempt?.answers ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Detailed question breakdown unavailable for this attempt.
              </p>
            ) : (
              reviewAttempt?.answers.map((r, idx) => {
                const { explanationText, sourceLine } = splitExplanationAndSource(r.explanation);
                const isReported = Boolean(r.questionId && reportedIds[r.questionId]);

                return (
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
                          {r.selectedIndex === -1 ? "Unanswered" : "Incorrect"}
                        </span>
                      )}
                    </div>
                    <p className="text-muted-foreground">
                      <span className="font-medium text-foreground">Your answer:</span>{" "}
                      {r.selectedIndex === -1
                        ? "Unanswered"
                        : (r.options?.[r.selectedIndex] ?? "—")}
                    </p>
                    {!r.isCorrect && (
                      <p className="text-muted-foreground">
                        <span className="font-medium text-foreground">Correct answer:</span>{" "}
                        {r.options?.[r.correctIndex] ?? "—"}
                      </p>
                    )}
                    {(explanationText || sourceLine) && (
                      <div className="text-muted-foreground pt-1.5 border-t border-border space-y-1">
                        {explanationText && <p>{explanationText}</p>}
                        {sourceLine && (
                          <p className="rounded bg-background/70 px-2 py-1 border border-border/70">
                            <span className="font-medium text-foreground">Source line:</span> &ldquo;
                            {sourceLine}&rdquo;
                          </p>
                        )}
                      </div>
                    )}
                    {reviewAttempt && r.questionId && (
                      <div className="flex flex-wrap justify-end gap-1 pt-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            const { bookmarks: next, saved } = toggleBookmarkedQuestion(user?.id, {
                              id: r.questionId,
                              quizId: reviewAttempt.quiz_id,
                              quizTitle: reviewAttempt.quiz_title,
                              category: reviewAttempt.quiz_category,
                              prompt: r.prompt,
                              options: r.options,
                              correctIndex: r.correctIndex,
                              explanation: r.explanation,
                            });
                            setBookmarks(next);
                            toast({
                              title: saved ? "Saved to Flashcards" : "Removed from Flashcards",
                            });
                          }}
                          className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
                        >
                          {bookmarks.some((b) => b.id === r.questionId) ? (
                            <>
                              <BookmarkCheck className="h-3 w-3 text-primary" />
                              Saved
                            </>
                          ) : (
                            <>
                              <Bookmark className="h-3 w-3" />
                              Bookmark
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isReported}
                          onClick={() =>
                            setReportTarget({
                              quizId: reviewAttempt.quiz_id,
                              questionId: r.questionId,
                              prompt: r.prompt,
                            })
                          }
                          className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
                        >
                          <Flag className="h-3 w-3" />
                          {isReported ? "Reported" : "Report wrong question"}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Report Question Dialog (from Attempt History review) */}
      <Dialog
        open={Boolean(reportTarget)}
        onOpenChange={(open) => {
          if (!open && !reporting) setReportTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Report wrong question</DialogTitle>
            <DialogDescription>
              Describe what is incorrect or unclear in this question.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleReportFromReview(e)} className="space-y-4">
            {reportTarget && (
              <p className="rounded-md border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                {reportTarget.prompt}
              </p>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="history-report-reason">Reason</Label>
              <Textarea
                id="history-report-reason"
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                maxLength={500}
                rows={3}
                required
              />
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setReportTarget(null)}
                disabled={reporting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={reporting} className="gap-1.5">
                {reporting && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                Submit Report
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
