import { useState } from "react";
import { Link } from "react-router-dom";
import { Eye } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { supabase } from "@/integrations/supabase/client";

// Must match the defaults in the public_profiles and public_badges database views.
const OPTIONS = [
  { key: "about", label: "About me and background", shown: true },
  { key: "expertise", label: "Expertise tags", shown: true },
  { key: "experience", label: "Experience", shown: true },
  { key: "education", label: "Education", shown: true },
  { key: "professional_links", label: "Professional links", shown: true },
  { key: "social_links", label: "Social links", shown: true },
  { key: "badges", label: "Achievement badges", shown: true },
  { key: "location", label: "Location", shown: false },
] as const;

interface Props {
  userId: string;
  initial: Record<string, boolean>;
}

export function VisibilitySection({ userId, initial }: Props) {
  const [settings, setSettings] = useState(initial);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const change = async (key: string, shown: boolean) => {
    const previous = settings;
    const next = { ...previous, [key]: shown };
    setSettings(next);
    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .update({ visibility: next } as never)
      .eq("user_id", userId);
    setSaving(false);
    if (error) {
      setSettings(previous);
      toast({ title: "Could not save this setting", description: error.message, variant: "destructive" });
    }
  };

  return (
    <Card id="visibility" className="p-6 bg-card/50 backdrop-blur-sm border-border/50 scroll-mt-24">
      <h2 className="text-xl font-semibold flex items-center gap-2 text-foreground">
        <Eye className="w-5 h-5" />
        What others can see
      </h2>
      <p className="text-sm text-muted-foreground mt-1 mb-4">
        Applies to signed-in members. Your name and picture are always shown. Your email, phone
        number and resume file are never shown.
      </p>
      <div className="space-y-3">
        {OPTIONS.map((option) => (
          <label key={option.key} className="flex items-center justify-between gap-4 text-sm">
            <span className="text-foreground">{option.label}</span>
            <Switch
              checked={settings[option.key] ?? option.shown}
              disabled={saving}
              onCheckedChange={(checked) => void change(option.key, checked)}
            />
          </label>
        ))}
      </div>
      <Button asChild variant="outline" size="sm" className="mt-4">
        <Link to={`/user/${userId}`}>See my profile as others do</Link>
      </Button>
    </Card>
  );
}
