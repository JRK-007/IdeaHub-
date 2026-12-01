import { useCallback, useEffect, useState } from "react";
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
import { useToast } from "@/components/ui/use-toast";
import { QUIZ_CATEGORIES, QUIZ_DIFFICULTIES } from "@/lib/quizzes";
import { Check, Edit, Flag, Loader2, Plus, RefreshCw, Trash2, X } from "lucide-react";

interface AdminQuestionForm {
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
}

interface AdminQuizItem {
  id: string;
  title: string;
  description: string | null;
  category: string;
  difficulty: string;
  reward_coins: number;
  time_limit_seconds: number | null;
  is_published: boolean;
  created_at: string;
  questions: Array<{
    id: string;
    position: number;
    prompt: string;
    options: string[];
    correctOptionIndex: number;
    explanation: string;
  }>;
}

interface AdminQuestionReport {
  id: string;
  quiz_id: string;
  question_id: string;
  quiz_title: string;
  question_prompt: string;
  reason: string;
  is_ai_generated: boolean;
  status: "open" | "reviewed" | "dismissed";
  created_at: string;
}

interface AdminQuizManagerProps {
  onChanged: () => void;
}

const emptyQuestion = (): AdminQuestionForm => ({
  prompt: "",
  options: ["", "", "", ""],
  correctOptionIndex: 0,
  explanation: "",
});

