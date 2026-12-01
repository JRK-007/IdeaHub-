import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useUser } from "@clerk/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { AchievementBadge } from "@/components/badges/AchievementBadge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import {
  BADGE_ACTIVITY_STATEMENT,
  buildLinkedInAddBadgeUrl,
  buildVerificationPath,
  buildVerificationUrl,
  formatExactBadgeRule,
  getBadgeDetailContent,
} from "@/lib/badges";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Copy,
  EyeOff,
  ExternalLink,
  Link2,
  Loader2,
  Share2,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";

interface BadgeDefinitionRow {
  key: string;
  title: string;
  description: string;
  category: string;
  action_metric: string;
  threshold: number;
  bonus_coins: number;
  recognises: string | null;
  why_it_matters: string | null;
  skill_shown: string | null;
  how_to_earn: string | null;
}

interface ServerBadgeItem {
  key: string;
  title: string;
  description: string;
  category: string;
  action_metric: string;
  threshold: number;
  bonus_coins: number;
  recognises: string | null;
  why_it_matters: string | null;
  skill_shown: string | null;
  how_to_earn: string | null;
  current_progress: number;
  unlocked: boolean;
  awarded_at: string | null;
  bonus_coins_awarded: number;
  verification_code: string | null;
  verification_revoked: boolean;
}

interface AchievementsSyncResponse {
  success: boolean;
  badgesVisible?: boolean;
  badges?: ServerBadgeItem[];
}

