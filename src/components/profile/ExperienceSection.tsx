import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Plus, Trash2, Briefcase } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import SectionSaveButton from "@/components/SectionSaveButton";
import { useSectionSave } from "@/hooks/useSectionSave";
import { useCallback } from "react";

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

const ExperienceSection = ({ userId, initial }: Props) => {
  const saver = useCallback(
    async (val: ExperienceItem[]) => {
      const cleaned = val.filter(
        (e) => e.title.trim() || e.company.trim() || e.description.trim(),
      );
      const { error } = await supabase
        .from("profiles")
        .update({ experience: cleaned } as never)
        .eq("user_id", userId);
      if (error) throw error;
    },
    [userId],
  );

  const { value, setValue, save, status } = useSectionSave<ExperienceItem[]>(
    initial,
    saver,
    { label: "Experience" },
  );

  const update = (i: number, patch: Partial<ExperienceItem>) =>
    setValue((prev) => prev.map((e, idx) => (idx === i ? { ...e, ...patch } : e)));

  return (
    <Card className="p-6 bg-card/50 backdrop-blur-sm border-border/50">
      <div className="flex items-start justify-between gap-4 mb-4 flex-wrap">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2 text-foreground">
            <Briefcase className="w-5 h-5" />
            Experience
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Roles, projects, or notable work you've done.
          </p>
        </div>
        <SectionSaveButton status={status} onSave={save} />
      </div>

      <div className="space-y-4">
        {value.length === 0 && (
          <p className="text-sm text-muted-foreground italic">
            No experience added yet.
          </p>
        )}
        {value.map((item, i) => (
          <div
            key={i}
            className="p-4 rounded-lg border border-border/60 bg-background/40 space-y-3"
          >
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
                <Trash2 className="w-4 h-4" /> Remove
              </Button>
            </div>
          </div>
        ))}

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
