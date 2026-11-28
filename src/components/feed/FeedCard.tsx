import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { KIND_LABEL, MODULE_MAP, moduleLabel, type FeedModuleKey } from "@/lib/feedModules";
import { ArrowUpRight, Ban, Flag, HelpCircle, Megaphone, MessageSquare, Zap } from "lucide-react";

export type FeedItem = {
  id: string;
  module: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  image_url: string | null;
  author_name: string | null;
  author_user_id?: string | null;
  community_id?: string | null;
  tags: string[] | null;
  created_at: string;
};

const KIND_ICON: Record<string, typeof MessageSquare> = {
  post: MessageSquare,
  question: HelpCircle,
  short: Zap,
  announcement: Megaphone,
};

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function FeedCard({
  item,
  className,
  currentUserId,
  onReport,
  onBlockAuthor,
}: {
  item: FeedItem;
  className?: string;
  currentUserId?: string | null;
  onReport?: (item: FeedItem) => void;
  onBlockAuthor?: (item: FeedItem) => void;
}) {
  const ModuleIcon = MODULE_MAP[item.module as FeedModuleKey]?.icon ?? MessageSquare;
  const KindIcon = KIND_ICON[item.kind] ?? MessageSquare;
  const isShort = item.kind === "short";
  const isAnnouncement = item.kind === "announcement";
  const author = item.author_name?.trim() || "IdeaHub+";
  const canModerateAuthor = Boolean(
    currentUserId && item.author_user_id && item.author_user_id !== currentUserId,
  );

  const mainContent = (
    <>
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <Badge variant="secondary" className="gap-1">
          <ModuleIcon className="h-3 w-3" />
          {moduleLabel(item.module)}
        </Badge>
        <Badge variant="outline" className="gap-1 text-muted-foreground">
          <KindIcon className="h-3 w-3" />
          {KIND_LABEL[item.kind] ?? item.kind}
        </Badge>
        <span className="ml-auto text-xs text-muted-foreground">{timeAgo(item.created_at)}</span>
      </div>

      <h3
        className={cn(
          "font-semibold leading-snug group-hover:text-primary transition-colors",
          isShort ? "text-base" : "text-lg",
        )}
      >
        {item.title}
      </h3>

      {item.body && (
        <p className={cn("text-sm text-muted-foreground mt-2", isShort ? "line-clamp-2" : "line-clamp-3")}>
          {item.body}
        </p>
      )}

      {item.image_url && (
        <img
          src={item.image_url}
          alt={item.title}
          loading="lazy"
          className="mt-3 w-full rounded-lg border border-border/60 object-cover max-h-48"
        />
      )}

      {item.tags && item.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-3">
          {item.tags.slice(0, 4).map((t) => (
            <span key={t} className="text-xs rounded-full bg-muted px-2 py-0.5 text-muted-foreground">
              #{t}
            </span>
          ))}
        </div>
      )}
    </>
  );

  return (
    <Card
      className={cn(
        "group flex flex-col justify-between h-full p-5 bg-card/60 border-border/60 transition-all hover:border-primary/40 hover:shadow-md",
        isAnnouncement && "border-primary/40 bg-primary/5",
        className,
      )}
    >
      <div>
        {item.link ? (
          <a
            href={item.link}
            className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
          >
            {mainContent}
          </a>
        ) : (
          mainContent
        )}
      </div>

      <div className="flex items-center gap-2 mt-4 pt-3 border-t border-border/50">
        <Avatar className="h-6 w-6">
          <AvatarFallback className="text-[10px]">{author.slice(0, 2).toUpperCase()}</AvatarFallback>
        </Avatar>
        <span className="text-xs text-muted-foreground truncate">{author}</span>
        <div className="ml-auto flex items-center gap-2">
          {canModerateAuthor && onReport && (
            <button
              type="button"
              onClick={() => onReport(item)}
              title="Report post"
              aria-label="Report post"
              className="p-1 text-muted-foreground hover:text-destructive transition-colors"
            >
              <Flag className="h-3.5 w-3.5" />
            </button>
          )}
          {canModerateAuthor && onBlockAuthor && (
            <button
              type="button"
              onClick={() => onBlockAuthor(item)}
              title={`Block ${author}`}
              aria-label={`Block ${author}`}
              className="p-1 text-muted-foreground hover:text-destructive transition-colors"
            >
              <Ban className="h-3.5 w-3.5" />
            </button>
          )}
          {item.link && (
            <a
              href={item.link}
              aria-label={`Open ${item.title}`}
              className="p-1 text-muted-foreground group-hover:text-primary"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>
    </Card>
  );
}

export function FeedCardSkeleton() {
  return (
    <Card className="h-40 p-5 bg-card/40 border-border/50 animate-pulse">
      <div className="h-4 w-24 bg-muted rounded mb-4" />
      <div className="h-4 w-3/4 bg-muted rounded mb-2" />
      <div className="h-3 w-full bg-muted rounded mb-1.5" />
      <div className="h-3 w-2/3 bg-muted rounded" />
    </Card>
  );
}
