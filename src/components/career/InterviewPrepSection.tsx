import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth, useUser } from "@clerk/react";
import { toast } from "sonner";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { useAiQuota } from "@/hooks/useAiQuota";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import {
  AI_INTERVIEW_PRACTICE_LABEL,
  CAREER_LEVELS,
  CAREER_TRACKS,
  INTERVIEW_QUESTION_TYPES,
  PERSONALIZED_INTERVIEW_CATEGORIES,
  SUGGESTED_TARGET_ROLES,
  isSafeHttpsUrl,
  type InterviewAnswerFeedback,
  type InterviewQuestion,
  type InterviewQuestionList,
  type PersonalizedInterviewSet,
  type ProfileCareerSnapshot,
} from "@/lib/career";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderGit2,
  Loader2,
  MessageSquareText,
  PenLine,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

interface InterviewPrepSectionProps {
  interviewLists: InterviewQuestionList[];
  loadingAdminLists: boolean;
  errorAdminLists: boolean;
  onRetryAdminLists: () => void;
  refreshSignal?: number;
}

export function InterviewPrepSection({
  interviewLists,
  loadingAdminLists,
  errorAdminLists,
  onRetryAdminLists,
  refreshSignal = 0,
}: InterviewPrepSectionProps) {
  const { user, isSignedIn, isLoaded } = useUser();
  const { getToken } = useAuth();
  const { invokeFunction } = useClerkSupabase();
  const generateQuota = useAiQuota("interview_generate");
  const feedbackQuota = useAiQuota("interview_feedback");

  // 1. Admin-curated list filters & reveal state
  const [interviewSearch, setInterviewSearch] = useState("");
  const [interviewTrack, setInterviewTrack] = useState<string>("all");
  const [interviewDifficulty, setInterviewDifficulty] = useState<string>("all");
  const [questionTypeFilter, setQuestionTypeFilter] = useState<string>("all");
  const [expandedListIds, setExpandedListIds] = useState<Record<string, boolean>>({});
  const [revealedQuestionIds, setRevealedQuestionIds] = useState<Record<string, boolean>>({});

  // 2. Personalized AI interview sets + context
  const [loadingPersonal, setLoadingPersonal] = useState(false);
  const [personalError, setPersonalError] = useState<string | null>(null);
  const [profileSnapshot, setProfileSnapshot] = useState<ProfileCareerSnapshot | null>(null);
  const [sets, setSets] = useState<PersonalizedInterviewSet[]>([]);
  const [selectedSetId, setSelectedSetId] = useState<string | null>(null);
  const [feedbackByKey, setFeedbackByKey] = useState<Record<string, InterviewAnswerFeedback>>({});

  // Generator form state
  const [targetRole, setTargetRole] = useState("");
  const [level, setLevel] = useState<string>("Intermediate");
  const [skills, setSkills] = useState<string[]>([]);
  const [newSkill, setNewSkill] = useState("");
  const [resumeProjects, setResumeProjects] = useState<string[]>([]);
  const [newProject, setNewProject] = useState("");
  const [contextSeeded, setContextSeeded] = useState(false);
  const [generating, setGenerating] = useState(false);

  // Personalized set filter & reveal state
  const [aiCategoryFilter, setAiCategoryFilter] = useState<string>("all");
  const [aiDifficultyFilter, setAiDifficultyFilter] = useState<string>("all");
  const [revealedAiSampleIds, setRevealedAiSampleIds] = useState<Record<string, boolean>>({});

  // Shared Practice Answer & Feedback state (keyed by "admin:<qId>" or "ai:<setId>:<qId>")
  const [openPracticeKeys, setOpenPracticeKeys] = useState<Record<string, boolean>>({});
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [evaluatingKey, setEvaluatingKey] = useState<string | null>(null);

  // Delete AI set state
  const [deleteTarget, setDeleteTarget] = useState<PersonalizedInterviewSet | null>(null);
  const [deletingSet, setDeletingSet] = useState(false);

  const loadPersonalizedContext = useCallback(async () => {
    if (!isSignedIn) return;
    setLoadingPersonal(true);
    setPersonalError(null);

    const { data, error } = await invokeFunction<{
      success: boolean;
      profileSnapshot?: ProfileCareerSnapshot;
      resumeProjects?: string[];
      sets?: PersonalizedInterviewSet[];
      feedbacks?: InterviewAnswerFeedback[];
      error?: string;
    }>("career", {
      body: { action: "get_personalized_interview_context" },
    });

    setLoadingPersonal(false);

    if (error || !data?.success) {
      setPersonalError(
        error?.message || data?.error || "Unable to load your personalized interview sets.",
      );
      return;
    }

    const snap = data.profileSnapshot ?? null;
    let localSets: PersonalizedInterviewSet[] = [];
    if (user?.id) {
      try {
        const raw = localStorage.getItem(`ideahub_local_interview_sets_${user.id}`);
        const parsed = raw ? (JSON.parse(raw) as PersonalizedInterviewSet[]) : [];
        if (Array.isArray(parsed)) localSets = parsed;
      } catch {
        // Ignore
      }
    }
    const remoteSets = data.sets ?? [];
    const loadedSets = [
      ...remoteSets,
      ...localSets.filter((ls) => !remoteSets.some((rs) => rs.id === ls.id)),
    ];
    const loadedFeedbacks = data.feedbacks ?? [];

    setProfileSnapshot(snap);
    setSets(loadedSets);
    setSelectedSetId((prev) => {
      if (prev && loadedSets.some((s) => s.id === prev)) return prev;
      return loadedSets[0]?.id ?? null;
    });

    const fbMap: Record<string, InterviewAnswerFeedback> = {};
    const draftMap: Record<string, string> = {};
    for (const fb of loadedFeedbacks) {
      fbMap[fb.question_key] = fb;
      draftMap[fb.question_key] = fb.answer_text;
    }
    setFeedbackByKey(fbMap);
    setDraftAnswers((prev) => ({ ...draftMap, ...prev }));

    if (!contextSeeded) {
      if (snap && snap.skills.length > 0) {
        setSkills(snap.skills.slice(0, 12));
      }
      const projects = data.resumeProjects ?? snap?.resumeProjects ?? [];
      if (projects.length > 0) {
        setResumeProjects(projects.slice(0, 6));
      }
      setContextSeeded(true);
    }
  }, [contextSeeded, invokeFunction, isSignedIn]);

  useEffect(() => {
    if (isLoaded && isSignedIn) {
      void loadPersonalizedContext();
    }
  }, [isLoaded, isSignedIn, loadPersonalizedContext, refreshSignal]);

  const filteredInterviewLists = useMemo(() => {
    const query = interviewSearch.trim().toLowerCase();
    return interviewLists
      .map((lst) => {
        if (interviewTrack !== "all" && lst.role_track !== interviewTrack) return null;

        const matchingQuestions = lst.questions.filter((q) => {
          const effectiveDiff = q.difficulty || lst.difficulty;
          if (interviewDifficulty !== "all" && effectiveDiff !== interviewDifficulty) {
            return false;
          }
          if (questionTypeFilter !== "all" && q.question_type !== questionTypeFilter) {
            return false;
          }
          if (!query) return true;
          return (
            q.prompt.toLowerCase().includes(query) ||
            (q.key_points ?? "").toLowerCase().includes(query) ||
            (q.company_name ?? "").toLowerCase().includes(query) ||
            lst.title.toLowerCase().includes(query) ||
            lst.description.toLowerCase().includes(query)
          );
        });

        if (
          (questionTypeFilter !== "all" || interviewDifficulty !== "all") &&
          matchingQuestions.length === 0
        ) {
          return null;
        }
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
            questionTypeFilter !== "all" || interviewDifficulty !== "all" || query
              ? matchingQuestions
              : lst.questions,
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

  const hasInterviewFilters =
    Boolean(interviewSearch.trim()) ||
    interviewTrack !== "all" ||
    interviewDifficulty !== "all" ||
    questionTypeFilter !== "all";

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

  const handleAddSkill = () => {
    const clean = newSkill.trim().slice(0, 60);
    if (!clean) return;
    if (skills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      toast.info(`${clean} is already added.`);
      return;
    }
    if (skills.length >= 20) {
      toast.info("Up to 20 skills can be included.");
      return;
    }
    setSkills((prev) => [...prev, clean]);
    setNewSkill("");
  };

  const handleAddProject = () => {
    const clean = newProject.trim().slice(0, 140);
    if (!clean) return;
    if (resumeProjects.some((p) => p.toLowerCase() === clean.toLowerCase())) {
      toast.info("That project is already included.");
      return;
    }
    if (resumeProjects.length >= 8) {
      toast.info("Up to 8 projects can be included.");
      return;
    }
    setResumeProjects((prev) => [...prev, clean]);
    setNewProject("");
  };

  const handleGenerateSet = async (e: React.FormEvent) => {
    e.preventDefault();
    const role = targetRole.trim();
    if (role.length < 2) {
      toast.error("Enter a target role (for example Embedded Engineer or Backend Developer).");
      return;
    }
    if (generateQuota.isLimitReached) {
      toast.error(generateQuota.limitMessage);
      return;
    }

    setGenerating(true);
    const { data, error } = await invokeFunction<{
      success: boolean;
      set?: PersonalizedInterviewSet;
      quota?: { used: number; limit: number; remaining: number; resetAt: string };
      error?: string;
    }>("career", {
      body: {
        action: "generate_personalized_interviews",
        targetRole: role,
        level,
        skills,
        resumeProjects,
      },
    });

    if (data?.quota) {
      generateQuota.applyServerQuota(data.quota);
    }

    if (!error && data?.success && data.set) {
      setGenerating(false);
      const created = data.set;
      setSets((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
      setSelectedSetId(created.id);
      setAiCategoryFilter("all");
      setAiDifficultyFilter("all");
      toast.success("Personalized practice questions ready.");
      return;
    }

    try {
      const token = await getToken();
      if (token) {
        const res = await fetch("/api/ai/career-interview", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ targetRole: role, level, skills, resumeProjects }),
        });
        const localJson = (await res.json().catch(() => ({}))) as {
          success?: boolean;
          questions?: Array<{
            category: "Technical" | "Project" | "HR";
            difficulty: "Beginner" | "Intermediate" | "Advanced";
            prompt: string;
            what_good_answer_covers: string[];
            sample_answer: string;
          }>;
        };
        if (res.ok && localJson.success && localJson.questions?.length) {
          const nowIso = new Date().toISOString();
          const localSet: PersonalizedInterviewSet = {
            id: `local-set-${Date.now()}`,
            user_id: user?.id ?? "local",
            target_role: role,
            level: level as "Beginner" | "Intermediate" | "Advanced",
            skills,
            resume_projects: resumeProjects,
            questions: localJson.questions.map((q, idx) => ({
              id: `q-${idx + 1}`,
              category: q.category || "Technical",
              difficulty: q.difficulty || "Intermediate",
              prompt: q.prompt,
              whatGoodAnswerCovers: q.what_good_answer_covers ?? [],
              sampleAnswer: q.sample_answer,
              label: AI_INTERVIEW_PRACTICE_LABEL,
            })),
            created_at: nowIso,
            updated_at: nowIso,
          };
          if (user?.id) {
            try {
              const prevRaw = localStorage.getItem(`ideahub_local_interview_sets_${user.id}`);
              const prevArr = prevRaw ? (JSON.parse(prevRaw) as PersonalizedInterviewSet[]) : [];
              localStorage.setItem(
                `ideahub_local_interview_sets_${user.id}`,
                JSON.stringify([localSet, ...(Array.isArray(prevArr) ? prevArr : [])].slice(0, 12)),
              );
            } catch {
              // Ignore
            }
          }
          setSets((prev) => [localSet, ...prev]);
          setSelectedSetId(localSet.id);
          setAiCategoryFilter("all");
          setAiDifficultyFilter("all");
          setGenerating(false);
          toast.success("Personalized practice questions ready.");
          return;
        }
      }
    } catch {
      // Fall through
    }

    setGenerating(false);
    const msg = error?.message || data?.error || "Could not generate interview questions.";
    if (msg.toLowerCase().includes("daily limit")) {
      generateQuota.markLimitReached();
    }
    toast.error(msg);
  };

  const handleEvaluateAnswer = async (params: {
    questionKey: string;
    questionSource: "admin" | "ai";
    adminQuestionId?: string;
    personalizedSetId?: string;
    questionId?: string;
  }) => {
    if (!isSignedIn) {
      toast.info("Sign in to submit your answer and get AI feedback.");
      return;
    }

    const answer = (draftAnswers[params.questionKey] ?? "").trim();
    if (answer.length < 10) {
      toast.error("Write at least 10 characters before requesting feedback.");
      return;
    }
    if (feedbackQuota.isLimitReached) {
      toast.error(feedbackQuota.limitMessage);
      return;
    }

    setEvaluatingKey(params.questionKey);
    const isLocalSet = params.personalizedSetId?.startsWith("local-set-");
    let edgeResult: {
      data: {
        success: boolean;
        feedback?: InterviewAnswerFeedback;
        quota?: { used: number; limit: number; remaining: number; resetAt: string };
        error?: string;
      } | null;
      error: Error | null;
    } = { data: null, error: null };

    if (!isLocalSet) {
      edgeResult = await invokeFunction("career", {
        body: {
          action: "evaluate_interview_answer",
          questionSource: params.questionSource,
          adminQuestionId: params.adminQuestionId,
          personalizedSetId: params.personalizedSetId,
          questionId: params.questionId,
          answerText: answer,
        },
      });
    }

    if (edgeResult.data?.quota) {
      feedbackQuota.applyServerQuota(edgeResult.data.quota);
    }

    if (!isLocalSet && !edgeResult.error && edgeResult.data?.success && edgeResult.data.feedback) {
      setEvaluatingKey(null);
      setFeedbackByKey((prev) => ({
        ...prev,
        [params.questionKey]: edgeResult.data!.feedback as InterviewAnswerFeedback,
      }));
      toast.success("Feedback updated with strengths and gaps.");
      return;
    }

    // Fallback to local Express Gemini feedback endpoint
    try {
      const token = await getToken();
      if (token) {
        let promptText = "";
        let guidanceText = "";
        let sampleAns = "";
        if (params.questionSource === "admin" && params.adminQuestionId) {
          for (const lst of interviewLists) {
            const found = lst.questions.find((q) => q.id === params.adminQuestionId);
            if (found) {
              promptText = found.prompt;
              guidanceText = found.key_points ?? "";
              sampleAns = found.sample_answer;
              break;
            }
          }
        } else if (params.personalizedSetId && params.questionId) {
          const s = sets.find((x) => x.id === params.personalizedSetId);
          const found = s?.questions.find((q) => q.id === params.questionId);
          if (found) {
            promptText = found.prompt;
            guidanceText = found.whatGoodAnswerCovers.join("; ");
            sampleAns = found.sampleAnswer;
          }
        }

        const fbRes = await fetch("/api/ai/career-feedback", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            questionPrompt: promptText,
            expectedGuidance: guidanceText,
            referenceAnswer: sampleAns,
            answerText: answer,
          }),
        });
        const fbJson = (await fbRes.json().catch(() => ({}))) as {
          success?: boolean;
          data?: { summary?: string; strengths?: string[]; gaps?: string[] };
        };
        if (fbRes.ok && fbJson.success && fbJson.data) {
          const nowIso = new Date().toISOString();
          const localFb: InterviewAnswerFeedback = {
            id: `local-fb-${Date.now()}`,
            question_source: params.questionSource,
            admin_question_id: params.adminQuestionId ?? null,
            personalized_set_id: params.personalizedSetId ?? null,
            question_key: params.questionKey,
            question_prompt: promptText,
            answer_text: answer,
            summary: fbJson.data.summary ?? "",
            strengths: fbJson.data.strengths ?? [],
            gaps: fbJson.data.gaps ?? [],
            created_at: nowIso,
            updated_at: nowIso,
          };
          setEvaluatingKey(null);
          setFeedbackByKey((prev) => ({ ...prev, [params.questionKey]: localFb }));
          toast.success("Feedback updated with strengths and gaps.");
          return;
        }
      }
    } catch {
      // Fall through
    }

    setEvaluatingKey(null);
    const msg = edgeResult.error?.message || edgeResult.data?.error || "Could not evaluate your answer.";
    if (msg.toLowerCase().includes("daily limit")) {
      feedbackQuota.markLimitReached();
    }
    toast.error(msg);
  };

  const handleDeleteSet = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.id.startsWith("local-set-")) {
      if (user?.id) {
        try {
          const prevRaw = localStorage.getItem(`ideahub_local_interview_sets_${user.id}`);
          const prevArr = prevRaw ? (JSON.parse(prevRaw) as PersonalizedInterviewSet[]) : [];
          localStorage.setItem(
            `ideahub_local_interview_sets_${user.id}`,
            JSON.stringify(prevArr.filter((s) => s.id !== deleteTarget.id)),
          );
        } catch {
          // Ignore
        }
      }
      const remainingSets = sets.filter((s) => s.id !== deleteTarget.id);
      setSets(remainingSets);
      if (selectedSetId === deleteTarget.id) {
        setSelectedSetId(remainingSets[0]?.id ?? null);
      }
      setDeleteTarget(null);
      toast.success("Practice set deleted.");
      return;
    }

    setDeletingSet(true);
    const { data, error } = await invokeFunction<{ success: boolean; error?: string }>("career", {
      body: { action: "delete_personalized_interview_set", setId: deleteTarget.id },
    });
    setDeletingSet(false);

    if (error || !data?.success) {
      toast.error(error?.message || data?.error || "Could not delete question set.");
      return;
    }

    const remainingSets = sets.filter((s) => s.id !== deleteTarget.id);
    setSets(remainingSets);
    if (selectedSetId === deleteTarget.id) {
      setSelectedSetId(remainingSets[0]?.id ?? null);
    }
    setDeleteTarget(null);
    toast.success("Practice set deleted.");
  };

  const activeSet = sets.find((s) => s.id === selectedSetId) ?? sets[0] ?? null;

  const filteredAiQuestions = useMemo(() => {
    if (!activeSet) return [];
    return activeSet.questions.filter((q) => {
      if (aiCategoryFilter !== "all" && q.category !== aiCategoryFilter) return false;
      if (aiDifficultyFilter !== "all" && q.difficulty !== aiDifficultyFilter) return false;
      return true;
    });
  }, [activeSet, aiCategoryFilter, aiDifficultyFilter]);

  const renderPracticeWorkspace = (params: {
    questionKey: string;
    questionSource: "admin" | "ai";
    adminQuestionId?: string;
    personalizedSetId?: string;
    questionId?: string;
  }) => {
    const existingFeedback = feedbackByKey[params.questionKey];
    const isOpen = Boolean(openPracticeKeys[params.questionKey] || existingFeedback);
    const isBusy = evaluatingKey === params.questionKey;
    const draft = draftAnswers[params.questionKey] ?? existingFeedback?.answer_text ?? "";

    if (!isOpen) return null;

    return (
      <div className="mt-3 pt-3 border-t border-border/70 space-y-3">
        {!isSignedIn ? (
          <p className="text-xs text-muted-foreground">
            <Link to="/sign-in" className="text-primary font-medium hover:underline">
              Sign in
            </Link>{" "}
            to type your practice answer and receive feedback on strengths and gaps.
          </p>
        ) : (
          <>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor={`answer-${params.questionKey}`} className="text-xs font-medium">
                  Your Practice Answer
                </Label>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {feedbackQuota.remaining} of {feedbackQuota.limit} feedback checks left today
                </span>
              </div>
              <Textarea
                id={`answer-${params.questionKey}`}
                value={draft}
                onChange={(e) =>
                  setDraftAnswers((prev) => ({
                    ...prev,
                    [params.questionKey]: e.target.value,
                  }))
                }
                rows={4}
                maxLength={4000}
                disabled={isBusy}
                placeholder="Write out how you would answer this in an interview (structure, trade-offs, examples, and outcome)..."
              />
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-xs text-muted-foreground tabular-nums">
                  {draft.trim().length} / 4000 characters
                </span>
                <Button
                  type="button"
                  size="sm"
                  disabled={isBusy || feedbackQuota.isLimitReached || draft.trim().length < 10}
                  onClick={() => void handleEvaluateAnswer(params)}
                  className="gap-1.5"
                >
                  {isBusy ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Reviewing Answer...
                    </>
                  ) : existingFeedback ? (
                    "Re-evaluate Answer"
                  ) : (
                    "Get Strengths & Gaps Feedback"
                  )}
                </Button>
              </div>
            </div>

            {existingFeedback && (
              <div className="rounded-md border border-border bg-muted/30 p-4 space-y-3 text-sm">
                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Answer Feedback
                  </p>
                  <p className="text-sm text-foreground leading-relaxed">
                    {existingFeedback.summary}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      Strengths
                    </p>
                    <ul className="space-y-1 text-xs text-foreground/90">
                      {existingFeedback.strengths.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                      Gaps to Strengthen
                    </p>
                    <ul className="space-y-1 text-xs text-foreground/90">
                      {existingFeedback.gaps.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <AlertCircle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-8">
      {/* SECTION 1 (ALWAYS FIRST): Admin-Curated Interview Question Lists */}
      <section aria-labelledby="admin-curated-interviews-heading" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div className="space-y-1">
            <h2 id="admin-curated-interviews-heading" className="text-lg font-semibold">
              Admin-Curated Interview Questions
            </h2>
            <p className="text-xs text-muted-foreground">
              Curated questions appear first. Any company mention requires an admin-saved verified
              source link.
            </p>
          </div>
        </div>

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

        {loadingAdminLists ? (
          <div className="space-y-4">
            {Array.from({ length: 2 }).map((_, idx) => (
              <Skeleton key={idx} className="h-40 w-full rounded-lg" />
            ))}
          </div>
        ) : errorAdminLists ? (
          <div className="rounded-lg border border-border bg-card p-8 text-center space-y-3">
            <p className="text-sm text-destructive">Unable to load interview question lists.</p>
            <Button type="button" size="sm" variant="outline" onClick={onRetryAdminLists}>
              Retry
            </Button>
          </div>
        ) : filteredInterviewLists.length === 0 ? (
          <div className="rounded-lg border border-border bg-card p-10 text-center space-y-2">
            <MessageSquareText className="h-8 w-8 text-muted-foreground mx-auto" />
            <h3 className="text-base font-semibold">No matching admin-curated lists</h3>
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
                        Admin Curated · {lst.role_track} · {lst.difficulty} ·{" "}
                        {lst.questions.length}{" "}
                        {lst.questions.length === 1 ? "question" : "questions"}
                      </p>
                      <h3 className="text-lg font-semibold leading-snug">{lst.title}</h3>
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
                        const qKey = `admin:${q.id}`;
                        const verifiedSourceUrl =
                          q.company_name && q.source_url ? isSafeHttpsUrl(q.source_url) : null;
                        const effectiveDiff = q.difficulty || lst.difficulty;
                        const practiceOpen = Boolean(openPracticeKeys[qKey] || feedbackByKey[qKey]);

                        return (
                          <div key={q.id} className="p-5 space-y-2.5">
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div className="space-y-1.5 min-w-0">
                                <p className="text-xs text-muted-foreground tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-1">
                                  <span>
                                    Question {qIdx + 1} · {q.question_type} · {effectiveDiff} ·
                                    Admin curated
                                  </span>
                                  {q.company_name && verifiedSourceUrl && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="text-foreground font-medium">
                                        Reported at {q.company_name}
                                      </span>
                                      <a
                                        href={verifiedSourceUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-primary hover:underline"
                                      >
                                        Source
                                        <ExternalLink className="h-3 w-3" />
                                      </a>
                                    </>
                                  )}
                                </p>
                                <h4 className="text-base font-medium leading-relaxed">
                                  {q.prompt}
                                </h4>
                                {q.key_points && (
                                  <p className="text-xs text-muted-foreground">
                                    <span className="font-semibold text-foreground">
                                      What a good answer covers:
                                    </span>{" "}
                                    {q.key_points}
                                  </p>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={practiceOpen ? "default" : "outline"}
                                  onClick={() =>
                                    setOpenPracticeKeys((prev) => ({
                                      ...prev,
                                      [qKey]: !practiceOpen,
                                    }))
                                  }
                                  className="gap-1.5"
                                >
                                  <PenLine className="h-3.5 w-3.5" />
                                  {practiceOpen ? "Hide Practice" : "Answer & Feedback"}
                                </Button>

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
                                  className="gap-1.5"
                                >
                                  {revealed ? (
                                    <>
                                      <EyeOff className="h-3.5 w-3.5" />
                                      Hide Answer
                                    </>
                                  ) : (
                                    <>
                                      <Eye className="h-3.5 w-3.5" />
                                      Sample Answer
                                    </>
                                  )}
                                </Button>
                              </div>
                            </div>

                            {revealed && (
                              <div className="pt-2 border-t border-border/60 text-sm">
                                <p className="text-xs font-semibold text-foreground mb-1">
                                  Sample Answer
                                </p>
                                <p className="text-foreground/90 leading-relaxed whitespace-pre-line">
                                  {q.sample_answer}
                                </p>
                              </div>
                            )}

                            {renderPracticeWorkspace({
                              questionKey: qKey,
                              questionSource: "admin",
                              adminQuestionId: q.id,
                            })}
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
      </section>

      {/* SECTION 2 (BELOW ADMIN QUESTIONS): Personalized AI Practice Questions */}
      <section aria-labelledby="personalized-interviews-heading" className="space-y-5 pt-2 border-t border-border">
        <div className="space-y-1">
          <h2 id="personalized-interviews-heading" className="text-lg font-semibold flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            Personalized Practice Questions ({AI_INTERVIEW_PRACTICE_LABEL})
          </h2>
          <p className="text-xs text-muted-foreground">
            Generate Technical, Project, and HR questions tailored to your target role, level,
            profile skills, and resume projects. AI questions never cite companies as having asked
            them.
          </p>
        </div>

        {isLoaded && !isSignedIn ? (
          <div className="rounded-lg border border-border bg-card p-8 text-center space-y-3">
            <p className="text-sm text-muted-foreground max-w-lg mx-auto">
              Sign in to generate Technical, Project, and HR interview questions based on your
              skills and resume projects, and get AI feedback on your written answers.
            </p>
            <Link to="/sign-in">
              <Button size="sm">Sign in to Personalize</Button>
            </Link>
          </div>
        ) : loadingPersonal && !profileSnapshot ? (
          <Skeleton className="h-64 w-full rounded-lg" />
        ) : personalError && !profileSnapshot ? (
          <div className="rounded-lg border border-border bg-card p-6 text-center space-y-3">
            <p className="text-sm text-destructive">{personalError}</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void loadPersonalizedContext()}
            >
              Retry
            </Button>
          </div>
        ) : (
          <div className="space-y-6">
            <form
              onSubmit={handleGenerateSet}
              className="rounded-lg border border-border bg-card p-5 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <FileText className="h-4 w-4 text-primary" />
                  <span>
                    {profileSnapshot?.hasParsedResume
                      ? `Loaded ${profileSnapshot.skills.length} skills & ${
                          profileSnapshot.resumeProjects?.length ?? 0
                        } projects from your profile and parsed resume.`
                      : "Loaded skills from your profile. Add projects below or upload a resume on your Profile."}
                  </span>
                </div>
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  {generateQuota.remaining} of {generateQuota.limit} sets left today
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-8 space-y-2">
                  <Label htmlFor="interview-target-role">Target Role</Label>
                  <Input
                    id="interview-target-role"
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    placeholder="e.g. Embedded Engineer, Backend Developer, Data Analyst"
                    maxLength={140}
                    disabled={generating}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {SUGGESTED_TARGET_ROLES.map((role) => (
                      <Button
                        key={role}
                        type="button"
                        size="sm"
                        variant={
                          targetRole.trim().toLowerCase() === role.toLowerCase()
                            ? "default"
                            : "outline"
                        }
                        onClick={() => setTargetRole(role)}
                        disabled={generating}
                        className="h-7 px-2.5 text-xs"
                      >
                        {role}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="md:col-span-4 space-y-2">
                  <Label>Level</Label>
                  <Select value={level} onValueChange={setLevel} disabled={generating}>
                    <SelectTrigger aria-label="Target interview difficulty level">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CAREER_LEVELS.map((lvl) => (
                        <SelectItem key={lvl} value={lvl}>
                          {lvl}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 border-t border-border pt-4">
                {/* Key Skills */}
                <div className="space-y-2">
                  <Label htmlFor="interview-add-skill">Skills ({skills.length})</Label>
                  <div className="flex gap-2">
                    <Input
                      id="interview-add-skill"
                      value={newSkill}
                      onChange={(e) => setNewSkill(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddSkill();
                        }
                      }}
                      placeholder="Add skill (e.g. C, RTOS, TypeScript, SQL)"
                      maxLength={60}
                      disabled={generating}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleAddSkill}
                      disabled={generating || !newSkill.trim()}
                      className="shrink-0 gap-1"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </Button>
                  </div>
                  {skills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {skills.map((sk) => (
                        <button
                          key={sk}
                          type="button"
                          onClick={() =>
                            setSkills((prev) => prev.filter((item) => item !== sk))
                          }
                          disabled={generating}
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2.5 py-1 text-xs hover:bg-muted transition-colors"
                          title={`Remove ${sk}`}
                        >
                          <span>{sk}</span>
                          <X className="h-3 w-3 text-muted-foreground" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Resume Projects */}
                <div className="space-y-2">
                  <Label htmlFor="interview-add-project">
                    Resume Projects ({resumeProjects.length})
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      id="interview-add-project"
                      value={newProject}
                      onChange={(e) => setNewProject(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddProject();
                        }
                      }}
                      placeholder="Add project title & stack (e.g. Smart BMS on STM32)"
                      maxLength={140}
                      disabled={generating}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleAddProject}
                      disabled={generating || !newProject.trim()}
                      className="shrink-0 gap-1"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </Button>
                  </div>
                  {resumeProjects.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No resume projects listed yet — add one above for project-specific interview
                      drills.
                    </p>
                  ) : (
                    <div className="space-y-1.5 pt-1">
                      {resumeProjects.map((proj) => (
                        <div
                          key={proj}
                          className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-3 py-1.5 text-xs"
                        >
                          <span className="flex items-center gap-1.5 min-w-0 truncate">
                            <FolderGit2 className="h-3.5 w-3.5 text-primary shrink-0" />
                            <span className="truncate">{proj}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setResumeProjects((prev) => prev.filter((item) => item !== proj))
                            }
                            disabled={generating}
                            aria-label={`Remove ${proj}`}
                            className="text-muted-foreground hover:text-destructive shrink-0"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {generateQuota.isLimitReached && (
                <p className="text-xs text-destructive font-medium">{generateQuota.limitMessage}</p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  Creates Technical, Project, and HR questions labelled &ldquo;
                  {AI_INTERVIEW_PRACTICE_LABEL}&rdquo;.
                </p>
                <Button
                  type="submit"
                  disabled={generating || generateQuota.isLimitReached}
                  className="gap-1.5"
                >
                  {generating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Generating Questions...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Generate Practice Questions
                    </>
                  )}
                </Button>
              </div>
            </form>

            {/* Saved AI Practice Sets */}
            {sets.length > 0 && activeSet && (
              <div className="space-y-4">
                {sets.length > 1 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      Saved practice sets:
                    </span>
                    {sets.map((st) => (
                      <Button
                        key={st.id}
                        type="button"
                        size="sm"
                        variant={st.id === activeSet.id ? "default" : "outline"}
                        onClick={() => setSelectedSetId(st.id)}
                        className="h-8 text-xs"
                      >
                        {st.target_role} · {st.level}
                      </Button>
                    ))}
                  </div>
                )}

                <article className="rounded-lg border border-border bg-card overflow-hidden">
                  <div className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {AI_INTERVIEW_PRACTICE_LABEL} · {activeSet.level} ·{" "}
                        {activeSet.questions.length}{" "}
                        {activeSet.questions.length === 1 ? "question" : "questions"}
                      </p>
                      <h3 className="text-lg font-semibold">
                        {activeSet.target_role} — Personalized Practice
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Skills: {activeSet.skills.length > 0 ? activeSet.skills.join(", ") : "General"}
                        {activeSet.resume_projects.length > 0
                          ? ` · Projects: ${activeSet.resume_projects.join(" / ")}`
                          : ""}
                      </p>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setDeleteTarget(activeSet)}
                      className="text-destructive hover:text-destructive shrink-0 gap-1"
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete Set
                    </Button>
                  </div>

                  {/* Category & Difficulty filters */}
                  <div className="border-t border-border bg-muted/20 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={aiCategoryFilter === "all" ? "default" : "outline"}
                        onClick={() => setAiCategoryFilter("all")}
                        className="h-7 px-2.5 text-xs"
                      >
                        All ({activeSet.questions.length})
                      </Button>
                      {PERSONALIZED_INTERVIEW_CATEGORIES.map((cat) => {
                        const count = activeSet.questions.filter((q) => q.category === cat).length;
                        return (
                          <Button
                            key={cat}
                            type="button"
                            size="sm"
                            variant={aiCategoryFilter === cat ? "default" : "outline"}
                            onClick={() => setAiCategoryFilter(cat)}
                            className="h-7 px-2.5 text-xs tabular-nums"
                          >
                            {cat} ({count})
                          </Button>
                        );
                      })}
                    </div>

                    <div className="w-40">
                      <Select value={aiDifficultyFilter} onValueChange={setAiDifficultyFilter}>
                        <SelectTrigger className="h-8 text-xs" aria-label="Filter AI questions by difficulty">
                          <SelectValue placeholder="All difficulties" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All difficulties</SelectItem>
                          {CAREER_LEVELS.map((lvl) => (
                            <SelectItem key={lvl} value={lvl}>
                              {lvl}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="border-t border-border divide-y divide-border">
                    {filteredAiQuestions.length === 0 ? (
                      <p className="p-6 text-sm text-muted-foreground text-center">
                        No questions match the selected category or difficulty filter.
                      </p>
                    ) : (
                      filteredAiQuestions.map((q, idx) => {
                        const qKey = `ai:${activeSet.id}:${q.id}`;
                        const sampleOpen = Boolean(revealedAiSampleIds[qKey]);
                        const practiceOpen = Boolean(openPracticeKeys[qKey] || feedbackByKey[qKey]);

                        return (
                          <div key={q.id} className="p-5 space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div className="space-y-1.5 min-w-0">
                                <p className="text-xs text-muted-foreground tabular-nums">
                                  Question {idx + 1} · {q.category} · {q.difficulty} ·{" "}
                                  <span className="font-medium text-foreground">
                                    {q.label || AI_INTERVIEW_PRACTICE_LABEL}
                                  </span>
                                </p>
                                <h4 className="text-base font-medium leading-relaxed">
                                  {q.prompt}
                                </h4>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={practiceOpen ? "default" : "outline"}
                                  onClick={() =>
                                    setOpenPracticeKeys((prev) => ({
                                      ...prev,
                                      [qKey]: !practiceOpen,
                                    }))
                                  }
                                  className="gap-1.5"
                                >
                                  <PenLine className="h-3.5 w-3.5" />
                                  {practiceOpen ? "Hide Practice" : "Answer & Feedback"}
                                </Button>

                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    setRevealedAiSampleIds((prev) => ({
                                      ...prev,
                                      [qKey]: !prev[qKey],
                                    }))
                                  }
                                  aria-expanded={sampleOpen}
                                  className="gap-1.5"
                                >
                                  {sampleOpen ? (
                                    <>
                                      <EyeOff className="h-3.5 w-3.5" />
                                      Hide Answer
                                    </>
                                  ) : (
                                    <>
                                      <Eye className="h-3.5 w-3.5" />
                                      Sample Answer
                                    </>
                                  )}
                                </Button>
                              </div>
                            </div>

                            {q.whatGoodAnswerCovers.length > 0 && (
                              <div className="rounded-md border border-border bg-muted/20 p-3 space-y-1">
                                <p className="text-xs font-semibold text-foreground">
                                  What a good answer should cover
                                </p>
                                <ul className="text-xs text-muted-foreground space-y-0.5 list-disc pl-4">
                                  {q.whatGoodAnswerCovers.map((pt, ptIdx) => (
                                    <li key={ptIdx}>{pt}</li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            {sampleOpen && (
                              <div className="pt-2 border-t border-border/60 text-sm">
                                <p className="text-xs font-semibold text-foreground mb-1">
                                  Sample Answer ({AI_INTERVIEW_PRACTICE_LABEL})
                                </p>
                                <p className="text-foreground/90 leading-relaxed whitespace-pre-line">
                                  {q.sampleAnswer}
                                </p>
                              </div>
                            )}

                            {renderPracticeWorkspace({
                              questionKey: qKey,
                              questionSource: "ai",
                              personalizedSetId: activeSet.id,
                              questionId: q.id,
                            })}
                          </div>
                        );
                      })
                    )}
                  </div>
                </article>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Delete Set Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete personalized interview set?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes your &ldquo;{deleteTarget?.target_role}&rdquo; practice
              questions and their saved feedback.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingSet}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleDeleteSet();
              }}
              disabled={deletingSet}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingSet ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
