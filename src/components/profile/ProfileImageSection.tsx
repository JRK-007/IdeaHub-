import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Camera, Upload, User, Loader2 } from "lucide-react";
import { useUser } from "@clerk/clerk-react";
import { useRef, useState } from "react";
import { useToast } from "@/components/ui/use-toast";
import type { SaveStatus } from "@/components/SectionSaveButton";
import { StatusChip } from "@/components/profile/CoverImageSection";

const ProfileImageSection = () => {
  const { user } = useUser();
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const savedTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (file.size > 5 * 1024 * 1024) {
      toast({
        title: "File too large",
        description: "Profile image must be under 5MB.",
        variant: "destructive",
      });
      return;
    }
    setStatus("saving");
    try {
      await user.setProfileImage({ file });
      setStatus("saved");
      toast({ title: "✓ Profile image saved", duration: 3000 });
      if (savedTimeout.current) clearTimeout(savedTimeout.current);
      savedTimeout.current = setTimeout(() => setStatus("idle"), 3000);
    } catch (err) {
      console.error("Profile image upload failed", err);
      setStatus("error");
      toast({
        title: "Save failed",
        description: (err as any)?.message || (err as any)?.hint || (err as any)?.details || String(err),
        variant: "destructive",
      });
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <Card className="p-8 bg-card/50 backdrop-blur-sm border-border/50">
      <div className="flex items-start justify-between gap-4 mb-4 flex-wrap">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2 text-foreground">
            <User className="w-5 h-5" />
            Profile Image
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Your avatar shown across the app.
          </p>
        </div>
        <StatusChip status={status} />
      </div>

      <div className="flex flex-col md:flex-row items-center gap-8">
        <div className="relative">
          <div className="w-32 h-32 rounded-full overflow-hidden border-4 border-primary shadow-glow">
            {user?.imageUrl ? (
              <img
                src={user.imageUrl}
                alt="Profile"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-primary flex items-center justify-center">
                <User className="w-16 h-16 text-primary-foreground" />
              </div>
            )}
            {status === "saving" && (
              <div className="absolute inset-0 bg-background/60 flex items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
              </div>
            )}
          </div>
          <Button
            variant="secondary"
            size="icon"
            className="absolute bottom-2 right-2 rounded-full shadow-lg hover:scale-110 transition-transform"
            onClick={() => inputRef.current?.click()}
            disabled={status === "saving"}
          >
            <Camera className="w-4 h-4" />
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            onChange={handleUpload}
            className="hidden"
          />
        </div>

        <div className="text-center md:text-left flex-1">
          <h3 className="text-2xl font-bold mb-1 text-foreground">
            {user?.fullName || `${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim() || "User"}
          </h3>
          <p className="text-muted-foreground mb-4">
            {user?.primaryEmailAddress?.emailAddress}
          </p>
          <Button
            variant="outline"
            className="gap-2 hover:scale-105 transition-transform"
            onClick={() => inputRef.current?.click()}
            disabled={status === "saving"}
          >
            <Upload className="w-4 h-4" />
            {status === "saving" ? "Uploading..." : "Upload from Device"}
          </Button>
        </div>
      </div>
    </Card>
  );
};

export default ProfileImageSection;
