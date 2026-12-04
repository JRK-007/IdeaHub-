import { Link } from "react-router-dom";
import { GraduationCap, Briefcase, User, Search, Users, FlaskConical, Rocket, Building2, Sparkles, BookOpen } from "lucide-react";
import type { UserType } from "@/hooks/useOnboardingProfile";

export type RoleOption = {
  key: UserType;
  label: string;
  hint: string;
  icon: React.ElementType;
};

export const ROLE_OPTIONS: RoleOption[] = [
  { key: "school_student", label: "School Student", hint: "Class 5 – 12 (School theme)", icon: BookOpen },
  { key: "college_student", label: "College Student", hint: "UG, PG or diploma (College theme)", icon: GraduationCap },
  { key: "professional", label: "Professional", hint: "Working in industry", icon: Briefcase },
  { key: "faculty", label: "Faculty", hint: "Teacher or professor", icon: User },
  { key: "recruiter", label: "Recruiter", hint: "Hiring talent", icon: Search },
  { key: "research_scholar", label: "Researcher", hint: "PhD, postdoc, R&D", icon: FlaskConical },
  { key: "industry_mentor", label: "Mentor", hint: "Guide students & juniors", icon: Users },
  { key: "startup_founder", label: "Founder", hint: "Building a startup", icon: Rocket },
  { key: "institution", label: "Institution", hint: "School / college / university", icon: Building2 },
  { key: "organization", label: "Organization", hint: "Company or non-profit", icon: Building2 },
  { key: "other", label: "Other", hint: "Prefer not to say", icon: Sparkles },
];

export const PENDING_ROLE_KEY = "ideahub:pending_user_type";

export function persistPendingRole(role: UserType) {
  try {
    localStorage.setItem(PENDING_ROLE_KEY, role);
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

export function RoleChooser({ mode }: { mode: "sign-in" | "sign-up" }) {
  const heading = mode === "sign-in" ? "Continue as…" : "Join as…";
  return (
    <div>
      <h2 className="text-lg font-semibold mb-1" style={{ color: "#FFFFFF" }}>{heading}</h2>
      <p className="text-sm mb-5" style={{ color: "#D1D5DB" }}>
        Pick the account type that describes you best. You can change this later.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {ROLE_OPTIONS.map((r) => {
          const Icon = r.icon;
          return (
            <Link
              key={r.key}
              to={`/${mode}?role=${r.key}`}
              onClick={() => persistPendingRole(r.key)}
              className="group flex items-start gap-3 rounded-xl border p-4 text-left transition-all hover:border-primary/60 hover:bg-white/5"
              style={{ borderColor: "rgba(255,255,255,0.12)", background: "#162233" }}
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <Icon className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-medium break-words leading-tight" style={{ color: "#FFFFFF" }}>{r.label}</div>
                <div className="text-xs break-words leading-snug" style={{ color: "#B0B8C5" }}>{r.hint}</div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
