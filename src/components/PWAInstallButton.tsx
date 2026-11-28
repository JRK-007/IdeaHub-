import { useState } from "react";
import { Download, Share } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { usePWAInstall } from "@/hooks/usePWAInstall";

interface PWAInstallButtonProps {
  className?: string;
  variant?: "default" | "outline" | "ghost" | "secondary";
  size?: "default" | "sm" | "lg" | "icon";
  fullWidth?: boolean;
}

export function PWAInstallButton({
  className,
  variant = "outline",
  size = "sm",
  fullWidth = false,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <Button
        type="button"
        variant={variant}
        size={size}
        onClick={() => void install()}
        className={`gap-1.5 ${fullWidth ? "w-full justify-start" : ""} ${className ?? ""}`}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>Install App</span>
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button
          type="button"
          variant={variant}
          size={size}
          onClick={() => setShowIOSGuide(true)}
          className={`gap-1.5 ${fullWidth ? "w-full justify-start" : ""} ${className ?? ""}`}
        >
          <Share className="h-4 w-4 shrink-0" />
          <span>Install App</span>
        </Button>

        <Dialog open={showIOSGuide} onOpenChange={setShowIOSGuide}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Install IdeaHub Plus</DialogTitle>
              <DialogDescription>
                Add IdeaHub Plus to your iPhone or iPad Home Screen for quick standalone access.
              </DialogDescription>
            </DialogHeader>
            <ol className="list-decimal pl-5 space-y-2 text-sm text-muted-foreground">
              <li>
                Tap the <strong className="text-foreground">Share</strong> icon in Safari&apos;s toolbar.
              </li>
              <li>
                Scroll down and tap <strong className="text-foreground">Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong className="text-foreground">Add</strong> to finish installing.
              </li>
            </ol>
            <DialogFooter>
              <Button type="button" onClick={() => setShowIOSGuide(false)} className="w-full sm:w-auto">
                Got it
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  return null;
}
