import { useCallback, useRef, useState } from "react";
import { useUser, useAuth } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import CoinAnimation from "@/components/CoinAnimation";
import { useToast } from "@/components/ui/use-toast";
import {
  ProctorEventsLog,
  ProctoredExamWrapper,
  type ProctorEventRecord,
} from "@/components/proctoring/ProctoredExamWrapper";
import {
  AI_QUIZ_DISCLAIMER,
  formatDuration,
  splitExplanationAndSource,
} from "@/lib/quizzes";
import {
  buildQuizStudyNotesText,
  loadBookmarkedQuestions,
  toggleBookmarkedQuestion,
  triggerTextDownload,
} from "@/lib/quizBookmarks";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Coins,
  Download,
  Flag,
  Loader2,
  RotateCcw,
  Trophy,
  XCircle,
} from "lucide-react";

export interface PublicQuizSummary {
  id: string;
  title: string;
  description: string | null;
  category: string;
  difficulty: string;
  domain_tags?: string[] | null;
  reward_coins: number;
  time_limit_seconds: number | null;
  is_ai_generated?: boolean;
  source_type?: string | null;
  source_label?: string | null;
  question_count: number;
  already_claimed_coins: boolean;
  best_score_percent: number | null;
}

export interface GradedQuestionResult {
  questionId: string;
  position: number;
  prompt: string;
  options: string[];
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string | null;
}

export interface QuizSubmitResponse {
  success: boolean;
  attemptId: string;
  sessionId?: string;
  createdAt: string;
  startedAt?: string;
  endsAt?: string;
  submittedAt?: string;
  submissionReason?: string;
  violationCount?: number;
  proctorEvents?: ProctorEventRecord[];
  quizId: string;
  isAiGenerated?: boolean;
  sourceType?: string;
  sourceLabel?: string | null;
  correctCount: number;
  totalQuestions: number;
  scorePercent: number;
  durationSeconds: number | null;
  coinsAwarded: number;
  alreadyAwarded: boolean;
  totalCoins: number;
  results: GradedQuestionResult[];
  error?: string;
}

interface SafeQuizQuestion {
  id: string;
  position: number;
  prompt: string;
  options: string[];
}

interface QuizRunnerProps {
  quiz: PublicQuizSummary;
  onExit: () => void;
  onCompleted: (result: QuizSubmitResponse) => void;
  onViewLeaderboard: () => void;
}

const OPTION_LABELS = ["A", "B", "C", "D", "E", "F"];
const REPORT_PRESETS = [
  "Marked answer key is incorrect",
  "More than one option seems right",
  "Fact does not match uploaded file",
  "Unclear or broken wording",
];