export function AdminQuizManager({ onChanged }: AdminQuizManagerProps) {
  const { invokeFunction } = useClerkSupabase();
  const { toast } = useToast();

  const [quizzes, setQuizzes] = useState<AdminQuizItem[]>([]);
  const [reports, setReports] = useState<AdminQuestionReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminQuizItem | null>(null);

  // Create / Edit modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string>(QUIZ_CATEGORIES[0]);
  const [difficulty, setDifficulty] = useState<string>(QUIZ_DIFFICULTIES[0]);
  const [rewardCoins, setRewardCoins] = useState("25");
  const [timeLimitSeconds, setTimeLimitSeconds] = useState("300");
  const [isPublished, setIsPublished] = useState(true);
  const [questions, setQuestions] = useState<AdminQuestionForm[]>([emptyQuestion()]);
  const [saving, setSaving] = useState(false);

  const loadQuizzes = useCallback(async () => {
    setLoading(true);
    try {
      const [quizRes, reportRes] = await Promise.all([
        invokeFunction<{
          success: boolean;
          quizzes: AdminQuizItem[];
          error?: string;
        }>("quizzes", {
          body: { action: "admin_list" },
        }),
        invokeFunction<{
          success: boolean;
          reports: AdminQuestionReport[];
        }>("quizzes", {
          body: { action: "admin_list_reports" },
        }),
      ]);
      if (quizRes.error || !quizRes.data?.success) {
        throw new Error(
          quizRes.error?.message || quizRes.data?.error || "Failed to load admin quizzes.",
        );
      }
      setQuizzes(quizRes.data.quizzes ?? []);
      setReports(reportRes.data?.reports ?? []);
    } catch (err) {
      toast({
        title: "Could not load quizzes",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [invokeFunction, toast]);

  useEffect(() => {
    void loadQuizzes();
  }, [loadQuizzes]);

  const openCreate = () => {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setCategory(QUIZ_CATEGORIES[0]);
    setDifficulty(QUIZ_DIFFICULTIES[0]);
    setRewardCoins("25");
    setTimeLimitSeconds("300");
    setIsPublished(true);
    setQuestions([emptyQuestion()]);
    setEditorOpen(true);
  };

  const openEdit = (qz: AdminQuizItem) => {
    setEditingId(qz.id);
    setTitle(qz.title);
    setDescription(qz.description ?? "");
    setCategory(qz.category);
    setDifficulty(qz.difficulty);
    setRewardCoins(String(qz.reward_coins));
    setTimeLimitSeconds(qz.time_limit_seconds ? String(qz.time_limit_seconds) : "");
    setIsPublished(qz.is_published);
    setQuestions(
      qz.questions.length > 0
        ? qz.questions.map((q) => ({
            prompt: q.prompt,
            options: [...q.options],
            correctOptionIndex: q.correctOptionIndex,
            explanation: q.explanation ?? "",
          }))
        : [emptyQuestion()],
    );
    setEditorOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        action: editingId ? "admin_update" : "admin_create",
        quizId: editingId ?? undefined,
        title: title.trim(),
        description: description.trim(),
        category,
        difficulty,
        rewardCoins: Number.parseInt(rewardCoins, 10),
        timeLimitSeconds: timeLimitSeconds.trim()
          ? Number.parseInt(timeLimitSeconds.trim(), 10)
          : null,
        isPublished,
        questions: questions.map((q) => ({
          prompt: q.prompt.trim(),
          options: q.options.map((o) => o.trim()),
          correctOptionIndex: q.correctOptionIndex,
          explanation: q.explanation.trim(),
        })),
      };

      const { data, error } = await invokeFunction<{ success: boolean; error?: string }>(
        "quizzes",
        { body: payload },
      );

      if (error || !data?.success) {
        throw new Error(error?.message || data?.error || "Could not save quiz.");
      }

      toast({
        title: editingId ? "Quiz updated" : "Quiz created",
        description: `"${title.trim()}" has been saved with server-side answer keys.`,
      });
      setEditorOpen(false);
      await loadQuizzes();
      onChanged();
    } catch (err) {
      toast({
        title: "Could not save quiz",
        description: err instanceof Error ? err.message : "Please check all fields.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (qz: AdminQuizItem) => {
    setBusyId(qz.id);
    try {
      const nextState = !qz.is_published;
      const { data, error } = await invokeFunction<{ success: boolean; error?: string }>(
        "quizzes",
        {
          body: {
            action: "admin_toggle_publish",
            quizId: qz.id,
            isPublished: nextState,
          },
        },
      );
      if (error || !data?.success) {
        throw new Error(error?.message || data?.error || "Could not update publish status.");
      }
      toast({
        title: nextState ? "Quiz published" : "Quiz unpublished",
        description: `"${qz.title}" is now ${nextState ? "visible to learners" : "hidden as a draft"}.`,
      });
      await loadQuizzes();
      onChanged();
    } catch (err) {
      toast({
        title: "Action failed",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const { data, error } = await invokeFunction<{ success: boolean; error?: string }>(
        "quizzes",
        {
          body: {
            action: "admin_delete",
            quizId: deleteTarget.id,
          },
        },
      );
      if (error || !data?.success) {
        throw new Error(error?.message || data?.error || "Could not delete quiz.");
      }
      toast({
        title: "Quiz deleted",
        description: `"${deleteTarget.title}" was deleted.`,
      });
      setDeleteTarget(null);
      await loadQuizzes();
      onChanged();
    } catch (err) {
      toast({
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateReportStatus = async (
    reportId: string,
    status: "reviewed" | "dismissed",
  ) => {
    setBusyId(reportId);
    try {
      const { data, error } = await invokeFunction<{ success?: boolean; error?: string }>(
        "quizzes",
        {
          body: {
            action: "admin_update_report",
            reportId,
            status,
          },
        },
      );
      if (error || !data?.success) {
        throw new Error(error?.message || data?.error || "Could not update report.");
      }
      setReports((prev) => prev.map((r) => (r.id === reportId ? { ...r, status } : r)));
    } catch (err) {
      toast({
        title: "Update failed",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
        <div>
          <h2 className="text-base font-semibold">Admin Quiz Studio</h2>
          <p className="text-xs text-muted-foreground">
            Create and manage multiple-choice quizzes. Answer keys stay in server-only storage.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadQuizzes()}
            disabled={loading}
            className="gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button type="button" size="sm" onClick={openCreate} className="gap-1.5">
            <Plus className="h-4 w-4" />
            New Quiz
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading admin quizzes…
        </div>
      ) : quizzes.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No quizzes created yet. Click &ldquo;New Quiz&rdquo; to publish one.
        </div>
      ) : (
        <div className="space-y-3">
          {quizzes.map((qz) => (
            <div
              key={qz.id}
              className="rounded-lg border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-semibold text-base">{qz.title}</h3>
                  <span className="text-xs text-muted-foreground">
                    · {qz.is_published ? "Published" : "Draft"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {qz.category} · {qz.difficulty} · {qz.questions.length} questions · +
                  {qz.reward_coins} coins
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="flex items-center gap-2">
                  <Switch
                    checked={qz.is_published}
                    disabled={busyId === qz.id}
                    onCheckedChange={() => void handleTogglePublish(qz)}
                    aria-label={`Publish ${qz.title}`}
                  />
                  <span className="text-xs text-muted-foreground">Published</span>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busyId === qz.id}
                  onClick={() => openEdit(qz)}
                  className="gap-1.5"
                >
                  <Edit className="h-3.5 w-3.5" />
                  Edit
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busyId === qz.id}
                  onClick={() => setDeleteTarget(qz)}
                  className="text-destructive hover:text-destructive"
                  aria-label={`Delete ${qz.title}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Reported Questions Section */}
      {reports.length > 0 && (
        <div className="space-y-3 pt-4 border-t border-border">
          <div className="flex items-center gap-2">
            <Flag className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">
              Reported Questions ({reports.filter((r) => r.status === "open").length} open)
            </h3>
          </div>
          <div className="space-y-2">
            {reports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-lg border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <p className="font-medium text-foreground truncate">
                    {rep.quiz_title} {rep.is_ai_generated ? "(Private AI Quiz)" : ""}
                  </p>
                  <p className="text-muted-foreground line-clamp-2">{rep.question_prompt}</p>
                  <p className="text-foreground">
                    <span className="text-muted-foreground">Reason:</span> {rep.reason}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {rep.status === "open" ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyId === rep.id}
                        onClick={() => void handleUpdateReportStatus(rep.id, "reviewed")}
                        className="gap-1 h-7 px-2 text-xs"
                      >
                        <Check className="h-3 w-3" />
                        Reviewed
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busyId === rep.id}
                        onClick={() => void handleUpdateReportStatus(rep.id, "dismissed")}
                        className="gap-1 h-7 px-2 text-xs text-muted-foreground"
                      >
                        <X className="h-3 w-3" />
                        Dismiss
                      </Button>
                    </>
                  ) : (
                    <span className="text-muted-foreground capitalize">{rep.status}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Create / Edit Quiz Dialog */}
      <Dialog
        open={editorOpen}
        onOpenChange={(open) => {
          if (!saving) setEditorOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-[740px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Quiz" : "Create Multiple-Choice Quiz"}</DialogTitle>
            <DialogDescription>
              Correct answers and explanations are stored in server-only tables and never sent to
              learners before submission.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="quiz-title">Title *</Label>
                <Input
                  id="quiz-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Operating Systems Concurrency Check"
                  maxLength={160}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="quiz-category">Category *</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger id="quiz-category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {QUIZ_CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="quiz-difficulty">Difficulty *</Label>
                <Select value={difficulty} onValueChange={setDifficulty}>
                  <SelectTrigger id="quiz-difficulty">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {QUIZ_DIFFICULTIES.map((diff) => (
                      <SelectItem key={diff} value={diff}>
                        {diff}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="quiz-coins">One-Time Coin Reward (0–500) *</Label>
                <Input
                  id="quiz-coins"
                  type="number"
                  min={0}
                  max={500}
                  value={rewardCoins}
                  onChange={(e) => setRewardCoins(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="quiz-time">Time Limit Seconds (optional)</Label>
                <Input
                  id="quiz-time"
                  type="number"
                  min={30}
                  max={7200}
                  value={timeLimitSeconds}
                  onChange={(e) => setTimeLimitSeconds(e.target.value)}
                  placeholder="e.g., 300 (blank = untimed)"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="quiz-description">Description</Label>
                <Textarea
                  id="quiz-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short overview of topics tested..."
                  maxLength={600}
                  rows={2}
                />
              </div>

              <div className="flex items-center gap-2 sm:col-span-2">
                <Switch
                  id="quiz-published"
                  checked={isPublished}
                  onCheckedChange={setIsPublished}
                />
                <Label htmlFor="quiz-published" className="cursor-pointer">
                  Publish immediately
                </Label>
              </div>
            </div>

            {/* Questions Builder */}
            <div className="space-y-4 border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">
                  Questions ({questions.length})
                </h3>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={questions.length >= 50}
                  onClick={() => setQuestions((prev) => [...prev, emptyQuestion()])}
                  className="gap-1.5"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Question
                </Button>
              </div>

              {questions.map((q, qIdx) => (
                <div
                  key={qIdx}
                  className="rounded-lg border border-border bg-muted/20 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground tabular-nums">
                      Question {qIdx + 1}
                    </span>
                    {questions.length > 1 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setQuestions((prev) => prev.filter((_, idx) => idx !== qIdx))
                        }
                        className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                      >
                        Remove
                      </Button>
                    )}
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor={`q-prompt-${qIdx}`} className="text-xs">
                      Prompt *
                    </Label>
                    <Textarea
                      id={`q-prompt-${qIdx}`}
                      value={q.prompt}
                      onChange={(e) =>
                        setQuestions((prev) =>
                          prev.map((item, idx) =>
                            idx === qIdx ? { ...item, prompt: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="Enter multiple-choice question..."
                      rows={2}
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-muted-foreground">
                        Options (select the single correct answer)
                      </span>
                      {q.options.length < 6 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-6 text-xs"
                          onClick={() =>
                            setQuestions((prev) =>
                              prev.map((item, idx) =>
                                idx === qIdx ? { ...item, options: [...item.options, ""] } : item,
                              ),
                            )
                          }
                        >
                          + Option
                        </Button>
                      )}
                    </div>

                    {q.options.map((opt, optIdx) => (
                      <div key={optIdx} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`correct-q-${qIdx}`}
                          checked={q.correctOptionIndex === optIdx}
                          onChange={() =>
                            setQuestions((prev) =>
                              prev.map((item, idx) =>
                                idx === qIdx ? { ...item, correctOptionIndex: optIdx } : item,
                              ),
                            )
                          }
                          aria-label={`Mark option ${optIdx + 1} as correct for question ${qIdx + 1}`}
                        />
                        <Input
                          value={opt}
                          onChange={(e) =>
                            setQuestions((prev) =>
                              prev.map((item, idx) =>
                                idx === qIdx
                                  ? {
                                      ...item,
                                      options: item.options.map((o, oi) =>
                                        oi === optIdx ? e.target.value : o,
                                      ),
                                    }
                                  : item,
                              ),
                            )
                          }
                          placeholder={`Option ${optIdx + 1}`}
                          required
                        />
                        {q.options.length > 2 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-8 px-2 text-muted-foreground"
                            onClick={() =>
                              setQuestions((prev) =>
                                prev.map((item, idx) => {
                                  if (idx !== qIdx) return item;
                                  const nextOpts = item.options.filter((_, oi) => oi !== optIdx);
                                  const nextCorrect =
                                    item.correctOptionIndex >= nextOpts.length
                                      ? 0
                                      : item.correctOptionIndex === optIdx
                                        ? 0
                                        : item.correctOptionIndex > optIdx
                                          ? item.correctOptionIndex - 1
                                          : item.correctOptionIndex;
                                  return {
                                    ...item,
                                    options: nextOpts,
                                    correctOptionIndex: nextCorrect,
                                  };
                                }),
                              )
                            }
                          >
                            ×
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor={`q-expl-${qIdx}`} className="text-xs">
                      Explanation (shown only after submission)
                    </Label>
                    <Input
                      id={`q-expl-${qIdx}`}
                      value={q.explanation}
                      onChange={(e) =>
                        setQuestions((prev) =>
                          prev.map((item, idx) =>
                            idx === qIdx ? { ...item, explanation: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="Optional explanation for learners"
                    />
                  </div>
                </div>
              ))}
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditorOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {saving ? "Saving…" : editingId ? "Save Changes" : "Create Quiz"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !busyId) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete quiz?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes &ldquo;{deleteTarget?.title}&rdquo;, its questions, answer
              keys, and recorded attempts.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(busyId)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={Boolean(busyId)}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDelete();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {busyId && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete Quiz
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
