import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useUser } from "@clerk/clerk-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import CoinAnimation from "@/components/CoinAnimation";
import { useToast } from "@/components/ui/use-toast";
import { formatDuration } from "@/lib/quizzes";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Coins,
  Loader2,
  Lock,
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
  reward_coins: number;
  time_limit_seconds: number | null;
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
  createdAt: string;
  quizId: string;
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

export function QuizRunner({
  quiz,
  onExit,
  onCompleted,
  onViewLeaderboard,
}: QuizRunnerProps) {
  const { isSignedIn } = useUser();
  const { invokeFunction } = useClerkSupabase();
  const { toast } = useToast();

  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submission, setSubmission] = useState<QuizSubmitResponse | null>(null);
  const [showCoinAnim, setShowCoinAnim] = useState(false);
  const startedAtRef = useRef<number>(Date.now());

  const { data: questions = [], isLoading, isError } = useQuery<SafeQuizQuestion[]>({
    queryKey: ["quiz-questions", quiz.id],
    queryFn: async () => {
      // Strictly query only public question prompt & options (answer keys live in a private table)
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

  useEffect(() => {
    if (submission) return;
    startedAtRef.current = Date.now();
    setElapsedSeconds(0);

    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAtRef.current) / 1000));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [quiz.id, submission]);

  const resetAttempt = () => {
    setSubmission(null);
    setSelectedAnswers({});
    setCurrentIdx(0);
    startedAtRef.current = Date.now();
    setElapsedSeconds(0);
  };

  const handleSelectOption = (questionId: string, optionIdx: number) => {
    if (submission) return;
    setSelectedAnswers((prev) => ({ ...prev, [questionId]: optionIdx }));
  };

  const handleSubmit = async () => {
    if (!isSignedIn) {
      toast({
        title: "Sign in required",
        description: "Please sign in to score your quiz and earn coins.",
        variant: "destructive",
      });
      return;
    }

    const firstUnanswered = questions.findIndex((q) => selectedAnswers[q.id] === undefined);
    if (firstUnanswered !== -1) {
      setCurrentIdx(firstUnanswered);
      toast({
        title: "Answer all questions",
        description: `Please select an answer for question ${firstUnanswered + 1} before submitting.`,
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);
    try {
      const duration = Math.max(1, Math.floor((Date.now() - startedAtRef.current) / 1000));
      const { data, error } = await invokeFunction<QuizSubmitResponse>("quizzes", {
        body: {
          action: "submit",
          quizId: quiz.id,
          answers: selectedAnswers,
          durationSeconds: duration,
        },
      });

      if (error || !data?.success) {
        throw new Error(error?.message || data?.error || "Could not submit quiz.");
      }

      setSubmission(data);
      if (data.coinsAwarded > 0) {
        setShowCoinAnim(true);
        toast({
          title: `Quiz scored: ${data.scorePercent}%`,
          description: `You earned +${data.coinsAwarded} coins!`,
        });
      } else {
        toast({
          title: `Quiz scored: ${data.scorePercent}%`,
          description: data.alreadyAwarded
            ? "Attempt recorded. Coins for this quiz were already claimed on an earlier attempt."
            : "Attempt recorded.",
        });
      }
      onCompleted(data);
    } catch (err) {
      toast({
        title: "Submission failed",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const answeredCount = questions.filter((q) => selectedAnswers[q.id] !== undefined).length;
  const activeQuestion = questions[currentIdx];
  const remainingSeconds =
    typeof quiz.time_limit_seconds === "number"
      ? Math.max(0, quiz.time_limit_seconds - elapsedSeconds)
      : null;

  return (
    <div className="space-y-6">
      <CoinAnimation
        show={showCoinAnim}
        amount={submission?.coinsAwarded ?? 0}
        onComplete={() => setShowCoinAnim(false)}
      />

      {/* Top Navigation & Timer Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <Button type="button" variant="ghost" size="sm" onClick={onExit} className="-ml-2 gap-1.5">
          <ArrowLeft className="h-4 w-4" />
          Back to Quizzes
        </Button>

        <div className="flex items-center gap-4 text-xs text-muted-foreground tabular-nums">
          <span>
            {quiz.category} · {quiz.difficulty}
          </span>
          <span className="inline-flex items-center gap-1 font-medium text-foreground">
            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
            {remainingSeconds !== null
              ? remainingSeconds > 0
                ? `${formatDuration(remainingSeconds)} left`
                : "Time limit reached"
              : formatDuration(elapsedSeconds)}
          </span>
        </div>
      </div>

      {/* Quiz Header */}
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight">{quiz.title}</h2>
        {quiz.description && (
          <p className="text-sm text-muted-foreground max-w-2xl">{quiz.description}</p>
        )}
      </div>

      {isLoading ? (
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
      ) : isError || questions.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center space-y-3">
          <p className="text-sm text-muted-foreground">
            {isError
              ? "Could not load quiz questions."
              : "This quiz currently has no questions."}
          </p>
          <Button variant="outline" size="sm" onClick={onExit}>
            Return to Quiz Catalog
          </Button>
        </div>
      ) : submission ? (
        /* Post-Submission Scored Result & Server Breakdown */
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
                {submission.coinsAwarded > 0 ? (
                  <div className="flex items-center gap-2 font-semibold text-foreground">
                    <Coins className="h-4 w-4 text-amber-500" />
                    <span>+{submission.coinsAwarded} coins awarded</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Coins className="h-4 w-4" />
                    <span>
                      {submission.alreadyAwarded
                        ? "0 coins (once-per-quiz reward already claimed)"
                        : "0 coins"}
                    </span>
                  </div>
                )}
                <p className="text-xs text-muted-foreground mt-0.5">
                  Balance: {submission.totalCoins} coins
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-border">
              <Button type="button" variant="outline" size="sm" onClick={resetAttempt} className="gap-1.5">
                <RotateCcw className="h-3.5 w-3.5" />
                Retake Quiz
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={onViewLeaderboard} className="gap-1.5">
                <Trophy className="h-3.5 w-3.5" />
                View Leaderboard
              </Button>
              <Button type="button" size="sm" onClick={onExit}>
                Browse More Quizzes
              </Button>
            </div>
          </div>

          {/* Question-by-Question Review (only revealed by server after submission) */}
          <div className="space-y-3">
            <h3 className="text-lg font-semibold">Answer Review</h3>
            {submission.results.map((r, idx) => (
              <div
                key={r.questionId}
                className="rounded-lg border border-border bg-card p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium text-sm leading-relaxed">
                    <span className="tabular-nums text-muted-foreground mr-2">Q{idx + 1}.</span>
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
                      Incorrect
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

                {r.explanation && (
                  <p className="text-xs text-muted-foreground leading-relaxed pt-1 border-t border-border">
                    <span className="font-medium text-foreground">Explanation:</span>{" "}
                    {r.explanation}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* Active Quiz Runner Stage */
        <div className="space-y-5">
          {!isSignedIn && (
            <div className="rounded-lg border border-border bg-muted/30 p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Lock className="h-4 w-4 text-primary shrink-0" />
                <span>Sign in to submit your answers, save attempt history, and earn coins.</span>
              </div>
              <Link to="/sign-in">
                <Button size="sm">Sign In</Button>
              </Link>
            </div>
          )}

          {/* Progress & Question Navigator */}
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

          {/* Active Question Card */}
          {activeQuestion && (
            <div className="rounded-lg border border-border bg-card p-6 space-y-5">
              <h3 className="text-lg font-semibold leading-snug">
                <span className="tabular-nums text-muted-foreground mr-2">
                  {currentIdx + 1}.
                </span>
                {activeQuestion.prompt}
              </h3>

              <div className="space-y-2.5" role="radiogroup" aria-label={`Question ${currentIdx + 1}`}>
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

                <div className="flex items-center gap-2">
                  {currentIdx < questions.length - 1 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                      className="gap-1.5"
                    >
                      Next
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  ) : null}

                  <Button
                    type="button"
                    size="sm"
                    disabled={submitting || !isSignedIn || answeredCount < questions.length}
                    onClick={() => void handleSubmit()}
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
  );
}
