import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { History, RotateCcw, RefreshCw, Loader2, FileText } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { useQueryClient } from "@tanstack/react-query";

type ResumeChanges = {
  experience?: { added?: number; updated?: number };
  education?: { added?: number; updated?: number };
  skills_added?: number;
  links_added?: number;
};

type HistoryRow = {
  id: string;
  user_id: string;
  file_name: string | null;
  resume_url: string | null;
  parsed_data: Record<string, unknown>;
  applied_data: Record<string, unknown>;
  choices: Record<string, unknown>;
  changes: ResumeChanges;
  snapshot_before: Record<string, unknown> | null;
  validation_warnings: unknown[];
  coins_awarded: number;
  status: string;
  created_at: string;
};

export function ResumeImportHistory({
  userId,
  onProfileChanged,
}: {
  userId: string;
  onProfileChanged?: () => void;
}) {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const { toast } = useToast();
  const { invokeFunction } = useClerkSupabase();
  const queryClient = useQueryClient();

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("resume_import_history" as never)
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(20);
    setLoading(false);
    if (error) {
      console.error(error);
      return;
    }
    setRows((data ?? []) as unknown as HistoryRow[]);
  };

  useEffect(() => {
    if (userId) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const reapply = async (row: HistoryRow) => {
    setActingId(row.id);
    try {
      const { data, error } = await invokeFunction<{ success: boolean; error?: string }>(
        "apply-resume",
        { body: { ...row.applied_data, history_source: row.id } },
      );
      if (error || !data?.success) throw new Error(error?.message || data?.error || "Re-apply failed");
      toast({ title: "Re-applied resume import", description: row.file_name ?? "Previous import" });
      onProfileChanged?.();
      queryClient.invalidateQueries();
      load();
    } catch (e: unknown) {
      toast({
        title: "Could not re-apply",
        description: e instanceof Error ? e.message : String(e),
        variant: "destructive",
      });
    } finally {
      setActingId(null);
    }
  };

  const rollback = async (row: HistoryRow) => {
    if (!row.snapshot_before) {
      toast({ title: "No snapshot", description: "This import has no prior state to restore.", variant: "destructive" });
      return;
    }
    if (!window.confirm("Roll back your profile to the state before this import? This overwrites current values in the affected fields.")) {
      return;
    }
    setActingId(row.id);
    try {
      const snap = row.snapshot_before ?? {};
      const patch: Record<string, unknown> = {};
      for (const k of [
        "display_name",
        "about_me",
        "background",
        "expertise",
        "social_links",
        "professional_links",
        "experience",
        "education",
      ]) {
        if (k in snap) patch[k] = snap[k];
      }
      const { error } = await supabase
        .from("profiles")
        .update(patch as never)
        .eq("user_id", userId);
      if (error) throw error;

      await supabase
        .from("resume_import_history" as never)
        .update({ status: "rolled_back" } as never)
        .eq("id", row.id);

      toast({ title: "Profile rolled back", description: "Restored to state before this import." });
      onProfileChanged?.();
      queryClient.invalidateQueries();
      load();
    } catch (e: unknown) {
      toast({
        title: "Rollback failed",
        description: e instanceof Error ? e.message : String(e),
        variant: "destructive",
      });
    } finally {
      setActingId(null);
    }
  };

  return (
    <div className="rounded-lg border border-border/60 bg-card/40 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-primary" />
          <h4 className="text-sm font-semibold">Resume import history</h4>
        </div>
        <Button variant="ghost" size="sm" onClick={load} disabled={loading}>
          {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
        </Button>
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">No resume imports yet.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => {
            const changes = r.changes ?? {};
            const summary = [
              changes?.experience?.added ? `+${changes.experience.added} exp` : null,
              changes?.education?.added ? `+${changes.education.added} edu` : null,
              changes?.skills_added ? `+${changes.skills_added} skills` : null,
              changes?.links_added ? `+${changes.links_added} links` : null,
            ].filter(Boolean).join(" · ");
            return (
              <li key={r.id} className="rounded-md border border-border/50 p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="font-medium truncate">{r.file_name ?? "resume"}</span>
                      <Badge variant="outline" className="text-[10px]">{r.status}</Badge>
                      {r.coins_awarded > 0 && (
                        <Badge variant="secondary" className="text-[10px]">+{r.coins_awarded} coins</Badge>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      {new Date(r.created_at).toLocaleString()} {summary && `· ${summary}`}
                    </div>
                    {Array.isArray(r.validation_warnings) && r.validation_warnings.length > 0 && (
                      <div className="text-[11px] text-amber-500 mt-1">
                        {r.validation_warnings.length} validation warnings at import time
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-1 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                      disabled={actingId === r.id || r.status === "rolled_back"}
                      onClick={() => reapply(r)}
                    >
                      <RefreshCw className="h-3 w-3 mr-1" /> Re-apply
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      disabled={actingId === r.id}
                      onClick={() => rollback(r)}
                    >
                      <RotateCcw className="h-3 w-3 mr-1" /> Rollback
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
