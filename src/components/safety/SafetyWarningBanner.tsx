import { AlertTriangle, Loader2 } from "lucide-react";

interface SafetyWarningBannerProps {
  blocked: boolean;
  checking?: boolean;
  reason: string | null;
  compact?: boolean;
  className?: string;
}

export function SafetyWarningBanner({
  blocked,
  checking = false,
  reason,
  compact = false,
  className = "",
}: SafetyWarningBannerProps) {
  if (!blocked && !checking) return null;

  if (checking && !blocked) {
    return (
      <div
        role="status"
        className={`flex items-center gap-2 rounded-lg border border-border/70 bg-muted/60 px-3 py-1.5 text-xs text-muted-foreground ${className}`}
      >
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        <span>Scanning content safety…</span>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className={`flex items-start gap-2 rounded-lg border border-destructive/50 bg-destructive/10 text-destructive px-3 ${
        compact ? "py-1.5 text-xs" : "py-2 text-xs sm:text-sm"
      } ${className}`}
    >
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
      <div className="min-w-0 leading-snug">
        <p className="font-semibold">
          Sending disabled: unwanted or disrespectful content detected
        </p>
        {reason && <p className="text-[11px] sm:text-xs opacity-90 mt-0.5">{reason}</p>}
      </div>
    </div>
  );
}
