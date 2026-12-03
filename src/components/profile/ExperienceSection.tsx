import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Briefcase, AlertTriangle, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import SectionSaveButton from "@/components/SectionSaveButton";
import { useSectionSave } from "@/hooks/useSectionSave";
import { useToast } from "@/components/ui/use-toast";
import { useCallback, useMemo } from "react";

export interface ExperienceItem {
  title: string;
  company: string;
  start: string;
  end: string;
  description: string;
}

const EMPTY: ExperienceItem = {
  title: "",
  company: "",
  start: "",
  end: "",
  description: "",
};

interface Props {
  userId: string;
  initial: ExperienceItem[];
}

function normalizeExperienceKey(item: ExperienceItem): string {
  return [
    item.title.trim().replace(/\s+/g, " ").toLowerCase(),
    item.company.trim().replace(/\s+/g, " ").toLowerCase(),
    item.start.trim().toLowerCase(),
    item.end.trim().toLowerCase(),
  ].join("|");
}

function deduplicateExperience(items: ExperienceItem[]): ExperienceItem[] {
  const seen = new Set<string>();
  const out: ExperienceItem[] = [];
  for (const item of items) {
    const k = normalizeExperienceKey(item);
    if (!k.replace(/\|/g, "")) continue;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out;
}

const ExperienceSection = ({ userId, initial }: Props) => {
  const { toast } = useToast();

  const saver = useCallback(
    async (val: ExperienceItem[]) => {
      const cleaned = val.filter(
        (e) => e.title.trim() || e.company.trim() || e.description.trim(),
      );
      const deduped = deduplicateExperience(cleaned);
      const skipped = cleaned.length - deduped.length;
      const { error } = await supabase
        .from("profiles")
        .update({ experience: deduped } as never)
        .eq("user_id", userId);
      if (error) throw error;
      if (skipped > 0) {
        toast({
          title: `Duplicate experience ${skipped === 1 ? "entry" : "entries"} skipped`,
          description: `Kept ${deduped.length} unique experience ${deduped.length === 1 ? "record" : "records"}.`,
        });
      }
    },
    [userId, toast],
  );

  const { value, setValue, reset, save, status } = useSectionSave<ExperienceItem[]>(
    initial,
    saver,
    { label: "Experience" },
  );

  const duplicateIndices = useMemo(() => {
    const seen = new Set<string>();
    const dups = new Set<number>();
    value.forEach((item, idx) => {
      const k = normalizeExperienceKey(item);
      if (!k.replace(/\|/g, "")) return;
      if (seen.has(k)) dups.add(idx);
      else seen.add(k);
    });
    return dups;
  }, [value]);

  const update = (i: number, patch: Partial<ExperienceItem>) =>
    setValue((prev) => prev.map((e, idx) => (idx === i ? { ...e, ...patch } : e)));

  const handleRemoveDuplicates = async () => {
    const cleaned = value.filter(
      (e) => e.title.trim() || e.company.trim() || e.description.trim(),
    );
    const deduped = deduplicateExperience(cleaned);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ experience: deduped } as never)
        .eq("user_id", userId);
      if (error) throw error;
      reset(deduped);
      toast({
        title: "Duplicates removed",
        description: `Kept ${deduped.length} unique experience ${deduped.length === 1 ? "entry" : "entries"}.`,
      });
    } catch (err) {
      toast({
        title: "Could not remove duplicates",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <Card className="p-6 bg-card/50 backdrop-blur-sm border-border/50">
      <div className="flex items-start justify-between gap-4 mb-4 flex-wrap">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2 text-foreground">
            <Briefcase className="w-5 h-5" />
            Experience
            {value.length > 0 && (
              <Badge variant="secondary" className="text-xs font-normal">
                {value.length} saved
              </Badge>
            )}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Roles, projects, or notable work you've done.
          </p>
        </div>
        <SectionSaveButton status={status} onSave={save} />
      </div>

      {duplicateIndices.size > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              You entered identical experience details multiple times ({duplicateIndices.size} duplicate{" "}
              {duplicateIndices.size === 1 ? "entry" : "entries"} found).
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleRemoveDuplicates}
            className="h-7 border-amber-500/40 bg-amber-500/10 text-amber-100 hover:bg-amber-500/20 gap-1.5"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Remove Duplicates
          </Button>
        </div>
      )}

      <div className="space-y-4">
        {value.length === 0 && (
          <p className="text-sm text-muted-foreground italic">
            No experience added yet.
          </p>
        )}
        {value.map((item, i) => {
          const isDup = duplicateIndices.has(i);
          return (
            <div
              key={i}
              className={`p-4 rounded-lg border space-y-3 ${
                isDup
                  ? "border-amber-500/50 bg-amber-500/5"
                  : "border-border/60 bg-background/40"
              }`}
            >
              {(item.title || item.company || isDup) && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground truncate">
                    {[item.title, item.company].filter(Boolean).join(" — ") || "Experience entry"}
                  </span>
                  {isDup && (
                    <Badge variant="outline" className="border-amber-500/50 text-amber-300 text-[10px]">
                      Duplicate entry
                    </Badge>
                  )}
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs text-muted-foreground">Title</Label>
                  <Input
                    value={item.title}
                    onChange={(e) => update(i, { title: e.target.value })}
                    placeholder="Software Engineer"
                    className="bg-background text-foreground"
                    maxLength={100}
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Company</Label>
                  <Input
                    value={item.company}
                    onChange={(e) => update(i, { company: e.target.value })}
                    placeholder="Acme Inc."
                    className="bg-background text-foreground"
                    maxLength={100}
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Start</Label>
                  <Input
                    value={item.start}
                    onChange={(e) => update(i, { start: e.target.value })}
                    placeholder="Jan 2022"
                    className="bg-background text-foreground"
                    maxLength={30}
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">End</Label>
                  <Input
                    value={item.end}
                    onChange={(e) => update(i, { end: e.target.value })}
                    placeholder="Present"
                    className="bg-background text-foreground"
                    maxLength={30}
                  />
                </div>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Description</Label>
                <Textarea
                  value={item.description}
                  onChange={(e) => update(i, { description: e.target.value })}
                  placeholder="What you built, shipped, or led."
                  className="bg-background text-foreground min-h-[80px]"
                  maxLength={500}
                />
              </div>
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setValue((prev) => prev.filter((_, idx) => idx !== i))}
                  className="text-muted-foreground hover:text-destructive gap-2"
                >
                  <Trash2 className="w-4 h-4" /> Delete
                </Button>
              </div>
            </div>
          );
        })}

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setValue((prev) => [...prev, { ...EMPTY }])}
          className="gap-2"
          disabled={value.length >= 15}
        >
          <Plus className="w-4 h-4" /> Add experience
        </Button>
      </div>
    </Card>
  );
};

export default ExperienceSection;
