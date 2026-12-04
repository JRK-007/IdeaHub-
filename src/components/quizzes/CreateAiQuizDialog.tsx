import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useUser, useAuth } from "@clerk/react";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { useAiQuota } from "@/hooks/useAiQuota";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/use-toast";
import {
  AI_QUIZ_DISCLAIMER,
  MAX_AI_QUIZ_FILE_BYTES,
  MAX_AI_QUIZ_QUESTIONS,
  MIN_AI_QUIZ_QUESTIONS,
  QUIZ_CATEGORIES,
  QUIZ_DIFFICULTIES,
} from "@/lib/quizzes";
import type { PublicQuizSummary } from "@/components/quizzes/QuizRunner";
import {
  AlertTriangle,
  FileText,
  Loader2,
  Lock,
  Sparkles,
  Upload,
  X,
} from "lucide-react";

interface CreateAiQuizDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultDomain?: string;
  initialTopic?: string;
  onCreated: (quiz: PublicQuizSummary) => void;
}

const QUICK_COUNTS = [5, 10, 15, 20, 30] as const;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      if (commaIdx === -1) {
        reject(new Error("Could not read file contents."));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error("Failed to read selected file."));
    reader.readAsDataURL(file);
  });
}

export function CreateAiQuizDialog({
  open,
  onOpenChange,
  defaultDomain,
  initialTopic,
  onCreated,
}: CreateAiQuizDialogProps) {
  const { isSignedIn } = useUser();
  const { getToken } = useAuth();
  const { invokeFunction } = useClerkSupabase();
  const { toast } = useToast();
  const quizQuota = useAiQuota("quiz_generate");

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<"topic" | "file">("topic");
  const [topic, setTopic] = useState(initialTopic ?? "");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [domain, setDomain] = useState<string>(
    defaultDomain && QUIZ_CATEGORIES.includes(defaultDomain as (typeof QUIZ_CATEGORIES)[number])
      ? defaultDomain
      : "General Knowledge",
  );
  const [difficulty, setDifficulty] = useState<string>(QUIZ_DIFFICULTIES[1] ?? QUIZ_DIFFICULTIES[0]);
  const [questionCountInput, setQuestionCountInput] = useState<string>("10");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (initialTopic && initialTopic.trim()) {
      setMode("topic");
      setTopic(initialTopic.trim().slice(0, 160));
    }
    if (defaultDomain && QUIZ_CATEGORIES.includes(defaultDomain as (typeof QUIZ_CATEGORIES)[number])) {
      setDomain(defaultDomain);
    }
  }, [open, initialTopic, defaultDomain]);

  const handleFileChange = (file: File | null) => {
    setErrorMsg(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }

    const lower = file.name.toLowerCase();
    if (lower.endsWith(".doc") && !lower.endsWith(".docx")) {
      setErrorMsg("Legacy .doc format is not supported. Please upload a .pdf or .docx file.");
      setSelectedFile(null);
      return;
    }

    const validExt = lower.endsWith(".pdf") || lower.endsWith(".docx");
    const validMime =
      file.type === "application/pdf" ||
      file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    if (!validExt && !validMime) {
      setErrorMsg("Only PDF and DOCX files are supported.");
      setSelectedFile(null);
      return;
    }

    if (file.size === 0 || file.size > MAX_AI_QUIZ_FILE_BYTES) {
      setErrorMsg("File must be between 1 byte and 10 MB.");
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isSignedIn) {
      setErrorMsg("Please sign in to create a private AI quiz.");
      return;
    }

    if (quizQuota.isLimitReached) {
      setErrorMsg(quizQuota.limitMessage);
      return;
    }

    const count = Number.parseInt(questionCountInput, 10);
    if (
      !Number.isInteger(count) ||
      count < MIN_AI_QUIZ_QUESTIONS ||
      count > MAX_AI_QUIZ_QUESTIONS
    ) {
      setErrorMsg(
        `Please choose between ${MIN_AI_QUIZ_QUESTIONS} and ${MAX_AI_QUIZ_QUESTIONS} questions.`,
      );
      return;
    }

    if (mode === "topic") {
      const trimmed = topic.trim();
      if (trimmed.length < 2 || trimmed.length > 160) {
        setErrorMsg("Please enter a topic between 2 and 160 characters.");
        return;
      }
    } else if (!selectedFile) {
      setErrorMsg("Please select a PDF or DOCX file (max 10 MB).");
      return;
    }

    setSubmitting(true);
    try {
      let payload: Record<string, unknown>;

      if (mode === "topic") {
        payload = {
          action: "create_ai_quiz",
          mode: "topic",
          topic: topic.trim(),
          domain,
          difficulty,
          questionCount: count,
        };
      } else {
        const file = selectedFile!;
        const fileBase64 = await readFileAsBase64(file);
        payload = {
          action: "create_ai_quiz",
          mode: "file",
          fileName: file.name,
          mimeType: file.type || undefined,
          fileBase64,
          domain,
          difficulty,
          questionCount: count,
        };
      }

      const token = await getToken();
      if (!token) {
        setErrorMsg("Session expired. Please sign in again to create a private AI quiz.");
        return;
      }

      const response = await fetch("/api/ai/generate-quiz", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        code?: string;
        quiz?: PublicQuizSummary;
        quota?: { used: number; limit: number; remaining: number; resetAt: string | null };
        error?: string;
      };

      if (data?.quota) {
        quizQuota.applyServerQuota(data.quota);
      }

      if (!response.ok || !data?.success || !data.quiz) {
        if (data?.code === "NOT_CONFIGURED" || response.status === 503 || response.status === 404) {
          const edgeRes = await invokeFunction<{
            success?: boolean;
            quiz?: PublicQuizSummary;
            quota?: { used: number; limit: number; remaining: number; resetAt: string | null };
            error?: string;
          }>("quizzes", { body: payload });

          if (edgeRes.data?.quota) {
            quizQuota.applyServerQuota(edgeRes.data.quota);
          }

          if (!edgeRes.error && edgeRes.data?.success && edgeRes.data.quiz) {
            toast({
              title: "Private AI quiz ready",
              description: `Created "${edgeRes.data.quiz.title}" (${edgeRes.data.quiz.question_count} questions).`,
            });
            setTopic("");
            setSelectedFile(null);
            onOpenChange(false);
            onCreated(edgeRes.data.quiz);
            return;
          }

          const edgeMsg =
            edgeRes.error?.message ||
            edgeRes.data?.error ||
            data?.error ||
            "AI Quiz generation requires GEMINI_API_KEY in Settings > Secrets.";
          setErrorMsg(
            edgeMsg.includes("404") || edgeMsg.includes("gemini-2.5-flash")
              ? "Please configure GEMINI_API_KEY in Settings > Secrets to generate AI quizzes."
              : edgeMsg,
          );
          return;
        }

        const message =
          data?.error ||
          "Could not generate AI quiz right now. Please try again.";
        if (message.toLowerCase().includes("daily limit")) {
          quizQuota.markLimitReached();
        } else {
          void quizQuota.refresh();
        }
        setErrorMsg(message);
        return;
      }

      toast({
        title: "Private AI quiz ready",
        description: `Created "${data.quiz.title}" (${data.quiz.question_count} questions).`,
      });
      setTopic("");
      setSelectedFile(null);
      onOpenChange(false);
      onCreated(data.quiz);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to generate AI quiz.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!submitting) onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-[560px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            Create AI Quiz
          </DialogTitle>
          <DialogDescription>
            Generate a private practice quiz from a topic or your own PDF / DOCX notes (up to 10 MB).
          </DialogDescription>
        </DialogHeader>

        {!isSignedIn ? (
          <div className="rounded-lg border border-border bg-muted/30 p-5 text-center space-y-3">
            <Lock className="h-6 w-6 text-primary mx-auto" />
            <p className="text-sm text-muted-foreground">
              Sign in to generate private AI quizzes and save your practice attempts.
            </p>
            <Link to="/sign-in">
              <Button size="sm">Sign In</Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {/* Daily AI Quota indicator */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs">
              <span className="text-muted-foreground">Daily AI quiz allowance</span>
              <span className="font-medium tabular-nums text-foreground">
                {quizQuota.remaining}/{quizQuota.limit} left today
              </span>
            </div>

            {/* Source toggle */}
            <div className="space-y-1.5">
              <Label>Source</Label>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={mode === "topic" ? "default" : "outline"}
                  size="sm"
                  disabled={submitting}
                  onClick={() => {
                    setMode("topic");
                    setErrorMsg(null);
                  }}
                >
                  From Topic
                </Button>
                <Button
                  type="button"
                  variant={mode === "file" ? "default" : "outline"}
                  size="sm"
                  disabled={submitting}
                  onClick={() => {
                    setMode("file");
                    setErrorMsg(null);
                  }}
                >
                  From PDF / DOCX
                </Button>
              </div>
            </div>

            {mode === "topic" ? (
              <div className="space-y-1.5">
                <Label htmlFor="ai-quiz-topic">Topic *</Label>
                <Input
                  id="ai-quiz-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="e.g., Operating Systems Deadlocks, Organic Chemistry Alkenes"
                  maxLength={160}
                  disabled={submitting}
                  required
                />
                <p className="text-xs text-muted-foreground">
                  Enter a specific concept, chapter, or skill (2–160 characters).
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="ai-quiz-file">Upload PDF or DOCX (max 10 MB) *</Label>
                <input
                  ref={fileInputRef}
                  id="ai-quiz-file"
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    handleFileChange(file);
                  }}
                />
                {selectedFile ? (
                  <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/20 px-3 py-2.5 text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="h-4 w-4 text-primary shrink-0" />
                      <span className="truncate font-medium">{selectedFile.name}</span>
                      <span className="text-xs text-muted-foreground shrink-0 tabular-nums">
                        ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
                      </span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={submitting}
                      onClick={() => {
                        setSelectedFile(null);
                        if (fileInputRef.current) fileInputRef.current.value = "";
                      }}
                      aria-label="Remove selected file"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={submitting}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full h-20 border-dashed flex-col gap-1.5 text-muted-foreground hover:text-foreground"
                  >
                    <Upload className="h-5 w-5" />
                    <span className="text-xs">Choose a PDF or DOCX file (up to 10 MB)</span>
                  </Button>
                )}
                <p className="text-xs text-muted-foreground">
                  Questions are generated strictly from the uploaded file and show the source line in each explanation.
                </p>
              </div>
            )}

            {/* Domain & Level */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="ai-quiz-domain">Domain</Label>
                <Select value={domain} onValueChange={setDomain} disabled={submitting}>
                  <SelectTrigger id="ai-quiz-domain">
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
                <Label htmlFor="ai-quiz-level">Level</Label>
                <Select value={difficulty} onValueChange={setDifficulty} disabled={submitting}>
                  <SelectTrigger id="ai-quiz-level">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {QUIZ_DIFFICULTIES.map((lvl) => (
                      <SelectItem key={lvl} value={lvl}>
                        {lvl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Question Count (5-30) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ai-quiz-count">Number of Questions (5–30)</Label>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {questionCountInput || "—"} questions
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id="ai-quiz-count"
                  type="number"
                  min={MIN_AI_QUIZ_QUESTIONS}
                  max={MAX_AI_QUIZ_QUESTIONS}
                  value={questionCountInput}
                  onChange={(e) => setQuestionCountInput(e.target.value)}
                  disabled={submitting}
                  className="w-24 tabular-nums"
                  required
                />
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_COUNTS.map((n) => (
                    <Button
                      key={n}
                      type="button"
                      size="sm"
                      variant={Number(questionCountInput) === n ? "secondary" : "outline"}
                      disabled={submitting}
                      onClick={() => setQuestionCountInput(String(n))}
                      className="h-8 px-2.5 text-xs tabular-nums"
                    >
                      {n}
                    </Button>
                  ))}
                </div>
              </div>
            </div>

            {/* Mandatory Privacy & No-Reward Notice */}
            <div className="rounded-md border border-border bg-muted/30 p-3 flex items-start gap-2.5 text-xs text-muted-foreground">
              <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-medium text-foreground">{AI_QUIZ_DISCLAIMER}</p>
                <p>
                  AI quizzes stay private to your account and do not award coins or count toward badges.
                </p>
              </div>
            </div>

            {(errorMsg || quizQuota.isLimitReached) && (
              <div
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                {errorMsg || quizQuota.limitMessage}
              </div>
            )}

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || quizQuota.isLimitReached} className="gap-1.5">
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting ? "Generating Quiz…" : "Generate Private Quiz"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
