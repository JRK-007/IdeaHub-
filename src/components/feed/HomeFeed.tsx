import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useUser } from "@clerk/react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FeedCard, FeedCardSkeleton, type FeedItem } from "@/components/feed/FeedCard";
import { FeedPreferencesDialog } from "@/components/feed/FeedPreferencesDialog";
import { ReportDialog, type ReportTarget } from "@/components/safety/ReportDialog";
import { useFeedPreferences } from "@/hooks/useFeedPreferences";
import { useNotifications } from "@/hooks/useNotifications";
import { useFeedRealtime } from "@/hooks/useFeedRealtime";
import { useUserBlocks } from "@/hooks/useUserBlocks";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { FEED_MODULES, type FeedModuleKey } from "@/lib/feedModules";
import { Bell, Inbox, Loader2 } from "lucide-react";

const PAGE_SIZE = 12;

export default function HomeFeed() {
  const { user } = useUser();
  const viewerIsAdmin = useIsAdmin();
  const { preferences, isLoading: prefsLoading } = useFeedPreferences();
  const { unreadCount, unreadByModule, isSignedIn } = useNotifications();
  const { isBlocked, blockUser } = useUserBlocks();
  const [active, setActive] = useState<FeedModuleKey | "all">("all");
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  useFeedRealtime();

  const enabled = preferences.enabled_modules;
  const visibleModules = useMemo(
    () => FEED_MODULES.filter((m) => enabled.includes(m.key)),
    [enabled],
  );

  const modulesToQuery = active === "all" ? enabled : [active];

  const {
    data,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ["feed-items", modulesToQuery],
    enabled: modulesToQuery.length > 0,
    initialPageParam: 0,
    getNextPageParam: (lastPage: FeedItem[], allPages) =>
      lastPage.length < PAGE_SIZE ? undefined : allPages.length * PAGE_SIZE,
    queryFn: async ({ pageParam }): Promise<FeedItem[]> => {
      const from = pageParam as number;
      const { data, error } = await supabase
        .from("feed_items")
        .select(
          "id, module, kind, title, body, link, image_url, author_name, author_user_id, community_id, tags, created_at",
        )
        .in("module", modulesToQuery)
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .range(from, from + PAGE_SIZE - 1);
      if (error) throw error;
      return (data ?? []) as FeedItem[];
    },
  });

  const items = useMemo(
    () => (data?.pages.flat() ?? []).filter((item) => !isBlocked(item.author_user_id)),
    [data, isBlocked],
  );

  // Infinite scroll sentinel
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) fetchNextPage();
      },
      { rootMargin: "300px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);

  return (
    <section className="container mx-auto px-4 py-12 max-w-6xl" aria-labelledby="home-feed-heading">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h2 id="home-feed-heading" className="text-3xl font-bold tracking-tight">
            Your feed
          </h2>
          <p className="text-muted-foreground mt-1">
            Academic, community, professional and opportunity updates in one place.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm" className="gap-2 relative">
            <Link to="/notifications">
              <Bell className="h-4 w-4" />
              Notifications
              {isSignedIn && unreadCount > 0 && (
                <Badge className="ml-1 h-5 min-w-5 justify-center px-1.5">{unreadCount}</Badge>
              )}
            </Link>
          </Button>
          <FeedPreferencesDialog />
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-6" role="tablist" aria-label="Feed sections">
        <Button
          role="tab"
          aria-selected={active === "all"}
          variant={active === "all" ? "default" : "outline"}
          size="sm"
          onClick={() => setActive("all")}
        >
          All
          {isSignedIn && unreadCount > 0 && (
            <Badge variant="secondary" className="ml-1.5 h-5 min-w-5 justify-center px-1.5">
              {unreadCount}
            </Badge>
          )}
        </Button>
        {visibleModules.map((m) => {
          const Icon = m.icon;
          const moduleUnread = unreadByModule[m.key] ?? 0;
          return (
            <Button
              key={m.key}
              role="tab"
              aria-selected={active === m.key}
              variant={active === m.key ? "default" : "outline"}
              size="sm"
              className="gap-1.5"
              onClick={() => setActive(m.key)}
            >
              <Icon className="h-3.5 w-3.5" />
              {m.label}
              {isSignedIn && moduleUnread > 0 && (
                <Badge
                  variant="secondary"
                  className="ml-0.5 h-5 min-w-5 justify-center px-1.5"
                  aria-label={`${moduleUnread} unread in ${m.label}`}
                >
                  {moduleUnread}
                </Badge>
              )}
            </Button>
          );
        })}
      </div>

      {visibleModules.length === 0 && !prefsLoading ? (
        <div className="rounded-xl border border-dashed border-border/60 p-10 text-center">
          <Inbox className="h-8 w-8 mx-auto text-muted-foreground mb-3" />
          <p className="font-medium">No feed sections selected</p>
          <p className="text-sm text-muted-foreground mb-4">
            Pick the modules you care about to start seeing updates.
          </p>
          <FeedPreferencesDialog trigger={<Button size="sm">Choose sections</Button>} />
        </div>
      ) : isLoading || prefsLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <FeedCardSkeleton key={i} />
          ))}
        </div>
      ) : items.length > 0 ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((item) => (
              <FeedCard
                key={item.id}
                item={item}
                currentUserId={user?.id}
                onReport={
                  viewerIsAdmin
                    ? (targetItem) =>
                        setReportTarget({
                          targetType: "post",
                          targetId: targetItem.id,
                          targetUserId: targetItem.author_user_id ?? null,
                          communityId: targetItem.community_id ?? null,
                          label: targetItem.title,
                        })
                    : undefined
                }
                onBlockAuthor={
                  viewerIsAdmin
                    ? (targetItem) => {
                        if (targetItem.author_user_id) {
                          void blockUser(targetItem.author_user_id, targetItem.author_name);
                        }
                      }
                    : undefined
                }
              />
            ))}
          </div>

          <div ref={sentinelRef} aria-hidden className="h-px" />

          <div className="flex justify-center mt-6">
            {isFetchingNextPage ? (
              <span className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading more…
              </span>
            ) : hasNextPage ? (
              <Button variant="outline" size="sm" onClick={() => fetchNextPage()}>
                Load more
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">You're all caught up.</p>
            )}
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-dashed border-border/60 p-10 text-center">
          <Inbox className="h-8 w-8 mx-auto text-muted-foreground mb-3" />
          <p className="font-medium">Nothing here yet</p>
          <p className="text-sm text-muted-foreground">
            New posts, questions, updates and announcements will show up in these sections.
          </p>
        </div>
      )}

      {viewerIsAdmin && (
        <ReportDialog
          target={reportTarget}
          onOpenChange={(open) => {
            if (!open) setReportTarget(null);
          }}
        />
      )}
    </section>
  );
}
