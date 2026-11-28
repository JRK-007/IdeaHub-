import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  COMMUNITY_GUIDELINES_RULES,
  CURRENT_GUIDELINES_VERSION,
  CURRENT_TERMS_VERSION,
  TERMS_SUMMARY_POINTS,
} from "@/lib/policies";
import { ExternalLink, Loader2, ShieldCheck } from "lucide-react";

interface PolicyAcceptanceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actionLabel?: string;
  isSubmitting?: boolean;
  onAccept: () => void;
}

export function PolicyAcceptanceDialog({
  open,
  onOpenChange,
  actionLabel = "continue",
  isSubmitting = false,
  onAccept,
}: PolicyAcceptanceDialogProps) {
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreeGuidelines, setAgreeGuidelines] = useState(false);

  useEffect(() => {
    if (open) {
      setAgreeTerms(false);
      setAgreeGuidelines(false);
    }
  }, [open]);

  const canSubmit = agreeTerms && agreeGuidelines && !isSubmitting;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Accept Terms &amp; Community Guidelines
          </DialogTitle>
          <DialogDescription>
            Before you {actionLabel}, please review and accept our Terms of Service (v
            {CURRENT_TERMS_VERSION}) and Community Guidelines (v{CURRENT_GUIDELINES_VERSION}).
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[300px] rounded-md border border-border bg-muted/30 p-4 text-sm">
          <div className="space-y-4">
            <div>
              <h3 className="font-semibold text-foreground mb-1.5">
                Community Guidelines (v{CURRENT_GUIDELINES_VERSION})
              </h3>
              <ul className="space-y-2 text-muted-foreground list-disc pl-5">
                {COMMUNITY_GUIDELINES_RULES.map((rule) => (
                  <li key={rule.title}>
                    <span className="font-medium text-foreground">{rule.title}:</span>{" "}
                    {rule.summary}
                  </li>
                ))}
              </ul>
            </div>

            <div className="border-t border-border pt-3">
              <h3 className="font-semibold text-foreground mb-1.5">
                Terms of Service Summary (v{CURRENT_TERMS_VERSION})
              </h3>
              <ul className="space-y-2 text-muted-foreground list-disc pl-5">
                {TERMS_SUMMARY_POINTS.map((point) => (
                  <li key={point.title}>
                    <span className="font-medium text-foreground">{point.title}:</span>{" "}
                    {point.summary}
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-1">
              <Link
                to="/safe-community"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
              >
                Read full Community Guidelines, Terms &amp; Reporting Help
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </ScrollArea>

        <div className="space-y-3 pt-1">
          <div className="flex items-start gap-2.5">
            <Checkbox
              id="accept-terms-checkbox"
              checked={agreeTerms}
              onCheckedChange={(checked) => setAgreeTerms(checked === true)}
            />
            <Label
              htmlFor="accept-terms-checkbox"
              className="text-sm leading-snug cursor-pointer font-normal"
            >
              I have read and accept the IdeaHub+{" "}
              <span className="font-medium text-foreground">Terms of Service</span> (v
              {CURRENT_TERMS_VERSION}).
            </Label>
          </div>

          <div className="flex items-start gap-2.5">
            <Checkbox
              id="accept-guidelines-checkbox"
              checked={agreeGuidelines}
              onCheckedChange={(checked) => setAgreeGuidelines(checked === true)}
            />
            <Label
              htmlFor="accept-guidelines-checkbox"
              className="text-sm leading-snug cursor-pointer font-normal"
            >
              I agree to follow the{" "}
              <span className="font-medium text-foreground">Community Guidelines</span> (v
              {CURRENT_GUIDELINES_VERSION}).
            </Label>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button type="button" onClick={onAccept} disabled={!canSubmit}>
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Accept &amp; Continue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
