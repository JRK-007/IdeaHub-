import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useUser } from "@clerk/clerk-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import CoinAnimation from "@/components/CoinAnimation";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import {
  Award,
  Calendar,
  CheckCircle2,
  Coins,
  Flame,
  History,
  Lock,
  RefreshCw,
  Target,
  Trophy,
} from "lucide-react";

interface BadgeProgressItem {
  key: string;
  title: string;
  description: string;
  category: string;
  threshold: number;
  bonus_coins: number;
  current_progress: number;
  unlocked: boolean;
  awarded_at: string | null;
  bonus_coins_awarded: number;
}

interface NewlyAwardedBadge {
  key: string;
  title: string;
  bonus_coins: number;
}

interface CoinTransactionItem {
  id: string;
  amount: number;
  type: string;
  reward_key: string | null;
  reference_type: string | null;
  balance_after: number;
  notes: string | null;
  created_at: string;
}

interface AchievementsResponse {
  success: boolean;
  coins: number;
  streak: number;
  lastClaimDate: string | null;
  newlyAwarded: NewlyAwardedBadge[];
  badges: BadgeProgressItem[];
  transactions: CoinTransactionItem[];
}

interface PublicLeaderboardRow {
  rank: number;
  display_name: string;
  is_current_user: boolean;
  coins_earned: number;
  awards_count: number;
  badges_count: number;
  period_start: string;
}

const BADGE_CATEGORIES = [
  "All",
  "Learning",
  "Contribution",
  "Community",
  "Consistency",
  "Profile",
] as const;

const TX_TYPE_LABELS: Record<string, string> = {
  daily_login: "Daily Login",
  badge_bonus: "Badge Bonus",
  quiz_completion: "Quiz Reward",
  goal_completion: "Goal Completed",
  study_material_upload: "Study Material",
  post_created: "Community Post",
  comment_created: "Comment",
};

function formatTransactionLabel(tx: CoinTransactionItem): string {
  if (tx.notes && tx.notes.trim().length > 0) {
    return tx.notes;
  }
  if (tx.reward_key && TX_TYPE_LABELS[tx.reward_key]) {
    return TX_TYPE_LABELS[tx.reward_key];
  }
  if (TX_TYPE_LABELS[tx.type]) {
    return TX_TYPE_LABELS[tx.type];
  }
  return tx.type.replace(/_/g, " ");
}

function formatUtcPeriodLabel(period: "weekly" | "monthly", iso?: string): string {
  if (!iso) {
    return period === "weekly" ? "Current UTC week" : "Current UTC month";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return period === "weekly" ? "Current UTC week" : "Current UTC month";
  }
  if (period === "monthly") {
    return `${date.toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    })} (UTC)`;
  }
  return `Week starting ${date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  })} (UTC)`;
}

