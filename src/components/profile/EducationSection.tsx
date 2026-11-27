import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Plus, Trash2, GraduationCap } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import SectionSaveButton from "@/components/SectionSaveButton";
import { useSectionSave } from "@/hooks/useSectionSave";
import { useCallback } from "react";

export interface EducationItem {
  school: string;
  degree: string;
  field: string;
  start: string;
  end: string;
}

const EMPTY: EducationItem = {
  school: "",
  degree: "",
  field: "",
  start: "",
  end: "",
};

interface Props {
  userId: string;
  initial: EducationItem[];
}

const EducationSection = ({ userId, initial }: Props) => {
  const saver = useCallback(
    async (val: EducationItem[]) => {
      const cleaned = val.filter(
        (e) => e.school.trim() || e.degree.trim() || e.field.trim(),
      );
      const { error } = await supabase
        .from("profiles")
        .update({ education: cleaned } as never)
        .eq("user_id", userId);
      if (error) throw error;
    },
    [userId],
  );

  const { value, setValue, save, status } = useSectionSave<EducationItem[]>(
    initial,
    saver,
    { label: "Education" },
  );

  const update = (i: number, patch: Partial<EducationItem>) =>
    setValue((prev) => prev.map((e, idx) => (idx === i ? { ...e, ...patch } : e)));

  return (
    <Card className="p-6 bg-card/50 backdrop-blur-sm border-border/50">
      <div className="flex items-start justify-between gap-4 mb-4 flex-wrap">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2 text-foreground">
            <GraduationCap className="w-5 h-5" />
            Education
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Schools, degrees, and programs.
          </p>
        </div>
        <SectionSaveButton status={status} onSave={save} />
      </div>

      <div className="space-y-4">
        {value.length === 0 && (
          <p className="text-sm text-muted-foreground italic">
            No education added yet.
          </p>
        )}
        {value.map((item, i) => (
          <div
            key={i}
            className="p-4 rounded-lg border border-border/60 bg-background/40 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground">School</Label>
                <Input
                  value={item.school}
                  onChange={(e) => update(i, { school: e.target.value })}
                  placeholder="Stanford University"
                  className="bg-background text-foreground"
                  maxLength={120}
                />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Degree</Label>
                <Input
                  value={item.degree}
                  onChange={(e) => update(i, { degree: e.target.value })}
                  placeholder="B.S."
                  className="bg-background text-foreground"
                  maxLength={80}
                />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Field of study</Label>
                <Input
                  value={item.field}
                  onChange={(e) => update(i, { field: e.target.value })}
                  placeholder="Computer Science"
                  className="bg-background text-foreground"
                  maxLength={120}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs text-muted-foreground">Start</Label>
                  <Input
                    value={item.start}
                    onChange={(e) => update(i, { start: e.target.value })}
                    placeholder="2018"
                    className="bg-background text-foreground"
                    maxLength={30}
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">End</Label>
                  <Input
                    value={item.end}
                    onChange={(e) => update(i, { end: e.target.value })}
                    placeholder="2022"
                    className="bg-background text-foreground"
                    maxLength={30}
                  />
                </div>
              </div>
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
          disabled={value.length >= 10}
        >
          <Plus className="w-4 h-4" /> Add education
        </Button>
      </div>
    </Card>
  );
};

export default EducationSection;
