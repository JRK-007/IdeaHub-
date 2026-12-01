import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProctorEventsLog } from "@/components/proctoring/ProctoredExamWrapper";
import {
  PLACEMENT_MOCK_DISCLAIMER,
  formatClockDuration,
  getMockSectionLabel,
  type MockAttemptResultPayload,
} from "@/lib/mockTests";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Info,
  MinusCircle,
  RotateCcw,
  Target,
  TrendingDown,
  XCircle,
} from "lucide-react";

const OPTION_LABELS = ["A", "B", "C", "D", "E", "F"];

interface MockTestResultViewProps {
  result: MockAttemptResultPayload;
  onBack: () => void;
  onRetake?: () => void;
}

export function MockTestResultView({
  result,
  onBack,
  onRetake,
}: MockTestResultViewProps) {
  const [sectionFilter, setSectionFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "missed">("all");

  const sectionScores = useMemo(
    () => result.mockResult?.sectionScores ?? [],
    [result.mockResult],
  );
  const weakTopics = useMemo(
    () => result.mockResult?.weakTopics ?? [],
    [result.mockResult],
  );
  const studyNext = useMemo(
    () => result.mockResult?.studyNext ?? [],
    [result.mockResult],
  );

  const unansweredCount = useMemo(
    () => result.results.filter((r) => r.selectedIndex === -1).length,
    [result.results],
  );
  const incorrectCount = useMemo(
    () =>
      result.results.filter((r) => !r.isCorrect && r.selectedIndex !== -1).length,
    [result.results],
  );

  const filteredQuestions = useMemo(() => {
    return result.results.filter((q) => {
      if (sectionFilter !== "all" && q.sectionKey !== sectionFilter) {
        return false;
      }
      if (statusFilter === "missed" && q.isCorrect) {
        return false;
      }
      return true;
    });
  }, [result.results, sectionFilter, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Navigation & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onBack}
          className="-ml-2 gap-1.5"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Placement Mock Tests
        </Button>

        {onRetake && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRetake}
            className="gap-1.5"
          >
            <RotateCcw className="h-4 w-4" />
            Retake This Mock Test
          </Button>
        )}
      </div>

      {/* Mandatory AI Practice Disclaimer */}
      <div
        role="note"
        className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm"
      >
        <Info className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <p className="text-foreground font-medium">{PLACEMENT_MOCK_DISCLAIMER}</p>
      </div>

      {/* Overall Score Summary */}
      <section className="rounded-lg border border-border bg-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border pb-4">
          <div className="space-y-1">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">
              {result.company} · {result.durationMinutes} min mock
            </p>
            <h2 className="text-2xl font-bold tracking-tight">
              {result.role} — Performance Report
            </h2>
            <p className="text-xs text-muted-foreground tabular-nums">
              Completed {new Date(result.createdAt).toLocaleString()}
            </p>
          </div>

          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="text-4xl font-bold tracking-tight text-primary">
              {result.scorePercent}%
            </span>
            <span className="text-sm text-muted-foreground">
              ({result.correctCount}/{result.totalQuestions} correct)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
          <div className="rounded-md border border-border bg-muted/20 p-3">
            <p className="text-muted-foreground">Correct</p>
            <p className="mt-1 text-lg font-semibold text-emerald-600 dark:text-emerald-400">
              {result.correctCount}
            </p>
          </div>
          <div className="rounded-md border border-border bg-muted/20 p-3">
            <p className="text-muted-foreground">Incorrect</p>
            <p className="mt-1 text-lg font-semibold text-destructive">
              {incorrectCount}
            </p>
          </div>
          <div className="rounded-md border border-border bg-muted/20 p-3">
            <p className="text-muted-foreground">Unanswered</p>
            <p className="mt-1 text-lg font-semibold text-foreground">
              {unansweredCount}
            </p>
          </div>
          <div className="rounded-md border border-border bg-muted/20 p-3">
            <p className="text-muted-foreground">Time Taken</p>
            <p className="mt-1 text-lg font-semibold text-foreground flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-muted-foreground shrink-0" />
              {result.durationSeconds !== null
                ? formatClockDuration(result.durationSeconds)
                : "—"}
            </p>
          </div>
        </div>
      </section>

      {/* Proctoring Summary */}
      <ProctorEventsLog
        events={result.proctorEvents ?? []}
        submissionReason={result.submissionReason}
        startedAt={result.startedAt}
        endsAt={result.endsAt}
      />

      {/* Score Per Section */}
      {sectionScores.length > 0 && (
        <section className="rounded-lg border border-border bg-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-primary" />
            <h3 className="text-base font-semibold">Score per Section</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sectionScores.map((sec) => {
              const performanceTone =
                sec.scorePercent >= 70
                  ? "text-emerald-600 dark:text-emerald-400"
                  : sec.scorePercent >= 45
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-destructive";
              return (
                <div
                  key={sec.sectionKey}
                  className="rounded-md border border-border bg-background p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{sec.label}</span>
                    <span className={`text-sm font-bold tabular-nums ${performanceTone}`}>
                      {sec.scorePercent}% ({sec.correctCount}/{sec.totalCount})
                    </span>
                  </div>
                  <Progress value={sec.scorePercent} className="h-2" />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                    <span>
                      Spent: {formatClockDuration(sec.spentSeconds)}
                    </span>
                    <span>
                      Target budget: {formatClockDuration(sec.allocatedSeconds)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Weak Topics & What to Study Next */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-lg border border-border bg-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <TrendingDown className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <h3 className="text-base font-semibold">Weak Topics (Below 70%)</h3>
          </div>

          {weakTopics.length === 0 ? (
            <div className="rounded-md border border-border bg-muted/20 p-4 text-sm text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Strong balance across sections — every tested topic scored 70% or higher.
              </span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {weakTopics.map((wt, idx) => (
                <div
                  key={`${wt.sectionKey}-${wt.topic}-${idx}`}
                  className="rounded-md border border-border bg-background p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">
                      {wt.topic}
                    </p>
                    <p className="text-xs text-muted-foreground">{wt.sectionLabel}</p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <p className="text-sm font-semibold text-destructive">
                      {wt.accuracyPercent}%
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {wt.correctCount}/{wt.totalCount} right
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-lg border border-border bg-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <BookOpenCheck className="h-4 w-4 text-primary" />
            <h3 className="text-base font-semibold">What to Study Next</h3>
          </div>

          {studyNext.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Review the question explanations below to tighten speed and accuracy.
            </p>
          ) : (
            <div className="space-y-3">
              {studyNext.map((rec, idx) => (
                <div
                  key={`${rec.topic}-${idx}`}
                  className="rounded-md border border-border bg-background p-3.5 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-foreground">{rec.topic}</p>
                    <span className="text-xs text-muted-foreground">{rec.sectionLabel}</span>
                  </div>
                  <p className="text-xs sm:text-sm text-foreground">{rec.action}</p>
                  <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
                    <span>{rec.why}</span>
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Question-by-Question Explanations */}
      <section className="rounded-lg border border-border bg-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
          <div>
            <h3 className="text-base font-semibold">
              Answer Explanations ({filteredQuestions.length} of {result.results.length})
            </h3>
            <p className="text-xs text-muted-foreground">
              Filter by section or focus on incorrect and unanswered questions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={sectionFilter} onValueChange={setSectionFilter}>
              <SelectTrigger className="w-[175px] h-9 text-xs">
                <SelectValue placeholder="All sections" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sections</SelectItem>
                {sectionScores.map((sec) => (
                  <SelectItem key={sec.sectionKey} value={sec.sectionKey}>
                    {sec.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v === "missed" ? "missed" : "all")}
            >
              <SelectTrigger className="w-[180px] h-9 text-xs">
                <SelectValue placeholder="All questions" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Questions</SelectItem>
                <SelectItem value="missed">Incorrect &amp; Unanswered</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {filteredQuestions.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center">
            No questions match the current filter.
          </p>
        ) : (
          <div className="space-y-4">
            {filteredQuestions.map((q) => {
              const isUnanswered = q.selectedIndex === -1;
              const secLabel = getMockSectionLabel(q.sectionKey);
              return (
                <article
                  key={q.questionId}
                  className="rounded-lg border border-border bg-background p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                      <span className="font-semibold text-foreground tabular-nums">
                        Q{q.position + 1}
                      </span>
                      <span>·</span>
                      <span>{secLabel}</span>
                      {q.topicTag && (
                        <>
                          <span>·</span>
                          <span>{q.topicTag}</span>
                        </>
                      )}
                    </div>

                    {q.isCorrect ? (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Correct
                      </span>
                    ) : isUnanswered ? (
                      <span className="inline-flex items-center gap-1 font-medium text-muted-foreground">
                        <MinusCircle className="h-3.5 w-3.5" />
                        Unanswered
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-medium text-destructive">
                        <XCircle className="h-3.5 w-3.5" />
                        Incorrect
                      </span>
                    )}
                  </div>

                  <p className="text-sm font-medium text-foreground leading-relaxed">
                    {q.prompt}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.options.map((opt, idx) => {
                      const isCorrectOpt = idx === q.correctIndex;
                      const isUserSelected = idx === q.selectedIndex;
                      let optionStyle = "border-border bg-card text-muted-foreground";
                      if (isCorrectOpt) {
                        optionStyle =
                          "border-emerald-500/60 bg-emerald-500/10 text-foreground font-medium";
                      } else if (isUserSelected && !q.isCorrect) {
                        optionStyle =
                          "border-destructive/60 bg-destructive/10 text-foreground";
                      }

                      return (
                        <div
                          key={idx}
                          className={`rounded-md border px-3 py-2 text-xs flex items-start justify-between gap-2 ${optionStyle}`}
                        >
                          <span>
                            <span className="font-semibold mr-1.5">
                              {OPTION_LABELS[idx] ?? idx + 1}.
                            </span>
                            {opt}
                          </span>
                          <span className="shrink-0 text-[11px]">
                            {isCorrectOpt
                              ? "Correct"
                              : isUserSelected
                                ? "Your choice"
                                : ""}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {q.explanation && (
                    <div className="rounded-md bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground leading-relaxed">
                      <span className="font-semibold text-foreground">Explanation: </span>
                      {q.explanation}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
