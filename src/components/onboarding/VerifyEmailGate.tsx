import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useUser, useClerk } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Mail, RefreshCcw, ShieldAlert, ShieldCheck, LogOut, ChevronLeft } from "lucide-react";
import { toast } from "sonner";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { validateSignupEmail } from "@/lib/emailValidation";

export function VerifyEmailGate() {
  const navigate = useNavigate();
  const { user } = useUser();
  const { signOut } = useClerk();
  const qc = useQueryClient();
  const { invokeFunction } = useClerkSupabase();
  const [cooldown, setCooldown] = useState(0);
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const email = user?.primaryEmailAddress?.emailAddress ?? "";
  const verified = user?.primaryEmailAddress?.verification?.status === "verified";
  const emailValidation = validateSignupEmail(email);

  useEffect(() => {
    if (!verified || !user?.id || emailValidation.disposable) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await invokeFunction<{
        success?: boolean;
        duplicate_profiles_found?: number;
        duplicate_profiles_deleted?: number;
      }>("sync-verification");
      if (cancelled) return;
      if (!error) {
        if ((data?.duplicate_profiles_found ?? 0) > 0) {
          toast.info(
            data?.duplicate_profiles_deleted
              ? `Existing profile detected for ${email}. Removed ${data.duplicate_profiles_deleted} duplicate profile(s) on this email ID.`
              : `Existing profile detected for ${email}. Please review your profile settings.`,
          );
        }
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["onboarding-profile", user.id] }),
          qc.invalidateQueries({ queryKey: ["portal-access", user.id] }),
        ]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [verified, user?.id, email, emailValidation.disposable, invokeFunction, qc]);

  useEffect(() => {
    if (!cooldown) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const resend = async () => {
    const em = user?.primaryEmailAddress;
    if (!em || emailValidation.disposable) return;
    try {
      setSending(true);
      await em.prepareVerification({ strategy: "email_link", redirectUrl: window.location.origin + "/onboarding" });
      toast.success("Verification email sent");
      setCooldown(60);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed to resend";
      toast.error(msg);
    } finally {
      setSending(false);
    }
  };

  const refresh = async () => {
    if (emailValidation.disposable) return;
    setChecking(true);
    try {
      await user?.reload();
      if (user?.primaryEmailAddress?.verification?.status === "verified") {
        const { data, error } = await invokeFunction<{
          success?: boolean;
          duplicate_profiles_found?: number;
          duplicate_profiles_deleted?: number;
        }>("sync-verification");
        if (error) {
          toast.error(error.message || "Could not sync verified email");
          return;
        }
        if ((data?.duplicate_profiles_found ?? 0) > 0) {
          toast.info(
            data?.duplicate_profiles_deleted
              ? `Existing account detected for ${email}. Deleted ${data.duplicate_profiles_deleted} duplicate profile(s).`
              : `Existing account detected for ${email}.`,
          );
        }
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["onboarding-profile", user.id] }),
          qc.invalidateQueries({ queryKey: ["portal-access", user.id] }),
        ]);
      } else {
        toast.info("Still not verified — check your inbox");
      }
    } finally {
      setChecking(false);
    }
  };

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate("/");
    }
  };

  if (emailValidation.disposable) {
    return (
      <div className="min-h-screen bg-[#0B1220] text-foreground">
        <div className="mx-auto flex min-h-screen max-w-lg items-center justify-center p-6">
          <div className="w-full rounded-2xl border border-destructive/40 bg-[#1B2535] p-8 shadow-2xl space-y-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-destructive/15 text-destructive">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-semibold">Email not accepted</h1>
            <p className="text-sm text-muted-foreground">
              The address <span className="font-medium text-foreground">{email}</span> is from a
              temporary or disposable mail service and cannot be used on IdeaHub+. Please sign out
              and register with Google Mail (Gmail) or another valid mail provider.
            </p>
            <Button
              variant="destructive"
              className="w-full"
              onClick={() => void signOut({ redirectUrl: "/sign-up" })}
            >
              <LogOut className="mr-2 h-4 w-4" /> Sign out and use a valid email
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B1220] text-foreground">
      <div className="mx-auto flex min-h-screen max-w-lg items-center justify-center p-6">
        <div className="w-full rounded-2xl border border-white/10 bg-[#1B2535] p-8 shadow-2xl">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
              <Mail className="h-6 w-6 text-primary" />
            </div>
            <Button variant="outline" size="sm" onClick={handleBack} className="gap-1">
              <ChevronLeft className="h-4 w-4" /> Back
            </Button>
          </div>
          <h1 className="text-2xl font-semibold">Verify your email</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We sent a verification link to <span className="text-foreground font-medium">{email}</span>.
            Click the link to activate your account. You cannot use the platform until your email is verified.
          </p>

          <div className="mt-6 flex flex-col gap-2">
            <Button onClick={refresh} disabled={checking} className="w-full">
              <ShieldCheck className="mr-2 h-4 w-4" />
              {checking ? "Checking…" : "I've verified — continue"}
            </Button>
            <Button variant="outline" className="w-full" onClick={resend} disabled={sending || cooldown > 0}>
              <RefreshCcw className="mr-2 h-4 w-4" />
              {cooldown > 0 ? `Resend in ${cooldown}s` : sending ? "Sending…" : "Resend verification email"}
            </Button>
            <Button variant="ghost" className="w-full text-muted-foreground" onClick={() => signOut()}>
              <LogOut className="mr-2 h-4 w-4" /> Sign out
            </Button>
          </div>

          <p className="mt-6 text-xs text-muted-foreground">
            Didn't receive it? Check your spam folder, or wait for the resend cooldown. Max 5 requests per hour.
          </p>
        </div>
      </div>
    </div>
  );
}

