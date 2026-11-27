import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Plus, Trash2, Link as LinkIcon, Globe } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import SectionSaveButton from "@/components/SectionSaveButton";
import { useSectionSave } from "@/hooks/useSectionSave";
import { useCallback } from "react";

export interface LinkItem {
  label: string;
  url: string;
}

interface Props {
  userId: string;
  initial: LinkItem[];
  column: "social_links" | "professional_links";
  title: string;
  description: string;
  labelPlaceholder: string;
  urlPlaceholder: string;
  variant: "social" | "professional";
}

const LinksSection = ({
  userId,
  initial,
  column,
  title,
  description,
  labelPlaceholder,
  urlPlaceholder,
  variant,
}: Props) => {
  const saver = useCallback(
    async (val: LinkItem[]) => {
      const cleaned = val
        .map((l) => ({ label: l.label.trim(), url: l.url.trim() }))
        .filter((l) => l.label || l.url);
      const { error } = await supabase
        .from("profiles")
        .update({ [column]: cleaned } as never)
        .eq("user_id", userId);
      if (error) throw error;
    },
    [userId, column],
  );

  const { value, setValue, save, status } = useSectionSave<LinkItem[]>(
    initial,
    saver,
    { label: title },
  );

  const updateItem = (i: number, patch: Partial<LinkItem>) => {
    setValue((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  };

  const addItem = () => {
    setValue((prev) => [...prev, { label: "", url: "" }]);
  };

  const removeItem = (i: number) => {
    setValue((prev) => prev.filter((_, idx) => idx !== i));
  };

  const Icon = variant === "social" ? Globe : LinkIcon;

  return (
    <Card className="p-6 bg-card/50 backdrop-blur-sm border-border/50">
      <div className="flex items-start justify-between gap-4 mb-4 flex-wrap">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2 text-foreground">
            <Icon className="w-5 h-5" />
            {title}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">{description}</p>
        </div>
        <SectionSaveButton status={status} onSave={save} />
      </div>

      <div className="space-y-3">
        {value.length === 0 && (
          <p className="text-sm text-muted-foreground italic">
            No links yet. Add your first one below.
          </p>
        )}
        {value.map((link, i) => (
          <div
            key={i}
            className="grid grid-cols-1 md:grid-cols-[1fr_2fr_auto] gap-2 items-end"
          >
            <div>
              <Label className="text-xs text-muted-foreground">Label</Label>
              <Input
                value={link.label}
                onChange={(e) => updateItem(i, { label: e.target.value })}
                placeholder={labelPlaceholder}
                className="bg-background text-foreground"
                maxLength={40}
              />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">URL</Label>
              <Input
                type="url"
                value={link.url}
                onChange={(e) => updateItem(i, { url: e.target.value })}
                placeholder={urlPlaceholder}
                className="bg-background text-foreground"
                maxLength={300}
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => removeItem(i)}
              className="text-muted-foreground hover:text-destructive"
              aria-label="Remove link"
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          </div>
        ))}

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={addItem}
          className="gap-2"
          disabled={value.length >= 12}
        >
          <Plus className="w-4 h-4" /> Add link
        </Button>
      </div>
    </Card>
  );
};

export default LinksSection;
