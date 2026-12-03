import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, GraduationCap, AlertTriangle, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import SectionSaveButton from "@/components/SectionSaveButton";
import { useSectionSave } from "@/hooks/useSectionSave";
import { useToast } from "@/components/ui/use-toast";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  deduplicateEducationList,
  findDuplicateEducationIndices,
  formatEducationSummary,
  normalizeEducationKey,
} from "@/lib/educationDedup";

export interface EducationItem {
  school: string;
  degree: string;
  field: string;
  start: string;
  end: string;
}

interface LinkedEducationRow {
  id: string;
  degree: string | null;
  class: string | null;
  department: string | null;
  graduation_year: number | null;
  is_current: boolean;
  institutions: { name: string | null } | null;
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
  const { toast } = useToast();
  const [linkedRows, setLinkedRows] = useState<LinkedEducationRow[]>([]);
  const [deletingLinkedId, setDeletingLinkedId] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    supabase
      .from("user_education")
      .select("id, degree, class, department, graduation_year, is_current, institutions(name)")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        if (cancelled) return;
        setLinkedRows((data as unknown as LinkedEducationRow[]) ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const saver = useCallback(
    async (val: EducationItem[]) => {
      const cleaned = val.filter(
        (e) => e.school.trim() || e.degree.trim() || e.field.trim(),
      );
      const deduped = deduplicateEducationList(cleaned);
      const skipped = cleaned.length - deduped.length;
      const { error } = await supabase
        .from("profiles")
        .update({ education: deduped } as never)
        .eq("user_id", userId);
      if (error) throw error;
      if (skipped > 0) {
        toast({
          title: `Duplicate education ${skipped === 1 ? "entry" : "entries"} skipped`,
          description: `Kept ${deduped.length} unique education ${deduped.length === 1 ? "record" : "records"}.`,
        });
      }
    },
    [userId, toast],
  );

  const { value, setValue, reset, save, status } = useSectionSave<EducationItem[]>(
    initial,
    saver,
    { label: "Education" },
  );

  const duplicateIndices = useMemo(() => new Set(findDuplicateEducationIndices(value)), [value]);

  const linkedKeys = useMemo(() => {
    const keys = new Map<string, string>();
    for (const r of linkedRows) {
      const k = normalizeEducationKey({
        school: r.institutions?.name ?? "",
        degree: r.degree ?? r.class ?? "",
        field: r.department ?? "",
        end: r.graduation_year ? String(r.graduation_year) : "",
      });
      if (k.replace(/\|/g, "")) keys.set(k, r.id);
    }
    return keys;
  }, [linkedRows]);

  const crossDuplicateIndices = useMemo(() => {
    const set = new Set<number>();
    value.forEach((item, idx) => {
      const k = normalizeEducationKey(item);
      if (k.replace(/\|/g, "") && linkedKeys.has(k)) {
        set.add(idx);
      }
    });
    return set;
  }, [value, linkedKeys]);

  const totalDuplicates = duplicateIndices.size;

  const update = (i: number, patch: Partial<EducationItem>) =>
    setValue((prev) => prev.map((e, idx) => (idx === i ? { ...e, ...patch } : e)));

  const handleDeleteEntry = async (index: number) => {
    const next = value.filter((_, idx) => idx !== index);
    setValue(next);
    toast({
      title: "Education entry removed",
      description: "Changes will be saved automatically or click Save.",
    });
  };

  const handleRemoveDuplicates = async () => {
    const cleaned = value.filter((e) => e.school.trim() || e.degree.trim() || e.field.trim());
    const deduped = deduplicateEducationList(cleaned);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ education: deduped } as never)
        .eq("user_id", userId);
      if (error) throw error;
      reset(deduped);
      toast({
        title: "Duplicates removed",
        description: `Kept ${deduped.length} unique education ${deduped.length === 1 ? "entry" : "entries"}.`,
      });
    } catch (err) {
      toast({
        title: "Could not remove duplicates",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleDeleteLinked = async (rowId: string) => {
    setDeletingLinkedId(rowId);
    try {
      const { error } = await supabase
        .from("user_education")
        .delete()
        .eq("id", rowId)
        .eq("user_id", userId);
      if (error) throw error;
      setLinkedRows((prev) => prev.filter((r) => r.id !== rowId));
      toast({ title: "Institution record deleted" });
    } catch (err) {
      toast({
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Could not delete entry.",
        variant: "destructive",
      });
    } finally {
      setDeletingLinkedId(null);
    }
  };

  const handleAddEducation = () => {
    if (totalDuplicates > 0) {
      toast({
        title: "Duplicate details present",
        description: "Review or remove the duplicate education entry before adding another.",
        variant: "destructive",
      });
    }
    setValue((prev) => [...prev, { ...EMPTY }]);
  };

  return (
    <Card className="p-6 bg-card/50 backdrop-blur-sm border-border/50">
      <div className="flex items-start justify-between gap-4 mb-4 flex-wrap">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2 text-foreground">
            <GraduationCap className="w-5 h-5" />
            Education
            {(value.length + linkedRows.length) > 0 && (
              <Badge variant="secondary" className="text-xs font-normal">
                {value.length + linkedRows.length} saved
              </Badge>
            )}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Schools, degrees, and programs. Duplicate entries are flagged automatically.
          </p>
        </div>
        <SectionSaveButton status={status} onSave={save} />
      </div>

      {totalDuplicates > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              You entered identical education details {totalDuplicates + 1} times ({totalDuplicates} duplicate{" "}
              {totalDuplicates === 1 ? "entry" : "entries"} found).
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

      {linkedRows.length > 0 && (
        <div className="mb-4 space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Verified / Onboarding Institution Records
          </p>
          {linkedRows.map((row) => {
            const label = formatEducationSummary({
              school: row.institutions?.name ?? "Institution",
              degree: row.degree ?? row.class ?? "",
              field: row.department ?? "",
              end: row.graduation_year ? String(row.graduation_year) : "",
            });
            return (
              <div
                key={row.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/50 px-3.5 py-2.5 text-sm"
              >
                <div className="min-w-0">
                  <div className="font-medium text-foreground truncate">{label}</div>
                  <div className="text-xs text-muted-foreground">
                    {row.is_current ? "Current enrollment" : "Past enrollment"}
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={deletingLinkedId === row.id}
                  onClick={() => handleDeleteLinked(row.id)}
                  className="text-muted-foreground hover:text-destructive gap-1.5 shrink-0"
                >
                  <Trash2 className="w-4 h-4" /> Delete
                </Button>
              </div>
            );
          })}
        </div>
      )}

      <div className="space-y-4">
        {value.length === 0 && linkedRows.length === 0 && (
          <p className="text-sm text-muted-foreground italic">
            No education added yet.
          </p>
        )}
        {value.map((item, i) => {
          const isDup = duplicateIndices.has(i);
          const overlapsLinked = crossDuplicateIndices.has(i);
          const summary = formatEducationSummary(item);
          return (
            <div
              key={i}
              className={`p-4 rounded-lg border space-y-3 ${
                isDup
                  ? "border-amber-500/50 bg-amber-500/5"
                  : "border-border/60 bg-background/40"
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-medium text-muted-foreground truncate">
                  {summary}
                </span>
                <div className="flex items-center gap-2">
                  {isDup && (
                    <Badge variant="outline" className="border-amber-500/50 text-amber-300 text-[10px]">
                      Duplicate entry
                    </Badge>
                  )}
                  {!isDup && overlapsLinked && (
                    <Badge variant="outline" className="border-sky-500/40 text-sky-300 text-[10px]">
                      Also in onboarding record
                    </Badge>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs text-muted-foreground">School / College</Label>
                  <Input
                    value={item.school}
                    onChange={(e) => update(i, { school: e.target.value })}
                    placeholder="University of Oxford"
                    className="bg-background text-foreground"
                    maxLength={120}
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Degree / Class</Label>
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
                      placeholder="2020"
                      className="bg-background text-foreground"
                      maxLength={30}
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground">End</Label>
                    <Input
                      value={item.end}
                      onChange={(e) => update(i, { end: e.target.value })}
                      placeholder="2024"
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
                  onClick={() => handleDeleteEntry(i)}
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
          onClick={handleAddEducation}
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
