import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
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
import {
  CAREER_LEVELS,
  CAREER_TRACKS,
  INTERVIEW_QUESTION_TYPES,
  isSafeHttpUrl,
  type CareerRoadmap,
  type InterviewQuestionList,
} from "@/lib/career";
import {
  ArrowDown,
  ArrowUp,
  Edit,
  Loader2,
  Map as MapIcon,
  MessageSquareText,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";

interface RoadmapStepForm {
  title: string;
  description: string;
  estimatedHours: string;
  resourceLabel: string;
  resourceUrl: string;
}

interface InterviewQuestionForm {
  prompt: string;
  questionType: string;
  keyPoints: string;
  sampleAnswer: string;
}

interface AdminCareerManagerProps {
  onChanged: () => void;
}

const emptyStep = (): RoadmapStepForm => ({
  title: "",
  description: "",
  estimatedHours: "",
  resourceLabel: "",
  resourceUrl: "",
});

const emptyQuestion = (): InterviewQuestionForm => ({
  prompt: "",
  questionType: INTERVIEW_QUESTION_TYPES[0],
  keyPoints: "",
  sampleAnswer: "",
});

export function AdminCareerManager({ onChanged }: AdminCareerManagerProps) {
  const { invokeFunction } = useClerkSupabase();

  const [section, setSection] = useState<"roadmaps" | "interviews">("roadmaps");
  const [roadmaps, setRoadmaps] = useState<CareerRoadmap[]>([]);
  const [interviewLists, setInterviewLists] = useState<InterviewQuestionList[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Roadmap Editor Dialog state
  const [roadmapEditorOpen, setRoadmapEditorOpen] = useState(false);
  const [editingRoadmapId, setEditingRoadmapId] = useState<string | null>(null);
  const [rmTitle, setRmTitle] = useState("");
  const [rmSummary, setRmSummary] = useState("");
  const [rmTrack, setRmTrack] = useState<string>(CAREER_TRACKS[0]);
  const [rmLevel, setRmLevel] = useState<string>(CAREER_LEVELS[0]);
  const [rmWeeks, setRmWeeks] = useState("");
  const [rmPublished, setRmPublished] = useState(true);
  const [rmSteps, setRmSteps] = useState<RoadmapStepForm[]>([emptyStep()]);
  const [savingRoadmap, setSavingRoadmap] = useState(false);

  // Interview List Editor Dialog state
  const [listEditorOpen, setListEditorOpen] = useState(false);
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [lstTitle, setLstTitle] = useState("");
  const [lstDescription, setLstDescription] = useState("");
  const [lstTrack, setLstTrack] = useState<string>(CAREER_TRACKS[0]);
  const [lstDifficulty, setLstDifficulty] = useState<string>(CAREER_LEVELS[0]);
  const [lstPublished, setLstPublished] = useState(true);
  const [lstQuestions, setLstQuestions] = useState<InterviewQuestionForm[]>([emptyQuestion()]);
  const [savingList, setSavingList] = useState(false);

  // Delete confirmation target
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: "roadmap" | "interview";
    id: string;
    title: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error } = await invokeFunction<{
      success: boolean;
      roadmaps?: CareerRoadmap[];
      interviewLists?: InterviewQuestionList[];
      error?: string;
    }>("career", { body: { action: "admin_list" } });

    if (error || !data?.success) {
      setLoadError(error?.message || data?.error || "Unable to load career admin items.");
      setLoading(false);
      return;
    }

    setRoadmaps(data.roadmaps ?? []);
    setInterviewLists(data.interviewLists ?? []);
    setLoading(false);
  }, [invokeFunction]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  // Roadmap editor helpers
  const openCreateRoadmap = () => {
    setEditingRoadmapId(null);
    setRmTitle("");
    setRmSummary("");
    setRmTrack(CAREER_TRACKS[0]);
    setRmLevel(CAREER_LEVELS[0]);
    setRmWeeks("");
    setRmPublished(true);
    setRmSteps([emptyStep()]);
    setRoadmapEditorOpen(true);
  };

  const openEditRoadmap = (rm: CareerRoadmap) => {
    setEditingRoadmapId(rm.id);
    setRmTitle(rm.title);
    setRmSummary(rm.summary);
    setRmTrack(rm.track);
    setRmLevel(rm.level);
    setRmWeeks(rm.estimated_weeks ? String(rm.estimated_weeks) : "");
    setRmPublished(rm.is_published);
    setRmSteps(
      rm.steps.length > 0
        ? rm.steps.map((s) => ({
            title: s.title,
            description: s.description,
            estimatedHours: s.estimated_hours ? String(s.estimated_hours) : "",
            resourceLabel: s.resource_label ?? "",
            resourceUrl: s.resource_url ?? "",
          }))
        : [emptyStep()],
    );
    setRoadmapEditorOpen(true);
  };

  const moveStep = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= rmSteps.length) return;
    setRmSteps((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleSaveRoadmap = async () => {
    const title = rmTitle.trim();
    const summary = rmSummary.trim();
    if (title.length < 3 || summary.length < 10) {
      toast.error("Provide a roadmap title (3+ chars) and summary (10+ chars).");
      return;
    }

    for (let i = 0; i < rmSteps.length; i += 1) {
      const st = rmSteps[i];
      if (st.title.trim().length < 2 || st.description.trim().length < 5) {
        toast.error(`Milestone ${i + 1} needs a title and description.`);
        return;
      }
      if (st.resourceUrl.trim() && !isSafeHttpUrl(st.resourceUrl)) {
        toast.error(`Milestone ${i + 1} resource URL must start with https:// or http://.`);
        return;
      }
    }

    setSavingRoadmap(true);
    const { data, error } = await invokeFunction<{ success: boolean; error?: string }>("career", {
      body: {
        action: editingRoadmapId ? "admin_update_roadmap" : "admin_create_roadmap",
        roadmapId: editingRoadmapId,
        title,
        summary,
        track: rmTrack,
        level: rmLevel,
        estimatedWeeks: rmWeeks.trim() ? Number(rmWeeks.trim()) : null,
        isPublished: rmPublished,
        steps: rmSteps.map((s) => ({
          title: s.title.trim(),
          description: s.description.trim(),
          estimatedHours: s.estimatedHours.trim() ? Number(s.estimatedHours.trim()) : null,
          resourceLabel: s.resourceLabel.trim() || null,
          resourceUrl: s.resourceUrl.trim() || null,
        })),
      },
    });
    setSavingRoadmap(false);

    if (error || !data?.success) {
      toast.error(error?.message || data?.error || "Could not save roadmap.");
      return;
    }

    toast.success(editingRoadmapId ? "Roadmap updated." : "Roadmap created.");
    setRoadmapEditorOpen(false);
    await loadAdminData();
    onChanged();
  };

  const handleToggleRoadmapPublish = async (rm: CareerRoadmap) => {
    const { data, error } = await invokeFunction<{ success: boolean; error?: string }>("career", {
      body: {
        action: "admin_toggle_roadmap_publish",
        roadmapId: rm.id,
        isPublished: !rm.is_published,
      },
    });
    if (error || !data?.success) {
      toast.error(error?.message || data?.error || "Could not update publish status.");
      return;
    }
    toast.success(rm.is_published ? "Roadmap moved to drafts." : "Roadmap published.");
    await loadAdminData();
    onChanged();
  };

  // Interview list editor helpers
  const openCreateList = () => {
    setEditingListId(null);
    setLstTitle("");
    setLstDescription("");
    setLstTrack(CAREER_TRACKS[0]);
    setLstDifficulty(CAREER_LEVELS[0]);
    setLstPublished(true);
    setLstQuestions([emptyQuestion()]);
    setListEditorOpen(true);
  };

  const openEditList = (lst: InterviewQuestionList) => {
    setEditingListId(lst.id);
    setLstTitle(lst.title);
    setLstDescription(lst.description);
    setLstTrack(lst.role_track);
    setLstDifficulty(lst.difficulty);
    setLstPublished(lst.is_published);
    setLstQuestions(
      lst.questions.length > 0
        ? lst.questions.map((q) => ({
            prompt: q.prompt,
            questionType: q.question_type,
            keyPoints: q.key_points ?? "",
            sampleAnswer: q.sample_answer,
          }))
        : [emptyQuestion()],
    );
    setListEditorOpen(true);
  };

  const moveQuestion = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= lstQuestions.length) return;
    setLstQuestions((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleSaveList = async () => {
    const title = lstTitle.trim();
    const description = lstDescription.trim();
    if (title.length < 3 || description.length < 10) {
      toast.error("Provide a list title (3+ chars) and description (10+ chars).");
      return;
    }

    for (let i = 0; i < lstQuestions.length; i += 1) {
      const q = lstQuestions[i];
      if (q.prompt.trim().length < 5 || q.sampleAnswer.trim().length < 5) {
        toast.error(`Question ${i + 1} needs both a prompt and a sample answer.`);
        return;
      }
    }

    setSavingList(true);
    const { data, error } = await invokeFunction<{ success: boolean; error?: string }>("career", {
      body: {
        action: editingListId ? "admin_update_interview_list" : "admin_create_interview_list",
        listId: editingListId,
        title,
        description,
        roleTrack: lstTrack,
        difficulty: lstDifficulty,
        isPublished: lstPublished,
        questions: lstQuestions.map((q) => ({
          prompt: q.prompt.trim(),
          questionType: q.questionType,
          keyPoints: q.keyPoints.trim() || null,
          sampleAnswer: q.sampleAnswer.trim(),
        })),
      },
    });
    setSavingList(false);

    if (error || !data?.success) {
      toast.error(error?.message || data?.error || "Could not save interview list.");
      return;
    }

    toast.success(editingListId ? "Interview list updated." : "Interview list created.");
    setListEditorOpen(false);
    await loadAdminData();
    onChanged();
  };

  const handleToggleListPublish = async (lst: InterviewQuestionList) => {
    const { data, error } = await invokeFunction<{ success: boolean; error?: string }>("career", {
      body: {
        action: "admin_toggle_interview_list_publish",
        listId: lst.id,
        isPublished: !lst.is_published,
      },
    });
    if (error || !data?.success) {
      toast.error(error?.message || data?.error || "Could not update publish status.");
      return;
    }
    toast.success(lst.is_published ? "Interview list moved to drafts." : "Interview list published.");
    await loadAdminData();
    onChanged();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const { data, error } = await invokeFunction<{ success: boolean; error?: string }>("career", {
      body:
        deleteTarget.kind === "roadmap"
          ? { action: "admin_delete_roadmap", roadmapId: deleteTarget.id }
          : { action: "admin_delete_interview_list", listId: deleteTarget.id },
    });
    setDeleting(false);

    if (error || !data?.success) {
      toast.error(error?.message || data?.error || "Could not delete item.");
      return;
    }

    toast.success("Deleted.");
    setDeleteTarget(null);
    await loadAdminData();
    onChanged();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={section === "roadmaps" ? "default" : "outline"}
            aria-pressed={section === "roadmaps"}
            onClick={() => setSection("roadmaps")}
            className="gap-1.5"
          >
            <MapIcon className="h-4 w-4" />
            Roadmaps ({roadmaps.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={section === "interviews" ? "default" : "outline"}
            aria-pressed={section === "interviews"}
            onClick={() => setSection("interviews")}
            className="gap-1.5"
          >
            <MessageSquareText className="h-4 w-4" />
            Interview Lists ({interviewLists.length})
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void loadAdminData()}
            disabled={loading}
            className="gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          {section === "roadmaps" ? (
            <Button type="button" size="sm" onClick={openCreateRoadmap} className="gap-1.5">
              <Plus className="h-4 w-4" />
              New Roadmap
            </Button>
          ) : (
            <Button type="button" size="sm" onClick={openCreateList} className="gap-1.5">
              <Plus className="h-4 w-4" />
              New Question List
            </Button>
          )}
        </div>
      </div>

      {loadError ? (
        <div className="rounded-lg border border-border bg-card p-6 text-center space-y-3">
          <p className="text-sm text-destructive">{loadError}</p>
          <Button type="button" size="sm" variant="outline" onClick={() => void loadAdminData()}>
            Retry
          </Button>
        </div>
      ) : loading ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2" />
          Loading curated career items...
        </div>
      ) : section === "roadmaps" ? (
        roadmaps.length === 0 ? (
          <div className="rounded-lg border border-border bg-card p-10 text-center space-y-3">
            <p className="text-sm text-muted-foreground">No career roadmaps curated yet.</p>
            <Button type="button" size="sm" onClick={openCreateRoadmap} className="gap-1.5">
              <Plus className="h-4 w-4" />
              Create First Roadmap
            </Button>
          </div>
        ) : (
          <div className="rounded-lg border border-border bg-card divide-y divide-border">
            {roadmaps.map((rm) => (
              <div
                key={rm.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {rm.track} · {rm.level}
                    {rm.estimated_weeks ? ` · ${rm.estimated_weeks} weeks` : ""} ·{" "}
                    {rm.steps.length} {rm.steps.length === 1 ? "step" : "steps"} ·{" "}
                    {rm.is_published ? "Published" : "Draft"}
                  </p>
                  <h3 className="text-base font-semibold truncate">{rm.title}</h3>
                  <p className="text-xs text-muted-foreground line-clamp-1">{rm.summary}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleToggleRoadmapPublish(rm)}
                  >
                    {rm.is_published ? "Unpublish" : "Publish"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => openEditRoadmap(rm)}
                    className="gap-1"
                  >
                    <Edit className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setDeleteTarget({ kind: "roadmap", id: rm.id, title: rm.title })
                    }
                    className="text-destructive hover:text-destructive"
                    aria-label={`Delete ${rm.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : interviewLists.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center space-y-3">
          <p className="text-sm text-muted-foreground">No interview question lists curated yet.</p>
          <Button type="button" size="sm" onClick={openCreateList} className="gap-1.5">
            <Plus className="h-4 w-4" />
            Create First Question List
          </Button>
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-card divide-y divide-border">
          {interviewLists.map((lst) => (
            <div
              key={lst.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <p className="text-xs text-muted-foreground tabular-nums">
                  {lst.role_track} · {lst.difficulty} · {lst.questions.length}{" "}
                  {lst.questions.length === 1 ? "question" : "questions"} ·{" "}
                  {lst.is_published ? "Published" : "Draft"}
                </p>
                <h3 className="text-base font-semibold truncate">{lst.title}</h3>
                <p className="text-xs text-muted-foreground line-clamp-1">{lst.description}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleToggleListPublish(lst)}
                >
                  {lst.is_published ? "Unpublish" : "Publish"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openEditList(lst)}
                  className="gap-1"
                >
                  <Edit className="h-3.5 w-3.5" />
                  Edit
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setDeleteTarget({ kind: "interview", id: lst.id, title: lst.title })
                  }
                  className="text-destructive hover:text-destructive"
                  aria-label={`Delete ${lst.title}`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Roadmap Editor Dialog */}
      <Dialog open={roadmapEditorOpen} onOpenChange={setRoadmapEditorOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingRoadmapId ? "Edit Career Roadmap" : "New Career Roadmap"}</DialogTitle>
            <DialogDescription>
              Curate ordered learning milestones, estimated effort, and verified reference links.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="rm-title">Title</Label>
                <Input
                  id="rm-title"
                  value={rmTitle}
                  onChange={(e) => setRmTitle(e.target.value)}
                  placeholder="e.g. Full-Stack Web Engineering Foundations"
                  maxLength={160}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="rm-summary">Summary</Label>
                <Textarea
                  id="rm-summary"
                  value={rmSummary}
                  onChange={(e) => setRmSummary(e.target.value)}
                  placeholder="Describe who this roadmap is for and what outcomes learners achieve."
                  rows={2}
                  maxLength={800}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Track</Label>
                <Select value={rmTrack} onValueChange={setRmTrack}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CAREER_TRACKS.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Level</Label>
                <Select value={rmLevel} onValueChange={setRmLevel}>
                  <SelectTrigger>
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

              <div className="space-y-1.5">
                <Label htmlFor="rm-weeks">Estimated Weeks (optional)</Label>
                <Input
                  id="rm-weeks"
                  type="number"
                  min={1}
                  max={104}
                  value={rmWeeks}
                  onChange={(e) => setRmWeeks(e.target.value)}
                  placeholder="e.g. 10"
                />
              </div>

              <div className="flex items-center justify-between border border-border rounded-md px-3 py-2">
                <Label htmlFor="rm-published" className="cursor-pointer">
                  Published to learners
                </Label>
                <Switch
                  id="rm-published"
                  checked={rmPublished}
                  onCheckedChange={setRmPublished}
                />
              </div>
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Milestones ({rmSteps.length})</h3>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setRmSteps((prev) => [...prev, emptyStep()])}
                  className="gap-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Milestone
                </Button>
              </div>

              <div className="divide-y divide-border border border-border rounded-lg">
                {rmSteps.map((step, idx) => (
                  <div key={idx} className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                        Step {idx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={idx === 0}
                          onClick={() => moveStep(idx, -1)}
                          aria-label={`Move step ${idx + 1} up`}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={idx === rmSteps.length - 1}
                          onClick={() => moveStep(idx, 1)}
                          aria-label={`Move step ${idx + 1} down`}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={rmSteps.length === 1}
                          onClick={() =>
                            setRmSteps((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Remove step ${idx + 1}`}
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-1 sm:col-span-2">
                        <Label>Milestone Title</Label>
                        <Input
                          value={step.title}
                          onChange={(e) =>
                            setRmSteps((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, title: e.target.value } : item,
                              ),
                            )
                          }
                          placeholder="e.g. Relational Modeling & SQL Indexes"
                          maxLength={160}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Est. Hours</Label>
                        <Input
                          type="number"
                          min={1}
                          max={500}
                          value={step.estimatedHours}
                          onChange={(e) =>
                            setRmSteps((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, estimatedHours: e.target.value } : item,
                              ),
                            )
                          }
                          placeholder="16"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label>Description</Label>
                      <Textarea
                        value={step.description}
                        onChange={(e) =>
                          setRmSteps((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, description: e.target.value } : item,
                            ),
                          )
                        }
                        rows={2}
                        maxLength={1200}
                        placeholder="What should the learner study, build, or verify?"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label>Reference Label (optional)</Label>
                        <Input
                          value={step.resourceLabel}
                          onChange={(e) =>
                            setRmSteps((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, resourceLabel: e.target.value } : item,
                              ),
                            )
                          }
                          placeholder="e.g. PostgreSQL Docs"
                          maxLength={120}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Reference URL (https://)</Label>
                        <Input
                          value={step.resourceUrl}
                          onChange={(e) =>
                            setRmSteps((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, resourceUrl: e.target.value } : item,
                              ),
                            )
                          }
                          placeholder="https://..."
                          maxLength={500}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRoadmapEditorOpen(false)}
              disabled={savingRoadmap}
            >
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleSaveRoadmap()} disabled={savingRoadmap}>
              {savingRoadmap ? "Saving..." : editingRoadmapId ? "Save Roadmap" : "Create Roadmap"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Interview Question List Editor Dialog */}
      <Dialog open={listEditorOpen} onOpenChange={setListEditorOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingListId ? "Edit Interview Question List" : "New Interview Question List"}
            </DialogTitle>
            <DialogDescription>
              Curate role-specific interview prompts, key talking points, and structured sample
              answers.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="lst-title">List Title</Label>
                <Input
                  id="lst-title"
                  value={lstTitle}
                  onChange={(e) => setLstTitle(e.target.value)}
                  placeholder="e.g. Backend Engineering Fundamentals"
                  maxLength={160}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="lst-desc">Description</Label>
                <Textarea
                  id="lst-desc"
                  value={lstDescription}
                  onChange={(e) => setLstDescription(e.target.value)}
                  rows={2}
                  maxLength={800}
                  placeholder="Outline the scope and target role of this interview set."
                />
              </div>

              <div className="space-y-1.5">
                <Label>Role Track</Label>
                <Select value={lstTrack} onValueChange={setLstTrack}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CAREER_TRACKS.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Difficulty</Label>
                <Select value={lstDifficulty} onValueChange={setLstDifficulty}>
                  <SelectTrigger>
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

              <div className="sm:col-span-2 flex items-center justify-between border border-border rounded-md px-3 py-2">
                <Label htmlFor="lst-published" className="cursor-pointer">
                  Published to learners
                </Label>
                <Switch
                  id="lst-published"
                  checked={lstPublished}
                  onCheckedChange={setLstPublished}
                />
              </div>
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Questions ({lstQuestions.length})</h3>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setLstQuestions((prev) => [...prev, emptyQuestion()])}
                  className="gap-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Question
                </Button>
              </div>

              <div className="divide-y divide-border border border-border rounded-lg">
                {lstQuestions.map((q, idx) => (
                  <div key={idx} className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                        Question {idx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={idx === 0}
                          onClick={() => moveQuestion(idx, -1)}
                          aria-label={`Move question ${idx + 1} up`}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={idx === lstQuestions.length - 1}
                          onClick={() => moveQuestion(idx, 1)}
                          aria-label={`Move question ${idx + 1} down`}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={lstQuestions.length === 1}
                          onClick={() =>
                            setLstQuestions((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Remove question ${idx + 1}`}
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-1 sm:col-span-2">
                        <Label>Question Prompt</Label>
                        <Textarea
                          value={q.prompt}
                          onChange={(e) =>
                            setLstQuestions((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, prompt: e.target.value } : item,
                              ),
                            )
                          }
                          rows={2}
                          maxLength={1000}
                          placeholder="Enter the interview question prompt..."
                        />
                      </div>

                      <div className="space-y-1">
                        <Label>Type</Label>
                        <Select
                          value={q.questionType}
                          onValueChange={(val) =>
                            setLstQuestions((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, questionType: val } : item,
                              ),
                            )
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {INTERVIEW_QUESTION_TYPES.map((qt) => (
                              <SelectItem key={qt} value={qt}>
                                {qt}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label>Key Talking Points (optional)</Label>
                      <Input
                        value={q.keyPoints}
                        onChange={(e) =>
                          setLstQuestions((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, keyPoints: e.target.value } : item,
                            ),
                          )
                        }
                        placeholder="e.g. Idempotency keys · Unique DB constraint · Atomic writes"
                        maxLength={1000}
                      />
                    </div>

                    <div className="space-y-1">
                      <Label>Sample Answer &amp; Approach</Label>
                      <Textarea
                        value={q.sampleAnswer}
                        onChange={(e) =>
                          setLstQuestions((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, sampleAnswer: e.target.value } : item,
                            ),
                          )
                        }
                        rows={3}
                        maxLength={2500}
                        placeholder="Write a clear, structured guide or sample answer..."
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setListEditorOpen(false)}
              disabled={savingList}
            >
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleSaveList()} disabled={savingList}>
              {savingList
                ? "Saving..."
                : editingListId
                  ? "Save Question List"
                  : "Create Question List"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {deleteTarget?.kind === "roadmap" ? "roadmap" : "interview list"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes &ldquo;{deleteTarget?.title}&rdquo; and all of its{" "}
              {deleteTarget?.kind === "roadmap" ? "milestones" : "questions"}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDelete();
              }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
