import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useUser } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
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
import { ProctoredExamWrapper } from "@/components/proctoring/ProctoredExamWrapper";
import { MockTestResultView } from "@/components/mock-tests/MockTestResultView";
import {
  PLACEMENT_MOCK_DISCLAIMER,
  formatClockDuration,
  getMockSectionLabel,
  type MockAttemptResultPayload,
  type MockGradedQuestionResult,
  type MockSectionBlueprint,
  type PlacementMockResultData,
  type PlacementMockSummary,
} from "@/lib/mockTests";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  Clock,
  Eraser,
  Info,
  Loader2,
  Send,
} from "lucide-react";

interface SafeMockQuestion {
  id: string;
  position: number;
  prompt: string;
  options: string[];
  sectionKey: string;
  topicTag: string | null;
}

interface MockTestRunnerProps {
  mockTest: PlacementMockSummary;
  onExit: () => void;
  onCompleted: (attemptId: string) => void;
}

const OPTION_LABELS = ["A", "B", "C", "D", "E", "F"];

function SectionClockTicker({
  activeSectionKey,
  onTick,
}: {
  activeSectionKey: string;
  onTick: (sectionKey: string) => void;
}) {
  useEffect(() => {
    if (!activeSectionKey) return;
    const id = window.setInterval(() => {
      onTick(activeSectionKey);
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeSectionKey, onTick]);

  return null;
}

export function MockTestRunner({
  mockTest,
  onExit,
  onCompleted,
}: MockTestRunnerProps) {
  const { isSignedIn } = useUser();
  const { invokeFunction } = useClerkSupabase();
  const { toast } = useToast();

  const [runKey, setRunKey] = useState(0);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [paletteScope, setPaletteScope] = useState<"section" | "all">("section");
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [markedQuestionIds, setMarkedQuestionIds] = useState<string[]>([]);
  const [sectionElapsed, setSectionElapsed] = useState<Record<string, number>>({});
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [pendingSubmitSessionId, setPendingSubmitSessionId] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [completedResult, setCompletedResult] =
    useState<MockAttemptResultPayload | null>(null);

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const sectionElapsedRef = useRef(sectionElapsed);
  sectionElapsedRef.current = sectionElapsed;

  const {
    data: questions = [],
    isLoading,
    isError,
  } = useQuery<SafeMockQuestion[]>({
    queryKey: ["placement-mock-questions", mockTest.quizId],
    queryFn: async () => {
      // Only fetch public question text & options; quiz_question_keys is strictly server-side
      const { data, error } = await supabase
        .from("quiz_questions")
        .select("id, position, prompt, options, section_key, topic_tag")
        .eq("quiz_id", mockTest.quizId)
        .order("position", { ascending: true });

      if (error) throw error;
      return (data ?? []).map((q) => ({
        id: q.id,
        position: q.position,
        prompt: q.prompt,
        options: Array.isArray(q.options) ? (q.options as string[]) : [],
        sectionKey: q.section_key || "aptitude",
        topicTag: q.topic_tag ?? null,
      }));
    },
  });

  const sections = useMemo<MockSectionBlueprint[]>(() => {
    if (Array.isArray(mockTest.sections) && mockTest.sections.length > 0) {
      return mockTest.sections;
    }
    const keys = Array.from(new Set(questions.map((q) => q.sectionKey)));
    return keys.map((key, idx) => ({
      key: key as MockSectionBlueprint["key"],
      label: getMockSectionLabel(key),
      description: "",
      targetCount: questions.filter((q) => q.sectionKey === key).length,
      generatedCount: questions.filter((q) => q.sectionKey === key).length,
      allocatedSeconds: Math.round((mockTest.durationMinutes * 60) / Math.max(1, keys.length)),
      order: idx,
    }));
  }, [mockTest.sections, mockTest.durationMinutes, questions]);

  const activeQuestion = questions[currentIdx] ?? null;
  const activeSectionKey = activeQuestion?.sectionKey ?? sections[0]?.key ?? "aptitude";
  const activeSectionMeta =
    sections.find((s) => s.key === activeSectionKey) ?? sections[0] ?? null;

  const handleRestoreAnswers = useCallback((saved: Record<string, number>) => {
    setAnswers(saved);
  }, []);

  const handleRestoreMarked = useCallback((saved: string[]) => {
    setMarkedQuestionIds(saved);
  }, []);

  const handleRestoreSectionElapsed = useCallback((saved: Record<string, number>) => {
    setSectionElapsed(saved);
  }, []);

  const handleSectionTick = useCallback((secKey: string) => {
    setSectionElapsed((prev) => ({
      ...prev,
      [secKey]: (prev[secKey] ?? 0) + 1,
    }));
  }, []);

  const markedSet = useMemo(() => new Set(markedQuestionIds), [markedQuestionIds]);

  const toggleMarkQuestion = (questionId: string) => {
    setMarkedQuestionIds((prev) =>
      prev.includes(questionId)
        ? prev.filter((id) => id !== questionId)
        : [...prev, questionId],
    );
  };

  const handleSelectOption = (questionId: string, optIndex: number) => {
    if (completedResult) return;
    setAnswers((prev) => ({ ...prev, [questionId]: optIndex }));
  };

  const handleClearChoice = (questionId: string) => {
    if (completedResult) return;
    setAnswers((prev) => {
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  };

  const jumpToSection = (sectionKey: string) => {
    const firstIdx = questions.findIndex((q) => q.sectionKey === sectionKey);
    if (firstIdx !== -1) {
      setCurrentIdx(firstIdx);
    }
  };

  const buildResultPayload = useCallback(
    (payload: Record<string, unknown>): MockAttemptResultPayload => {
      return {
        attemptId: String(payload.attemptId ?? ""),
        quizId: String(payload.quizId ?? mockTest.quizId),
        sessionId: typeof payload.sessionId === "string" ? payload.sessionId : undefined,
        createdAt: String(payload.createdAt ?? new Date().toISOString()),
        startedAt: typeof payload.startedAt === "string" ? payload.startedAt : undefined,
        endsAt: typeof payload.endsAt === "string" ? payload.endsAt : undefined,
        submissionReason:
          typeof payload.submissionReason === "string" ? payload.submissionReason : "manual",
        violationCount: Number(payload.violationCount ?? 0),
        proctorEvents: Array.isArray(payload.proctorEvents)
          ? (payload.proctorEvents as MockAttemptResultPayload["proctorEvents"])
          : [],
        correctCount: Number(payload.correctCount ?? 0),
        totalQuestions: Number(payload.totalQuestions ?? questions.length),
        scorePercent: Number(payload.scorePercent ?? 0),
        durationSeconds:
          typeof payload.durationSeconds === "number" ? payload.durationSeconds : null,
        results: Array.isArray(payload.results)
          ? (payload.results as MockGradedQuestionResult[])
          : [],
        mockResult:
          payload.mockResult && typeof payload.mockResult === "object"
            ? (payload.mockResult as PlacementMockResultData)
            : null,
        company: mockTest.company,
        role: mockTest.role,
        durationMinutes: mockTest.durationMinutes,
      };
    },
    [mockTest.company, mockTest.role, mockTest.durationMinutes, mockTest.quizId, questions.length],
  );

  const finalizeAndShowResult = useCallback(
    (payload: Record<string, unknown>, notice?: string) => {
      const formatted = buildResultPayload(payload);
      setCompletedResult(formatted);
      toast({
        title: `Mock test scored: ${formatted.scorePercent}%`,
        description:
          notice ||
          `${formatted.correctCount}/${formatted.totalQuestions} correct across ${mockTest.company} practice sections.`,
      });
      onCompleted(formatted.attemptId);
    },
    [buildResultPayload, mockTest.company, onCompleted, toast],
  );

  const handleAutoViolationSubmit = useCallback(
    (payload: Record<string, unknown>) => {
      finalizeAndShowResult(
        payload,
        "Automatically submitted on the 3rd proctoring warning.",
      );
    },
    [finalizeAndShowResult],
  );

  const submitMockAttempt = useCallback(
    async (sessionId: string, reason: "manual" | "time_up") => {
      if (!isSignedIn) {
        toast({
          title: "Sign in required",
          description: "Please sign in to submit your mock test.",
          variant: "destructive",
        });
        return;
      }

      setSubmitting(true);
      try {
        const { data, error } = await invokeFunction<Record<string, unknown>>("quizzes", {
          body: {
            action: "submit",
            quizId: mockTest.quizId,
            sessionId,
            answers: answersRef.current,
            sectionElapsed: sectionElapsedRef.current,
            submissionReason: reason,
          },
        });

        if (error || !data?.success) {
          throw new Error(
            error?.message ||
              (typeof data?.error === "string" ? data.error : "Could not submit mock test."),
          );
        }

        finalizeAndShowResult(
          data,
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
        setConfirmSubmitOpen(false);
      }
    },
    [finalizeAndShowResult, invokeFunction, isSignedIn, mockTest.quizId, toast],
  );

  const handleTimeExpired = useCallback(
    async (sessionId: string) => {
      await submitMockAttempt(sessionId, "time_up");
    },
    [submitMockAttempt],
  );

  const handleRetake = () => {
    setCompletedResult(null);
    setAnswers({});
    setMarkedQuestionIds([]);
    setSectionElapsed({});
    setCurrentIdx(0);
    setRunKey((k) => k + 1);
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-80 w-full rounded-lg" />
      </div>
    );
  }

  if (isError || questions.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 sm:p-8 text-center space-y-4">
        <p className="text-sm text-muted-foreground">
          Questions for this placement mock test are not ready yet.
        </p>
        <Button type="button" variant="outline" size="sm" onClick={onExit}>
          Back to Placement Mock Tests
        </Button>
      </div>
    );
  }

  const totalAnswered = Object.keys(answers).length;
  const totalUnanswered = Math.max(0, questions.length - totalAnswered);
  const totalMarked = markedQuestionIds.length;

  const paletteQuestions =
    paletteScope === "section"
      ? questions
          .map((q, idx) => ({ q, idx }))
          .filter(({ q }) => q.sectionKey === activeSectionKey)
      : questions.map((q, idx) => ({ q, idx }));

  const currentSectionSpent = sectionElapsed[activeSectionKey] ?? 0;
  const currentSectionAllocated = activeSectionMeta?.allocatedSeconds ?? 0;
  const currentSectionDelta = currentSectionAllocated - currentSectionSpent;

  const sectionOrderIndex = sections.findIndex((s) => s.key === activeSectionKey);
  const nextSection =
    sectionOrderIndex >= 0 && sectionOrderIndex + 1 < sections.length
      ? sections[sectionOrderIndex + 1]
      : null;

  return (
    <ProctoredExamWrapper
      key={`${mockTest.quizId}-${runKey}`}
      quizId={mockTest.quizId}
      title={`${mockTest.company} · ${mockTest.role} (${mockTest.durationMinutes} min Mock)`}
      questionCount={questions.length}
      timeLimitSeconds={mockTest.durationMinutes * 60}
      answers={answers}
      markedQuestionIds={markedQuestionIds}
      sectionElapsed={sectionElapsed}
      isCompleted={Boolean(completedResult)}
      onRestoreAnswers={handleRestoreAnswers}
      onRestoreMarked={handleRestoreMarked}
      onRestoreSectionElapsed={handleRestoreSectionElapsed}
      onAutoViolationSubmit={handleAutoViolationSubmit}
      onTimeExpired={handleTimeExpired}
      onExit={onExit}
    >
      {(proctorCtx) =>
        completedResult ? (
          <MockTestResultView
            result={completedResult}
            onBack={onExit}
            onRetake={handleRetake}
          />
        ) : (
          <div className="space-y-4">
            <SectionClockTicker
              activeSectionKey={activeSectionKey}
              onTick={handleSectionTick}
            />

            {/* Mandatory Disclaimer */}
            <div
              role="note"
              className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 flex items-center gap-2 text-xs"
            >
              <Info className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="text-foreground">{PLACEMENT_MOCK_DISCLAIMER}</span>
            </div>

            {/* Section Switcher Bar */}
            <div className="rounded-lg border border-border bg-card p-2.5 flex flex-wrap items-center gap-2">
              {sections.map((sec) => {
                const secQuestions = questions.filter((q) => q.sectionKey === sec.key);
                const secAnswered = secQuestions.filter(
                  (q) => answers[q.id] !== undefined,
                ).length;
                const isActive = sec.key === activeSectionKey;

                return (
                  <button
                    key={sec.key}
                    type="button"
                    onClick={() => jumpToSection(sec.key)}
                    className={`rounded-md border px-3 py-2 text-left text-xs transition-colors flex items-center gap-2 ${
                      isActive
                        ? "border-primary bg-primary text-primary-foreground font-medium"
                        : "border-border bg-background hover:bg-muted/40 text-foreground"
                    }`}
                  >
                    <span>{sec.label}</span>
                    <span
                      className={`tabular-nums ${
                        isActive ? "text-primary-foreground/85" : "text-muted-foreground"
                      }`}
                    >
                      {secAnswered}/{secQuestions.length}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Main Workspace + Question Palette */}
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-4 items-start">
              {/* Active Question Area */}
              {activeQuestion && (
                <div className="rounded-lg border border-border bg-card p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                      <span className="font-semibold text-foreground tabular-nums">
                        Question {currentIdx + 1} of {questions.length}
                      </span>
                      <span>·</span>
                      <span className="font-medium text-foreground">
                        {getMockSectionLabel(activeQuestion.sectionKey)}
                      </span>
                      {activeQuestion.topicTag && (
                        <>
                          <span>·</span>
                          <span>{activeQuestion.topicTag}</span>
                        </>
                      )}
                    </div>

                    {/* Active Section Timer */}
                    <div
                      className={`inline-flex items-center gap-1.5 font-medium tabular-nums ${
                        currentSectionDelta < 0
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-muted-foreground"
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      {currentSectionDelta >= 0 ? (
                        <span>
                          Section budget left: {formatClockDuration(currentSectionDelta)}
                        </span>
                      ) : (
                        <span>
                          Over section budget: +
                          {formatClockDuration(Math.abs(currentSectionDelta))}
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-base sm:text-lg font-semibold text-foreground leading-relaxed">
                    {activeQuestion.prompt}
                  </p>

                  <div className="space-y-2.5" role="radiogroup" aria-label="Answer options">
                    {activeQuestion.options.map((opt, idx) => {
                      const isSelected = answers[activeQuestion.id] === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          disabled={submitting}
                          onClick={() => handleSelectOption(activeQuestion.id, idx)}
                          className={`w-full text-left rounded-md border px-4 py-3 text-sm transition-colors flex items-start gap-3 ${
                            isSelected
                              ? "border-primary bg-primary/10 text-foreground"
                              : "border-border bg-background hover:bg-muted/40 text-foreground"
                          }`}
                        >
                          <span
                            className={`h-6 w-6 rounded-md border text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 ${
                              isSelected
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-muted/40 text-muted-foreground"
                            }`}
                          >
                            {OPTION_LABELS[idx] ?? idx + 1}
                          </span>
                          <span className="leading-relaxed">{opt}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Question Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant={markedSet.has(activeQuestion.id) ? "default" : "outline"}
                        size="sm"
                        onClick={() => toggleMarkQuestion(activeQuestion.id)}
                        className="gap-1.5"
                      >
                        <Bookmark className="h-3.5 w-3.5" />
                        {markedSet.has(activeQuestion.id)
                          ? "Marked for Review"
                          : "Mark for Review"}
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={answers[activeQuestion.id] === undefined || submitting}
                        onClick={() => handleClearChoice(activeQuestion.id)}
                        className="gap-1.5 text-muted-foreground"
                      >
                        <Eraser className="h-3.5 w-3.5" />
                        Clear
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={currentIdx === 0 || submitting}
                        onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                        className="gap-1"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Prev
                      </Button>

                      {currentIdx < questions.length - 1 ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={submitting}
                          onClick={() =>
                            setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))
                          }
                          className="gap-1"
                        >
                          Next
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      ) : nextSection ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={submitting}
                          onClick={() => jumpToSection(nextSection.key)}
                          className="gap-1"
                        >
                          Next Section
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}

                      <Button
                        type="button"
                        size="sm"
                        disabled={submitting}
                        onClick={() => {
                          setPendingSubmitSessionId(proctorCtx.sessionId);
                          setConfirmSubmitOpen(true);
                        }}
                        className="gap-1.5"
                      >
                        {submitting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        Submit Test
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {/* Question Palette Sidebar / Mobile Panel */}
              <aside
                aria-label="Question Palette"
                className="rounded-lg border border-border bg-card p-4 space-y-4 lg:sticky lg:top-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Question Palette</h3>
                  <div className="flex items-center gap-1 rounded-md border border-border p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPaletteScope("section")}
                      className={`px-2 py-1 rounded-sm transition-colors ${
                        paletteScope === "section"
                          ? "bg-primary text-primary-foreground font-medium"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Section
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaletteScope("all")}
                      className={`px-2 py-1 rounded-sm transition-colors ${
                        paletteScope === "all"
                          ? "bg-primary text-primary-foreground font-medium"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      All ({questions.length})
                    </button>
                  </div>
                </div>

                {/* Accessible Legend */}
                <div className="grid grid-cols-2 gap-1.5 text-[11px] text-muted-foreground border-b border-border pb-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-4 w-4 rounded bg-emerald-600 text-white inline-flex items-center justify-center text-[10px]">
                      <Check className="h-2.5 w-2.5" />
                    </span>
                    Answered ({totalAnswered})
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-4 w-4 rounded border border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300 inline-flex items-center justify-center">
                      <Bookmark className="h-2.5 w-2.5" />
                    </span>
                    Marked ({totalMarked})
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-4 w-4 rounded border border-border bg-background inline-block" />
                    Unanswered ({totalUnanswered})
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-4 w-4 rounded ring-2 ring-primary border border-primary inline-block" />
                    Current
                  </span>
                </div>

                {/* Palette Buttons */}
                <div className="grid grid-cols-5 gap-2 max-h-72 overflow-y-auto pr-0.5 tabular-nums">
                  {paletteQuestions.map(({ q, idx }) => {
                    const isAnswered = answers[q.id] !== undefined;
                    const isMarked = markedSet.has(q.id);
                    const isCurrent = idx === currentIdx;

                    let btnClass =
                      "border-border bg-background text-foreground hover:bg-muted/40";
                    if (isAnswered && isMarked) {
                      btnClass =
                        "border-amber-600 bg-amber-600 text-white hover:bg-amber-600/90";
                    } else if (isMarked) {
                      btnClass =
                        "border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300";
                    } else if (isAnswered) {
                      btnClass =
                        "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-600/90";
                    }

                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setCurrentIdx(idx)}
                        aria-label={`Question ${q.position + 1}${
                          isAnswered ? ", answered" : ", unanswered"
                        }${isMarked ? ", marked for review" : ""}`}
                        className={`relative h-9 rounded-md border text-xs font-medium flex items-center justify-center gap-0.5 transition-colors ${btnClass} ${
                          isCurrent ? "ring-2 ring-primary ring-offset-1 ring-offset-background" : ""
                        }`}
                      >
                        <span>{q.position + 1}</span>
                        {isMarked && <Bookmark className="h-2.5 w-2.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                <Button
                  type="button"
                  size="sm"
                  className="w-full gap-1.5"
                  disabled={submitting}
                  onClick={() => {
                    setPendingSubmitSessionId(proctorCtx.sessionId);
                    setConfirmSubmitOpen(true);
                  }}
                >
                  {submitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Finish &amp; Submit Mock Test
                </Button>
              </aside>
            </div>

            {/* Submit Confirmation Dialog */}
            <AlertDialog open={confirmSubmitOpen} onOpenChange={setConfirmSubmitOpen}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Submit Placement Mock Test?</AlertDialogTitle>
                  <AlertDialogDescription asChild>
                    <div className="space-y-2 text-sm text-muted-foreground">
                      <p>
                        Once submitted, your answers are scored on the server and your
                        proctored session closes.
                      </p>
                      <div className="rounded-md border border-border bg-muted/20 p-3 text-xs space-y-1 tabular-nums text-foreground">
                        <p>Answered: {totalAnswered} of {questions.length}</p>
                        <p>Unanswered: {totalUnanswered}</p>
                        <p>Marked for review: {totalMarked}</p>
                      </div>
                    </div>
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={submitting}>
                    Continue Test
                  </AlertDialogCancel>
                  <AlertDialogAction
                    disabled={submitting}
                    onClick={(e) => {
                      e.preventDefault();
                      void submitMockAttempt(pendingSubmitSessionId, "manual");
                    }}
                  >
                    {submitting ? "Submitting…" : "Submit Now"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        )
      }
    </ProctoredExamWrapper>
  );
}