function LeaderboardTable({
  rows,
  isLoading,
  isError,
  onRetry,
  period,
}: {
  rows: PublicLeaderboardRow[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  period: "weekly" | "monthly";
}) {
  const periodLabel = formatUtcPeriodLabel(period, rows[0]?.period_start);

  if (isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-12 w-full rounded-lg" />
        <Skeleton className="h-56 w-full rounded-lg" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-lg border border-border bg-card p-8 text-center space-y-3">
        <p className="text-sm text-destructive">
          Unable to load the {period} leaderboard right now.
        </p>
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
        <div className="flex items-center gap-2 font-medium text-foreground">
          <Calendar className="h-4 w-4 text-primary" />
          <span>{periodLabel}</span>
        </div>
        <span>Ranked by server-verified coins earned · Public display names only</span>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center space-y-2">
          <Trophy className="h-8 w-8 text-muted-foreground mx-auto" />
          <h3 className="text-base font-semibold">No verified awards yet this {period === "weekly" ? "week" : "month"}</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Earn coins by completing goals, claiming daily streaks, passing quizzes, or contributing
            verified study materials to appear on this leaderboard.
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/30 text-xs text-muted-foreground">
                <tr>
                  <th className="text-left font-medium px-4 py-3 w-20">Rank</th>
                  <th className="text-left font-medium px-4 py-3">Display Name</th>
                  <th className="text-right font-medium px-4 py-3">Coins Earned</th>
                  <th className="text-right font-medium px-4 py-3">Awards</th>
                  <th className="text-right font-medium px-4 py-3">Badges</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {rows.map((row) => (
                  <tr
                    key={`${row.rank}-${row.display_name}`}
                    className={
                      row.is_current_user
                        ? "bg-primary/5 font-medium"
                        : "hover:bg-muted/20"
                    }
                  >
                    <td className="px-4 py-3 font-semibold">#{row.rank}</td>
                    <td className="px-4 py-3">
                      <span className="text-foreground">{row.display_name}</span>
                      {row.is_current_user && (
                        <span className="ml-2 text-xs font-medium text-primary">(You)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-foreground">
                      +{Number(row.coins_earned).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground">
                      {row.awards_count}
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground">
                      {row.badges_count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Achievements() {
  const { user, isSignedIn, isLoaded } = useUser();
  const { invokeFunction } = useClerkSupabase();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<string>("badges");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [coinBurstAmount, setCoinBurstAmount] = useState<number>(0);
  const [showCoinBurst, setShowCoinBurst] = useState(false);
  const announcedKeysRef = useRef<Set<string>>(new Set());

  // Signed-in authoritative achievements query (evaluates badges & awards bonus coins server-side)
  const {
    data: signedInData,
    isLoading: loadingSignedIn,
    isFetching: fetchingSignedIn,
    isError: errorSignedIn,
    refetch: refetchSignedIn,
  } = useQuery<AchievementsResponse>({
    queryKey: ["achievements-server", user?.id ?? "anon"],
    enabled: Boolean(isLoaded && isSignedIn && user?.id),
    queryFn: async () => {
      const { data, error } = await invokeFunction<AchievementsResponse>("achievements");
      if (error || !data || !data.success) {
        throw error ?? new Error("Failed to evaluate achievements.");
      }
      return data;
    },
  });

  // Public catalog for signed-out visitors
  const {
    data: publicBadges = [],
    isLoading: loadingPublicBadges,
    isError: errorPublicBadges,
    refetch: refetchPublicBadges,
  } = useQuery<BadgeProgressItem[]>({
    queryKey: ["public-badge-definitions"],
    enabled: Boolean(isLoaded && !isSignedIn),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("badge_definitions")
        .select("key, title, description, category, threshold, bonus_coins, sort_order")
        .eq("active", true)
        .order("sort_order", { ascending: true });

      if (error) throw error;
      return (data ?? []).map((def) => ({
        key: def.key,
        title: def.title,
        description: def.description,
        category: def.category,
        threshold: Number(def.threshold),
        bonus_coins: Number(def.bonus_coins),
        current_progress: 0,
        unlocked: false,
        awarded_at: null,
        bonus_coins_awarded: 0,
      }));
    },
  });

  // Weekly Leaderboard (public display name only)
  const {
    data: weeklyLeaderboard = [],
    isLoading: loadingWeekly,
    isError: errorWeekly,
    refetch: refetchWeekly,
  } = useQuery<PublicLeaderboardRow[]>({
    queryKey: ["achievements-leaderboard", "weekly", user?.id ?? "anon"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_achievements_leaderboard", {
        p_period: "weekly",
        p_limit: 50,
      });
      if (error) throw error;
      return (data ?? []) as PublicLeaderboardRow[];
    },
  });

  // Monthly Leaderboard (public display name only)
  const {
    data: monthlyLeaderboard = [],
    isLoading: loadingMonthly,
    isError: errorMonthly,
    refetch: refetchMonthly,
  } = useQuery<PublicLeaderboardRow[]>({
    queryKey: ["achievements-leaderboard", "monthly", user?.id ?? "anon"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_achievements_leaderboard", {
        p_period: "monthly",
        p_limit: 50,
      });
      if (error) throw error;
      return (data ?? []) as PublicLeaderboardRow[];
    },
  });

  // Announce newly unlocked badges returned by the server evaluator
  useEffect(() => {
    const newlyAwarded = signedInData?.newlyAwarded ?? [];
    if (newlyAwarded.length === 0) return;

    const fresh = newlyAwarded.filter((item) => !announcedKeysRef.current.has(item.key));
    if (fresh.length === 0) return;

    for (const item of fresh) {
      announcedKeysRef.current.add(item.key);
    }

    const totalBonus = fresh.reduce((sum, item) => sum + Number(item.bonus_coins || 0), 0);
    const titles = fresh.map((item) => item.title).join(", ");
    toast.success(
      totalBonus > 0
        ? `Unlocked ${titles} (+${totalBonus} bonus coins)`
        : `Unlocked ${titles}`,
    );

    if (totalBonus > 0) {
      setCoinBurstAmount(totalBonus);
      setShowCoinBurst(true);
    }

    if (user?.id) {
      queryClient.setQueryData<number>(
        ["user-coins-balance", user.id],
        Number(signedInData?.coins ?? 0),
      );
      void queryClient.invalidateQueries({ queryKey: ["user-coins"] });
    }
    void refetchWeekly();
    void refetchMonthly();
  }, [signedInData, user?.id, queryClient, refetchWeekly, refetchMonthly]);

  const badges = useMemo(
    () => (isSignedIn ? signedInData?.badges ?? [] : publicBadges),
    [isSignedIn, signedInData?.badges, publicBadges],
  );

  const unlockedCount = useMemo(
    () => badges.filter((badge) => badge.unlocked).length,
    [badges],
  );

  const filteredBadges = useMemo(() => {
    if (selectedCategory === "All") return badges;
    return badges.filter((badge) => badge.category === selectedCategory);
  }, [badges, selectedCategory]);

  const transactions = signedInData?.transactions ?? [];
  const coins = Number(signedInData?.coins ?? 0);
  const streak = Number(signedInData?.streak ?? 0);

  const handleRefresh = async () => {
    await Promise.all([
      isSignedIn ? refetchSignedIn() : refetchPublicBadges(),
      refetchWeekly(),
      refetchMonthly(),
    ]);
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <CoinAnimation
        show={showCoinBurst}
        amount={coinBurstAmount}
        onComplete={() => setShowCoinBurst(false)}
      />

      <main className="flex-1 container mx-auto px-4 py-8 max-w-6xl space-y-6">
        {/* Page Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-border pb-6">
          <div className="space-y-1.5">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">
              IdeaHub+ · Recognition
            </p>
            <h1 className="text-3xl font-bold tracking-tight">
              Achievements &amp; Leaderboard
            </h1>
            <p className="text-sm text-muted-foreground max-w-2xl">
              Coins, action-based badges, and weekly or monthly rankings are computed
              server-side from your verified platform activity.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleRefresh()}
              disabled={fetchingSignedIn}
              className="gap-1.5"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${fetchingSignedIn ? "animate-spin" : ""}`}
              />
              {isSignedIn ? "Sync Progress" : "Refresh"}
            </Button>
          </div>
        </div>

        {/* Authoritative User Summary Strip */}
        {isLoaded && isSignedIn ? (
          loadingSignedIn ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Skeleton className="h-24 rounded-lg" />
              <Skeleton className="h-24 rounded-lg" />
              <Skeleton className="h-24 rounded-lg" />
            </div>
          ) : errorSignedIn ? (
            <div className="rounded-lg border border-border bg-card p-6 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-destructive">
                Could not sync your coin balance and badges from the server.
              </p>
              <Button type="button" size="sm" variant="outline" onClick={() => void refetchSignedIn()}>
                Retry
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
              <div className="rounded-lg border border-border bg-card p-5 space-y-1">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Coin Balance</span>
                  <Coins className="h-4 w-4 text-amber-500" />
                </div>
                <p className="text-2xl font-bold tracking-tight">
                  {coins.toLocaleString()}
                </p>
                <p className="text-xs text-muted-foreground">
                  Verified ledger total
                </p>
              </div>

              <div className="rounded-lg border border-border bg-card p-5 space-y-1">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Badges Unlocked</span>
                  <Award className="h-4 w-4 text-primary" />
                </div>
                <p className="text-2xl font-bold tracking-tight">
                  {unlockedCount} / {badges.length}
                </p>
                <p className="text-xs text-muted-foreground">
                  Awarded automatically on milestones
                </p>
              </div>

              <div className="rounded-lg border border-border bg-card p-5 space-y-1">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Daily Login Streak</span>
                  <Flame className="h-4 w-4 text-orange-500" />
                </div>
                <p className="text-2xl font-bold tracking-tight">
                  {streak} {streak === 1 ? "day" : "days"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {signedInData?.lastClaimDate
                    ? `Last claimed ${new Date(signedInData.lastClaimDate).toLocaleDateString()}`
                    : "No daily claim recorded yet"}
                </p>
              </div>
            </div>
          )
        ) : isLoaded ? (
          <div className="rounded-lg border border-border bg-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold">Track your coins and unlock badges</h2>
              <p className="text-xs text-muted-foreground">
                Sign in to view your live coin ledger, badge progress, and personal ranking.
              </p>
            </div>
            <Link to="/sign-in" className="shrink-0">
              <Button size="sm">Sign In</Button>
            </Link>
          </div>
        ) : null}

        {/* Primary Navigation Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="badges" className="gap-1.5">
              <Award className="h-4 w-4" />
              Badges
            </TabsTrigger>
            <TabsTrigger value="weekly" className="gap-1.5">
              <Trophy className="h-4 w-4" />
              Weekly Leaderboard
            </TabsTrigger>
            <TabsTrigger value="monthly" className="gap-1.5">
              <Calendar className="h-4 w-4" />
              Monthly Leaderboard
            </TabsTrigger>
            <TabsTrigger value="ledger" className="gap-1.5">
              <History className="h-4 w-4" />
              Coin Ledger
            </TabsTrigger>
          </TabsList>

          {/* 1. Action Badges Tab */}
          <TabsContent value="badges" className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {BADGE_CATEGORIES.map((category) => {
                const active = selectedCategory === category;
                return (
                  <Button
                    key={category}
                    type="button"
                    size="sm"
                    variant={active ? "default" : "outline"}
                    aria-pressed={active}
                    onClick={() => setSelectedCategory(category)}
                  >
                    {category}
                  </Button>
                );
              })}
            </div>

            {(isSignedIn ? loadingSignedIn : loadingPublicBadges) ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-44 rounded-lg" />
                ))}
              </div>
            ) : (isSignedIn ? errorSignedIn : errorPublicBadges) ? (
              <div className="rounded-lg border border-border bg-card p-8 text-center space-y-3">
                <p className="text-sm text-destructive">Unable to load badge definitions.</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void (isSignedIn ? refetchSignedIn() : refetchPublicBadges())}
                >
                  Retry
                </Button>
              </div>
            ) : filteredBadges.length === 0 ? (
              <div className="rounded-lg border border-border bg-card p-10 text-center space-y-2">
                <Award className="h-8 w-8 text-muted-foreground mx-auto" />
                <p className="text-sm text-muted-foreground">
                  No badges found in the {selectedCategory} category.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredBadges.map((badge) => {
                  const clampedProgress = Math.min(badge.current_progress, badge.threshold);
                  const pct =
                    badge.threshold > 0
                      ? Math.round((clampedProgress / badge.threshold) * 100)
                      : 0;

                  return (
                    <article
                      key={badge.key}
                      className={`rounded-lg border bg-card p-5 flex flex-col justify-between gap-4 ${
                        badge.unlocked ? "border-primary/40" : "border-border"
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <p className="text-xs text-muted-foreground tabular-nums">
                              {badge.category}
                              {badge.bonus_coins > 0 ? ` · +${badge.bonus_coins} bonus coins` : ""}
                            </p>
                            <h3 className="text-base font-semibold leading-snug">
                              {badge.title}
                            </h3>
                          </div>
                          {badge.unlocked ? (
                            <CheckCircle2
                              className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                              aria-label="Unlocked"
                            />
                          ) : isSignedIn ? (
                            <Target
                              className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5"
                              aria-label="In progress"
                            />
                          ) : (
                            <Lock
                              className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5"
                              aria-label="Sign in to track"
                            />
                          )}
                        </div>

                        <p className="text-sm text-muted-foreground leading-relaxed">
                          {badge.description}
                        </p>
                      </div>

                      <div className="space-y-2 pt-3 border-t border-border tabular-nums">
                        {isSignedIn ? (
                          <>
                            <div className="flex items-center justify-between text-xs">
                              <span
                                className={
                                  badge.unlocked
                                    ? "font-medium text-emerald-600 dark:text-emerald-400"
                                    : "text-muted-foreground"
                                }
                              >
                                {badge.unlocked && badge.awarded_at
                                  ? `Unlocked · ${new Date(badge.awarded_at).toLocaleDateString()}`
                                  : "In progress"}
                              </span>
                              <span className="font-medium text-foreground">
                                {clampedProgress} / {badge.threshold}
                              </span>
                            </div>
                            <Progress value={badge.unlocked ? 100 : pct} className="h-2" />
                          </>
                        ) : (
                          <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span>Requirement: {badge.threshold}</span>
                            <span>Sign in to track</span>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* 2. Weekly Leaderboard Tab */}
          <TabsContent value="weekly">
            <LeaderboardTable
              rows={weeklyLeaderboard}
              isLoading={loadingWeekly}
              isError={errorWeekly}
              onRetry={() => void refetchWeekly()}
              period="weekly"
            />
          </TabsContent>

          {/* 3. Monthly Leaderboard Tab */}
          <TabsContent value="monthly">
            <LeaderboardTable
              rows={monthlyLeaderboard}
              isLoading={loadingMonthly}
              isError={errorMonthly}
              onRetry={() => void refetchMonthly()}
              period="monthly"
            />
          </TabsContent>

          {/* 4. Authoritative Coin Ledger Tab */}
          <TabsContent value="ledger">
            {!isSignedIn ? (
              <div className="rounded-lg border border-border bg-card p-10 text-center space-y-3">
                <Coins className="h-8 w-8 text-muted-foreground mx-auto" />
                <p className="text-sm text-muted-foreground">
                  Sign in to inspect your server-recorded coin transactions.
                </p>
                <Link to="/sign-in">
                  <Button size="sm">Sign In</Button>
                </Link>
              </div>
            ) : loadingSignedIn ? (
              <Skeleton className="h-64 w-full rounded-lg" />
            ) : transactions.length === 0 ? (
              <div className="rounded-lg border border-border bg-card p-10 text-center space-y-2">
                <History className="h-8 w-8 text-muted-foreground mx-auto" />
                <h3 className="text-base font-semibold">No coin transactions yet</h3>
                <p className="text-sm text-muted-foreground">
                  Every coin award from daily check-ins, quizzes, goals, and badges appears here.
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-border bg-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b border-border bg-muted/30 text-xs text-muted-foreground">
                      <tr>
                        <th className="text-left font-medium px-4 py-3">Activity</th>
                        <th className="text-left font-medium px-4 py-3">Source</th>
                        <th className="text-right font-medium px-4 py-3">Change</th>
                        <th className="text-right font-medium px-4 py-3">Balance After</th>
                        <th className="text-right font-medium px-4 py-3">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border tabular-nums">
                      {transactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-muted/20">
                          <td className="px-4 py-3 font-medium text-foreground">
                            {formatTransactionLabel(tx)}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground capitalize">
                            {tx.type.replace(/_/g, " ")}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-semibold ${
                              tx.amount >= 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-destructive"
                            }`}
                          >
                            {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                          </td>
                          <td className="px-4 py-3 text-right text-foreground">
                            {Number(tx.balance_after).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-right text-xs text-muted-foreground">
                            {new Date(tx.created_at).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </main>

      <Footer />
    </div>
  );
}
