import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Upload, ImageIcon, Loader2, Check, AlertCircle, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/components/ui/use-toast";
import { useEffect, useRef, useState } from "react";
import type { SaveStatus } from "@/components/SectionSaveButton";
import { usePolicyAcceptance } from "@/hooks/usePolicyAcceptance";
import { PolicyAcceptanceDialog } from "@/components/safety/PolicyAcceptanceDialog";
import { cn } from "@/lib/utils";

interface Props {
  userId: string;
  initialPath: string | null;
}

const CoverImageSection = ({ userId, initialPath }: Props) => {
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [path, setPath] = useState<string | null>(initialPath);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const savedTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const {
    gateOpen,
    setGateOpen,
    pendingActionLabel,
    acceptPolicies,
    isAccepting,
    requirePolicyAcceptance,
  } = usePolicyAcceptance();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!path) {
        setPreviewUrl(null);
        return;
      }
      const { data } = await supabase.storage
        .from("avatars")
        .createSignedUrl(path, 60 * 60);
      if (!cancelled) setPreviewUrl(data?.signedUrl ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [path]);

  const flashSaved = () => {
    setStatus("saved");
    if (savedTimeout.current) clearTimeout(savedTimeout.current);
    savedTimeout.current = setTimeout(() => setStatus("idle"), 3000);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast({
        title: "File too large",
        description: "Cover image must be under 5MB.",
        variant: "destructive",
      });
      return;
    }
    setStatus("saving");
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const newPath = `${userId}/cover-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("avatars")
        .upload(newPath, file, { upsert: true, contentType: file.type });
      if (upErr) throw upErr;
      const { error: updErr } = await supabase
        .from("profiles")
        .update({ cover_url: newPath } as never)
        .eq("user_id", userId);
      if (updErr) throw updErr;
      setPath(newPath);
      flashSaved();
      toast({ title: "✓ Cover image saved", duration: 3000 });
    } catch (err) {
      console.error("Cover upload failed", err);
      setStatus("error");
      const msg =
        err && typeof err === "object"
          ? ((err as { message?: string; hint?: string; details?: string }).message ??
            (err as { hint?: string }).hint ??
            (err as { details?: string }).details ??
            String(err))
          : String(err);
      toast({
        title: "Save failed",
        description: msg,
        variant: "destructive",
      });
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleRemove = async () => {
    setStatus("saving");
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ cover_url: null } as never)
        .eq("user_id", userId);
      if (error) throw error;
      setPath(null);
      flashSaved();
    } catch (err) {
      console.error("Cover remove failed", err);
      setStatus("error");
      const msg = err instanceof Error ? err.message : String(err);
      toast({
        title: "Save failed",
        description: msg,
        variant: "destructive",
      });
    }
  };

  return (
    <Card className="p-6 bg-card/50 backdrop-blur-sm border-border/50">
      <div className="flex items-start justify-between gap-4 mb-4 flex-wrap">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2 text-foreground">
            <ImageIcon className="w-5 h-5" />
            Cover Image
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Shown as the banner on your public profile.
          </p>
        </div>
        <StatusChip status={status} />
      </div>

      <div className="relative w-full aspect-[3/1] rounded-lg overflow-hidden border border-border/60 bg-background/40 mb-4">
        {previewUrl ? (
          <img src={previewUrl} alt="Cover" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-muted-foreground">
            <ImageIcon className="w-10 h-10 opacity-40" />
          </div>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleUpload}
      />
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            void requirePolicyAcceptance("upload a cover image", () => {
              inputRef.current?.click();
            })
          }
          disabled={status === "saving"}
          className="gap-2"
        >
          {status === "saving" ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Upload className="w-4 h-4" />
          )}
          {path ? "Replace Cover" : "Upload Cover"}
        </Button>
        {path && (
          <Button
            type="button"
            variant="ghost"
            onClick={handleRemove}
            disabled={status === "saving"}
            className="gap-2 text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="w-4 h-4" /> Remove
          </Button>
        )}
      </div>
      <PolicyAcceptanceDialog
        open={gateOpen}
        onOpenChange={setGateOpen}
        actionLabel={pendingActionLabel}
        isSubmitting={isAccepting}
        onAccept={acceptPolicies}
      />
    </Card>
  );
};

const StatusChip = ({ status }: { status: SaveStatus }) => {
  if (status === "idle") return null;
  const map = {
    saving: {
      icon: <Loader2 className="w-3.5 h-3.5 animate-spin" />,
      label: "Saving...",
      cls: "bg-primary/15 text-primary border-primary/30",
    },
    saved: {
      icon: <Check className="w-3.5 h-3.5" />,
      label: "Saved",
      cls: "bg-green-500/15 text-green-500 border-green-500/30",
    },
    error: {
      icon: <AlertCircle className="w-3.5 h-3.5" />,
      label: "Error",
      cls: "bg-destructive/15 text-destructive border-destructive/30",
    },
    dirty: {
      icon: <AlertCircle className="w-3.5 h-3.5" />,
      label: "Unsaved",
      cls: "bg-yellow-500/15 text-yellow-500 border-yellow-500/30",
    },
  } as const;
  const item = map[status as Exclude<SaveStatus, "idle">];
  return (
    <div
      className={cn(
        "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border",
        item.cls,
      )}
    >
      {item.icon}
      {item.label}
    </div>
  );
};

export default CoverImageSection;
export { StatusChip };
