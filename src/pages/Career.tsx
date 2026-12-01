import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useUser } from "@clerk/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { AdminCareerManager } from "@/components/career/AdminCareerManager";
import {
  CAREER_LEVELS,
  CAREER_TRACKS,
  INTERVIEW_QUESTION_TYPES,
  isSafeHttpUrl,
  type CareerRoadmap,
  type InterviewQuestionList,
  type RoadmapStep,
  type InterviewQuestion,
} from "@/lib/career";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Map as MapIcon,
  MessageSquareText,
  Search,
  Settings2,
  X,
} from "lucide-react";

interface ResumeStatusInfo {
  resumeUrl: string | null;
  resumeVerified: boolean;
}

export default function Career() {
  const { user, isSignedIn, isLoaded } = useUser();
  const { invokeFunction } = useClerkSupabase();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<string>("roadmaps");

  // Roadmap filters & UI state
  const [roadmapSearch, setRoadmapSearch] = useState("");
  const [roadmapTrack, setRoadmapTrack] = useState<string>("all");
  const [roadmapLevel, setRoadmapLevel] = useState<string>("all");
  const [expandedRoadmapIds, setExpandedRoadmapIds] = useState<Record<string, boolean>>({});
  const [togglingStepId, setTogglingStepId] = useState<string | null>(null);

  // Interview list filters & UI state
  const [interviewSearch, setInterviewSearch] = useState("");
  const [interviewTrack, setInterviewTrack] = useState<string>("all");
  const [interviewDifficulty, setInterviewDifficulty] = useState<string>("all");
  const [questionTypeFilter, setQuestionTypeFilter] = useState<string>("all");
  const [expandedListIds, setExpandedListIds] = useState<Record<string, boolean>>({});
  const [revealedQuestionIds, setRevealedQuestionIds] = useState<Record<string, boolean>>({});

  // Admin role check for showing curation tab (server enforces has_role too)
  const { data: isAdmin = false } = useQuery<boolean>({
    queryKey: ["career-is-admin", user?.id ?? "anon"],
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

  // Real resume status from user's profile
  const { data: resumeStatus } = useQuery<ResumeStatusInfo>({
    queryKey: ["career-resume-status", user?.id ?? "anon"],
    enabled: Boolean(isSignedIn && user?.id),
    queryFn: async () => {
      if (!user?.id) return { resumeUrl: null, resumeVerified: false };
      const { data, error } = await supabase
        .from("profiles")
        .select("resume_url, resume_verified")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) throw error;
      return {
        resumeUrl: data?.resume_url ?? null,
        resumeVerified: Boolean(data?.resume_verified),
      };
    },
  });

  // Published Roadmaps + Steps
  const {
    data: roadmaps = [],
    isLoading: loadingRoadmaps,
    isError: errorRoadmaps,
    refetch: refetchRoadmaps,
  } = useQuery<CareerRoadmap[]>({
    queryKey: ["career-roadmaps"],
    queryFn: async () => {
      const { data: rmRows, error: rmErr } = await supabase
        .from("career_roadmaps")
        .select("id, title, summary, track, level, estimated_weeks, is_published, created_at, updated_at")
        .eq("is_published", true)
        .order("created_at", { ascending: false });

      if (rmErr) throw rmErr;
      const list = rmRows ?? [];
      if (list.length === 0) return [];

      const ids = list.map((r) => r.id);
      const { data: stepRows, error: stErr } = await supabase
        .from("career_roadmap_steps")
        .select("id, roadmap_id, position, title, description, estimated_hours, resource_label, resource_url")
        .in("roadmap_id", ids)
        .order("position", { ascending: true });

      if (stErr) throw stErr;

      const stepMap = new Map<string, RoadmapStep[]>();
      for (const s of stepRows ?? []) {
        const arr = stepMap.get(s.roadmap_id) ?? [];
        arr.push(s);
        stepMap.set(s.roadmap_id, arr);
      }

      return list.map((r) => ({
        ...r,
        steps: stepMap.get(r.id) ?? [],
      }));
    },
  });

  // User's completed roadmap step IDs
  const { data: completedStepIds = new Set<string>() } = useQuery<Set<string>>({
    queryKey: ["career-roadmap-progress", user?.id ?? "anon"],
    enabled: Boolean(isSignedIn && user?.id),
    queryFn: async () => {
      if (!user?.id) return new Set<string>();
      const { data, error } = await supabase
        .from("career_roadmap_progress")
        .select("step_id")
        .eq("user_id", user.id);

      if (error) throw error;
      return new Set((data ?? []).map((row) => row.step_id));
    },
  });

  // Published Interview Question Lists + Questions
  const {
    data: interviewLists = [],
    isLoading: loadingInterviews,
    isError: errorInterviews,
    refetch: refetchInterviews,
  } = useQuery<InterviewQuestionList[]>({
    queryKey: ["career-interview-lists"],
    queryFn: async () => {
      const { data: lstRows, error: lstErr } = await supabase
        .from("interview_question_lists")
        .select("id, title, description, role_track, difficulty, is_published, created_at, updated_at")
        .eq("is_published", true)
        .order("created_at", { ascending: false });

      if (lstErr) throw lstErr;
      const list = lstRows ?? [];
      if (list.length === 0) return [];

      const ids = list.map((l) => l.id);
      const { data: qRows, error: qErr } = await supabase
        .from("interview_questions")
        .select("id, list_id, position, prompt, question_type, key_points, sample_answer")
        .in("list_id", ids)
        .order("position", { ascending: true });

      if (qErr) throw qErr;

      const qMap = new Map<string, InterviewQuestion[]>();
      for (const q of qRows ?? []) {
        const arr = qMap.get(q.list_id) ?? [];
        arr.push(q);
        qMap.set(q.list_id, arr);
      }

      return list.map((l) => ({
        ...l,
        questions: qMap.get(l.id) ?? [],
      }));
    },
  });

  const filteredRoadmaps = useMemo(() => {
    const query = roadmapSearch.trim().toLowerCase();
    return roadmaps.filter((rm) => {
      if (roadmapTrack !== "all" && rm.track !== roadmapTrack) return false;
      if (roadmapLevel !== "all" && rm.level !== roadmapLevel) return false;
      if (!query) return true;
      return (
        rm.title.toLowerCase().includes(query) ||
        rm.summary.toLowerCase().includes(query) ||
        rm.track.toLowerCase().includes(query) ||
        rm.steps.some(
          (st) =>
            st.title.toLowerCase().includes(query) ||
            st.description.toLowerCase().includes(query),
        )
      );
    });
  }, [roadmaps, roadmapSearch, roadmapTrack, roadmapLevel]);

  const filteredInterviewLists = useMemo(() => {
    const query = interviewSearch.trim().toLowerCase();
    return interviewLists
      .map((lst) => {
        if (interviewTrack !== "all" && lst.role_track !== interviewTrack) return null;
        if (interviewDifficulty !== "all" && lst.difficulty !== interviewDifficulty) return null;

        const matchingQuestions = lst.questions.filter((q) => {
          if (questionTypeFilter !== "all" && q.question_type !== questionTypeFilter) {
            return false;
          }
          if (!query) return true;
          return (
            q.prompt.toLowerCase().includes(query) ||
            (q.key_points ?? "").toLowerCase().includes(query) ||
            lst.title.toLowerCase().includes(query) ||
            lst.description.toLowerCase().includes(query)
          );
        });

        if (questionTypeFilter !== "all" && matchingQuestions.length === 0) return null;
        if (
          query &&
          matchingQuestions.length === 0 &&
          !lst.title.toLowerCase().includes(query) &&
          !lst.description.toLowerCase().includes(query)
        ) {
          return null;
        }

        return {
          ...lst,
          questions:
            questionTypeFilter !== "all" || query ? matchingQuestions : lst.questions,
        };
      })
      .filter((item): item is InterviewQuestionList => item !== null);
  }, [
    interviewLists,
    interviewSearch,
    interviewTrack,
    interviewDifficulty,
    questionTypeFilter,
  ]);

  const handleToggleStep = async (stepId: string) => {
    if (!isSignedIn || !user?.id) {
      toast.info("Sign in to save your roadmap milestone progress.");
      return;
    }

    setTogglingStepId(stepId);
    const { data, error } = await invokeFunction<{
      success: boolean;
      completed?: boolean;
      error?: string;
    }>("career", {
      body: { action: "toggle_step_progress", stepId },
    });
    setTogglingStepId(null);

    if (error || !data?.success) {
      toast.error(error?.message || data?.error || "Could not update milestone progress.");
      return;
    }

    queryClient.setQueryData<Set<string>>(
      ["career-roadmap-progress", user.id],
      (prev) => {
        const next = new Set(prev ?? []);
        if (data.completed) {
          next.add(stepId);
        } else {
          next.delete(stepId);
        }
        return next;
      },
    );
  };

  const toggleRoadmapExpanded = (id: string, defaultExpanded: boolean) => {
    setExpandedRoadmapIds((prev) => ({
      ...prev,
      [id]: !(prev[id] ?? defaultExpanded),
    }));
  };

  const toggleListExpanded = (id: string, defaultExpanded: boolean) => {
    setExpandedListIds((prev) => ({
      ...prev,
      [id]: !(prev[id] ?? defaultExpanded),
    }));
  };

  const setListAnswersVisibility = (questions: InterviewQuestion[], visible: boolean) => {
    setRevealedQuestionIds((prev) => {
      const next = { ...prev };
      for (const q of questions) {
        next[q.id] = visible;
      }
      return next;
    });
  };

  const handleAdminChanged = () => {
    void refetchRoadmaps();
    void refetchInterviews();
  };

  const hasRoadmapFilters =
    Boolean(roadmapSearch.trim()) || roadmapTrack !== "all" || roadmapLevel !== "all";

  const hasInterviewFilters =
    Boolean(interviewSearch.trim()) ||
    interviewTrack !== "all" ||
    interviewDifficulty !== "all" ||
    questionTypeFilter !== "all";

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="flex-1 container mx-auto px-4 py-8 max-w-6xl space-y-6">
        {/* Page Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-border pb-6">
          <div className="space-y-1.5">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">
              IdeaHub+ · Career Preparation
            </p>
            <h1 className="text-3xl font-bold tracking-tight">
              Career Roadmaps &amp; Interview Prep
            </h1>
            <p className="text-sm text-muted-foreground max-w-2xl">
              Follow admin-curated skill roadmaps, practice role-specific interview question
              lists, or manage your uploaded resume and profile autofill.
            </p>
          </div>
          <div className="shrink-0">
            <Link to="/mock-tests">
              <Button type="button" variant="outline" size="sm" className="gap-1.5">
                Placement Mock Tests
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>

        {/* Link to Existing Working Resume Feature */}
        <section
          aria-label="Resume Upload and Profile Autofill"
          className="rounded-lg border border-border bg-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <FileText className="h-4 w-4 text-primary" />
              <span>Existing Resume Tool</span>
              {isLoaded && isSignedIn && resumeStatus && (
                <>
                  <span aria-hidden="true">·</span>
                  {resumeStatus.resumeUrl ? (
                    resumeStatus.resumeVerified ? (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Resume verified on profile
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-medium text-foreground">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Resume uploaded
                      </span>
                    )
                  ) : (
                    <span>No resume uploaded yet</span>
                  )}
                </>
              )}
            </div>
            <h2 className="text-base font-semibold">
              Resume Upload &amp; AI Profile Autofill
            </h2>
            <p className="text-sm text-muted-foreground max-w-2xl">
              Upload your PDF or DOCX resume (up to 10 MB) on your Profile to parse experience,
              education, and skills directly into your account.
            </p>
          </div>

          <div className="shrink-0">
            {isLoaded && !isSignedIn ? (
              <Link to="/sign-in">
                <Button size="sm" className="gap-1.5">
                  Sign in for Resume Tool
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            ) : (
              <Link to="/profile#resume">
                <Button size="sm" className="gap-1.5">
                  Open Resume Tool
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            )}
          </div>
        </section>

        {/* Main Content Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="roadmaps" className="gap-1.5">
              <MapIcon className="h-4 w-4" />
              Roadmaps
            </TabsTrigger>
            <TabsTrigger value="interviews" className="gap-1.5">
              <MessageSquareText className="h-4 w-4" />
              Interview Question Lists
            </TabsTrigger>
            {isAdmin && (
              <TabsTrigger value="admin" className="gap-1.5">
                <Settings2 className="h-4 w-4" />
                Admin Studio
              </TabsTrigger>
            )}
          </TabsList>

          {/* 1. Admin-Curated Roadmaps */}
          <TabsContent value="roadmaps" className="space-y-5">
            <div className="rounded-lg border border-border bg-card p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="relative md:col-span-6">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  value={roadmapSearch}
                  onChange={(e) => setRoadmapSearch(e.target.value)}
                  placeholder="Search roadmaps or milestones..."
                  className="pl-9"
                  aria-label="Search career roadmaps"
                />
              </div>

              <div className="md:col-span-3">
                <Select value={roadmapTrack} onValueChange={setRoadmapTrack}>
                  <SelectTrigger aria-label="Filter roadmaps by track">
                    <SelectValue placeholder="All tracks" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All tracks</SelectItem>
                    {CAREER_TRACKS.map((track) => (
                      <SelectItem key={track} value={track}>
                        {track}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="md:col-span-2">
                <Select value={roadmapLevel} onValueChange={setRoadmapLevel}>
                  <SelectTrigger aria-label="Filter roadmaps by level">
                    <SelectValue placeholder="All levels" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All levels</SelectItem>
                    {CAREER_LEVELS.map((lvl) => (
                      <SelectItem key={lvl} value={lvl}>
                        {lvl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="md:col-span-1 flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!hasRoadmapFilters}
                  onClick={() => {
                    setRoadmapSearch("");
                    setRoadmapTrack("all");
                    setRoadmapLevel("all");
                  }}
                  className="w-full md:w-auto gap-1"
                >
                  <X className="h-4 w-4" />
                  Reset
                </Button>
              </div>
            </div>

            {loadingRoadmaps ? (
              <div className="space-y-4">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-44 w-full rounded-lg" />
                ))}
              </div>
            ) : errorRoadmaps ? (
              <div className="rounded-lg border border-border bg-card p-8 text-center space-y-3">
                <p className="text-sm text-destructive">Unable to load career roadmaps.</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void refetchRoadmaps()}
                >
                  Retry
                </Button>
              </div>
            ) : filteredRoadmaps.length === 0 ? (
              <div className="rounded-lg border border-border bg-card p-10 text-center space-y-2">
                <MapIcon className="h-8 w-8 text-muted-foreground mx-auto" />
                <h2 className="text-base font-semibold">No matching roadmaps</h2>
                <p className="text-sm text-muted-foreground">
                  {hasRoadmapFilters
                    ? "Try clearing your search or track filters."
                    : "No published career roadmaps are available yet."}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredRoadmaps.map((rm, index) => {
                  const defaultExpanded = index === 0;
                  const isExpanded = expandedRoadmapIds[rm.id] ?? defaultExpanded;
                  const totalSteps = rm.steps.length;
                  const completedCount = rm.steps.filter((s) =>
                    completedStepIds.has(s.id),
                  ).length;
                  const progressPct =
                    totalSteps > 0 ? Math.round((completedCount / totalSteps) * 100) : 0;

                  return (
                    <article
                      key={rm.id}
                      className="rounded-lg border border-border bg-card overflow-hidden"
                    >
                      <div className="p-5 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="space-y-1.5 min-w-0">
                            <p className="text-xs text-muted-foreground tabular-nums">
                              {rm.track} · {rm.level}
                              {rm.estimated_weeks ? ` · ${rm.estimated_weeks} weeks` : ""} ·{" "}
                              {totalSteps} {totalSteps === 1 ? "milestone" : "milestones"}
                            </p>
                            <h2 className="text-lg font-semibold leading-snug">{rm.title}</h2>
                            <p className="text-sm text-muted-foreground leading-relaxed">
                              {rm.summary}
                            </p>
                          </div>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => toggleRoadmapExpanded(rm.id, defaultExpanded)}
                            aria-expanded={isExpanded}
                            className="gap-1.5 shrink-0"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="h-4 w-4" />
                                Hide Steps
                              </>
                            ) : (
                              <>
                                <ChevronDown className="h-4 w-4" />
                                View Steps ({totalSteps})
                              </>
                            )}
                          </Button>
                        </div>

                        {isSignedIn && totalSteps > 0 && (
                          <div className="space-y-1.5 pt-1 tabular-nums">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                              <span>Your progress</span>
                              <span className="font-medium text-foreground">
                                {completedCount} / {totalSteps} completed ({progressPct}%)
                              </span>
                            </div>
                            <Progress value={progressPct} className="h-2" />
                          </div>
                        )}
                      </div>

                      {isExpanded && (
                        <div className="border-t border-border divide-y divide-border">
                          {rm.steps.length === 0 ? (
                            <p className="p-5 text-sm text-muted-foreground">
                              No milestones added to this roadmap yet.
                            </p>
                          ) : (
                            rm.steps.map((step, sIdx) => {
                              const done = completedStepIds.has(step.id);
                              const safeUrl = isSafeHttpUrl(step.resource_url);
                              const isBusy = togglingStepId === step.id;

                              return (
                                <div
                                  key={step.id}
                                  className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                                >
                                  <div className="space-y-1.5 min-w-0">
                                    <p className="text-xs text-muted-foreground tabular-nums">
                                      Step {sIdx + 1}
                                      {step.estimated_hours
                                        ? ` · ~${step.estimated_hours} hrs`
                                        : ""}
                                    </p>
                                    <h3 className="text-base font-medium leading-snug">
                                      {step.title}
                                    </h3>
                                    <p className="text-sm text-muted-foreground leading-relaxed">
                                      {step.description}
                                    </p>
                                    {safeUrl && (
                                      <a
                                        href={safeUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline pt-1"
                                      >
                                        <ExternalLink className="h-3.5 w-3.5" />
                                        {step.resource_label?.trim() || "Reference Guide"}
                                      </a>
                                    )}
                                  </div>

                                  <div className="shrink-0">
                                    {isSignedIn ? (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant={done ? "default" : "outline"}
                                        disabled={isBusy}
                                        onClick={() => void handleToggleStep(step.id)}
                                        aria-pressed={done}
                                        className="gap-1.5"
                                      >
                                        {done ? (
                                          <>
                                            <CheckCircle2 className="h-4 w-4" />
                                            Completed
                                          </>
                                        ) : (
                                          <>
                                            <Circle className="h-4 w-4" />
                                            Mark Done
                                          </>
                                        )}
                                      </Button>
                                    ) : (
                                      <Link
                                        to="/sign-in"
                                        className="text-xs text-muted-foreground hover:text-foreground underline"
                                      >
                                        Sign in to track
                                      </Link>
                                    )}
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* 2. Admin-Curated Interview Question Lists */}
          <TabsContent value="interviews" className="space-y-5">
            <div className="rounded-lg border border-border bg-card p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="relative md:col-span-5">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  value={interviewSearch}
                  onChange={(e) => setInterviewSearch(e.target.value)}
                  placeholder="Search questions, topics, or lists..."
                  className="pl-9"
                  aria-label="Search interview question lists"
                />
              </div>

              <div className="md:col-span-2">
                <Select value={interviewTrack} onValueChange={setInterviewTrack}>
                  <SelectTrigger aria-label="Filter by role track">
                    <SelectValue placeholder="All tracks" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All tracks</SelectItem>
                    {CAREER_TRACKS.map((track) => (
                      <SelectItem key={track} value={track}>
                        {track}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="md:col-span-2">
                <Select value={interviewDifficulty} onValueChange={setInterviewDifficulty}>
                  <SelectTrigger aria-label="Filter by difficulty">
                    <SelectValue placeholder="All levels" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All levels</SelectItem>
                    {CAREER_LEVELS.map((lvl) => (
                      <SelectItem key={lvl} value={lvl}>
                        {lvl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="md:col-span-2">
                <Select value={questionTypeFilter} onValueChange={setQuestionTypeFilter}>
                  <SelectTrigger aria-label="Filter by question type">
                    <SelectValue placeholder="All types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All types</SelectItem>
                    {INTERVIEW_QUESTION_TYPES.map((qt) => (
                      <SelectItem key={qt} value={qt}>
                        {qt}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="md:col-span-1 flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!hasInterviewFilters}
                  onClick={() => {
                    setInterviewSearch("");
                    setInterviewTrack("all");
                    setInterviewDifficulty("all");
                    setQuestionTypeFilter("all");
                  }}
                  className="w-full md:w-auto gap-1"
                >
                  <X className="h-4 w-4" />
                  Reset
                </Button>
              </div>
            </div>

            {loadingInterviews ? (
              <div className="space-y-4">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-44 w-full rounded-lg" />
                ))}
              </div>
            ) : errorInterviews ? (
              <div className="rounded-lg border border-border bg-card p-8 text-center space-y-3">
                <p className="text-sm text-destructive">
                  Unable to load interview question lists.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void refetchInterviews()}
                >
                  Retry
                </Button>
              </div>
            ) : filteredInterviewLists.length === 0 ? (
              <div className="rounded-lg border border-border bg-card p-10 text-center space-y-2">
                <MessageSquareText className="h-8 w-8 text-muted-foreground mx-auto" />
                <h2 className="text-base font-semibold">No matching interview lists</h2>
                <p className="text-sm text-muted-foreground">
                  {hasInterviewFilters
                    ? "Try adjusting your search or filter selections."
                    : "No published interview question lists are available yet."}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredInterviewLists.map((lst, index) => {
                  const defaultExpanded = index === 0;
                  const isExpanded = expandedListIds[lst.id] ?? defaultExpanded;

                  return (
                    <article
                      key={lst.id}
                      className="rounded-lg border border-border bg-card overflow-hidden"
                    >
                      <div className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-1.5 min-w-0">
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {lst.role_track} · {lst.difficulty} · {lst.questions.length}{" "}
                            {lst.questions.length === 1 ? "question" : "questions"}
                          </p>
                          <h2 className="text-lg font-semibold leading-snug">{lst.title}</h2>
                          <p className="text-sm text-muted-foreground leading-relaxed">
                            {lst.description}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {isExpanded && lst.questions.length > 0 && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setListAnswersVisibility(lst.questions, true)}
                              >
                                Reveal All
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setListAnswersVisibility(lst.questions, false)}
                              >
                                Hide All
                              </Button>
                            </>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => toggleListExpanded(lst.id, defaultExpanded)}
                            aria-expanded={isExpanded}
                            className="gap-1.5"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="h-4 w-4" />
                                Collapse
                              </>
                            ) : (
                              <>
                                <ChevronDown className="h-4 w-4" />
                                Practice ({lst.questions.length})
                              </>
                            )}
                          </Button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="border-t border-border divide-y divide-border">
                          {lst.questions.map((q, qIdx) => {
                            const revealed = Boolean(revealedQuestionIds[q.id]);
                            return (
                              <div key={q.id} className="p-5 space-y-3">
                                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                  <div className="space-y-1 min-w-0">
                                    <p className="text-xs text-muted-foreground tabular-nums">
                                      Question {qIdx + 1} · {q.question_type}
                                    </p>
                                    <h3 className="text-base font-medium leading-relaxed">
                                      {q.prompt}
                                    </h3>
                                  </div>

                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      setRevealedQuestionIds((prev) => ({
                                        ...prev,
                                        [q.id]: !prev[q.id],
                                      }))
                                    }
                                    aria-expanded={revealed}
                                    className="gap-1.5 shrink-0"
                                  >
                                    {revealed ? (
                                      <>
                                        <EyeOff className="h-3.5 w-3.5" />
                                        Hide Answer
                                      </>
                                    ) : (
                                      <>
                                        <Eye className="h-3.5 w-3.5" />
                                        Show Answer
                                      </>
                                    )}
                                  </Button>
                                </div>

                                {revealed && (
                                  <div className="pt-2 space-y-2 border-t border-border/60 text-sm">
                                    {q.key_points && (
                                      <p className="text-xs text-muted-foreground">
                                        <span className="font-semibold text-foreground">
                                          Key points:
                                        </span>{" "}
                                        {q.key_points}
                                      </p>
                                    )}
                                    <p className="text-foreground/90 leading-relaxed whitespace-pre-line">
                                      {q.sample_answer}
                                    </p>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* 3. Admin Curation Studio */}
          {isAdmin && (
            <TabsContent value="admin">
              <AdminCareerManager onChanged={handleAdminChanged} />
            </TabsContent>
          )}
        </Tabs>
      </main>

      <Footer />
    </div>
  );
}
