import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { ALL_MODULE_KEYS, FEED_MODULES, type FeedModuleKey } from "@/lib/feedModules";
import { useFeedPreferences } from "@/hooks/useFeedPreferences";
import { Bell, Loader2, SlidersHorizontal } from "lucide-react";

export function FeedPreferencesDialog({ trigger }: { trigger?: React.ReactNode }) {
  const { preferences, save, isSignedIn } = useFeedPreferences();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState<FeedModuleKey[]>(preferences.enabled_modules);
  const [notify, setNotify] = useState<FeedModuleKey[]>(preferences.notify_modules);

  useEffect(() => {
    if (open) {
      setEnabled(preferences.enabled_modules);
      setNotify(preferences.notify_modules);
    }
  }, [open, preferences]);

  const toggle = (
    list: FeedModuleKey[],
    setList: (v: FeedModuleKey[]) => void,
    key: FeedModuleKey,
    on: boolean,
  ) => setList(on ? [...new Set([...list, key])] : list.filter((k) => k !== key));

  const onSave = async () => {
    try {
      await save.mutateAsync({ enabled_modules: enabled, notify_modules: notify });
      toast({ title: "Feed preferences saved" });
      setOpen(false);
    } catch (err: unknown) {
      toast({
        title: "Could not save preferences",
        description: err instanceof Error ? err.message : String(err),
        variant: "destructive",
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline" size="sm" className="gap-2">
            <SlidersHorizontal className="h-4 w-4" /> Customize feed
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Feed preferences</DialogTitle>
          <DialogDescription>
            Choose which sections appear on your Home feed and which ones notify you about new items.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
            <span>Module</span>
            <span className="flex items-center gap-6">
              <span>Show</span>
              <span className="inline-flex items-center gap-1">
                <Bell className="h-3 w-3" /> Notify
              </span>
            </span>
          </div>

          {FEED_MODULES.map((m) => {
            const Icon = m.icon;
            const isOn = enabled.includes(m.key);
            return (
              <div
                key={m.key}
                className="flex items-start gap-3 rounded-lg border border-border/60 bg-card/40 p-3"
              >
                <Icon className="h-4 w-4 mt-0.5 text-primary shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{m.label}</p>
                  <p className="text-xs text-muted-foreground">{m.description}</p>
                </div>
                <div className="flex items-center gap-6 pt-1">
                  <Switch
                    checked={isOn}
                    aria-label={`Show ${m.label} on Home`}
                    onCheckedChange={(v) => toggle(enabled, setEnabled, m.key, v)}
                  />
                  <Switch
                    checked={notify.includes(m.key)}
                    disabled={!isOn}
                    aria-label={`Notify me about ${m.label}`}
                    onCheckedChange={(v) => toggle(notify, setNotify, m.key, v)}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <div className="flex gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setEnabled([...ALL_MODULE_KEYS]);
                setNotify([...ALL_MODULE_KEYS]);
              }}
            >
              Select all
            </Button>
            <Button variant="ghost" size="sm" onClick={() => { setEnabled([]); setNotify([]); }}>
              Clear all
            </Button>
          </div>
          <Button onClick={onSave} disabled={save.isPending || !isSignedIn}>
            {save.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {isSignedIn ? "Save preferences" : "Sign in to save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
