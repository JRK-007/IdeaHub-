import { Button } from "@/components/ui/button";
import { Check, Loader2, AlertCircle, Save } from "lucide-react";
import { cn } from "@/lib/utils";

export type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error";

interface SectionSaveButtonProps {
  status: SaveStatus;
  onSave: () => void;
  className?: string;
}

const SectionSaveButton = ({ status, onSave, className }: SectionSaveButtonProps) => {
  const disabled = status === "idle" || status === "saved" || status === "saving";

  const content = (() => {
    switch (status) {
      case "saving":
        return (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Saving...
          </>
        );
      case "saved":
        return (
          <>
            <Check className="w-4 h-4" />
            Saved
          </>
        );
      case "error":
        return (
          <>
            <AlertCircle className="w-4 h-4" />
            Retry
          </>
        );
      case "dirty":
        return (
          <>
            <Save className="w-4 h-4" />
            Save Changes
          </>
        );
      default:
        return (
          <>
            <Check className="w-4 h-4" />
            Saved
          </>
        );
    }
  })();

  return (
    <Button
      type="button"
      onClick={onSave}
      disabled={disabled}
      className={cn(
        "gap-2 rounded-full px-5 transition-all duration-200",
        status === "saved" && "bg-green-500/15 text-green-500 border border-green-500/30 hover:bg-green-500/20",
        status === "error" && "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        status === "dirty" && "bg-primary text-primary-foreground hover:brightness-110 hover:scale-[1.02]",
        className,
      )}
      variant={status === "saved" || status === "error" ? "outline" : "default"}
      aria-live="polite"
    >
      {content}
    </Button>
  );
};

export default SectionSaveButton;
