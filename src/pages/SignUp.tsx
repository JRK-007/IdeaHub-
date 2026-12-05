import { SignUp as ClerkSignUp, useUser } from "@clerk/react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, CheckCircle2, Loader2, MailCheck, ShieldAlert } from "lucide-react";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { authAppearance } from "@/lib/authAppearance";
import { RoleChooser, ROLE_OPTIONS, persistPendingRole } from "@/components/auth/RoleChooser";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { validateSignupEmail } from "@/lib/emailValidation";
import { useOnboardingProfile } from "@/hooks/useOnboardingProfile";

interface EmailPrecheckState {
  status: "idle" | "checking" | "ok" | "disposable" | "exists" | "invalid";
  message?: string;
}

const SignUp = () => {
  const { isLoaded, isSignedIn } = useUser();
  const { profile } = useOnboardingProfile();
  const [params] = useSearchParams();
  const role = params.get("role");
  const roleMeta = ROLE_OPTIONS.find((r) => r.key === role);

  const [emailInput, setEmailInput] = useState("");
  const [precheck, setPrecheck] = useState<EmailPrecheckState>({ status: "idle" });

  useEffect(() => {
    if (roleMeta) persistPendingRole(roleMeta.key);
  }, [roleMeta]);

  if (isLoaded && isSignedIn) {
    if (profile.isLoading) {
      return (
        <div className="auth-page flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      );
    }
    const onboardingDone = Boolean(
      (profile.data as { onboarding_completed_at?: string | null } | null | undefined)
        ?.onboarding_completed_at,
    );
    return <Navigate to={onboardingDone ? "/" : "/onboarding"} replace />;
  }

  const runEmailPrecheck = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setPrecheck({ status: "idle" });
      return;
    }

    const clientCheck = validateSignupEmail(trimmed);
    if (!clientCheck.valid) {
      setPrecheck({
        status: clientCheck.disposable ? "disposable" : "invalid",
        message: clientCheck.message,
      });
      return;
    }

    setPrecheck({ status: "checking" });
    try {
      const resp = await fetch("/api/auth/check-signup-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed }),
      });
      const data = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        disposable?: boolean;
        exists?: boolean;
        message?: string;
      } | null;

      if (!data) {
        setPrecheck({ status: "ok" });
        return;
      }
      if (data.disposable) {
        setPrecheck({ status: "disposable", message: data.message });
        return;
      }
      if (data.exists) {
        setPrecheck({
          status: "exists",
          message:
            data.message ||
            "An account already exists with this email ID. Please sign in instead.",
        });
        return;
      }
      if (!data.ok) {
        setPrecheck({ status: "invalid", message: data.message });
        return;
      }
      setPrecheck({ status: "ok" });
    } catch {
      setPrecheck({ status: "ok" });
    }
  };

  return (
    <div className="auth-page flex flex-col">
      <div className="relative z-10 w-full max-w-md mx-auto flex-1 flex flex-col justify-center py-12 px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          className="mb-8"
        >
          <Link
            to={roleMeta ? "/sign-up" : "/"}
            className="inline-flex items-center gap-2 mb-6 px-3 py-2 rounded-lg text-sm font-semibold hover:bg-white/5 transition-colors"
            style={{ color: "#D1D5DB" }}
            aria-label={roleMeta ? "Choose different role" : "Back to home"}
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            {roleMeta ? "Choose different role" : "Back to Home"}
          </Link>

          <div className="flex items-center justify-center gap-3 mb-6">
            <div
              className="w-11 h-11 rounded-xl flex items-center justify-center font-bold text-lg shadow-lg"
              style={{
                backgroundImage: "linear-gradient(135deg, #F97316, #EA580C)",
                color: "#FFFFFF",
                boxShadow: "0 8px 24px -8px rgba(249,115,22,0.6)",
              }}
              aria-hidden="true"
            >
              I+
            </div>
            <span className="text-xl font-bold" style={{ color: "#FFFFFF" }}>
              IdeaHub+
            </span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold text-center mb-2" style={{ color: "#FFFFFF" }}>
            {roleMeta ? `Join as ${roleMeta.label}` : "Join IdeaHub+"}
          </h1>
          <p className="text-center text-sm sm:text-base font-medium" style={{ color: "#D1D5DB" }}>
            {roleMeta ? roleMeta.hint : "First-time setup — pick your starting profile role"}
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.25, ease: "easeOut", delay: 0.05 }}
          className="auth-card p-6 sm:p-8 space-y-5"
        >
          {roleMeta ? (
            <>
              {/* Email Eligibility & Duplicate Check */}
              <div className="rounded-xl border border-white/10 bg-[#131e2e] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <MailCheck className="w-3.5 h-3.5 text-primary" />
                    Check Email Before Sign Up
                  </span>
                  <span className="text-[11px] text-slate-400">Gmail or valid institutional mail</span>
                </div>
                <div className="flex gap-2">
                  <Input
                    type="email"
                    value={emailInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEmailInput(val);
                      const quick = validateSignupEmail(val);
                      if (val.trim() && quick.disposable) {
                        setPrecheck({ status: "disposable", message: quick.message });
                      } else if (!val.trim()) {
                        setPrecheck({ status: "idle" });
                      }
                    }}
                    placeholder="Enter email to check availability…"
                    className="h-8 text-xs bg-[#0d1624] border-white/15 text-white"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-8 text-xs shrink-0"
                    disabled={precheck.status === "checking" || !emailInput.trim()}
                    onClick={() => void runEmailPrecheck(emailInput)}
                  >
                    {precheck.status === "checking" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      "Verify"
                    )}
                  </Button>
                </div>

                {precheck.status === "disposable" && (
                  <Alert variant="destructive" className="py-2 px-3">
                    <ShieldAlert className="h-4 w-4" />
                    <AlertTitle className="text-xs font-semibold">Temp-mail blocked</AlertTitle>
                    <AlertDescription className="text-xs">{precheck.message}</AlertDescription>
                  </Alert>
                )}

                {precheck.status === "exists" && (
                  <Alert className="py-2 px-3 border-amber-500/50 bg-amber-500/10 text-amber-200">
                    <AlertTriangle className="h-4 w-4 text-amber-400" />
                    <AlertTitle className="text-xs font-semibold text-amber-300">
                      Account already exists
                    </AlertTitle>
                    <AlertDescription className="text-xs space-y-2">
                      <p>{precheck.message}</p>
                      <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                        <Link to="/sign-in">Go to Sign In</Link>
                      </Button>
                    </AlertDescription>
                  </Alert>
                )}

                {precheck.status === "invalid" && (
                  <p className="text-xs text-red-400">{precheck.message}</p>
                )}

                {precheck.status === "ok" && (
                  <p className="text-xs text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Email looks valid and ready for registration.
                  </p>
                )}
              </div>

              {precheck.status !== "disposable" ? (
                <ClerkSignUp
                  appearance={authAppearance}
                  fallbackRedirectUrl="/onboarding"
                  signInUrl="/sign-in"
                />
              ) : (
                <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-center space-y-2">
                  <p className="text-xs text-red-200">
                    Temporary / disposable mail services cannot be used to register. Enter a valid Google Mail or personal/school email above to continue.
                  </p>
                </div>
              )}
            </>
          ) : (
            <RoleChooser mode="sign-up" />
          )}
        </motion.div>

        <p className="text-center text-xs mt-6" style={{ color: "#C5CAD5" }}>
          Already have an account?{" "}
          <Link to="/sign-in" className="text-primary font-medium hover:underline">
            Sign in directly
          </Link>
        </p>
      </div>
    </div>
  );
};

export default SignUp;
