import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { AchievementBadge } from "@/components/badges/AchievementBadge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import {
  BADGE_ACTIVITY_STATEMENT,
  buildLinkedInAddBadgeUrl,
  formatExactBadgeRule,
} from "@/lib/badges";
import {
  ArrowLeft,
  Calendar,
  Copy,
  ExternalLink,
  Share2,
  ShieldAlert,
  ShieldCheck,
  User,
} from "lucide-react";

interface PublicBadgeVerificationRow {
  code: string;
  badge_key: string;
  badge_title: string;
  badge_category: string;
  badge_description: string;
  action_metric: string;
  threshold: number;
  display_name: string;
  awarded_at: string;
}

export default function BadgeVerify() {
  const { code = "" } = useParams<{ code: string }>();

  const { data, isLoading, isError, refetch } = useQuery<PublicBadgeVerificationRow | null>({
    queryKey: ["public-badge-verification", code],
    enabled: Boolean(code.trim()),
    queryFn: async () => {
      const { data: rows, error } = await supabase.rpc("get_public_badge_verification", {
        p_code: code.trim(),
      });
      if (error) throw error;
      return (rows?.[0] as PublicBadgeVerificationRow | undefined) ?? null;
    },
  });

  const currentUrl =
    typeof window !== "undefined" && window.location?.href ? window.location.href : "";

  const linkedInUrl = data
    ? buildLinkedInAddBadgeUrl({
        badgeTitle: data.badge_title,
        verificationUrl: currentUrl,
        code: data.code,
        awardedAt: data.awarded_at,
      })
    : "";

  const ruleInfo = data
    ? formatExactBadgeRule(data.action_metric, Number(data.threshold), data.badge_description)
    : null;

  const handleCopyLink = async () => {
    if (!currentUrl) return;
    try {
      await navigator.clipboard.writeText(currentUrl);
      toast.success("Verification link copied.");
    } catch {
      toast.error("Could not copy link automatically.");
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="flex-1 container mx-auto px-3 sm:px-4 py-8 max-w-2xl space-y-6">
        <Button asChild variant="ghost" size="sm" className="-ml-2 gap-1.5">
          <Link to="/achievements">
            <ArrowLeft className="h-4 w-4" />
            Explore IdeaHub+ Badges
          </Link>
        </Button>

        {isLoading ? (
          <div className="rounded-xl border border-border bg-card p-6 space-y-4">
            <Skeleton className="h-24 w-24 rounded-xl mx-auto" />
            <Skeleton className="h-6 w-56 mx-auto" />
            <Skeleton className="h-28 w-full" />
          </div>
        ) : isError ? (
          <div className="rounded-xl border border-border bg-card p-8 text-center space-y-3">
            <p className="text-sm text-destructive">
              Could not check this verification code right now.
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
              Try Again
            </Button>
          </div>
        ) : !data || !ruleInfo ? (
          <div className="rounded-xl border border-border bg-card p-8 sm:p-10 text-center space-y-3">
            <ShieldAlert className="h-9 w-9 text-muted-foreground mx-auto" />
            <h1 className="text-xl font-semibold">Verification unavailable</h1>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              This badge verification link is invalid, has been revoked by its owner, or is hidden by
              the member&apos;s badge visibility setting.
            </p>
            <div className="pt-2">
              <Button asChild size="sm" variant="outline">
                <Link to="/achievements">View IdeaHub+ Badges</Link>
              </Button>
            </div>
          </div>
        ) : (
          <article className="rounded-xl border border-primary/30 bg-card p-5 sm:p-7 space-y-6">
            <div className="flex flex-col items-center text-center space-y-3">
              <div className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Verified Activity on IdeaHub+
              </div>

              <AchievementBadge
                badgeKey={data.badge_key}
                title={data.badge_title}
                unlocked
                size={96}
              />

              <div className="space-y-1">
                <p className="text-xs uppercase tracking-wider text-muted-foreground">
                  {data.badge_category}
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  {data.badge_title}
                </h1>
              </div>
            </div>

            {/* Strictly shows ONLY display name, badge, rule, and date earned */}
            <dl className="divide-y divide-border rounded-lg border border-border bg-background/60 text-sm">
              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <dt className="text-muted-foreground flex items-center gap-2">
                  <User className="h-4 w-4" />
                  Earned by
                </dt>
                <dd className="font-semibold text-foreground">{data.display_name}</dd>
              </div>

              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <dt className="text-muted-foreground flex items-center gap-2">
                  <Calendar className="h-4 w-4" />
                  Date earned
                </dt>
                <dd className="font-medium text-foreground tabular-nums">
                  {new Date(data.awarded_at).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </dd>
              </div>

              <div className="p-4 space-y-1.5">
                <dt className="text-muted-foreground">Award rule</dt>
                <dd className="text-foreground leading-relaxed">{ruleInfo.summary}</dd>
                <dd className="text-xs font-mono text-muted-foreground break-all">
                  {ruleInfo.formula}
                </dd>
              </div>
            </dl>

            <p className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground leading-relaxed">
              {BADGE_ACTIVITY_STATEMENT}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" size="sm" className="gap-1.5">
                    <Share2 className="h-3.5 w-3.5" />
                    Share
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem
                    onClick={() => void handleCopyLink()}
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

              <Button asChild type="button" size="sm" variant="outline">
                <Link to={`/badges/${data.badge_key}`}>About this badge</Link>
              </Button>
            </div>
          </article>
        )}
      </main>

      <Footer />
    </div>
  );
}