export default function BadgeDetail() {
  const { key = "" } = useParams<{ key: string }>();
  const { user, isSignedIn, isLoaded } = useUser();
  const { invokeFunction } = useClerkSupabase();
  const queryClient = useQueryClient();

  const [mutatingVerification, setMutatingVerification] = useState(false);
  const [revokeDialogOpen, setRevokeDialogOpen] = useState(false);

  // Public badge definition from badge_definitions
  const {
    data: definition,
    isLoading: loadingDef,
    isError: errorDef,
    refetch: refetchDef,
  } = useQuery<BadgeDefinitionRow | null>({
    queryKey: ["badge-definition", key],
    enabled: Boolean(key),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("badge_definitions")
        .select(
          "key, title, description, category, action_metric, threshold, bonus_coins, recognises, why_it_matters, skill_shown, how_to_earn",
        )
        .eq("key", key)
        .eq("active", true)
        .maybeSingle();

      if (error) throw error;
      return data;
    },
  });

  // Authoritative signed-in progress, unlock state & verification link
  const {
    data: serverSync,
    isLoading: loadingServer,
    refetch: refetchServer,
  } = useQuery<AchievementsSyncResponse>({
    queryKey: ["achievements-server", user?.id ?? "anon"],
    enabled: Boolean(isLoaded && isSignedIn && user?.id),
    queryFn: async () => {
      const { data, error } = await invokeFunction<AchievementsSyncResponse>("achievements");
      if (error || !data || !data.success) {
        throw error ?? new Error("Could not sync badge progress.");
      }
      return data;
    },
  });

  const serverBadge = useMemo(
    () => (serverSync?.badges ?? []).find((b) => b.key === key) ?? null,
    [key, serverSync?.badges],
  );

  const badge = serverBadge ?? definition;
  const unlocked = Boolean(serverBadge?.unlocked);
  const currentProgress = Number(serverBadge?.current_progress ?? 0);
  const threshold = Number(badge?.threshold ?? 1);
  const clampedProgress = Math.min(currentProgress, threshold);
  const pct = threshold > 0 ? Math.round((clampedProgress / threshold) * 100) : 0;

  const verificationCode = serverBadge?.verification_code ?? null;
  const verificationRevoked = Boolean(serverBadge?.verification_revoked);
  const badgesVisible = serverSync?.badgesVisible !== false;

  const verificationUrl = verificationCode ? buildVerificationUrl(verificationCode) : "";
  const linkedInUrl =
    verificationCode && serverBadge?.awarded_at && badge
      ? buildLinkedInAddBadgeUrl({
          badgeTitle: badge.title,
          verificationUrl,
          code: verificationCode,
          awardedAt: serverBadge.awarded_at,
        })
      : "";

  const detailContent = useMemo(
    () => (badge ? getBadgeDetailContent(badge.key, badge) : null),
    [badge],
  );

  const ruleInfo = useMemo(
    () =>
      badge
        ? formatExactBadgeRule(badge.action_metric, Number(badge.threshold), badge.description)
        : null,
    [badge],
  );

  const handleCopyVerificationLink = async () => {
    if (!verificationUrl) return;
    try {
      await navigator.clipboard.writeText(verificationUrl);
      toast.success("Verification link copied.");
    } catch {
      toast.error("Could not copy link automatically. Copy it from the address shown.");
    }
  };

  const handleCreateVerification = async () => {
    if (!badge) return;
    setMutatingVerification(true);
    try {
      const { data, error } = await invokeFunction<{
        success?: boolean;
        verificationCode?: string;
        error?: string;
      }>("achievements", {
        body: { action: "create_verification", badgeKey: badge.key },
      });
      if (error || !data?.success || !data.verificationCode) {
        throw error ?? new Error(data?.error || "Could not create verification link.");
      }
      await queryClient.invalidateQueries({ queryKey: ["achievements-server", user?.id ?? "anon"] });
      toast.success("Public verification link created.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create verification link.");
    } finally {
      setMutatingVerification(false);
    }
  };

  const handleRevokeVerification = async () => {
    if (!badge) return;
    setMutatingVerification(true);
    try {
      const { data, error } = await invokeFunction<{
        success?: boolean;
        error?: string;
      }>("achievements", {
        body: { action: "revoke_verification", badgeKey: badge.key },
      });
      if (error || !data?.success) {
        throw error ?? new Error(data?.error || "Could not revoke verification link.");
      }
      setRevokeDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["achievements-server", user?.id ?? "anon"] });
      toast.success("Verification link revoked. Previous URLs no longer verify this badge.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not revoke verification link.");
    } finally {
      setMutatingVerification(false);
    }
  };

  const isLoading = loadingDef || (Boolean(isSignedIn) && loadingServer && !definition);

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="flex-1 container mx-auto px-3 sm:px-4 py-6 sm:py-8 max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button asChild variant="ghost" size="sm" className="-ml-2 gap-1.5">
            <Link to="/achievements">
              <ArrowLeft className="h-4 w-4" />
              All Achievements &amp; Badges
            </Link>
          </Button>
        </div>

        {isLoading ? (
          <div className="rounded-xl border border-border bg-card p-6 space-y-5">
            <div className="flex items-center gap-4">
              <Skeleton className="h-24 w-24 rounded-xl" />
              <div className="space-y-2 flex-1">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-4 w-72" />
              </div>
            </div>
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : errorDef ? (
          <div className="rounded-xl border border-border bg-card p-8 text-center space-y-3">
            <p className="text-sm text-destructive">Unable to load this badge right now.</p>
            <Button type="button" variant="outline" size="sm" onClick={() => void refetchDef()}>
              Try Again
            </Button>
          </div>
        ) : !badge || !detailContent || !ruleInfo ? (
          <div className="rounded-xl border border-border bg-card p-10 text-center space-y-3">
            <h1 className="text-xl font-semibold">Badge not found</h1>
            <p className="text-sm text-muted-foreground">
              This badge key does not match any active badge on IdeaHub+.
            </p>
            <Button asChild size="sm">
              <Link to="/achievements">Browse Badges</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Hero Header Card */}
            <section className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                <AchievementBadge
                  badgeKey={badge.key}
                  title={badge.title}
                  unlocked={isSignedIn ? unlocked : true}
                  size={96}
                />

                <div className="space-y-1.5 flex-1">
                  <p className="text-xs uppercase tracking-wider text-muted-foreground tabular-nums">
                    {badge.category}
                    {Number(badge.bonus_coins) > 0
                      ? ` · +${badge.bonus_coins} bonus coins on unlock`
                      : ""}
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{badge.title}</h1>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {detailContent.recognises}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
                {BADGE_ACTIVITY_STATEMENT}
              </div>
            </section>

            {/* Member Progress Card */}
            <section className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Your Progress</h2>
                {isSignedIn && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void refetchServer()}
                    className="h-8 text-xs"
                  >
                    Sync Progress
                  </Button>
                )}
              </div>

              {isSignedIn ? (
                <div className="space-y-3 tabular-nums">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span
                      className={
                        unlocked
                          ? "inline-flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400"
                          : "text-muted-foreground"
                      }
                    >
                      {unlocked && <CheckCircle2 className="h-4 w-4" />}
                      {unlocked && serverBadge?.awarded_at
                        ? `Earned on ${new Date(serverBadge.awarded_at).toLocaleDateString()}`
                        : "In progress (awarded automatically on server)"}
                    </span>
                    <span className="font-semibold">
                      {clampedProgress} / {threshold}
                    </span>
                  </div>
                  <Progress value={unlocked ? 100 : pct} className="h-2.5" />
                  {!unlocked && (
                    <div className="pt-1">
                      <Button asChild size="sm" variant="outline" className="gap-1.5">
                        <Link to={detailContent.actionPath}>
                          {detailContent.actionLabel}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 p-4">
                  <p className="text-sm text-muted-foreground">
                    Sign in to track your server-verified progress toward this badge.
                  </p>
                  <Button asChild size="sm" className="self-start sm:self-auto">
                    <Link to="/sign-in">Sign In</Link>
                  </Button>
                </div>
              )}
            </section>

            {/* Structured Badge Breakdown */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-border bg-card p-5 space-y-2">
                <h2 className="text-sm font-semibold text-foreground">What it recognises</h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {detailContent.recognises}
                </p>
              </div>

              <div className="rounded-xl border border-border bg-card p-5 space-y-2">
                <h2 className="text-sm font-semibold text-foreground">
                  Exact rule (from badge_definitions)
                </h2>
                <p className="text-sm text-foreground leading-relaxed">{ruleInfo.summary}</p>
                <p className="text-xs font-mono text-muted-foreground bg-muted/50 rounded px-2.5 py-1.5 break-all">
                  {ruleInfo.formula} ({ruleInfo.metricLabel})
                </p>
              </div>

              <div className="rounded-xl border border-border bg-card p-5 space-y-2">
                <h2 className="text-sm font-semibold text-foreground">Why it matters</h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {detailContent.whyItMatters}
                </p>
              </div>

              <div className="rounded-xl border border-border bg-card p-5 space-y-2">
                <h2 className="text-sm font-semibold text-foreground">The skill it shows</h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {detailContent.skillShown}
                </p>
              </div>

              <div className="rounded-xl border border-border bg-card p-5 space-y-2 md:col-span-2">
                <h2 className="text-sm font-semibold text-foreground">How to earn it</h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {detailContent.howToEarn}
                </p>
              </div>
            </section>

            {/* Earned Badge Public Verification & Share Controls */}
            {isSignedIn && unlocked && (
              <section className="rounded-xl border border-primary/30 bg-card p-5 sm:p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="text-base font-semibold flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-primary" />
                      Public Verification Link
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Anyone with this link sees only your display name, this badge, the exact rule,
                      and the date earned. It shows your activity on IdeaHub+.
                    </p>
                  </div>
                </div>

                {!badgesVisible && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs flex items-start gap-2.5">
                    <EyeOff className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-medium text-foreground">
                        Achievement badges are hidden in your profile visibility settings.
                      </p>
                      <p className="text-muted-foreground">
                        Public verification links stay unavailable to visitors while badge visibility
                        is off.{" "}
                        <Link to="/profile#visibility" className="text-primary underline">
                          Manage visibility settings
                        </Link>
                      </p>
                    </div>
                  </div>
                )}

                {verificationCode ? (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-border bg-muted/30 px-3.5 py-2.5 text-xs font-mono break-all text-foreground">
                      {verificationUrl}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button type="button" size="sm" className="gap-1.5">
                            <Share2 className="h-3.5 w-3.5" />
                            Share
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start">
                          <DropdownMenuItem
                            onClick={() => void handleCopyVerificationLink()}
                            className="gap-2 cursor-pointer"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            Copy verification link
                          </DropdownMenuItem>
                          {linkedInUrl && (
                            <DropdownMenuItem asChild className="gap-2 cursor-pointer">
                              <a
                                href={linkedInUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Add to LinkedIn
                              </a>
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>

                      <Button asChild type="button" size="sm" variant="outline" className="gap-1.5">
                        <Link to={buildVerificationPath(verificationCode)}>
                          <ExternalLink className="h-3.5 w-3.5" />
                          Open Verification Page
                        </Link>
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={mutatingVerification}
                        onClick={() => setRevokeDialogOpen(true)}
                        className="gap-1.5 text-destructive hover:text-destructive"
                      >
                        <ShieldOff className="h-3.5 w-3.5" />
                        Revoke link
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">
                      {verificationRevoked
                        ? "You revoked your previous verification link. Existing copies of that URL no longer work."
                        : "Create a random unguessable verification link to share this earned badge."}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      disabled={mutatingVerification}
                      onClick={() => void handleCreateVerification()}
                      className="gap-1.5"
                    >
                      {mutatingVerification ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Link2 className="h-3.5 w-3.5" />
                      )}
                      {verificationRevoked ? "Create New Verification Link" : "Create Verification Link"}
                    </Button>
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>

      <Footer />

      <AlertDialog open={revokeDialogOpen} onOpenChange={setRevokeDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke this verification link?</AlertDialogTitle>
            <AlertDialogDescription>
              Anyone visiting the current URL will see that verification is unavailable. You can
              generate a brand-new code later if you decide to share this badge again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={mutatingVerification}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={mutatingVerification}
              onClick={(e) => {
                e.preventDefault();
                void handleRevokeVerification();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {mutatingVerification && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Revoke Link
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
