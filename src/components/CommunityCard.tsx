import { Link } from "react-router-dom";
import { Flag, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ListedCommunity } from "@/hooks/useRankedCommunities";

interface Props {
  community: ListedCommunity & { matched?: string[] };
  onReport?: () => void;
}

export function CommunityCard({ community, onReport }: Props) {
  return (
    <Card className="p-5 sm:p-6 bg-card border-border flex flex-col justify-between gap-4 min-w-0">
      <div className="space-y-2 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold text-lg leading-snug break-words min-w-0">{community.name}</h3>
          {onReport && (
            <Button
              size="icon"
              variant="ghost"
              title={`Report ${community.name}`}
              aria-label={`Report ${community.name}`}
              onClick={onReport}
              className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
            >
              <Flag className="w-4 h-4" />
            </Button>
          )}
        </div>
        {community.category && <Badge variant="secondary">{community.category}</Badge>}
        {community.description && (
          <p className="text-sm text-muted-foreground break-words">
            <span className="font-medium text-foreground">About: </span>
            {community.description}
          </p>
        )}
        {community.purpose && community.purpose !== community.description && (
          <p className="text-xs text-muted-foreground break-words">
            <span className="font-medium text-foreground">What it&apos;s for: </span>
            {community.purpose}
          </p>
        )}
        {!!community.matched?.length && (
          <p className="text-xs font-medium text-primary break-words">
            Matches your interest: {community.matched.join(", ")}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50">
        <span className="text-xs text-muted-foreground flex items-center gap-1">
          <Users className="w-3.5 h-3.5" />
          {community.member_count} {community.member_count === 1 ? "member" : "members"}
        </span>
        <Button asChild size="sm" variant="outline">
          <Link to={`/community/${community.id}`}>Open</Link>
        </Button>
      </div>
    </Card>
  );
}
