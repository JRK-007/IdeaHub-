import { PageScaffold } from "@/components/PageScaffold";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useNotifications } from "@/hooks/useNotifications";
import { useFeedRealtime } from "@/hooks/useFeedRealtime";

import { toast } from "sonner";
import { FeedPreferencesDialog } from "@/components/feed/FeedPreferencesDialog";
import { moduleLabel } from "@/lib/feedModules";
import { AlertCircle, BellOff, Check, CheckCheck, Loader2, RefreshCw, Trash2 } from "lucide-react";

export default function Notifications() {
  const { notifications, unreadCount, isLoading, isError, refetch, isSignedIn, markRead, remove, clearAll } =
    useNotifications();
  useFeedRealtime();

  const handleClearAll = async () => {
    try {
      await clearAll.mutateAsync();
      toast.success("All notifications cleared");
    } catch {
      toast.error("Could not clear notifications. Please try again.");
    }
  };

  return (
    <PageScaffold
      title="Notifications"
      description="New items from the feed modules you follow."
      breadcrumbs={[{ label: "Notifications" }]}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <FeedPreferencesDialog />
          <Button
            size="sm"
            variant="outline"
            className="gap-2 text-destructive hover:text-destructive"
            disabled={!isSignedIn || notifications.length === 0 || clearAll.isPending}
            onClick={() => void handleClearAll()}
          >
            {clearAll.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
            Clear all
          </Button>
          <Button
            size="sm"
            className="gap-2"
            disabled={unreadCount === 0 || markRead.isPending}
            onClick={() => markRead.mutate(undefined)}
          >
            {markRead.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCheck className="h-4 w-4" />
            )}
            Mark all read
          </Button>
        </div>
      }
    >
      {!isSignedIn ? (
        <Card className="p-8 sm:p-10 text-center bg-card/50">
          <BellOff className="h-8 w-8 mx-auto text-muted-foreground mb-3" />
          <p className="font-medium">Sign in to see your notifications</p>
        </Card>
      ) : isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="h-20 animate-pulse bg-card/40" />
          ))}
        </div>
      ) : isError ? (
        <Card className="p-8 sm:p-10 text-center bg-card/50 space-y-3">
          <AlertCircle className="h-8 w-8 mx-auto text-destructive" />
          <p className="font-medium">Could not load notifications</p>
          <p className="text-sm text-muted-foreground">
            Check your connection and try again.
          </p>
          <Button variant="outline" size="sm" onClick={() => void refetch()} className="gap-2">
            <RefreshCw className="h-4 w-4" />
            Try Again
          </Button>
        </Card>
      ) : notifications.length === 0 ? (
        <Card className="p-8 sm:p-10 text-center bg-card/50">
          <BellOff className="h-8 w-8 mx-auto text-muted-foreground mb-3" />
          <p className="font-medium">You're all caught up</p>
          <p className="text-sm text-muted-foreground">
            New items in your selected feed modules will appear here.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {unreadCount > 0 && (
            <p className="text-sm text-muted-foreground">{unreadCount} unread</p>
          )}
          {notifications.map((n) => (
            <Card
              key={n.id}
              className={cn(
                "p-4 flex items-start gap-3 bg-card/50 transition-colors",
                !n.read_at && "border-primary/40 bg-primary/5",
              )}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <Badge variant="secondary">{moduleLabel(n.module)}</Badge>
                  {!n.read_at && <Badge className="h-5">New</Badge>}
                  <span className="text-xs text-muted-foreground">
                    {new Date(n.created_at).toLocaleString()}
                  </span>
                </div>
                {n.link ? (
                  <a href={n.link} className="font-medium hover:text-primary">
                    {n.title}
                  </a>
                ) : (
                  <p className="font-medium">{n.title}</p>
                )}
                {n.body && <p className="text-sm text-muted-foreground mt-1">{n.body}</p>}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {!n.read_at && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Mark as read"
                    onClick={() => markRead.mutate([n.id])}
                  >
                    <Check className="h-4 w-4" />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Delete notification"
                  onClick={() => remove.mutate(n.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </PageScaffold>
  );
}
