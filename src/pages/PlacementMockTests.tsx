import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useUser } from "@clerk/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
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
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { useAiQuota } from "@/hooks/useAiQuota";
import { MockTestRunner } from "@/components/mock-tests/MockTestRunner";
import { MockTestResultView } from "@/components/mock-tests/MockTestResultView";
import {
  MOCK_TEST_DURATIONS,
  PLACEMENT_MOCK_DISCLAIMER,
  buildMockTestSectionBlueprint,
  getTotalTargetQuestionsForDuration,
  type MockAttemptResultPayload,
  type MockTestDuration,
  type PlacementMockSummary,
} from "@/lib/mockTests";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  Lock,
  PauseCircle,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";

export default function PlacementMockTests() {
  const { isSignedIn, isLoaded } = useUser();
  const { invokeFunction } = useClerkSupabase();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const aiQuota = useAiQuota("placement_mock");

  const [searchParams, setSearchParams] = useSearchParams();
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [durationMinutes, setDurationMinutes] = useState<MockTestDuration>(60);

  const [creating, setCreating] = useState(false);
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [generationLiveState, setGenerationLiveState] =
    useState<PlacementMockSummary | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const pauseRequestedRef = useRef(false);

  const [activeMockTest, setActiveMockTest] =
    useState<PlacementMockSummary | null>(null);
  const [viewingResult, setViewingResult] =
    useState<MockAttemptResultPayload | null>(null);
  const [loadingResultId, setLoadingResultId] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] =
    useState<PlacementMockSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const autoResumedSessionRef = useRef(false);

  const durationBlueprint = useMemo(
    () => buildMockTestSectionBlueprint(durationMinutes),
    [durationMinutes],
  );
  const durationTotalQuestions = useMemo(
    () => getTotalTargetQuestionsForDuration(durationMinutes),
    [durationMinutes],
  );

  const {
    data: mockTests = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<PlacementMockSummary[]>({
    queryKey: ["placement-mock-tests"],
    enabled: Boolean(isLoaded && isSignedIn),
    queryFn: async () => {
      const { data, error } = await invokeFunction<{
        success?: boolean;
        mockTests?: PlacementMockSummary[];
        error?: string;
      }>("placement-mock-tests", {
        body: { action: "list_my_mock_tests" },
      });
      if (error || !data?.success) {
        throw new Error(
          error?.message || data?.error || "Could not load placement mock tests.",
        );
      }
      return data.mockTests ?? [];
    },
  });

  const openMockRunner = useCallback(
    (mock: PlacementMockSummary) => {
      setViewingResult(null);
      setActiveMockTest(mock);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set("mock", mock.id);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const closeMockRunner = useCallback(() => {
    setActiveMockTest(null);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("mock");
        return next;
      },
      { replace: true },
    );
    void refetch();
  }, [refetch, setSearchParams]);

  const urlMockId = searchParams.get("mock");

  useEffect(() => {
    if (activeMockTest || viewingResult || mockTests.length === 0) return;

    if (urlMockId) {
      const matched = mockTests.find(
        (m) => m.id === urlMockId && m.generationStatus === "ready",
      );
      if (matched) {
        setActiveMockTest(matched);
        return;
      }
    }

    if (!autoResumedSessionRef.current) {
      const withLiveSession = mockTests.find(
        (m) => m.generationStatus === "ready" && Boolean(m.activeSession),
      );
      if (withLiveSession) {
        autoResumedSessionRef.current = true;
        openMockRunner(withLiveSession);
      }
    }
  }, [activeMockTest, viewingResult, mockTests, urlMockId, openMockRunner]);

  const runBatchGenerationLoop = useCallback(
    async (initialMock: PlacementMockSummary) => {
      pauseRequestedRef.current = false;
      setGeneratingId(initialMock.id);
      setGenerationLiveState(initialMock);
      setGenerationError(null);

      let current = initialMock;
      let loops = 0;
      const MAX_LOOPS = 30;

      try {
        while (loops < MAX_LOOPS) {
          if (pauseRequestedRef.current) {
            toast({
              title: "Generation paused",
              description: `${current.generatedQuestions}/${current.totalTargetQuestions} questions saved. Click Resume anytime (uses 0 extra daily quota).`,
            });
            break;
          }

          loops += 1;
          const { data, error } = await invokeFunction<{
            success?: boolean;
            done?: boolean;
            resumable?: boolean;
            mockTest?: PlacementMockSummary;
            error?: string;
          }>("placement-mock-tests", {
            body: {
              action: "generate_next_batch",
              mockTestId: current.id,
            },
          });

          if (error || !data?.success || !data.mockTest) {
            const msg =
              data?.error ||
              error?.message ||
              "Batch generation paused due to a network or server error. Click Resume to continue.";
            setGenerationError(msg);
            toast({
              title: "Generation interrupted",
              description: msg,
              variant: "destructive",
            });
            break;
          }

          current = {
            ...current,
            ...data.mockTest,
          };
          setGenerationLiveState(current);

          if (data.done || current.generationStatus === "ready") {
            toast({
              title: "Placement mock test ready",
              description: `${current.company} · ${current.role} (${current.totalTargetQuestions} questions) is ready for proctored practice.`,
            });
            break;
          }
        }
      } finally {
        setGeneratingId(null);
        void refetch();
      }
    },
    [invokeFunction, refetch, toast],
  );

  const handleCreateAndGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      toast({
        title: "Sign in required",
        description: "Please sign in to create a placement mock test.",
        variant: "destructive",
      });
      return;
    }

    const cleanCompany = company.trim().replace(/\s+/g, " ");
    const cleanRole = role.trim().replace(/\s+/g, " ");
    if (cleanCompany.length < 2 || cleanCompany.length > 100) {
      toast({
        title: "Company name required",
        description: "Enter a company name between 2 and 100 characters.",
        variant: "destructive",
      });
      return;
    }
    if (cleanRole.length < 2 || cleanRole.length > 120) {
      toast({
        title: "Target role required",
        description: "Enter a role (for example, Embedded Engineer) between 2 and 120 characters.",
        variant: "destructive",
      });
      return;
    }

    setCreating(true);
    setGenerationError(null);
    try {
      const { data, error } = await invokeFunction<{
        success?: boolean;
        mockTest?: PlacementMockSummary;
        quota?: { used: number; limit: number; remaining: number };
        error?: string;
      }>("placement-mock-tests", {
        body: {
          action: "create_mock_test",
          company: cleanCompany,
          role: cleanRole,
          durationMinutes,
        },
      });

      if (data?.quota) {
        aiQuota.applyServerQuota(data.quota);
      }

      if (error || !data?.success || !data.mockTest) {
        if (data?.error?.toLowerCase().includes("daily")) {
          aiQuota.markLimitReached();
        }
        throw new Error(
          data?.error || error?.message || "Could not create placement mock test.",
        );
      }

      void aiQuota.refresh();
      void refetch();
      setCompany("");
      setRole("");
      await runBatchGenerationLoop(data.mockTest);
    } catch (err) {
      toast({
        title: "Could not start mock test",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleOpenResult = async (mock: PlacementMockSummary, attemptId: string) => {
    setLoadingResultId(mock.id);
    try {
      const { data, error } = await invokeFunction<{
        success?: boolean;
        attempt?: {
          attemptId: string;
          quizId: string;
          sessionId?: string;
          createdAt: string;
          correctCount: number;
          totalQuestions: number;
          scorePercent: number;
          durationSeconds: number | null;
          submissionReason?: string | null;
          violationCount?: number;
          proctorEvents?: MockAttemptResultPayload["proctorEvents"];
          results?: MockAttemptResultPayload["results"];
          mockTest?: {
            company?: string;
            role?: string;
            duration_minutes?: number;
          } | null;
          mockResult?: MockAttemptResultPayload["mockResult"];
        };
        error?: string;
      }>("placement-mock-tests", {
        body: { action: "get_mock_test_result", attemptId },
      });

      if (error || !data?.success || !data.attempt) {
        throw new Error(
          data?.error || error?.message || "Could not load mock test report.",
        );
      }

      const a = data.attempt;
      setViewingResult({
        attemptId: a.attemptId,
        quizId: a.quizId,
        sessionId: a.sessionId,
        createdAt: a.createdAt,
        submissionReason: a.submissionReason,
        violationCount: a.violationCount,
        proctorEvents: a.proctorEvents ?? [],
        correctCount: a.correctCount,
        totalQuestions: a.totalQuestions,
        scorePercent: a.scorePercent,
        durationSeconds: a.durationSeconds,
        results: a.results ?? [],
        mockResult: a.mockResult ?? null,
        company: a.mockTest?.company ?? mock.company,
        role: a.mockTest?.role ?? mock.role,
        durationMinutes: a.mockTest?.duration_minutes ?? mock.durationMinutes,
      });
    } catch (err) {
      toast({
        title: "Report unavailable",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoadingResultId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { data, error } = await invokeFunction<{
        success?: boolean;
        error?: string;
      }>("placement-mock-tests", {
        body: { action: "delete_mock_test", mockTestId: deleteTarget.id },
      });

      if (error || !data?.success) {
        throw new Error(
          data?.error || error?.message || "Could not delete mock test.",
        );
      }

      if (generationLiveState?.id === deleteTarget.id) {
        setGenerationLiveState(null);
      }
      queryClient.setQueryData<PlacementMockSummary[]>(
        ["placement-mock-tests"],
        (prev) => (prev ?? []).filter((m) => m.id !== deleteTarget.id),
      );
      toast({
        title: "Mock test deleted",
        description: `${deleteTarget.company} · ${deleteTarget.role} was removed.`,
      });
      setDeleteTarget(null);
    } catch (err) {
      toast({
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="flex-1 container mx-auto px-4 py-8 max-w-6xl space-y-6">
        {activeMockTest ? (
          <MockTestRunner
            mockTest={activeMockTest}
            onExit={closeMockRunner}
            onCompleted={() => {
              void refetch();
            }}
          />
        ) : viewingResult ? (
          <MockTestResultView
            result={viewingResult}
            onBack={() => setViewingResult(null)}
            onRetake={() => {
              const target = mockTests.find((m) => m.quizId === viewingResult.quizId);
              setViewingResult(null);
              if (target) openMockRunner(target);
            }}
          />
        ) : (
          <>
            {/* Top Header */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-border pb-6">
              <div className="space-y-1.5">
                <p className="text-xs uppercase tracking-widest text-muted-foreground">
                  IdeaHub+ · Placement Prep
                </p>
                <h1 className="text-3xl font-bold tracking-tight">
                  Placement Mock Tests
                </h1>
                <p className="text-sm text-muted-foreground max-w-2xl">
                  Generate a timed 5-section placement assessment tailored to your target
                  company style and engineering role, run inside our proctored exam wrapper.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link to="/quizzes">
                  <Button type="button" variant="outline" size="sm" className="gap-1.5">
                    Interactive Quizzes
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
                <Link to="/career">
                  <Button type="button" variant="outline" size="sm" className="gap-1.5">
                    Career Roadmaps
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </div>
            </div>

            {/* Mandatory Disclaimer */}
            <div
              role="note"
              className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm"
            >
              <Info className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-medium text-foreground">{PLACEMENT_MOCK_DISCLAIMER}</p>
                <p className="text-xs text-muted-foreground">
                  Questions are original practice sets generated in small batches without
                  reproducing published exam papers.
                </p>
              </div>
            </div>

            {!isLoaded ? (
              <Skeleton className="h-64 w-full rounded-lg" />
            ) : !isSignedIn ? (
              <div className="rounded-lg border border-border bg-card p-6 sm:p-8 text-center space-y-4">
                <Lock className="h-7 w-7 text-primary mx-auto" />
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold">
                    Sign in to generate and take placement mock tests
                  </h2>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto">
                    Your generated mock tests, server-timed proctored sessions, section
                    scores, and study recommendations are saved privately to your account.
                  </p>
                </div>
                <Link to="/sign-in">
                  <Button size="sm">Sign In</Button>
                </Link>
              </div>
            ) : (
              <>
                {/* Builder + Section Blueprint */}
                <section className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-6">
                  <form
                    onSubmit={handleCreateAndGenerate}
                    className="rounded-lg border border-border bg-card p-5 sm:p-6 space-y-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-primary" />
                        <h2 className="text-base font-semibold">
                          Configure Placement Mock Test
                        </h2>
                      </div>
                      <span
                        className={`text-xs font-medium tabular-nums ${
                          aiQuota.isLimitReached
                            ? "text-destructive"
                            : "text-muted-foreground"
                        }`}
                      >
                        Daily limit: {aiQuota.remaining}/{aiQuota.limit} left today
                      </span>
                    </div>

                    {aiQuota.isLimitReached && (
                      <div
                        role="alert"
                        className="rounded-md border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive space-y-1"
                      >
                        <p className="font-medium">{aiQuota.limitMessage}</p>
                        <p className="text-muted-foreground">
                          If an existing mock test stopped mid-generation, you can still click
                          Resume below without using extra quota.
                        </p>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="mock-company" className="flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                          Target Company
                        </Label>
                        <Input
                          id="mock-company"
                          value={company}
                          onChange={(e) => setCompany(e.target.value)}
                          placeholder="e.g., Texas Instruments, Bosch, TCS"
                          maxLength={100}
                          disabled={creating || Boolean(generatingId) || aiQuota.isLimitReached}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="mock-role" className="flex items-center gap-1.5">
                          <Briefcase className="h-3.5 w-3.5 text-muted-foreground" />
                          Target Role
                        </Label>
                        <Input
                          id="mock-role"
                          value={role}
                          onChange={(e) => setRole(e.target.value)}
                          placeholder="e.g., Embedded Engineer, Backend Developer"
                          maxLength={120}
                          disabled={creating || Boolean(generatingId) || aiQuota.isLimitReached}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                        Test Duration
                      </Label>
                      <div className="grid grid-cols-3 gap-2.5">
                        {MOCK_TEST_DURATIONS.map((mins) => {
                          const totalQs = getTotalTargetQuestionsForDuration(mins);
                          const selected = durationMinutes === mins;
                          return (
                            <button
                              key={mins}
                              type="button"
                              disabled={creating || Boolean(generatingId)}
                              onClick={() => setDurationMinutes(mins)}
                              className={`rounded-md border p-3 text-left transition-colors ${
                                selected
                                  ? "border-primary bg-primary/10 text-foreground"
                                  : "border-border bg-background hover:bg-muted/40 text-foreground"
                              }`}
                            >
                              <p className="text-sm font-semibold tabular-nums">
                                {mins} mins
                              </p>
                              <p className="text-xs text-muted-foreground tabular-nums">
                                {totalQs} questions
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 text-primary shrink-0" />
                        Starts in Proctored Exam Mode with server timer &amp; autosave.
                      </p>

                      <Button
                        type="submit"
                        size="sm"
                        disabled={
                          creating ||
                          Boolean(generatingId) ||
                          aiQuota.isLimitReached ||
                          company.trim().length < 2 ||
                          role.trim().length < 2
                        }
                        className="gap-1.5"
                      >
                        {creating || generatingId ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Sparkles className="h-4 w-4" />
                        )}
                        {creating
                          ? "Creating blueprint…"
                          : generatingId
                            ? "Generating batches…"
                            : "Create & Generate Mock Test"}
                      </Button>
                    </div>
                  </form>

                  {/* 5-Section Blueprint Preview OR Active Generation Progress */}
                  <div className="rounded-lg border border-border bg-card p-5 sm:p-6 space-y-4">
                    {generationLiveState && generatingId === generationLiveState.id ? (
                      <>
                        <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                          <div>
                            <p className="text-xs uppercase tracking-widest text-muted-foreground">
                              Generating in small batches
                            </p>
                            <h2 className="text-base font-semibold">
                              {generationLiveState.company} · {generationLiveState.role}
                            </h2>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              pauseRequestedRef.current = true;
                            }}
                            className="gap-1.5 shrink-0"
                          >
                            <PauseCircle className="h-3.5 w-3.5" />
                            Pause
                          </Button>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs tabular-nums">
                            <span className="text-muted-foreground">Overall progress</span>
                            <span className="font-semibold text-foreground">
                              {generationLiveState.generatedQuestions}/
                              {generationLiveState.totalTargetQuestions} questions
                            </span>
                          </div>
                          <Progress
                            value={
                              generationLiveState.totalTargetQuestions > 0
                                ? Math.round(
                                    (generationLiveState.generatedQuestions /
                                      generationLiveState.totalTargetQuestions) *
                                      100,
                                  )
                                : 0
                            }
                            className="h-2"
                          />
                        </div>

                        <div className="space-y-2">
                          {generationLiveState.sections.map((sec) => {
                            const done = sec.generatedCount >= sec.targetCount;
                            return (
                              <div
                                key={sec.key}
                                className="flex items-center justify-between gap-2 text-xs rounded-md border border-border bg-background px-3 py-2 tabular-nums"
                              >
                                <span className="font-medium text-foreground flex items-center gap-1.5">
                                  {done ? (
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                                  )}
                                  {sec.label}
                                </span>
                                <span className="text-muted-foreground">
                                  {sec.generatedCount}/{sec.targetCount}
                                </span>
                              </div>
                            );
                          })}
                        </div>

                        {generationError && (
                          <p className="text-xs text-destructive">{generationError}</p>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
                          <h2 className="text-base font-semibold">
                            5-Section Test Blueprint
                          </h2>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {durationMinutes} mins · {durationTotalQuestions} Qs
                          </span>
                        </div>

                        <div className="space-y-2.5">
                          {durationBlueprint.map((sec) => (
                            <div
                              key={sec.key}
                              className="rounded-md border border-border bg-background px-3.5 py-2.5 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-medium text-foreground">
                                  {sec.label}
                                </p>
                                <p className="text-[11px] text-muted-foreground truncate">
                                  {sec.description}
                                </p>
                              </div>
                              <div className="text-right shrink-0 text-xs tabular-nums">
                                <p className="font-semibold text-foreground">
                                  {sec.targetCount} Qs
                                </p>
                                <p className="text-muted-foreground">
                                  {Math.round(sec.allocatedSeconds / 60)} min
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </section>

                {/* My Placement Mock Tests List */}
                <section className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold">My Placement Mock Tests</h2>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void refetch()}
                      className="gap-1.5 text-xs"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Refresh
                    </Button>
                  </div>

                  {isLoading ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {Array.from({ length: 2 }).map((_, i) => (
                        <Skeleton key={i} className="h-44 w-full rounded-lg" />
                      ))}
                    </div>
                  ) : isError ? (
                    <div className="rounded-lg border border-border bg-card p-6 text-center space-y-3">
                      <p className="text-sm text-muted-foreground">
                        Could not load your placement mock tests.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void refetch()}
                      >
                        Retry
                      </Button>
                    </div>
                  ) : mockTests.length === 0 ? (
                    <div className="rounded-lg border border-border bg-card p-8 text-center space-y-2">
                      <p className="text-sm font-medium text-foreground">
                        No placement mock tests yet
                      </p>
                      <p className="text-xs text-muted-foreground max-w-md mx-auto">
                        Enter a target company, role, and duration above to generate your
                        first 5-section company-style practice assessment.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {mockTests.map((mock) => {
                        const isCurrentlyGenerating = generatingId === mock.id;
                        const progressPct =
                          mock.totalTargetQuestions > 0
                            ? Math.round(
                                (mock.generatedQuestions / mock.totalTargetQuestions) * 100,
                              )
                            : 0;
                        const isIncomplete = mock.generationStatus !== "ready";

                        return (
                          <article
                            key={mock.id}
                            className="rounded-lg border border-border bg-card p-5 flex flex-col justify-between gap-4"
                          >
                            <div className="space-y-3">
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0 space-y-0.5">
                                  <p className="text-xs text-muted-foreground">
                                    {mock.company} ·{" "}
                                    <span className="tabular-nums">
                                      {mock.durationMinutes} mins
                                    </span>
                                  </p>
                                  <h3 className="text-base font-semibold text-foreground truncate">
                                    {mock.role}
                                  </h3>
                                </div>

                                <span
                                  className={`text-xs font-medium shrink-0 inline-flex items-center gap-1 ${
                                    mock.generationStatus === "ready"
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : mock.generationStatus === "failed"
                                        ? "text-destructive"
                                        : "text-amber-600 dark:text-amber-400"
                                  }`}
                                >
                                  {mock.generationStatus === "ready" ? (
                                    <>
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      Ready
                                    </>
                                  ) : mock.generationStatus === "failed" ? (
                                    <>
                                      <AlertTriangle className="h-3.5 w-3.5" />
                                      Stopped
                                    </>
                                  ) : (
                                    <>
                                      <Clock className="h-3.5 w-3.5" />
                                      Paused / Generating
                                    </>
                                  )}
                                </span>
                              </div>

                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                                  <span>
                                    Questions: {mock.generatedQuestions}/
                                    {mock.totalTargetQuestions}
                                  </span>
                                  <span>
                                    Created {new Date(mock.createdAt).toLocaleDateString()}
                                  </span>
                                </div>
                                {isIncomplete && (
                                  <Progress value={progressPct} className="h-1.5" />
                                )}
                              </div>

                              {mock.lastError && isIncomplete && (
                                <p className="text-xs text-destructive">
                                  {mock.lastError}
                                </p>
                              )}

                              {mock.latestAttempt && (
                                <div className="rounded-md border border-border bg-background px-3 py-2 flex items-center justify-between gap-2 text-xs tabular-nums">
                                  <span className="text-muted-foreground">
                                    Latest score:{" "}
                                    <span className="font-semibold text-foreground">
                                      {mock.latestAttempt.score_percent}% (
                                      {mock.latestAttempt.correct_count}/
                                      {mock.latestAttempt.total_questions})
                                    </span>
                                  </span>
                                  <span className="text-muted-foreground">
                                    {mock.attemptCount}{" "}
                                    {mock.attemptCount === 1 ? "attempt" : "attempts"}
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
                              <div className="flex flex-wrap items-center gap-2">
                                {mock.generationStatus === "ready" ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => openMockRunner(mock)}
                                    className="gap-1.5"
                                  >
                                    <Play className="h-3.5 w-3.5" />
                                    {mock.activeSession
                                      ? "Resume Active Exam"
                                      : mock.latestAttempt
                                        ? "Retake Proctored Test"
                                        : "Start Proctored Test"}
                                  </Button>
                                ) : (
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={Boolean(generatingId)}
                                    onClick={() => void runBatchGenerationLoop(mock)}
                                    className="gap-1.5"
                                  >
                                    {isCurrentlyGenerating ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <RefreshCw className="h-3.5 w-3.5" />
                                    )}
                                    {isCurrentlyGenerating
                                      ? "Resuming…"
                                      : "Resume Generation"}
                                  </Button>
                                )}

                                {mock.latestAttempt && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={loadingResultId === mock.id}
                                    onClick={() =>
                                      void handleOpenResult(mock, mock.latestAttempt!.id)
                                    }
                                    className="gap-1.5"
                                  >
                                    {loadingResultId === mock.id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <BarChart3 className="h-3.5 w-3.5" />
                                    )}
                                    View Report
                                  </Button>
                                )}
                              </div>

                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isCurrentlyGenerating}
                                onClick={() => setDeleteTarget(mock)}
                                aria-label={`Delete ${mock.company} ${mock.role} mock test`}
                                className="text-destructive hover:text-destructive"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </main>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete placement mock test?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes{" "}
              <span className="font-medium text-foreground">
                {deleteTarget?.company} · {deleteTarget?.role}
              </span>{" "}
              and its attempt history. Deleting a mock test does not refund today&apos;s
              daily limit.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void handleDeleteConfirm();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Footer />
    </div>
  );
}
