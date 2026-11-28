import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useUserBlocks } from "@/hooks/useUserBlocks";
import { Ban, Loader2, UserCheck } from "lucide-react";

export function BlockedUsersSection() {
  const { blocks, isLoading, unblockUser } = useUserBlocks();
  const [unblockingId, setUnblockingId] = useState<string | null>(null);

  const handleUnblock = async (blockedId: string) => {
    setUnblockingId(blockedId);
    try {
      await unblockUser(blockedId);
    } finally {
      setUnblockingId(null);
    }
  };

  return (
    <Card id="blocked-users" className="p-6 border border-border bg-card space-y-4">
      <div>
        <h2 className="text-xl font-semibold flex items-center gap-2">
          <Ban className="w-5 h-5" />
          Blocked Users
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Blocking hides posts, comments, communities, and profiles in both directions. You can
          unblock anyone at any time.
        </p>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading blocked list...
        </div>
      ) : blocks.length === 0 ? (
        <p className="text-sm text-muted-foreground">You have not blocked any users.</p>
      ) : (
        <div className="divide-y divide-border rounded-md border border-border">
          {blocks.map((block) => (
            <div
              key={block.blocked_user_id}
              className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
            >
              <div>
                <p className="font-medium text-foreground">
                  Blocked member ({block.blocked_user_id.slice(-8)})
                </p>
                <p className="text-xs text-muted-foreground">
                  Blocked on {new Date(block.created_at).toLocaleDateString()}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleUnblock(block.blocked_user_id)}
                disabled={unblockingId === block.blocked_user_id}
                className="gap-1.5"
              >
                {unblockingId === block.blocked_user_id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <UserCheck className="w-3.5 h-3.5" />
                )}
                Unblock
              </Button>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
