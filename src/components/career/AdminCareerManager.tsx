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
  isSafeHttpsUrl,
  type CareerRoadmap,
  type InterviewQuestionList,
  type TrustedCareerSource,
} from "@/lib/career";
import {
  ArrowDown,
  ArrowUp,
  Edit,
  ExternalLink,
  Loader2,
  Map as MapIcon,
  MessageSquareText,
  Plus,
  RefreshCw,
  ShieldCheck,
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
  difficulty: string;
  companyName: string;
  sourceUrl: string;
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
  difficulty: "",
  companyName: "",
  sourceUrl: "",
  keyPoints: "",
  sampleAnswer: "",
});

export function AdminCareerManager({ onChanged }: AdminCareerManagerProps) {
  const { invokeFunction } = useClerkSupabase();

  const [section, setSection] = useState<"roadmaps" | "interviews" | "sources">("roadmaps");
  const [roadmaps, setRoadmaps] = useState<CareerRoadmap[]>([]);
  const [interviewLists, setInterviewLists] = useState<InterviewQuestionList[]>([]);
  const [trustedSources, setTrustedSources] = useState<TrustedCareerSource[]>([]);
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

  // Trusted Source Editor Dialog state
  const [sourceEditorOpen, setSourceEditorOpen] = useState(false);
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [srcTitle, setSrcTitle] = useState("");
  const [srcPublisher, setSrcPublisher] = useState("");
  const [srcUrl, setSrcUrl] = useState("");
  const [srcDate, setSrcDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [srcRoles, setSrcRoles] = useState("");
  const [srcNotes, setSrcNotes] = useState("");
  const [srcActive, setSrcActive] = useState(true);
  const [savingSource, setSavingSource] = useState(false);

  // Delete confirmation target
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: "roadmap" | "interview" | "source";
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
      trustedSources?: TrustedCareerSource[];
      error?: string;
    }>("career", { body: { action: "admin_list" } });

    if (error || !data?.success) {
      setLoadError(error?.message || data?.error || "Unable to load career admin items.");
      setLoading(false);
      return;
    }

    setRoadmaps(data.roadmaps ?? []);
    setInterviewLists(data.interviewLists ?? []);
    setTrustedSources(data.trustedSources ?? []);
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
            difficulty: q.difficulty ?? "",
            companyName: q.company_name ?? "",
            sourceUrl: q.source_url ?? "",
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
      const co = q.companyName.trim();
      const src = q.sourceUrl.trim();
      if (co && !isSafeHttpsUrl(src)) {
        toast.error(
          `Question ${i + 1} requires a valid https:// source link when naming a company.`,
        );
        return;
      }
      if (src && !isSafeHttpsUrl(src)) {
        toast.error(`Question ${i + 1} source link must start with https://.`);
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
          difficulty: q.difficulty.trim() || null,
          companyName: q.companyName.trim() || null,
          sourceUrl: q.sourceUrl.trim() || null,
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

  // Trusted source editor helpers
  const openCreateSource = () => {
    setEditingSourceId(null);
    setSrcTitle("");
    setSrcPublisher("");
    setSrcUrl("");
    setSrcDate(new Date().toISOString().slice(0, 10));
    setSrcRoles("");
    setSrcNotes("");
    setSrcActive(true);
    setSourceEditorOpen(true);
  };

  const openEditSource = (src: TrustedCareerSource) => {
    setEditingSourceId(src.id);
    setSrcTitle(src.title);
    setSrcPublisher(src.publisher);
    setSrcUrl(src.url);
    setSrcDate(src.published_date);
    setSrcRoles(src.roles.join(", "));
    setSrcNotes(src.notes ?? "");
    setSrcActive(src.is_active);
    setSourceEditorOpen(true);
  };

  const handleSaveSource = async () => {
    const title = srcTitle.trim();
    const publisher = srcPublisher.trim();
    const url = srcUrl.trim();
    const publishedDate = srcDate.trim();
    const rolesList = srcRoles
      .split(",")
      .map((r) => r.trim())
      .filter(Boolean);

    if (title.length < 2 || publisher.length < 2) {
      toast.error("Provide a source title and publisher.");
      return;
    }
    if (!isSafeHttpsUrl(url)) {
      toast.error("Trusted source URL must start with https://.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(publishedDate)) {
      toast.error("Published date must use YYYY-MM-DD format.");
      return;
    }
    if (rolesList.length === 0) {
      toast.error("Add at least one covered role (comma-separated).");
      return;
    }

    setSavingSource(true);
    const { data, error } = await invokeFunction<{ success: boolean; error?: string }>("career", {
      body: {
        action: editingSourceId ? "admin_update_trusted_source" : "admin_create_trusted_source",
        sourceId: editingSourceId,
        title,
        publisher,
        url,
        publishedDate,
        roles: rolesList,
        notes: srcNotes.trim() || null,
        isActive: srcActive,
      },
    });
    setSavingSource(false);

    if (error || !data?.success) {
      toast.error(error?.message || data?.error || "Could not save trusted source.");
      return;
    }

    toast.success(editingSourceId ? "Trusted source updated." : "Trusted source added.");
    setSourceEditorOpen(false);
    await loadAdminData();
    onChanged();
  };

  const handleToggleSourceActive = async (src: TrustedCareerSource) => {
    const { data, error } = await invokeFunction<{ success: boolean; error?: string }>("career", {
      body: {
        action: "admin_toggle_trusted_source",
        sourceId: src.id,
        isActive: !src.is_active,
      },
    });
    if (error || !data?.success) {
      toast.error(error?.message || data?.error || "Could not update source status.");
      return;
    }
    toast.success(src.is_active ? "Trusted source deactivated." : "Trusted source activated.");
    await loadAdminData();
    onChanged();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const body =
      deleteTarget.kind === "roadmap"
        ? { action: "admin_delete_roadmap", roadmapId: deleteTarget.id }
        : deleteTarget.kind === "interview"
          ? { action: "admin_delete_interview_list", listId: deleteTarget.id }
          : { action: "admin_delete_trusted_source", sourceId: deleteTarget.id };

    const { data, error } = await invokeFunction<{ success: boolean; error?: string }>("career", {
      body,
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
          <Button
            type="button"
            size="sm"
            variant={section === "sources" ? "default" : "outline"}
            aria-pressed={section === "sources"}
            onClick={() => setSection("sources")}
            className="gap-1.5"
          >
            <ShieldCheck className="h-4 w-4" />
            Trusted Sources ({trustedSources.length})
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
          ) : section === "interviews" ? (
            <Button type="button" size="sm" onClick={openCreateList} className="gap-1.5">
              <Plus className="h-4 w-4" />
              New Question List
            </Button>
          ) : (
            <Button type="button" size="sm" onClick={openCreateSource} className="gap-1.5">
              <Plus className="h-4 w-4" />
              New Trusted Source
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
      ) : section === "interviews" ? (
        interviewLists.length === 0 ? (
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
        )
      ) : trustedSources.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center space-y-3">
          <p className="text-sm text-muted-foreground">No trusted career sources added yet.</p>
          <Button type="button" size="sm" onClick={openCreateSource} className="gap-1.5">
            <Plus className="h-4 w-4" />
            Add First Trusted Source
          </Button>
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-card divide-y divide-border">
          {trustedSources.map((src) => {
            const safeUrl = isSafeHttpsUrl(src.url);
            return (
              <div
                key={src.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {src.publisher} · {src.published_date} ·{" "}
                    {src.is_active ? "Active for AI citations" : "Inactive"}
                  </p>
                  <h3 className="text-base font-semibold truncate">{src.title}</h3>
                  <p className="text-xs text-muted-foreground truncate">
                    Roles: {src.roles.join(", ")}
                  </p>
                  {safeUrl && (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" />
                      {safeUrl}
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleToggleSourceActive(src)}
                  >
                    {src.is_active ? "Deactivate" : "Activate"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => openEditSource(src)}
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
                      setDeleteTarget({ kind: "source", id: src.id, title: src.title })
                    }
                    className="text-destructive hover:text-destructive"
                    aria-label={`Delete ${src.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            );
          })}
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

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-1">
                        <Label>Question Difficulty</Label>
                        <Select
                          value={q.difficulty || "inherit"}
                          onValueChange={(val) =>
                            setLstQuestions((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, difficulty: val === "inherit" ? "" : val }
                                  : item,
                              ),
                            )
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Use list level" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="inherit">Use list level ({lstDifficulty})</SelectItem>
                            {CAREER_LEVELS.map((lvl) => (
                              <SelectItem key={lvl} value={lvl}>
                                {lvl}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label>Company Name (optional)</Label>
                        <Input
                          value={q.companyName}
                          onChange={(e) =>
                            setLstQuestions((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, companyName: e.target.value } : item,
                              ),
                            )
                          }
                          placeholder="Requires verified source link"
                          maxLength={120}
                        />
                      </div>

                      <div className="space-y-1">
                        <Label>Source Link (https://)</Label>
                        <Input
                          value={q.sourceUrl}
                          onChange={(e) =>
                            setLstQuestions((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, sourceUrl: e.target.value } : item,
                              ),
                            )
                          }
                          placeholder="https://..."
                          maxLength={500}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label>What a good answer should cover (optional)</Label>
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

      {/* Trusted Source Editor Dialog */}
      <Dialog open={sourceEditorOpen} onOpenChange={setSourceEditorOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingSourceId ? "Edit Trusted Source" : "Add Trusted Source"}
            </DialogTitle>
            <DialogDescription>
              Only active sources in this table may be cited by AI-generated personalized career
              roadmaps.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="src-title">Source Title</Label>
              <Input
                id="src-title"
                value={srcTitle}
                onChange={(e) => setSrcTitle(e.target.value)}
                placeholder="e.g. Software Developers Occupational Outlook"
                maxLength={180}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="src-publisher">Publisher</Label>
                <Input
                  id="src-publisher"
                  value={srcPublisher}
                  onChange={(e) => setSrcPublisher(e.target.value)}
                  placeholder="e.g. U.S. Bureau of Labor Statistics"
                  maxLength={140}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="src-date">Source Date (YYYY-MM-DD)</Label>
                <Input
                  id="src-date"
                  type="date"
                  value={srcDate}
                  onChange={(e) => setSrcDate(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="src-url">Official HTTPS URL</Label>
              <Input
                id="src-url"
                value={srcUrl}
                onChange={(e) => setSrcUrl(e.target.value)}
                placeholder="https://..."
                maxLength={500}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="src-roles">Covered Roles (comma-separated)</Label>
              <Input
                id="src-roles"
                value={srcRoles}
                onChange={(e) => setSrcRoles(e.target.value)}
                placeholder="Software Engineer, Backend Developer, Full-Stack Developer"
                maxLength={400}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="src-notes">Notes (optional)</Label>
              <Textarea
                id="src-notes"
                value={srcNotes}
                onChange={(e) => setSrcNotes(e.target.value)}
                rows={2}
                maxLength={400}
                placeholder="Official career guidance or government skill framework coverage."
              />
            </div>

            <div className="flex items-center justify-between border border-border rounded-md px-3 py-2">
              <Label htmlFor="src-active" className="cursor-pointer">
                Active (allow AI roadmaps to cite this source)
              </Label>
              <Switch id="src-active" checked={srcActive} onCheckedChange={setSrcActive} />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSourceEditorOpen(false)}
              disabled={savingSource}
            >
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleSaveSource()} disabled={savingSource}>
              {savingSource ? "Saving..." : editingSourceId ? "Save Source" : "Add Source"}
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
              Delete{" "}
              {deleteTarget?.kind === "roadmap"
                ? "roadmap"
                : deleteTarget?.kind === "interview"
                  ? "interview list"
                  : "trusted source"}
              ?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes &ldquo;{deleteTarget?.title}&rdquo;
              {deleteTarget?.kind === "roadmap"
                ? " and all of its milestones."
                : deleteTarget?.kind === "interview"
                  ? " and all of its questions."
                  : " from the admin trusted sources registry."}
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
