import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { FileText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import SectionSaveButton from "@/components/SectionSaveButton";
import { useSectionSave } from "@/hooks/useSectionSave";
import { useCallback } from "react";

interface Props {
  userId: string;
  initial: string;
}

const MAX = 600;

const AboutMeSection = ({ userId, initial }: Props) => {
  const saver = useCallback(
    async (val: string) => {
      const { error } = await supabase
        .from("profiles")
        .update({ about_me: val } as never)
        .eq("user_id", userId);
      if (error) throw error;
    },
    [userId],
  );

  const { value, setValue, save, status } = useSectionSave<string>(initial, saver, {
    label: "About Me",
  });

  return (
    <Card className="p-6 bg-card/50 backdrop-blur-sm border-border/50">
      <div className="flex items-start justify-between gap-4 mb-4 flex-wrap">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2 text-foreground">
            <FileText className="w-5 h-5" />
            About Me
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            A short bio shown on your public profile.
          </p>
        </div>
        <SectionSaveButton status={status} onSave={save} />
      </div>
      <Label htmlFor="about-me" className="sr-only">About Me</Label>
      <Textarea
        id="about-me"
        value={value}
        onChange={(e) => setValue(e.target.value.slice(0, MAX))}
        placeholder="Tell people who you are, what you build, and what you care about."
        className="min-h-[120px] bg-background text-foreground"
        maxLength={MAX}
      />
      <div className="text-xs text-muted-foreground mt-1">
        {value.length}/{MAX}
      </div>
    </Card>
  );
};

export default AboutMeSection;
