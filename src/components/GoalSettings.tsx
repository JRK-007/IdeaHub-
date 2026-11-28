import { useState } from "react";
import { useUser } from "@clerk/clerk-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Bell, Phone, Mail } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

interface GoalSettingsProps {
  goalId: string;
  onClose: () => void;
}

const GoalSettings = ({ goalId, onClose }: GoalSettingsProps) => {
  const { user } = useUser();
  const [phoneNumber, setPhoneNumber] = useState("");
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [smsNotifications, setSmsNotifications] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!user?.id) return;
    setSaving(true);
    try {
      // Save user notification preferences
      const { error } = await supabase
        .from("profiles")
        .upsert(
          {
            user_id: user.id,
            phone: phoneNumber.trim() || null,
          },
          { onConflict: "user_id" },
        );

      if (error) throw error;

      toast.success("Settings saved successfully!");
      onClose();
    } catch {
      console.error("Error saving settings");
      toast.error("Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell className="w-5 h-5" />
          Goal Notification Settings
        </CardTitle>
        <CardDescription>
          Configure how you want to be notified about this goal
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Phone Number */}
        <div className="space-y-2">
          <Label htmlFor="phone" className="flex items-center gap-2">
            <Phone className="w-4 h-4" />
            Phone Number (for SMS notifications)
          </Label>
          <Input
            id="phone"
            type="tel"
            placeholder="+91 XXXXX XXXXX"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Enter your phone number to receive SMS reminders about goal deadlines
          </p>
        </div>

        {/* Email Notifications */}
        <div className="flex items-center justify-between space-x-2">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-muted-foreground" />
            <Label htmlFor="email-notifications" className="cursor-pointer">
              Email Notifications
            </Label>
          </div>
          <Switch
            id="email-notifications"
            checked={emailNotifications}
            onCheckedChange={setEmailNotifications}
          />
        </div>

        {/* SMS Notifications */}
        <div className="flex items-center justify-between space-x-2">
          <div className="flex items-center gap-2">
            <Phone className="w-4 h-4 text-muted-foreground" />
            <Label htmlFor="sms-notifications" className="cursor-pointer">
              SMS Notifications
            </Label>
          </div>
          <Switch
            id="sms-notifications"
            checked={smsNotifications}
            onCheckedChange={setSmsNotifications}
            disabled={!phoneNumber}
          />
        </div>

        <div className="pt-4 border-t">
          <p className="text-sm text-muted-foreground mb-4">
            You'll receive notifications:
          </p>
          <ul className="text-sm space-y-2 text-muted-foreground">
            <li>• 1 day before your goal deadline</li>
            <li>• On the day of your goal deadline</li>
            <li>• When you achieve a milestone</li>
          </ul>
        </div>

        {/* Actions */}
        <div className="flex gap-3 pt-4">
          <Button onClick={handleSave} disabled={saving} className="flex-1">
            {saving ? "Saving..." : "Save Settings"}
          </Button>
          <Button onClick={onClose} variant="outline">
            Cancel
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export default GoalSettings;
