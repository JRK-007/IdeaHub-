import { CheckCircle2, AlertTriangle, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

export type VerificationKind =
  | "email"
  | "phone"
  | "student"
  | "faculty"
  | "professional"
  | "resume"
  | "linkedin"
  | "organization";

const LABELS: Record<VerificationKind, string> = {
  email: "Email",
  phone: "Phone",
  student: "Student",
  faculty: "Faculty",
  professional: "Professional",
  resume: "Resume",
  linkedin: "LinkedIn",
  organization: "Organization",
};

export function VerificationBadge({
  kind,
  status,
  className,
}: {
  kind: VerificationKind;
  status: "verified" | "pending" | "unverified" | "rejected";
  className?: string;
}) {
  const verified = status === "verified";
  const pending = status === "pending";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border",
        verified && "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
        pending && "border-amber-500/30 bg-amber-500/10 text-amber-400",
        !verified && !pending && "border-white/10 bg-white/5 text-muted-foreground",
        className,
      )}
    >
      {verified ? (
        <ShieldCheck className="h-3 w-3" />
      ) : pending ? (
        <AlertTriangle className="h-3 w-3" />
      ) : (
        <CheckCircle2 className="h-3 w-3 opacity-40" />
      )}
      {verified ? "Verified" : pending ? "Pending" : "Not verified"} {LABELS[kind]}
    </span>
  );
}