export function QuizRunner({
  quiz,
  onExit,
  onCompleted,
  onViewLeaderboard,
}: QuizRunnerProps) {
  const { user, isSignedIn } = useUser();
  const { getToken } = useAuth();
  const { invokeFunction } = useClerkSupabase();
  const { toast } = useToast();

  const [runKey, setRunKey] = useState(0);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submission, setSubmission] = useState<QuizSubmitResponse | null>(null);
  const [showCoinAnim, setShowCoinAnim] = useState(false);
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(
    () => new Set(loadBookmarkedQuestions(user?.id).map((b) => b.id)),
  );

  const selectedAnswersRef = useRef<Record<string, number>>(selectedAnswers);
  selectedAnswersRef.current = selectedAnswers;

  // Report wrong question dialog state
  const [reportTarget, setReportTarget] = useState<{
    questionId: string;
    prompt: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState(REPORT_PRESETS[0]);
  const [reporting, setReporting] = useState(false);
  const [reportedIds, setReportedIds] = useState<Record<string, boolean>>({});

  const isAiQuiz = Boolean(quiz.is_ai_generated);
  const isLocalAiQuiz = quiz.id.startsWith("local-ai-");

  const { data: questions = [], isLoading, isError } = useQuery<SafeQuizQuestion[]>({
    queryKey: ["quiz-questions", quiz.id],
    queryFn: async () => {
      if (isLocalAiQuiz) {
        const token = await getToken();
        if (!token) throw new Error("Sign in required.");
        const res = await fetch(`/api/quizzes/local/${encodeURIComponent(quiz.id)}/questions`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const payload = (await res.json().catch(() => ({}))) as {
          success?: boolean;
          questions?: SafeQuizQuestion[];
          error?: string;
        };
        if (!res.ok || !payload.success) {
          throw new Error(payload.error || "Could not load quiz questions.");
        }
        return payload.questions ?? [];
      }

      // Strictly query only prompt & options (answer keys live in a service-role-only table)
      const { data, error } = await supabase
        .from("quiz_questions")
        .select("id, position, prompt, options")
        .eq("quiz_id", quiz.id)
        .order("position", { ascending: true });

      if (error) throw error;
      return (data ?? []).map((q) => ({
        id: q.id,
        position: q.position,
        prompt: q.prompt,
        options: Array.isArray(q.options) ? (q.options as string[]) : [],
      }));
    },
  });

  const handleRestoreAnswers = useCallback((saved: Record<string, number>) => {
    setSelectedAnswers(saved);
  }, []);

  const resetAttempt = () => {
    setSubmission(null);
    setSelectedAnswers({});
    setCurrentIdx(0);
    setRunKey((k) => k + 1);
  };

  const handleSelectOption = (questionId: string, optionIdx: number) => {
    if (submission) return;
    setSelectedAnswers((prev) => ({ ...prev, [questionId]: optionIdx }));
  };

  const finalizeResult = useCallback(
    (data: QuizSubmitResponse, customNotice?: string) => {
      setSubmission(data);
      if (data.coinsAwarded > 0) {
        setShowCoinAnim(true);
        toast({
          title: `Quiz scored: ${data.scorePercent}%`,
          description: customNotice || `You earned +${data.coinsAwarded} coins!`,
        });
      } else {
        toast({
          title: `Quiz scored: ${data.scorePercent}%`,
          description:
            customNotice ||
            (isAiQuiz
              ? "Private AI quiz scored. No coins or badges are awarded for AI quizzes."
              : data.alreadyAwarded
                ? "Attempt recorded. Coins for this quiz were already claimed on an earlier attempt."
                : "Attempt recorded."),
        });
      }
      onCompleted(data);
    },
    [isAiQuiz, onCompleted, toast],
  );

  const handleAutoViolationSubmit = useCallback(
    (payload: Record<string, unknown>) => {
      finalizeResult(
        payload as unknown as QuizSubmitResponse,
        "Automatically submitted on the 3rd proctoring warning.",
      );
    },
    [finalizeResult],
  );

  const submitAttempt = useCallback(
    async (sessionId: string, reason: "manual" | "time_up") => {
      if (!isSignedIn) {
        toast({
          title: "Sign in required",
          description: "Please sign in to score your quiz.",
          variant: "destructive",
        });
        return;
      }

      const currentAnswers = selectedAnswersRef.current;

      if (reason === "manual") {
        const firstUnanswered = questions.findIndex((q) => currentAnswers[q.id] === undefined);
        if (firstUnanswered !== -1) {
          setCurrentIdx(firstUnanswered);
          toast({
            title: "Answer all questions",
            description: `Please select an answer for question ${firstUnanswered + 1} before submitting.`,
            variant: "destructive",
          });
          return;
        }
      }

      setSubmitting(true);
      try {
        let resultData: QuizSubmitResponse | null = null;
        if (isLocalAiQuiz) {
          const token = await getToken();
          if (!token) throw new Error("Sign in required.");
          const res = await fetch("/api/quizzes/local/session", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              action: "submit",
              quizId: quiz.id,
              sessionId,
              answers: currentAnswers,
              submissionReason: reason,
            }),
          });
          const payload = (await res.json().catch(() => null)) as QuizSubmitResponse | null;
          if (!res.ok || !payload?.success) {
            throw new Error(payload?.error || "Could not submit quiz.");
          }
          resultData = payload;
        } else {
          const { data, error } = await invokeFunction<QuizSubmitResponse>("quizzes", {
            body: {
              action: "submit",
              quizId: quiz.id,
              sessionId,
              answers: currentAnswers,
              submissionReason: reason,
            },
          });

          if (error || !data?.success) {
            throw new Error(error?.message || data?.error || "Could not submit quiz.");
          }
          resultData = data;
        }

        finalizeResult(
          resultData,
          reason === "time_up"
            ? "Time limit reached. Your autosaved answers were submitted automatically."
            : undefined,
        );
      } catch (err) {
        toast({
          title: "Submission failed",
          description: err instanceof Error ? err.message : "Please try again.",
          variant: "destructive",
        });
      } finally {
        setSubmitting(false);
      }
    },
    [isSignedIn, isLocalAiQuiz, questions, getToken, invokeFunction, quiz.id, finalizeResult, toast],
  );

  const handleTimeExpired = useCallback(
    async (sessionId: string) => {
      await submitAttempt(sessionId, "time_up");
    },
    [submitAttempt],
  );

  const openReportDialog = (questionId: string, prompt: string) => {
    setReportTarget({ questionId, prompt });
    setReportReason(REPORT_PRESETS[0]);
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget) return;
    const trimmed = reportReason.trim();
    if (trimmed.length < 3) {
      toast({
        title: "Reason too short",
        description: "Please describe what is wrong with the question.",
        variant: "destructive",
      });
      return;
    }

    setReporting(true);
    try {
      if (isLocalAiQuiz) {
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
            quizId: quiz.id,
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
              quizId: quiz.id,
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

  const answeredCount = questions.filter((q) => selectedAnswers[q.id] !== undefined).length;
  const activeQuestion = questions[currentIdx];

  if (isLoading) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 space-y-4">
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-6 w-3/4" />
        <div className="space-y-2.5 pt-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
    );
  }

  if (isError || questions.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-card p-8 text-center space-y-3">
        <p className="text-sm text-muted-foreground">
          {isError ? "Could not load quiz questions." : "This quiz currently has no questions."}
        </p>
        <Button variant="outline" size="sm" onClick={onExit}>
          Return to Quiz Catalog
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <CoinAnimation
        show={showCoinAnim}
        amount={submission?.coinsAwarded ?? 0}
        onComplete={() => setShowCoinAnim(false)}
      />

      <ProctoredExamWrapper
        key={`${quiz.id}-${runKey}`}
        quizId={quiz.id}
        title={quiz.title}
        questionCount={questions.length}
        timeLimitSeconds={quiz.time_limit_seconds}
        answers={selectedAnswers}
        isCompleted={Boolean(submission)}
        onRestoreAnswers={handleRestoreAnswers}
        onAutoViolationSubmit={handleAutoViolationSubmit}
        onTimeExpired={handleTimeExpired}
        onExit={onExit}
      >
        {({ sessionId }) => (
          <div className="space-y-6">
            {/* Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              {submission ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onExit}
                  className="-ml-2 gap-1.5"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back to Quizzes
                </Button>
              ) : (
                <span className="text-xs text-muted-foreground">
                  {quiz.category} · {quiz.difficulty}
                </span>
              )}

              <span className="text-xs text-muted-foreground tabular-nums">
                {quiz.category} · {quiz.difficulty}
              </span>
            </div>

            {/* Quiz Header */}
            <div className="space-y-2">
              <h2 className="text-2xl font-bold tracking-tight">{quiz.title}</h2>
              {quiz.description && (
                <p className="text-sm text-muted-foreground max-w-2xl">{quiz.description}</p>
              )}
              {isAiQuiz && (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                    {AI_QUIZ_DISCLAIMER}
                  </span>
                  <span className="text-muted-foreground">
                    Private to you · No coins or badges awarded
                    {quiz.source_label ? ` · Source: ${quiz.source_label}` : ""}
                  </span>
                </div>
              )}
            </div>

            {submission ? (
              /* Post-Submission Scored Result, Proctoring Log & Server Breakdown */
              <div className="space-y-6">
                <div className="rounded-lg border border-border bg-card p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs uppercase tracking-wider text-muted-foreground">
                        Server-Verified Result
                      </p>
                      <div className="flex items-baseline gap-3 tabular-nums">
                        <span className="text-4xl font-bold tracking-tight">
                          {submission.scorePercent}%
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {submission.correctCount} of {submission.totalQuestions} correct ·{" "}
                          {formatDuration(submission.durationSeconds)}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-md border border-border bg-muted/30 px-4 py-3 text-sm tabular-nums">
                      {isAiQuiz ? (
                        <div className="space-y-0.5 text-muted-foreground">
                          <div className="flex items-center gap-2 font-medium text-foreground">
                            <Coins className="h-4 w-4 text-muted-foreground" />
                            <span>0 coins · No badges</span>
                          </div>
                          <p className="text-xs">AI practice quizzes do not award coins or badges.</p>
                        </div>
                      ) : submission.coinsAwarded > 0 ? (
                        <>
                          <div className="flex items-center gap-2 font-semibold text-foreground">
                            <Coins className="h-4 w-4 text-amber-500" />
                            <span>+{submission.coinsAwarded} coins awarded</span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            Balance: {submission.totalCoins} coins
                          </p>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <Coins className="h-4 w-4" />
                            <span>
                              {submission.alreadyAwarded
                                ? "0 coins (once-per-quiz reward already claimed)"
                                : "0 coins"}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            Balance: {submission.totalCoins} coins
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={resetAttempt}
                      className="gap-1.5"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retake Quiz
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const txt = buildQuizStudyNotesText(
                          quiz.title,
                          submission.scorePercent,
                          submission.results,
                        );
                        triggerTextDownload(
                          `${quiz.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-notes.txt`,
                          txt,
                        );
                      }}
                      className="gap-1.5"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Notes (.txt)
                    </Button>
                    {!isAiQuiz && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onViewLeaderboard}
                        className="gap-1.5"
                      >
                        <Trophy className="h-3.5 w-3.5" />
                        View Leaderboard
                      </Button>
                    )}
                    <Button type="button" size="sm" onClick={onExit}>
                      Browse More Quizzes
                    </Button>
                  </div>
                </div>

                {/* Proctoring Summary & Server-Timestamped Event Log */}
                <ProctorEventsLog
                  events={submission.proctorEvents ?? []}
                  submissionReason={submission.submissionReason}
                  startedAt={submission.startedAt}
                  endsAt={submission.endsAt}
                />

                {/* Question-by-Question Review */}
                <div className="space-y-3">
                  <h3 className="text-lg font-semibold">Answer Review</h3>
                  {submission.results.map((r, idx) => {
                    const { explanationText, sourceLine } = splitExplanationAndSource(r.explanation);
                    const isReported = Boolean(reportedIds[r.questionId]);

                    return (
                      <div
                        key={r.questionId}
                        className="rounded-lg border border-border bg-card p-5 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <p className="font-medium text-sm leading-relaxed">
                            <span className="tabular-nums text-muted-foreground mr-2">
                              Q{idx + 1}.
                            </span>
                            {r.prompt}
                          </p>
                          {r.isCorrect ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                              <CheckCircle2 className="h-4 w-4" />
                              Correct
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive shrink-0">
                              <XCircle className="h-4 w-4" />
                              {r.selectedIndex === -1 ? "Unanswered" : "Incorrect"}
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          {r.options.map((opt, optIdx) => {
                            const isSelected = r.selectedIndex === optIdx;
                            const isAnswer = r.correctIndex === optIdx;

                            let boxClass = "border-border bg-background text-muted-foreground";
                            let tagText = "";
                            if (isAnswer) {
                              boxClass =
                                "border-emerald-600/50 bg-emerald-500/10 text-foreground font-medium";
                              tagText = isSelected ? "Your answer · Correct" : "Correct answer";
                            } else if (isSelected) {
                              boxClass =
                                "border-destructive/50 bg-destructive/10 text-foreground font-medium";
                              tagText = "Your answer";
                            }

                            return (
                              <div
                                key={optIdx}
                                className={`rounded-md border px-3 py-2 flex items-center justify-between gap-2 ${boxClass}`}
                              >
                                <span>
                                  <span className="font-mono mr-1.5">{OPTION_LABELS[optIdx]}.</span>
                                  {opt}
                                </span>
                                {tagText && (
                                  <span className="text-[11px] shrink-0 text-muted-foreground">
                                    {tagText}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {(explanationText || sourceLine) && (
                          <div className="text-xs text-muted-foreground leading-relaxed pt-2 border-t border-border space-y-1.5">
                            {explanationText && (
                              <p>
                                <span className="font-medium text-foreground">Explanation:</span>{" "}
                                {explanationText}
                              </p>
                            )}
                            {sourceLine && (
                              <p className="rounded bg-muted/40 px-2.5 py-1.5 border border-border/70">
                                <span className="font-medium text-foreground">Source line:</span>{" "}
                                &ldquo;{sourceLine}&rdquo;
                              </p>
                            )}
                          </div>
                        )}

                        {isSignedIn && (
                          <div className="flex flex-wrap items-center justify-end gap-1 pt-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                const { bookmarks, saved } = toggleBookmarkedQuestion(user?.id, {
                                  id: r.questionId,
                                  quizId: quiz.id,
                                  quizTitle: quiz.title,
                                  category: quiz.category,
                                  prompt: r.prompt,
                                  options: r.options,
                                  correctIndex: r.correctIndex,
                                  explanation: r.explanation,
                                });
                                setBookmarkedIds(new Set(bookmarks.map((b) => b.id)));
                                toast({
                                  title: saved ? "Saved to Flashcards" : "Removed from Flashcards",
                                });
                              }}
                              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1.5"
                            >
                              {bookmarkedIds.has(r.questionId) ? (
                                <>
                                  <BookmarkCheck className="h-3.5 w-3.5 text-primary" />
                                  Saved
                                </>
                              ) : (
                                <>
                                  <Bookmark className="h-3.5 w-3.5" />
                                  Bookmark
                                </>
                              )}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={isReported}
                              onClick={() => openReportDialog(r.questionId, r.prompt)}
                              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1.5"
                            >
                              <Flag className="h-3.5 w-3.5" />
                              {isReported ? "Reported" : "Report wrong question"}
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* Active Quiz Questions Stage */
              <div className="space-y-5">
                <div className="rounded-lg border border-border bg-card p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                    <span>
                      Question {currentIdx + 1} of {questions.length}
                    </span>
                    <span>
                      {answeredCount} / {questions.length} answered
                    </span>
                  </div>
                  <Progress value={(answeredCount / questions.length) * 100} className="h-2" />

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {questions.map((q, idx) => {
                      const isAnswered = selectedAnswers[q.id] !== undefined;
                      const isCurrent = idx === currentIdx;
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => setCurrentIdx(idx)}
                          className={`h-8 min-w-8 px-2 rounded-md text-xs font-medium tabular-nums border transition-colors ${
                            isCurrent
                              ? "border-primary bg-primary text-primary-foreground"
                              : isAnswered
                                ? "border-border bg-muted text-foreground hover:border-foreground/40"
                                : "border-border bg-background text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {idx + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeQuestion && (
                  <div className="rounded-lg border border-border bg-card p-6 space-y-5">
                    <h3 className="text-lg font-semibold leading-snug">
                      <span className="tabular-nums text-muted-foreground mr-2">
                        {currentIdx + 1}.
                      </span>
                      {activeQuestion.prompt}
                    </h3>

                    <div
                      className="space-y-2.5"
                      role="radiogroup"
                      aria-label={`Question ${currentIdx + 1}`}
                    >
                      {activeQuestion.options.map((option, optIdx) => {
                        const selected = selectedAnswers[activeQuestion.id] === optIdx;
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => handleSelectOption(activeQuestion.id, optIdx)}
                            className={`w-full min-h-[44px] text-left rounded-md border px-4 py-3 text-sm transition-colors flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                              selected
                                ? "border-primary bg-primary/10 text-foreground font-medium"
                                : "border-border bg-background text-foreground hover:bg-muted/40"
                            }`}
                          >
                            <span
                              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border text-xs font-mono ${
                                selected
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-border text-muted-foreground"
                              }`}
                            >
                              {OPTION_LABELS[optIdx]}
                            </span>
                            <span className="leading-snug">{option}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={currentIdx === 0 || submitting}
                          onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                          className="gap-1.5"
                        >
                          <ArrowLeft className="h-4 w-4" />
                          Previous
                        </Button>

                        {isSignedIn && isAiQuiz && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={Boolean(reportedIds[activeQuestion.id])}
                            onClick={() =>
                              openReportDialog(activeQuestion.id, activeQuestion.prompt)
                            }
                            className="text-xs text-muted-foreground hover:text-foreground gap-1.5"
                          >
                            <Flag className="h-3.5 w-3.5" />
                            {reportedIds[activeQuestion.id] ? "Reported" : "Report wrong question"}
                          </Button>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {currentIdx < questions.length - 1 ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))
                            }
                            className="gap-1.5"
                          >
                            Next
                            <ArrowRight className="h-4 w-4" />
                          </Button>
                        ) : null}

                        <Button
                          type="button"
                          size="sm"
                          disabled={
                            submitting || !isSignedIn || answeredCount < questions.length
                          }
                          onClick={() => void submitAttempt(sessionId, "manual")}
                          className="gap-1.5"
                        >
                          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                          {submitting ? "Scoring on server…" : "Submit Answers"}
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </ProctoredExamWrapper>

      {/* Report Wrong Question Dialog */}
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
              Tell us what looks wrong with this question so we can track AI quality issues.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleReportSubmit(e)} className="space-y-4">
            {reportTarget && (
              <p className="rounded-md border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                {reportTarget.prompt}
              </p>
            )}

            <div className="flex flex-wrap gap-1.5">
              {REPORT_PRESETS.map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  size="sm"
                  variant={reportReason === preset ? "secondary" : "outline"}
                  onClick={() => setReportReason(preset)}
                  className="h-auto py-1 px-2.5 text-xs"
                >
                  {preset}
                </Button>
              ))}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="report-question-reason">Reason</Label>
              <Textarea
                id="report-question-reason"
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
                {reporting && <Loader2 className="h-4 w-4 animate-spin" />}
                Submit Report
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
