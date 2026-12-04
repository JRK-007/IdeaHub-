import { useCallback, useEffect, useState } from "react";
import { useUser } from "@clerk/react";
import { supabase } from "@/integrations/supabase/client";
import { useClerkTokenReady } from "@/integrations/supabase/clerkToken";
import { useToast } from "@/components/ui/use-toast";
import { isMissingRelationError } from "@/hooks/useSocialGraph";

export type ChatWallpaperId = "whatsapp" | "ocean" | "sage" | "midnight" | "minimal";

export interface ChatWallpaperOption {
  id: ChatWallpaperId;
  label: string;
  description: string;
  swatchClass: string;
  canvasClass: string;
  showDoodle: boolean;
}

export const CHAT_WALLPAPERS: ChatWallpaperOption[] = [
  {
    id: "whatsapp",
    label: "WhatsApp Classic",
    description: "Classic dark slate & warm parchment pattern",
    swatchClass: "bg-[#efeae2] dark:bg-[#0b141a]",
    canvasClass: "bg-[#efeae2] dark:bg-[#0b141a]",
    showDoodle: true,
  },
  {
    id: "ocean",
    label: "Ocean Mist",
    description: "Calm coastal blue gradient",
    swatchClass: "bg-gradient-to-br from-sky-200 to-cyan-100 dark:from-slate-950 dark:to-sky-950",
    canvasClass:
      "bg-gradient-to-br from-sky-50 via-cyan-50/70 to-slate-100 dark:from-slate-950 dark:via-sky-950/70 dark:to-slate-900",
    showDoodle: true,
  },
  {
    id: "sage",
    label: "Forest Sage",
    description: "WhatsApp emerald tint",
    swatchClass: "bg-gradient-to-br from-emerald-200 to-teal-100 dark:from-emerald-950 dark:to-slate-950",
    canvasClass:
      "bg-gradient-to-br from-emerald-50 via-teal-50/70 to-stone-100 dark:from-emerald-950/75 dark:via-teal-950/45 dark:to-slate-950",
    showDoodle: true,
  },
  {
    id: "midnight",
    label: "Midnight Indigo",
    description: "Deep studio contrast",
    swatchClass: "bg-gradient-to-br from-indigo-200 to-slate-200 dark:from-indigo-950 dark:to-zinc-950",
    canvasClass:
      "bg-gradient-to-br from-indigo-50 via-slate-50 to-zinc-100 dark:from-indigo-950/80 dark:via-slate-950 dark:to-zinc-950",
    showDoodle: false,
  },
  {
    id: "minimal",
    label: "Clean Minimal",
    description: "Pure distraction-free surface",
    swatchClass: "bg-background",
    canvasClass: "bg-background",
    showDoodle: false,
  },
];

export const ABOUT_PRESETS = [
  "Available",
  "Studying",
  "In a meeting",
  "Open to collaborate",
  "At work",
  "Busy",
];

export interface ChatPreferences {
  chat_wallpaper: ChatWallpaperId;
  enter_to_send: boolean;
  show_online_status: boolean;
  read_receipts_enabled: boolean;
  sound_effects_enabled: boolean;
}

export interface ChatProfileDetails {
  displayName: string;
  aboutMe: string;
  avatarUrl: string | null;
  background: string;
}

const DEFAULT_PREFS: ChatPreferences = {
  chat_wallpaper: "whatsapp",
  enter_to_send: true,
  show_online_status: true,
  read_receipts_enabled: true,
  sound_effects_enabled: true,
};

function normalizeWallpaper(raw?: string | null): ChatWallpaperId {
  if (
    raw === "whatsapp" ||
    raw === "ocean" ||
    raw === "sage" ||
    raw === "midnight" ||
    raw === "minimal"
  ) {
    return raw;
  }
  return "whatsapp";
}

