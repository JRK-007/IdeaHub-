import { useEffect, useState } from "react";
import { useUser, useClerk } from "@clerk/clerk-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Mail, RefreshCcw, ShieldCheck, LogOut } from "lucide-react";
import { toast } from "sonner";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";

export function VerifyEmailGate() {
  const { user } = useUser();
  const { signOut } = useClerk();
  const qc = useQueryClient();
  const { invokeFunction } = useClerkSupabase();
  const [cooldown, setCooldown] = useState(0);
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const email = user?.primaryEmailAddress?.emailAddress ?? "";
  const verified = user?.primaryEmailAddress?.verification?.status === "verified";

  useEffect(() => {
    if (!verified || !user?.id) return;
    let cancelled = false;
    (async () => {
      const { error } = await invokeFunction("sync-verification");
      if (cancelled) return;
      if (!error) {
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["onboarding-profile", user.id] }),
          qc.invalidateQueries({ queryKey: ["portal-access", user.id] }),
        ]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [verified, user?.id, invokeFunction, qc]);

  useEffect(() => {
    if (!cooldown) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const resend = async () => {
    const em = user?.primaryEmailAddress;
    if (!em) return;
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
    setChecking(true);
    try {
      await user?.reload();
      if (user?.primaryEmailAddress?.verification?.status === "verified") {
        const { error } = await invokeFunction("sync-verification");
        if (error) {
          toast.error(error.message || "Could not sync verified email");
          return;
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

  return (
    <div className="min-h-screen bg-[#0B1220] text-foreground">
      <div className="mx-auto flex min-h-screen max-w-lg items-center justify-center p-6">
        <div className="w-full rounded-2xl border border-white/10 bg-[#1B2535] p-8 shadow-2xl">
          <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
            <Mail className="h-6 w-6 text-primary" />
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
