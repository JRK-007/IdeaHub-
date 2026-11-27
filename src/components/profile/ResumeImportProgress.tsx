import { CheckCircle2, Loader2, Circle } from "lucide-react";
import { cn } from "@/lib/utils";

export type ImportStep = {
  key: string;
  label: string;
  status: "pending" | "running" | "done" | "error";
  detail?: string;
};

export function ResumeImportProgress({ steps }: { steps: ImportStep[] }) {
  return (
    <div className="rounded-lg border border-border/60 bg-card/50 p-4 space-y-3">
      <div className="text-sm font-semibold">Applying resume…</div>
      <ul className="space-y-2">
        {steps.map((s) => (
          <li key={s.key} className="flex items-start gap-2 text-sm">
            {s.status === "done" ? (
              <CheckCircle2 className="h-4 w-4 mt-0.5 text-emerald-500" />
            ) : s.status === "running" ? (
              <Loader2 className="h-4 w-4 mt-0.5 animate-spin text-primary" />
            ) : s.status === "error" ? (
              <Circle className="h-4 w-4 mt-0.5 text-destructive" />
            ) : (
              <Circle className="h-4 w-4 mt-0.5 text-muted-foreground/50" />
            )}
            <div className="flex-1">
              <div
                className={cn(
                  s.status === "done" && "text-foreground",
                  s.status === "running" && "text-foreground font-medium",
                  s.status === "pending" && "text-muted-foreground",
                  s.status === "error" && "text-destructive",
                )}
              >
                {s.label}
              </div>
              {s.detail && (
                <div className="text-xs text-muted-foreground">{s.detail}</div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
