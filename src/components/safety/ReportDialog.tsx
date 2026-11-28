import { useEffect, useState } from "react";
import { useUser } from "@clerk/clerk-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { REPORT_REASONS } from "@/lib/policies";
import { useUserBlocks } from "@/hooks/useUserBlocks";
import { Flag, Loader2 } from "lucide-react";

export type ReportTargetType = "post" | "comment" | "user" | "community" | "study_material";

export interface ReportTarget {
  targetType: ReportTargetType;
  targetId: string;
  targetUserId?: string | null;
  communityId?: string | null;
  label?: string;
}

interface ReportDialogProps {
  target: ReportTarget | null;
  onOpenChange: (open: boolean) => void;
  onReported?: (target: ReportTarget, alsoBlocked: boolean) => void;
}

const TARGET_NOUN: Record<ReportTargetType, string> = {
  post: "post",
  comment: "comment",
  user: "user",
  community: "community",
  study_material: "study material",
};

export function ReportDialog({ target, onOpenChange, onReported }: ReportDialogProps) {
  const { user } = useUser();
  const { toast } = useToast();
  const { blockUser, isBlocked } = useUserBlocks();

  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [details, setDetails] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const targetOwnerId =
    target?.targetUserId ?? (target?.targetType === "user" ? target.targetId : null);
  const canBlockAuthor = Boolean(
    user?.id &&
      targetOwnerId &&
      targetOwnerId !== user.id &&
      !isBlocked(targetOwnerId),
  );

  useEffect(() => {
    if (target) {
      setReason(REPORT_REASONS[0]);
      setDetails("");
      setAlsoBlock(false);
    }
  }, [target]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || !user?.id) {
      toast({
        title: "Sign in required",
        description: "Please sign in to submit a report.",
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.from("content_reports").insert({
        reporter_user_id: user.id,
        target_type: target.targetType,
        target_id: target.targetId,
        target_user_id: targetOwnerId,
        community_id: target.communityId ?? (target.targetType === "community" ? target.targetId : null),
        reason,
        details: details.trim() ? details.trim() : null,
      });

      if (error) {
        if (error.code === "23505") {
          toast({
            title: "Already reported",
            description: "You already have an open report for this item. Moderators will review it.",
          });
          if (alsoBlock && canBlockAuthor && targetOwnerId) {
            await blockUser(targetOwnerId, target.label);
          }
          onReported?.(target, alsoBlock && Boolean(canBlockAuthor));
          onOpenChange(false);
          return;
        }
        throw error;
      }

      if (alsoBlock && canBlockAuthor && targetOwnerId) {
        await blockUser(targetOwnerId, target.label);
      }

      toast({
        title: "Report submitted",
        description: "Thank you. Our moderation team will review this report.",
      });
      onReported?.(target, alsoBlock && Boolean(canBlockAuthor));
      onOpenChange(false);
    } catch (err) {
      toast({
        title: "Could not submit report",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={Boolean(target)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flag className="h-4 w-4 text-destructive" />
            Report {target ? TARGET_NOUN[target.targetType] : "content"}
          </DialogTitle>
          <DialogDescription>
            {target?.label
              ? `Reporting "${target.label}". Reports are confidential and reviewed by moderators.`
              : "Help keep IdeaHub+ safe. Reports are confidential and reviewed by moderators."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="report-reason">Reason *</Label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger id="report-reason">
                <SelectValue placeholder="Select a reason" />
              </SelectTrigger>
              <SelectContent>
                {REPORT_REASONS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="report-details">Additional context (optional)</Label>
            <Textarea
              id="report-details"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Share what happened or any relevant details (max 1000 characters)..."
              maxLength={1000}
              rows={3}
            />
            <p className="text-xs text-muted-foreground">{details.length}/1000</p>
          </div>

          {canBlockAuthor && (
            <div className="flex items-start gap-2.5 rounded-md border border-border bg-muted/30 p-3">
              <Checkbox
                id="report-also-block"
                checked={alsoBlock}
                onCheckedChange={(checked) => setAlsoBlock(checked === true)}
              />
              <Label
                htmlFor="report-also-block"
                className="text-xs leading-relaxed cursor-pointer font-normal text-muted-foreground"
              >
                Also block this user so neither of you sees the other&apos;s posts, comments, or
                profile.
              </Label>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={submitting}>
              {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Submit Report
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