export function getWallpaperOption(id?: string | null): ChatWallpaperOption {
  const normalized = normalizeWallpaper(id);
  return CHAT_WALLPAPERS.find((w) => w.id === normalized) ?? CHAT_WALLPAPERS[0];
}

export function useChatPreferences() {
  const { user, isSignedIn } = useUser();
  const tokenReady = useClerkTokenReady();
  const { toast } = useToast();
  const userId = user?.id ?? null;

  const [prefs, setPrefs] = useState<ChatPreferences>(DEFAULT_PREFS);
  const [profile, setProfile] = useState<ChatProfileDetails>({
    displayName: "",
    aboutMe: "",
    avatarUrl: null,
    background: "",
  });
  const [loading, setLoading] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const load = useCallback(async () => {
    if (!isSignedIn || !userId) {
      setPrefs(DEFAULT_PREFS);
      setProfile({ displayName: "", aboutMe: "", avatarUrl: null, background: "" });
      setLoading(false);
      return;
    }
    if (!tokenReady) return;

    try {
      const [{ data: prefData, error: prefErr }, { data: profData }] = await Promise.all([
        supabase
          .from("user_chat_preferences")
          .select(
            "chat_wallpaper, enter_to_send, show_online_status, read_receipts_enabled, sound_effects_enabled",
          )
          .eq("user_id", userId)
          .maybeSingle(),
        supabase
          .from("profiles")
          .select("display_name, about_me, avatar_url, background")
          .eq("user_id", userId)
          .maybeSingle(),
      ]);

      if (prefErr) {
        if (isMissingRelationError(prefErr)) {
          setSchemaMissing(true);
        }
      } else {
        setSchemaMissing(false);
        if (prefData) {
          setPrefs({
            chat_wallpaper: normalizeWallpaper(prefData.chat_wallpaper),
            enter_to_send: prefData.enter_to_send ?? true,
            show_online_status: prefData.show_online_status ?? true,
            read_receipts_enabled: prefData.read_receipts_enabled ?? true,
            sound_effects_enabled: prefData.sound_effects_enabled ?? true,
          });
        }
      }

      const fallbackName =
        user?.fullName ||
        `${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim() ||
        user?.username ||
        "Member";

      setProfile({
        displayName: profData?.display_name || fallbackName,
        aboutMe: profData?.about_me || "Available",
        avatarUrl: profData?.avatar_url || user?.imageUrl || null,
        background: profData?.background || "",
      });
    } catch (err) {
      console.error("[useChatPreferences] load failed", err);
    } finally {
      setLoading(false);
    }
  }, [isSignedIn, userId, tokenReady, user?.fullName, user?.firstName, user?.lastName, user?.username, user?.imageUrl]);

  useEffect(() => {
    void load();
  }, [load]);

function extractPrefError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  if (err && typeof err === "object") {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === "string" && msg.trim()) return msg.trim();
  }
  return fallback;
}

  const updateChatPrefs = useCallback(
    async (patch: Partial<ChatPreferences>) => {
      if (!userId || !tokenReady) return false;
      const previous = prefs;
      const next: ChatPreferences = { ...prefs, ...patch };
      setPrefs(next);
      setSavingPrefs(true);
      try {
        const { error } = await supabase.from("user_chat_preferences").upsert(
          {
            user_id: userId,
            chat_wallpaper: next.chat_wallpaper,
            enter_to_send: next.enter_to_send,
            show_online_status: next.show_online_status,
            read_receipts_enabled: next.read_receipts_enabled,
            sound_effects_enabled: next.sound_effects_enabled,
          },
          { onConflict: "user_id" },
        );
        if (error) throw error;
        setSchemaMissing(false);
        return true;
      } catch (err) {
        setPrefs(previous);
        const typedErr = err as { code?: string; message?: string };
        if (isMissingRelationError(typedErr)) {
          setSchemaMissing(true);
          toast({
            title: "Migration needed",
            description: "Apply the latest SQL migration to save chat settings.",
            variant: "destructive",
          });
        } else {
          toast({
            title: "Could not save chat settings",
            description: extractPrefError(err, "Please try again."),
            variant: "destructive",
          });
        }
        return false;
      } finally {
        setSavingPrefs(false);
      }
    },
    [userId, tokenReady, prefs, toast],
  );

  const updateProfileDetails = useCallback(
    async ({
      displayName,
      aboutMe,
      background,
    }: {
      displayName: string;
      aboutMe: string;
      background?: string;
    }) => {
      if (!userId || !tokenReady) return false;
      const cleanName = displayName.trim().slice(0, 80);
      const cleanAbout = aboutMe.trim().slice(0, 300);
      const cleanBg = (background ?? profile.background).trim().slice(0, 120);

      if (!cleanName) {
        toast({
          title: "Display name required",
          description: "Please enter a name before saving.",
          variant: "destructive",
        });
        return false;
      }

      setSavingProfile(true);
      try {
        const { error } = await supabase.from("profiles").upsert(
          {
            user_id: userId,
            display_name: cleanName,
            about_me: cleanAbout || "Available",
            background: cleanBg || null,
          },
          { onConflict: "user_id" },
        );
        if (error) throw error;

        if (user) {
          const parts = cleanName.split(/\s+/);
          const firstName = parts[0] ?? cleanName;
          const lastName = parts.slice(1).join(" ");
          try {
            await user.update({ firstName, lastName });
          } catch {
            // Non-blocking: profile row in Supabase already updated
          }
        }

        setProfile((prev) => ({
          ...prev,
          displayName: cleanName,
          aboutMe: cleanAbout || "Available",
          background: cleanBg,
        }));
        toast({
          title: "Chat profile updated",
          description: "Your name and About status are now updated.",
        });
        return true;
      } catch (err) {
        toast({
          title: "Could not update profile",
          description: err instanceof Error ? err.message : "Please try again.",
          variant: "destructive",
        });
        return false;
      } finally {
        setSavingProfile(false);
      }
    },
    [userId, tokenReady, profile.background, user, toast],
  );

  const updateProfileAvatar = useCallback(
    async (file: File) => {
      if (!userId || !tokenReady || !user) return false;
      if (!file.type.startsWith("image/")) {
        toast({
          title: "Unsupported image",
          description: "Please select a JPG, PNG, WebP, or GIF image.",
          variant: "destructive",
        });
        return false;
      }
      if (file.size > 5 * 1024 * 1024) {
        toast({
          title: "Image too large",
          description: "Profile photo must be 5 MB or smaller.",
          variant: "destructive",
        });
        return false;
      }

      setSavingProfile(true);
      try {
        const resource = await user.setProfileImage({ file });
        await user.reload();
        const nextUrl =
          (resource as { publicUrl?: string | null } | null)?.publicUrl ||
          user.imageUrl ||
          null;

        if (nextUrl) {
          const { error: profErr } = await supabase.from("profiles").upsert(
            {
              user_id: userId,
              avatar_url: nextUrl,
            },
            { onConflict: "user_id" },
          );
          if (profErr) throw profErr;
          setProfile((prev) => ({ ...prev, avatarUrl: nextUrl }));
        }

        toast({
          title: "Profile picture updated",
          description: "Your new photo is visible across chats and profiles.",
        });
        return true;
      } catch (err) {
        toast({
          title: "Could not update profile picture",
          description: err instanceof Error ? err.message : "Please try again.",
          variant: "destructive",
        });
        return false;
      } finally {
        setSavingProfile(false);
      }
    },
    [userId, tokenReady, user, toast],
  );

  return {
    prefs,
    profile,
    loading,
    savingPrefs,
    savingProfile,
    schemaMissing,
    updateChatPrefs,
    updateProfileDetails,
    updateProfileAvatar,
    refresh: load,
  };
}
