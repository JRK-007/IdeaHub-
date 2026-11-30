import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useUser } from "@clerk/react";
import { supabase } from "@/integrations/supabase/client";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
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
import { toast } from "sonner";
import {
  Ban,
  Briefcase,
  Building2,
  Check,
  Eye,
  EyeOff,
  Flag,
  Globe,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";

type RequestRow = {
  id: string;
  requested_by: string;
  status: string;
  payload: Record<string, unknown>;
  created_at: string;
};

type UserSummary = {
  user_id: string;
  display_name: string | null;
  email: string | null;
  avatar_url: string | null;
};

type ReportRow = {
  id: string;
  reporter_user_id: string;
  target_type: "post" | "comment" | "user" | "community" | "study_material";
  target_id: string;
  target_user_id: string | null;
  community_id: string | null;
  reason: string;
  details: string | null;
  status: "open" | "dismissed" | "action_taken";
  resolution_action: string | null;
  resolution_note: string | null;
  resolved_at: string | null;
  created_at: string;
  reporter: UserSummary | null;
  target_user: UserSummary | null;
  target_user_suspended: boolean;
  target_preview: Record<string, unknown> | null;
  community_name: string | null;
};

type SuspensionRow = {
  user_id: string;
  reason: string;
  suspended_by: string;
  suspended_until: string | null;
  active: boolean;
  created_at: string;
  user: UserSummary | null;
};

type ModerationListResponse = {
  success: boolean;
  reports: ReportRow[];
  suspensions: SuspensionRow[];
  institutionRequests: RequestRow[];
  companyRequests: RequestRow[];
  error?: string;
};

export default function ModerationPage() {
  const { user, isLoaded } = useUser();
  const { invokeFunction } = useClerkSupabase();

  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [suspensions, setSuspensions] = useState<SuspensionRow[]>([]);
  const [instRows, setInstRows] = useState<RequestRow[]>([]);
  const [compRows, setCompRows] = useState<RequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"open" | "resolved" | "all">("open");

  // Suspend modal state
  const [suspendReport, setSuspendReport] = useState<ReportRow | null>(null);
  const [suspendDays, setSuspendDays] = useState<string>("7");
  const [suspendNote, setSuspendNote] = useState("");
  const [hideReportedTarget, setHideReportedTarget] = useState(true);

  useEffect(() => {
    if (!user?.id) {
      if (isLoaded) setIsAdmin(false);
      return;
    }
    supabase
      .rpc("has_role", { _user_id: user.id, _role: "admin" })
      .then(({ data }) => setIsAdmin(Boolean(data)));
  }, [user?.id, isLoaded]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await invokeFunction<ModerationListResponse>("admin-moderation", {
        body: { action: "list" },
      });
      if (error || !data?.success) {
        throw new Error(error?.message || data?.error || "Failed to load moderation queue");
      }
      setReports(data.reports ?? []);
      setSuspensions(data.suspensions ?? []);
      setInstRows(data.institutionRequests ?? []);
      setCompRows(data.companyRequests ?? []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load moderation queue");
    } finally {
      setLoading(false);
    }
  }, [invokeFunction]);

  useEffect(() => {
    if (isAdmin) {
      void load();
    }
  }, [isAdmin, load]);

  const resolveReport = async (
    reportId: string,
    decision: "dismiss" | "hide" | "delete" | "suspend",
    opts?: { note?: string; suspendDays?: number | null; hideTarget?: boolean },
  ) => {
    setBusyId(reportId);
    try {
      const { data, error } = await invokeFunction<{ success: boolean; error?: string }>(
        "admin-moderation",
        {
          body: {
            action: "resolve_report",
            reportId,
            decision,
            note: opts?.note,
            suspendDays: opts?.suspendDays ?? null,
            hideTarget: Boolean(opts?.hideTarget),
          },
        },
      );
      if (error || !data?.success) {
        throw new Error(error?.message || data?.error || "Action failed");
      }
      toast.success(
        decision === "dismiss"
          ? "Report dismissed"
          : decision === "hide"
            ? "Target hidden from public view"
            : decision === "delete"
              ? "Target permanently deleted"
              : "User account suspended",
      );
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  const unhideTarget = async (
    targetType: "post" | "comment" | "community" | "study_material",
    targetId: string,
  ) => {
    setBusyId(targetId);
    try {
      const { data, error } = await invokeFunction<{ success: boolean; error?: string }>(
        "admin-moderation",
        {
          body: { action: "unhide_target", targetType, targetId },
        },
      );
      if (error || !data?.success) {
        throw new Error(error?.message || data?.error || "Could not unhide item");
      }
      toast.success("Content restored");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  const unsuspendUser = async (targetUserId: string) => {
    setBusyId(targetUserId);
    try {
      const { data, error } = await invokeFunction<{ success: boolean; error?: string }>(
        "admin-moderation",
        {
          body: { action: "unsuspend_user", targetUserId },
        },
      );
      if (error || !data?.success) {
        throw new Error(error?.message || data?.error || "Could not unsuspend user");
      }
      toast.success("Suspension lifted");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  const decideCatalog = async (
    table: "institution_requests" | "company_requests",
    row: RequestRow,
    approve: boolean,
  ) => {
    setBusyId(row.id);
    try {
      const { data, error } = await invokeFunction<{ success: boolean; error?: string }>(
        "admin-moderation",
        {
          body: { action: "decide_catalog_request", table, requestId: row.id, approve },
        },
      );
      if (error || !data?.success) {
        throw new Error(error?.message || data?.error || "Action failed");
      }
      toast.success(approve ? "Approved and added to catalog" : "Rejected");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  if (!isLoaded || isAdmin === null) {
    return <div className="p-8 text-muted-foreground">Loading…</div>;
  }
  if (!isAdmin) return <Navigate to="/" replace />;

  const openReportsCount = reports.filter((r) => r.status === "open").length;
  const activeSuspensions = suspensions.filter(
    (s) =>
      s.active && (!s.suspended_until || new Date(s.suspended_until).getTime() > Date.now()),
  );

  const filteredReports = reports.filter((r) => {
    if (statusFilter === "open") return r.status === "open";
    if (statusFilter === "resolved") return r.status !== "open";
    return true;
  });

  return (
    <div className="min-h-screen bg-background text-foreground p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
              <ShieldAlert className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Admin Moderation Queue</h1>
              <p className="text-sm text-muted-foreground">
                Dismiss reports, hide or delete content, suspend accounts, and review catalog
                submissions.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to="/admin/external-resources">
                <Globe className="mr-1.5 h-4 w-4" />
                External Links
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
              <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>
        </div>

        <Tabs defaultValue="reports">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="reports" className="gap-1.5">
              <Flag className="h-4 w-4" />
              Reports ({openReportsCount} open)
            </TabsTrigger>
            <TabsTrigger value="suspensions" className="gap-1.5">
              <Ban className="h-4 w-4" />
              Suspensions ({activeSuspensions.length})
            </TabsTrigger>
            <TabsTrigger value="inst" className="gap-1.5">
              <Building2 className="h-4 w-4" />
              Institutions ({instRows.length})
            </TabsTrigger>
            <TabsTrigger value="comp" className="gap-1.5">
              <Briefcase className="h-4 w-4" />
              Companies ({compRows.length})
            </TabsTrigger>
          </TabsList>

          {/* Content Reports Tab */}
          <TabsContent value="reports" className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={statusFilter === "open" ? "default" : "outline"}
                onClick={() => setStatusFilter("open")}
              >
                Open ({openReportsCount})
              </Button>
              <Button
                size="sm"
                variant={statusFilter === "resolved" ? "default" : "outline"}
                onClick={() => setStatusFilter("resolved")}
              >
                Resolved ({reports.length - openReportsCount})
              </Button>
              <Button
                size="sm"
                variant={statusFilter === "all" ? "default" : "outline"}
                onClick={() => setStatusFilter("all")}
              >
                All ({reports.length})
              </Button>
            </div>

            {loading ? (
              <div className="flex items-center gap-2 py-8 text-muted-foreground text-sm">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading reports...
              </div>
            ) : filteredReports.length === 0 ? (
              <Card className="p-8 text-center text-sm text-muted-foreground">
                No {statusFilter === "all" ? "" : statusFilter} reports in the queue.
              </Card>
            ) : (
              <div className="space-y-3">
                {filteredReports.map((report) => {
                  const isBusy = busyId === report.id || busyId === report.target_id;
                  const previewHidden = Boolean(report.target_preview?.is_hidden);
                  const previewMissing =
                    report.target_type !== "user" && report.target_preview === null;

                  return (
                    <Card key={report.id} className="border-border bg-card">
                      <CardHeader className="pb-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant="outline" className="uppercase text-[11px]">
                              {report.target_type}
                            </Badge>
                            <CardTitle className="text-base">{report.reason}</CardTitle>
                            {report.status === "open" ? (
                              <Badge variant="destructive">Open</Badge>
                            ) : report.status === "dismissed" ? (
                              <Badge variant="secondary">Dismissed</Badge>
                            ) : (
                              <Badge>Action: {report.resolution_action}</Badge>
                            )}
                            {previewHidden && (
                              <Badge variant="outline" className="text-amber-500 border-amber-500/40">
                                Hidden
                              </Badge>
                            )}
                            {report.target_user_suspended && (
                              <Badge variant="outline" className="text-destructive border-destructive/40">
                                User Suspended
                              </Badge>
                            )}
                          </div>
                          <span className="text-xs text-muted-foreground">
                            {new Date(report.created_at).toLocaleString()}
                          </span>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-3 text-sm">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-muted-foreground">
                          <div>
                            <span className="font-medium text-foreground">Reporter:</span>{" "}
                            {report.reporter?.display_name || report.reporter_user_id}
                            {report.reporter?.email ? ` (${report.reporter.email})` : ""}
                          </div>
                          <div>
                            <span className="font-medium text-foreground">Target Owner:</span>{" "}
                            {report.target_user?.display_name ||
                              report.target_user_id ||
                              "Unknown"}
                            {report.target_user?.email ? ` (${report.target_user.email})` : ""}
                          </div>
                          {report.community_name && (
                            <div>
                              <span className="font-medium text-foreground">Community:</span>{" "}
                              {report.community_name}
                            </div>
                          )}
                          <div>
                            <span className="font-medium text-foreground">Target ID:</span>{" "}
                            <code className="font-mono">{report.target_id}</code>
                          </div>
                        </div>

                        {report.details && (
                          <div className="rounded-md bg-muted/40 p-3 text-xs">
                            <span className="font-semibold text-foreground block mb-1">
                              Reporter details:
                            </span>
                            <p className="whitespace-pre-wrap text-muted-foreground">
                              {report.details}
                            </p>
                          </div>
                        )}

                        <div className="rounded-md border border-border bg-muted/20 p-3 text-xs">
                          <span className="font-semibold text-foreground block mb-1">
                            Target preview:
                          </span>
                          {previewMissing ? (
                            <p className="italic text-muted-foreground">
                              Target item has already been deleted.
                            </p>
                          ) : report.target_type === "post" ? (
                            <p className="whitespace-pre-wrap text-muted-foreground">
                              {String(report.target_preview?.content || report.target_preview?.title || "(Media-only post)")}
                            </p>
                          ) : report.target_type === "comment" ? (
                            <p className="whitespace-pre-wrap text-muted-foreground">
                              {String(report.target_preview?.content || "")}
                            </p>
                          ) : report.target_type === "community" ? (
                            <div className="text-muted-foreground space-y-0.5">
                              <p className="font-medium text-foreground">
                                {String(report.target_preview?.name || "")}
                              </p>
                              <p>{String(report.target_preview?.description || "")}</p>
                            </div>
                          ) : report.target_type === "study_material" ? (
                            <div className="text-muted-foreground space-y-0.5">
                              <p className="font-medium text-foreground">
                                {String(report.target_preview?.title || "")}
                              </p>
                              <p>
                                {String(report.target_preview?.category || "")} ·{" "}
                                {String(report.target_preview?.material_type || "")} ·{" "}
                                {String(report.target_preview?.file_name || "")}
                              </p>
                            </div>
                          ) : (
                            <p className="text-muted-foreground">
                              Member: {report.target_user?.display_name || report.target_id}
                            </p>
                          )}
                        </div>

                        {report.resolution_note && report.status !== "open" && (
                          <p className="text-xs text-muted-foreground">
                            <span className="font-medium text-foreground">Resolution note:</span>{" "}
                            {report.resolution_note}
                          </p>
                        )}

                        <div className="flex flex-wrap justify-end gap-2 pt-1">
                          {previewHidden &&
                            (report.target_type === "post" ||
                              report.target_type === "comment" ||
                              report.target_type === "community" ||
                              report.target_type === "study_material") && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() =>
                                  void unhideTarget(
                                    report.target_type as
                                      | "post"
                                      | "comment"
                                      | "community"
                                      | "study_material",
                                    report.target_id,
                                  )
                                }
                              >
                                <Eye className="mr-1.5 h-3.5 w-3.5" />
                                Unhide
                              </Button>
                            )}

                          {report.status === "open" && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() => void resolveReport(report.id, "dismiss")}
                              >
                                <X className="mr-1.5 h-3.5 w-3.5" />
                                Dismiss
                              </Button>

                              {!previewMissing && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={isBusy}
                                  onClick={() => void resolveReport(report.id, "hide")}
                                >
                                  <EyeOff className="mr-1.5 h-3.5 w-3.5" />
                                  Hide
                                </Button>
                              )}

                              {!previewMissing && report.target_type !== "user" && (
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  disabled={isBusy}
                                  onClick={() => void resolveReport(report.id, "delete")}
                                >
                                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                                  Delete
                                </Button>
                              )}

                              {(report.target_user_id || report.target_type === "user") && (
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setSuspendReport(report);
                                    setSuspendDays("7");
                                    setSuspendNote(report.reason);
                                    setHideReportedTarget(report.target_type !== "user");
                                  }}
                                >
                                  <Ban className="mr-1.5 h-3.5 w-3.5" />
                                  Suspend User
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* Suspensions Tab */}
          <TabsContent value="suspensions" className="mt-4 space-y-3">
            {loading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : suspensions.length === 0 ? (
              <Card className="p-8 text-center text-sm text-muted-foreground">
                No user suspensions recorded.
              </Card>
            ) : (
              suspensions.map((s) => {
                const currentlyActive =
                  s.active &&
                  (!s.suspended_until || new Date(s.suspended_until).getTime() > Date.now());
                return (
                  <Card key={s.user_id} className="border-border bg-card">
                    <CardContent className="pt-5 flex flex-wrap items-center justify-between gap-4 text-sm">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">
                            {s.user?.display_name || s.user_id}
                          </span>
                          {currentlyActive ? (
                            <Badge variant="destructive">Active</Badge>
                          ) : (
                            <Badge variant="secondary">Lifted / Expired</Badge>
                          )}
                        </div>
                        {s.user?.email && (
                          <p className="text-xs text-muted-foreground">{s.user.email}</p>
                        )}
                        <p className="text-xs text-muted-foreground">Reason: {s.reason}</p>
                        <p className="text-xs text-muted-foreground">
                          Until:{" "}
                          {s.suspended_until
                            ? new Date(s.suspended_until).toLocaleString()
                            : "Indefinite"}
                        </p>
                      </div>

                      {currentlyActive && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === s.user_id}
                          onClick={() => void unsuspendUser(s.user_id)}
                        >
                          <UserCheck className="mr-1.5 h-4 w-4" />
                          Unsuspend
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                );
              })
            )}
          </TabsContent>

          {/* Institutions Tab */}
          <TabsContent value="inst" className="mt-4 space-y-3">
            {loading && <p className="text-muted-foreground text-sm">Loading…</p>}
            {!loading && instRows.length === 0 && (
              <p className="text-muted-foreground text-sm">Nothing pending.</p>
            )}
            {instRows.map((r) => (
              <RequestCard
                key={r.id}
                r={r}
                busy={busyId === r.id}
                onApprove={() => void decideCatalog("institution_requests", r, true)}
                onReject={() => void decideCatalog("institution_requests", r, false)}
              />
            ))}
          </TabsContent>

          {/* Companies Tab */}
          <TabsContent value="comp" className="mt-4 space-y-3">
            {loading && <p className="text-muted-foreground text-sm">Loading…</p>}
            {!loading && compRows.length === 0 && (
              <p className="text-muted-foreground text-sm">Nothing pending.</p>
            )}
            {compRows.map((r) => (
              <RequestCard
                key={r.id}
                r={r}
                busy={busyId === r.id}
                onApprove={() => void decideCatalog("company_requests", r, true)}
                onReject={() => void decideCatalog("company_requests", r, false)}
              />
            ))}
          </TabsContent>
        </Tabs>
      </div>

      {/* Suspend User Modal */}
      <Dialog
        open={Boolean(suspendReport)}
        onOpenChange={(open) => {
          if (!open) setSuspendReport(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suspend User Account</DialogTitle>
            <DialogDescription>
              Suspending{" "}
              {suspendReport?.target_user?.display_name ||
                suspendReport?.target_user_id ||
                "this user"}{" "}
              immediately blocks them from posting, commenting, uploading files, or creating
              communities via database RLS.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="suspend-duration">Duration</Label>
              <Select value={suspendDays} onValueChange={setSuspendDays}>
                <SelectTrigger id="suspend-duration">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 day</SelectItem>
                  <SelectItem value="7">7 days</SelectItem>
                  <SelectItem value="30">30 days</SelectItem>
                  <SelectItem value="indefinite">Indefinite (until unsuspended)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="suspend-reason">Moderation Note / Reason</Label>
              <Input
                id="suspend-reason"
                value={suspendNote}
                onChange={(e) => setSuspendNote(e.target.value)}
                placeholder="Reason for suspension"
                maxLength={500}
              />
            </div>

            {suspendReport && suspendReport.target_type !== "user" && (
              <div className="flex items-center gap-2">
                <Checkbox
                  id="hide-reported-target"
                  checked={hideReportedTarget}
                  onCheckedChange={(c) => setHideReportedTarget(c === true)}
                />
                <Label htmlFor="hide-reported-target" className="text-sm font-normal cursor-pointer">
                  Also hide the reported {suspendReport.target_type}
                </Label>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setSuspendReport(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!suspendReport || busyId === suspendReport.id}
              onClick={async () => {
                if (!suspendReport) return;
                const parsedDays =
                  suspendDays === "indefinite" ? null : Number.parseInt(suspendDays, 10);
                await resolveReport(suspendReport.id, "suspend", {
                  note: suspendNote,
                  suspendDays: parsedDays,
                  hideTarget: hideReportedTarget,
                });
                setSuspendReport(null);
              }}
            >
              Confirm Suspension
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RequestCard({
  r,
  busy,
  onApprove,
  onReject,
}: {
  r: RequestRow;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
}) {
  const p = r.payload || {};
  return (
    <Card className="border-border bg-card">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{String(p.name ?? "Untitled")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <pre className="whitespace-pre-wrap rounded bg-muted/40 p-3 text-xs">
          {JSON.stringify(p, null, 2)}
        </pre>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={onReject} disabled={busy}>
            <X className="mr-1 h-4 w-4" />
            Reject
          </Button>
          <Button size="sm" onClick={onApprove} disabled={busy}>
            <Check className="mr-1 h-4 w-4" />
            Approve
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
