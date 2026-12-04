import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileSearch,
  Loader2,
  Lock,
  MessageSquareQuote,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { useToast } from "@/components/ui/use-toast";
import { useAiQuota } from "@/hooks/useAiQuota";
import type { AiQuotaStatus } from "../../../supabase/functions/_shared/aiLimits.ts";
import {
  RESUME_RUBRIC_SPEC,
  RESUME_RUBRIC_VERSION,
  type ResumeAiComments,
  type ResumeReportResult,
  type ResumeRubricItemResult,
  type WritingOriginalityHint,
} from "../../../supabase/functions/_shared/resumeRubric.ts";

function mapDbRowToReport(row: Record<string, unknown>): ResumeReportResult {
  const ai = row.ai_comments as Record<string, unknown> | null;
  const aiComments: ResumeAiComments | null =
    ai && typeof ai === "object"
      ? {
          overview: String(ai.overview ?? ""),
          priorities: Array.isArray(ai.priorities) ? ai.priorities.map(String) : [],
          roleFitNotes: String(ai.roleFitNotes ?? ai.role_fit_notes ?? ""),
          generatedAt: String(ai.generatedAt ?? ai.generated_at ?? row.updated_at ?? ""),
        }
      : null;

  return {
    id: String(row.id ?? ""),
    resumeUrl: (row.resume_url as string | null) ?? null,
    fileName: (row.file_name as string | null) ?? null,
    fileSha256: String(row.file_sha256 ?? ""),
    jobDescription: String(row.job_description ?? ""),
    totalScore: Number(row.total_score ?? 0),
    rubricVersion: String(row.rubric_version ?? RESUME_RUBRIC_VERSION),
    wordCount: Number(row.word_count ?? 0),
    rubricBreakdown: (Array.isArray(row.rubric_breakdown)
      ? row.rubric_breakdown
      : []) as ResumeRubricItemResult[],
    originalityHints: (Array.isArray(row.originality_hints)
      ? row.originality_hints
      : []) as WritingOriginalityHint[],
    aiComments,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function friendlyReportError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  if (raw.toLowerCase().includes("failed to fetch")) {
    return "Could not reach the Resume Report service. Check your connection or ensure the resume-report Edge Function is deployed.";
  }
  return raw || fallback;
}

interface ResumeReportPanelProps {
  userId: string;
  resumeUrl: string | null;
  uploadSignal?: number;
}

export function ResumeReportPanel({
  userId,
  resumeUrl,
  uploadSignal = 0,
}: ResumeReportPanelProps) {
  const { invokeFunction } = useClerkSupabase();
  const { toast } = useToast();
  const aiQuota = useAiQuota("resume_report_ai");

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [report, setReport] = useState<ResumeReportResult | null>(null);
  const [jobDescription, setJobDescription] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [aiErrorMessage, setAiErrorMessage] = useState<string | null>(null);

  const loadLatest = useCallback(async () => {
    if (!userId) {
      setLoadingInitial(false);
      return;
    }
    setLoadingInitial(true);
    setErrorMessage(null);
    try {
      const { data: row, error: tableError } = await supabase
        .from("resume_reports")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();

      if (!tableError) {
        if (row) {
          const mapped = mapDbRowToReport(row as unknown as Record<string, unknown>);
          setReport(mapped);
          setJobDescription(mapped.jobDescription || "");
        } else {
          setReport(null);
        }
        return;
      }

      const { data, error } = await invokeFunction<{
        success: boolean;
        report?: ResumeReportResult | null;
        error?: string;
      }>("resume-report", {
        body: { action: "get_latest" },
      });

      if (!error && data?.success) {
        if (data.report) {
          setReport(data.report);
          setJobDescription(data.report.jobDescription || "");
        } else {
          setReport(null);
        }
      } else {
        setReport(null);
      }
    } catch {
      setReport(null);
    } finally {
      setLoadingInitial(false);
    }
  }, [userId, invokeFunction]);

  useEffect(() => {
    void loadLatest();
  }, [loadLatest]);

  const runAnalysis = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!resumeUrl) {
        if (!opts?.silent) {
          toast({
            title: "Upload a resume first",
            description: "Upload a PDF or DOCX resume on the left to generate your Resume Report.",
            variant: "destructive",
          });
        }
        return;
      }

      setAnalyzing(true);
      setErrorMessage(null);
      try {
        const { data, error } = await invokeFunction<{
          success: boolean;
          report?: ResumeReportResult;
          error?: string;
        }>("resume-report", {
          body: {
            action: "analyze",
            resumePath: resumeUrl,
            jobDescription,
          },
        });

        if (error || !data?.success || !data.report) {
          throw new Error(error?.message || data?.error || "Could not score resume");
        }

        setReport(data.report);
        if (!opts?.silent) {
          toast({
            title: `Resume Report updated (${data.report.totalScore}/100)`,
            description: "Deterministic rubric score and originality hints refreshed.",
          });
        }
      } catch (err) {
        const msg = friendlyReportError(err, "Failed to analyze resume.");
        setErrorMessage(msg);
        if (!opts?.silent) {
          toast({
            title: "Resume Report failed",
            description: msg,
            variant: "destructive",
          });
        }
      } finally {
        setAnalyzing(false);
      }
    },
    [resumeUrl, jobDescription, invokeFunction, toast],
  );

  useEffect(() => {
    if (!resumeUrl) {
      setReport(null);
      setErrorMessage(null);
      return;
    }
    if (uploadSignal > 0 && resumeUrl) {
      void runAnalysis({ silent: true });
    }
    // Only auto-refresh when a new resume finishes uploading or is removed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadSignal, resumeUrl]);

  const requestAiComments = async () => {
    if (!report) {
      toast({
        title: "Run Resume Report first",
        description: "Compute your fixed 100-point rubric report before requesting extra AI comments.",
        variant: "destructive",
      });
      return;
    }
    if (aiQuota.isLimitReached) {
      setAiErrorMessage(aiQuota.limitMessage);
      return;
    }

    setGeneratingAi(true);
    setAiErrorMessage(null);
    try {
      const { data, error } = await invokeFunction<{
        success: boolean;
        report?: ResumeReportResult;
        quota?: Partial<AiQuotaStatus>;
        error?: string;
      }>("resume-report", {
        body: { action: "ai_comments" },
      });

      if (data?.quota) {
        aiQuota.applyServerQuota(data.quota);
      }

      if (error || !data?.success || !data.report) {
        const msg = error?.message || data?.error || "Could not generate AI comments";
        if (msg.toLowerCase().includes("daily limit reached")) {
          aiQuota.markLimitReached();
          setAiErrorMessage(msg);
        } else {
          void aiQuota.refresh();
        }
        throw new Error(msg);
      }

      setReport(data.report);
      toast({
        title: "Extra AI comments ready",
        description: "Displayed separately from your fixed 100-point rubric score.",
      });
    } catch (err) {
      const msg = friendlyReportError(err, "Failed to get AI comments.");
      setAiErrorMessage(msg);
      toast({
        title: "AI comments unavailable",
        description: msg,
        variant: "destructive",
      });
    } finally {
      setGeneratingAi(false);
    }
  };

  const isStaleForCurrentFile =
    Boolean(report && resumeUrl && report.resumeUrl && report.resumeUrl !== resumeUrl);

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-border/70 bg-background/60 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold flex items-center gap-2 text-foreground">
              <ClipboardCheck className="w-4 h-4 text-primary" />
              Resume Report
              <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                <Lock className="w-3 h-3" /> Private to you
              </span>
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              Fixed {RESUME_RUBRIC_VERSION} code rubric (100 points). The exact same file and job
              description always produce the exact same score.
            </p>
          </div>

          {report && (
            <div className="text-right">
              <div className="text-2xl font-bold tabular-nums text-foreground">
                {report.totalScore}
                <span className="text-sm font-normal text-muted-foreground"> / 100</span>
              </div>
              <div className="text-[11px] text-muted-foreground">
                {report.wordCount} words extracted
              </div>
            </div>
          )}
        </div>

        <div className="rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Every company&apos;s system differs and this is <strong>not</strong> an official ATS
            score. This report is private to you.
          </span>
        </div>

        <div className="space-y-2">
          <Label htmlFor="resume-jd-input" className="text-xs font-medium text-foreground">
            Target Job Description (optional — used for deterministic Keyword Match: 14 pts)
          </Label>
          <Textarea
            id="resume-jd-input"
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="Paste the job description or key requirements you are applying for..."
            className="min-h-[96px] text-xs bg-background text-foreground"
            maxLength={8000}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground">
              {jobDescription.length}/8000 chars
            </span>
            <Button
              type="button"
              size="sm"
              onClick={() => void runAnalysis()}
              disabled={analyzing || !resumeUrl}
              className="gap-1.5"
            >
              {analyzing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              {analyzing
                ? "Scoring..."
                : report
                  ? "Refresh Resume Report"
                  : "Run Resume Report"}
            </Button>
          </div>
        </div>

        {isStaleForCurrentFile && (
          <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            You uploaded a newer resume file. Click <strong>Refresh Resume Report</strong> to score
            the current file.
          </div>
        )}

        {errorMessage && (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {errorMessage}
          </div>
        )}
      </div>

      {loadingInitial ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading saved resume report...
        </div>
      ) : !report ? (
        <div className="rounded-lg border border-dashed border-border p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-foreground">
            <FileSearch className="w-4 h-4 text-primary" />
            Fixed 100-Point Rubric Criteria
          </div>
          <p className="text-xs text-muted-foreground">
            {resumeUrl
              ? "Click Run Resume Report above to evaluate your uploaded resume against all 9 fixed checks."
              : "Upload a PDF or DOCX resume to unlock your private 100-point rubric report."}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {RESUME_RUBRIC_SPEC.map((spec) => (
              <div
                key={spec.key}
                className="rounded-md border border-border/60 bg-background/50 p-2.5 text-xs"
              >
                <div className="flex items-center justify-between font-medium text-foreground">
                  <span>{spec.label}</span>
                  <span className="tabular-nums text-muted-foreground">{spec.maxPoints} pts</span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">{spec.ruleSummary}</p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Rubric Breakdown */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-foreground">
                Fixed 100-Point Rubric Breakdown
              </h4>
              <span className="text-xs text-muted-foreground tabular-nums">
                {report.totalScore} / 100 points
              </span>
            </div>

            <Progress value={report.totalScore} className="h-2" />

            <div className="space-y-2.5">
              {report.rubricBreakdown.map((item) => {
                const lost = item.maxPoints - item.earnedPoints;
                return (
                  <div
                    key={item.key}
                    className="rounded-lg border border-border/70 bg-background/60 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {lost === 0 ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                        )}
                        <span className="text-sm font-medium text-foreground truncate">
                          {item.label}
                        </span>
                      </div>
                      <span
                        className={cn(
                          "text-xs font-semibold tabular-nums shrink-0",
                          lost === 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-amber-700 dark:text-amber-300",
                        )}
                      >
                        {item.earnedPoints} / {item.maxPoints} pts
                      </span>
                    </div>

                    <p className="text-xs text-muted-foreground">{item.finding}</p>

                    {lost > 0 && (
                      <div className="rounded-md border border-border/60 bg-muted/35 p-2.5 space-y-1.5 text-xs">
                        {item.whyLost && (
                          <p className="text-foreground">
                            <span className="font-semibold">Why points were lost: </span>
                            {item.whyLost}
                          </p>
                        )}
                        {item.howToFix && (
                          <p className="text-muted-foreground">
                            <span className="font-semibold text-foreground">How to fix: </span>
                            {item.howToFix}
                          </p>
                        )}
                        {item.exampleLine && (
                          <div className="rounded border border-border/60 bg-background px-2.5 py-1.5 font-mono text-[11px] text-foreground break-words">
                            <span className="font-sans font-semibold text-muted-foreground mr-1">
                              Example rewrite:
                            </span>
                            {item.exampleLine}
                          </div>
                        )}
                      </div>
                    )}

                    {item.key === "keyword_match" &&
                      (item.matchedDetails.length > 0 || item.missingDetails.length > 0) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                          {item.matchedDetails.length > 0 && (
                            <div className="space-y-1">
                              <span className="font-medium text-emerald-600 dark:text-emerald-400">
                                Matched JD terms
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {item.matchedDetails.map((kw) => (
                                  <span
                                    key={kw}
                                    className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-foreground"
                                  >
                                    {kw}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                          {item.missingDetails.length > 0 && (
                            <div className="space-y-1">
                              <span className="font-medium text-amber-700 dark:text-amber-300">
                                Missing JD terms (add only if true)
                              </span>
                              <div className="flex flex-wrap gap-1">
                                {item.missingDetails.map((kw) => (
                                  <span
                                    key={kw}
                                    className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-foreground"
                                  >
                                    {kw}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Writing Originality Hints */}
          <Card className="p-4 bg-background/60 border-border/70 space-y-3">
            <div>
              <h4 className="text-sm font-semibold text-foreground">
                Writing Originality Hints
              </h4>
              <p className="text-xs text-muted-foreground mt-1">
                Checks for overused clichés, repeated line starters, and generic filler phrasing.
                We intentionally do not show an AI-detection or plagiarism percentage because
                automated percentages cannot be measured reliably.
              </p>
            </div>

            {report.originalityHints.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                No common resume clichés, generic filler phrases, or repeated line starters were
                flagged.
              </div>
            ) : (
              <ul className="space-y-2">
                {report.originalityHints.map((hint) => (
                  <li
                    key={hint.id}
                    className="rounded-md border border-border/60 bg-muted/25 p-2.5 text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{hint.phrase}</span>
                      <span className="text-[11px] text-muted-foreground capitalize">
                        {hint.category.replace("_", " ")} · {hint.occurrences}x
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground italic">
                      Found in: &ldquo;{hint.snippet}&rdquo;
                    </p>
                    <p className="text-foreground">{hint.suggestion}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Separate Extra AI Comments */}
          <Card className="p-4 bg-background/60 border-border/70 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold flex items-center gap-2 text-foreground">
                  <MessageSquareQuote className="w-4 h-4 text-primary" />
                  Extra AI Comments
                </h4>
                <p className="text-xs text-muted-foreground mt-1">
                  Qualitative editorial feedback shown separately from your code score. AI comments
                  never change the 100-point rubric.
                </p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void requestAiComments()}
                  disabled={generatingAi || aiQuota.isLimitReached}
                  className="gap-1.5"
                >
                  {generatingAi ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  {report.aiComments ? "Refresh AI Comments" : "Get Extra AI Comments"}
                </Button>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {aiQuota.remaining}/{aiQuota.limit} AI comments left today
                </span>
              </div>
            </div>

            {(aiQuota.isLimitReached || aiErrorMessage) && (
              <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                {aiErrorMessage || aiQuota.limitMessage}
              </div>
            )}

            {report.aiComments ? (
              <div className="space-y-3 text-xs pt-1 border-t border-border/60">
                <div>
                  <div className="font-semibold text-foreground mb-1">Overview</div>
                  <p className="text-muted-foreground leading-relaxed">
                    {report.aiComments.overview}
                  </p>
                </div>
                {report.aiComments.priorities.length > 0 && (
                  <div>
                    <div className="font-semibold text-foreground mb-1">
                      Suggested Improvements
                    </div>
                    <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                      {report.aiComments.priorities.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {report.aiComments.roleFitNotes && (
                  <div>
                    <div className="font-semibold text-foreground mb-1">Role Alignment Notes</div>
                    <p className="text-muted-foreground leading-relaxed">
                      {report.aiComments.roleFitNotes}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                No extra AI comments generated yet. Click <strong>Get Extra AI Comments</strong> if
                you want written editorial feedback alongside your rubric score.
              </p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
