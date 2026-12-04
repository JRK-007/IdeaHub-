import { useCallback, useEffect, useRef, useState } from "react";
import { useUser } from "@clerk/react";
import {
  AlertCircle,
  Check,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  type AppearanceRecord,
  saveStudioLocalAppearance,
  useTheme,
} from "@/components/theme-provider";
import {
  ACCENT_SWATCHES,
  AMBIENT_WALLPAPERS,
  CORNER_RADIUS_OPTIONS,
  type CornerRadiusStyle,
  extractAccentFromImageSource,
  fileToCompactDataUrl,
  hexToCalibratedAccentPair,
  OPERA_THEME_PRESETS,
  type OperaThemePreset,
  ROLE_THEME_OPTIONS,
  type RoleTheme,
  type RoleThemePreference,
  validateBackgroundImageFile,
  validateHttpsImageUrl,
} from "@/lib/appearance";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";

const ROLE_LABELS: Record<RoleTheme, string> = {
  school: "School",
  college: "College",
  professional: "Professional",
};

function fileExtensionFor(file: File): "jpg" | "png" | "webp" {
  if (file.type === "image/png" || file.name.toLowerCase().endsWith(".png")) return "png";
  if (file.type === "image/webp" || file.name.toLowerCase().endsWith(".webp")) return "webp";
  return "jpg";
}

export function AppearanceSettingsSection() {
  const { user } = useUser();
  const { toast } = useToast();
  const {
    theme,
    resolvedTheme,
    setTheme,
    profileRoleTheme,
    activeRoleTheme,
    appearance,
    activeBackgroundUrl,
    activeAmbientWallpaperCss,
    setAppearanceState,
    setPreviewOverride,
  } = useTheme();

  const [showLinkInput, setShowLinkInput] = useState(false);
  const [urlInput, setUrlInput] = useState<string>(appearance.bgExternalUrl ?? "");
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [customHex, setCustomHex] = useState<string>(appearance.customAccentHex ?? "#2563EB");
  const [overlayOpacity, setOverlayOpacity] = useState<number>(
    appearance.customOverlayOpacity || 0.82,
  );
  const [statusMessage, setStatusMessage] = useState<{
    tone: "info" | "warning" | "error";
    text: string;
  } | null>(null);
  const [contrastSummary, setContrastSummary] = useState<{ light: number; dark: number } | null>(
    null,
  );
  const [isApplyingUpload, setIsApplyingUpload] = useState(false);
  const [isApplyingUrl, setIsApplyingUrl] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setOverlayOpacity(appearance.customOverlayOpacity || 0.82);
    setUrlInput(appearance.bgExternalUrl ?? "");
    if (appearance.customAccentHex) {
      setCustomHex(appearance.customAccentHex);
    }
  }, [appearance]);

  const persistAppearance = useCallback(
    async (
      next: AppearanceRecord,
      resolvedBgUrl?: string | null,
      options?: { silent?: boolean; toastTitle?: string; toastDescription?: string },
    ) => {
      if (!user?.id) return;

      // 1. Always update context & localStorage immediately so changes feel instant & resilient
      setPreviewOverride(null);
      setAppearanceState(next, resolvedBgUrl);
      saveStudioLocalAppearance(user.id, next);

      // 2. Sync to Supabase in background (gracefully tolerate missing migration/RLS on dev)
      const { error } = await supabase.from("user_appearance_settings").upsert(
        {
          user_id: user.id,
          role_theme: next.roleThemePreference,
          color_mode: next.colorMode,
          bg_source: next.bgSource === "preset" ? "none" : next.bgSource,
          bg_storage_path: next.bgStoragePath,
          bg_external_url: next.bgExternalUrl,
          custom_accent_light_hsl: next.customAccentLightHsl,
          custom_accent_dark_hsl: next.customAccentDarkHsl,
          custom_overlay_opacity: next.customOverlayOpacity,
          accent_blocked_by_cors: next.accentBlockedByCors,
        },
        { onConflict: "user_id" },
      );

      if (error) {
        console.warn("[Appearance] Remote sync fallback to local profile:", error.message);
      }

      if (!options?.silent) {
        toast({
          title: options?.toastTitle ?? "Theme updated",
          description: options?.toastDescription,
        });
      }
    },
    [user?.id, setAppearanceState, setPreviewOverride, toast],
  );

  const handleApplyOperaPreset = async (preset: OperaThemePreset) => {
    setCustomHex(preset.accentHex);
    setStatusMessage(null);
    const keepCustomBg = appearance.bgSource === "upload" || appearance.bgSource === "url";
    const next: AppearanceRecord = {
      ...appearance,
      presetId: preset.id,
      roleThemePreference:
        preset.id === "classic-auto"
          ? "auto"
          : appearance.roleThemePreference === "auto"
            ? "auto"
            : preset.roleTheme,
      colorMode: theme,
      customAccentHex: preset.id === "classic-auto" ? null : preset.accentHex,
      customAccentLightHsl: preset.id === "classic-auto" ? null : preset.lightAccentHsl,
      customAccentDarkHsl: preset.id === "classic-auto" ? null : preset.darkAccentHsl,
      accentBlockedByCors: false,
      ambientWallpaperId: keepCustomBg ? appearance.ambientWallpaperId : preset.wallpaperId,
      bgSource: keepCustomBg ? appearance.bgSource : "none",
    };

    await persistAppearance(next, keepCustomBg ? activeBackgroundUrl : null, {
      toastTitle: `${preset.name} applied`,
      toastDescription: preset.tagline,
    });
  };

  const handleSelectAccentHex = async (hex: string) => {
    setCustomHex(hex);
    const pair = hexToCalibratedAccentPair(hex);
    setContrastSummary({ light: pair.lightContrast, dark: pair.darkContrast });
    const next: AppearanceRecord = {
      ...appearance,
      presetId: "custom",
      customAccentHex: hex,
      customAccentLightHsl: pair.lightHsl,
      customAccentDarkHsl: pair.darkHsl,
      accentBlockedByCors: false,
    };
    await persistAppearance(next, undefined, {
      silent: false,
      toastTitle: "Accent color calibrated",
      toastDescription: `Contrast verified (${pair.lightContrast}:1 light · ${pair.darkContrast}:1 dark).`,
    });
  };

  const handleSelectCornerRadius = async (cornerRadius: CornerRadiusStyle) => {
    const next: AppearanceRecord = {
      ...appearance,
      cornerRadius,
    };
    await persistAppearance(next, undefined, {
      toastTitle: `Corner style: ${CORNER_RADIUS_OPTIONS.find((c) => c.id === cornerRadius)?.label}`,
    });
  };

  const handleSelectRoleTheme = async (nextRole: RoleThemePreference) => {
    const next: AppearanceRecord = {
      ...appearance,
      roleThemePreference: nextRole,
    };
    await persistAppearance(next, undefined, {
      toastTitle: "Role palette updated",
      toastDescription:
        nextRole === "auto"
          ? `Following your profile (${ROLE_LABELS[profileRoleTheme]}).`
          : `Using ${ROLE_LABELS[nextRole]} palette.`,
    });
  };

  const handleSelectAmbientWallpaper = async (wallpaperId: string) => {
    const wall = AMBIENT_WALLPAPERS.find((w) => w.id === wallpaperId);
    setSelectedFileName(null);
    setStatusMessage(null);
    const next: AppearanceRecord = {
      ...appearance,
      bgSource: "none",
      bgStoragePath: null,
      bgExternalUrl: null,
      localBgDataUrl: null,
      ambientWallpaperId: wallpaperId,
      accentBlockedByCors: false,
    };
    await persistAppearance(next, null, {
      toastTitle: wall ? `Wallpaper: ${wall.name}` : "Wallpaper updated",
    });
  };

  // Single-click Upload button -> immediate preview + upload + resilient local backup
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file || !user?.id) return;

    const validationError = validateBackgroundImageFile(file);
    if (validationError) {
      setStatusMessage({ tone: "error", text: validationError });
      e.target.value = "";
      return;
    }

    setIsApplyingUpload(true);
    setSelectedFileName(file.name);
    setStatusMessage(null);

    try {
      const compactDataUrl = await fileToCompactDataUrl(file);
      const extraction = await extractAccentFromImageSource(compactDataUrl, {
        isExternalUrl: false,
      });

      const nextOverlay = extraction.overlayOpacity ?? overlayOpacity;
      setOverlayOpacity(nextOverlay);

      const lightHsl =
        extraction.status === "ok" ? (extraction.lightHsl ?? null) : appearance.customAccentLightHsl;
      const darkHsl =
        extraction.status === "ok" ? (extraction.darkHsl ?? null) : appearance.customAccentDarkHsl;

      if (extraction.lightContrast && extraction.darkContrast) {
        setContrastSummary({ light: extraction.lightContrast, dark: extraction.darkContrast });
      }

      // Attempt private Supabase storage upload; keep compactDataUrl fallback if storage fails
      let storagePath: string | null = null;
      let resolvedUrl = compactDataUrl;

      try {
        const ext = fileExtensionFor(file);
        const path = `${user.id}/bg-${Date.now()}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from("user-backgrounds")
          .upload(path, file, {
            contentType: file.type || `image/${ext === "jpg" ? "jpeg" : ext}`,
            upsert: true,
          });

        if (!uploadError) {
          if (appearance.bgStoragePath && appearance.bgStoragePath !== path) {
            await supabase.storage.from("user-backgrounds").remove([appearance.bgStoragePath]);
          }
          const { data: signed } = await supabase.storage
            .from("user-backgrounds")
            .createSignedUrl(path, 3600);
          storagePath = path;
          if (signed?.signedUrl) {
            resolvedUrl = signed.signedUrl;
          }
        }
      } catch {
        // Resilient local fallback remains active
      }

      const nextRecord: AppearanceRecord = {
        ...appearance,
        colorMode: theme,
        bgSource: "upload",
        bgStoragePath: storagePath,
        bgExternalUrl: null,
        ambientWallpaperId: "none",
        localBgDataUrl: compactDataUrl,
        customAccentLightHsl: lightHsl,
        customAccentDarkHsl: darkHsl,
        customOverlayOpacity: nextOverlay,
        accentBlockedByCors: false,
      };

      await persistAppearance(nextRecord, resolvedUrl, {
        toastTitle: "Background image applied",
        toastDescription: `${file.name} is active privately for your account.`,
      });

      setStatusMessage({
        tone: "info",
        text: extraction.lightContrast
          ? `Applied "${file.name}" with calibrated accents (${extraction.lightContrast}:1 light · ${extraction.darkContrast}:1 dark).`
          : `Applied "${file.name}" as your private background.`,
      });
    } catch (err) {
      setStatusMessage({
        tone: "error",
        text: err instanceof Error ? err.message : "Could not process the selected image.",
      });
    } finally {
      setIsApplyingUpload(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleApplyUrl = async () => {
    if (!user?.id) return;
    const urlCheck = validateHttpsImageUrl(urlInput);
    if (!urlCheck.valid || !urlCheck.normalized) {
      setStatusMessage({
        tone: "error",
        text: urlCheck.error ?? "Enter a valid https:// image link.",
      });
      return;
    }

    setIsApplyingUrl(true);
    setStatusMessage(null);
    try {
      const extraction = await extractAccentFromImageSource(urlCheck.normalized, {
        isExternalUrl: true,
      });

      if (extraction.status === "load_failed") {
        setStatusMessage({
          tone: "error",
          text:
            extraction.message ??
            "Could not load an image from that link. Try uploading an image file instead.",
        });
        return;
      }

      const nextOverlay = extraction.overlayOpacity ?? overlayOpacity;
      setOverlayOpacity(nextOverlay);
      const cors = extraction.status === "cors_blocked";

      if (appearance.bgStoragePath) {
        await supabase.storage.from("user-backgrounds").remove([appearance.bgStoragePath]);
      }

      const nextRecord: AppearanceRecord = {
        ...appearance,
        colorMode: theme,
        bgSource: "url",
        bgStoragePath: null,
        bgExternalUrl: urlCheck.normalized,
        localBgDataUrl: null,
        ambientWallpaperId: "none",
        customAccentLightHsl: cors ? null : (extraction.lightHsl ?? null),
        customAccentDarkHsl: cors ? null : (extraction.darkHsl ?? null),
        customOverlayOpacity: nextOverlay,
        accentBlockedByCors: cors,
      };

      await persistAppearance(nextRecord, urlCheck.normalized, {
        toastTitle: "Background link applied",
        toastDescription: cors
          ? "Image applied; kept your selected accent color because the host blocks pixel reading."
          : "Background and calibrated accents updated.",
      });

      setStatusMessage({
        tone: cors ? "warning" : "info",
        text: cors
          ? extraction.message ?? "Remote link applied using your active accent palette."
          : `Background applied with verified contrast (${extraction.lightContrast}:1 light · ${extraction.darkContrast}:1 dark).`,
      });
    } finally {
      setIsApplyingUrl(false);
    }
  };

  const handleOverlaySliderChange = (nextVal: number) => {
    setOverlayOpacity(nextVal);
    setPreviewOverride({
      roleThemePreference: appearance.roleThemePreference,
      colorMode: theme,
      backgroundUrl: activeBackgroundUrl,
      customAccentLightHsl: appearance.customAccentLightHsl,
      customAccentDarkHsl: appearance.customAccentDarkHsl,
      overlayOpacity: nextVal,
      cornerRadius: appearance.cornerRadius,
      ambientWallpaperId: appearance.ambientWallpaperId,
    });
  };

  const handleOverlayCommit = async (nextVal: number) => {
    const next: AppearanceRecord = {
      ...appearance,
      customOverlayOpacity: nextVal,
    };
    await persistAppearance(next, undefined, { silent: true });
  };

  const handleClearBackground = async () => {
    if (!user?.id) return;
    if (appearance.bgStoragePath) {
      await supabase.storage.from("user-backgrounds").remove([appearance.bgStoragePath]);
    }
    setSelectedFileName(null);
    setUrlInput("");
    setStatusMessage(null);
    const next: AppearanceRecord = {
      ...appearance,
      bgSource: "none",
      bgStoragePath: null,
      bgExternalUrl: null,
      localBgDataUrl: null,
      ambientWallpaperId: "none",
      accentBlockedByCors: false,
    };
    await persistAppearance(next, null, { toastTitle: "Background removed" });
  };

  const handleReset = async () => {
    if (!user?.id) return;
    setIsResetting(true);
    try {
      if (appearance.bgStoragePath) {
        await supabase.storage.from("user-backgrounds").remove([appearance.bgStoragePath]);
      }
      setSelectedFileName(null);
      setUrlInput("");
      setCustomHex("#2563EB");
      setOverlayOpacity(0.82);
      setContrastSummary(null);
      setStatusMessage(null);

      const resetRecord: AppearanceRecord = {
        roleThemePreference: "auto",
        colorMode: theme,
        bgSource: "none",
        bgStoragePath: null,
        bgExternalUrl: null,
        customAccentLightHsl: null,
        customAccentDarkHsl: null,
        customOverlayOpacity: 0.82,
        accentBlockedByCors: false,
        presetId: "classic-auto",
        cornerRadius: "balanced",
        ambientWallpaperId: "none",
        customAccentHex: null,
        localBgDataUrl: null,
      };

      await persistAppearance(resetRecord, null, {
        toastTitle: "Theme reset to default",
        toastDescription: "Restored Adaptive Role theme and cleared custom wallpaper.",
      });
    } finally {
      setIsResetting(false);
    }
  };

  const overlayPercent = Math.round(
    (Number.isFinite(overlayOpacity) ? overlayOpacity : 0.82) * 100,
  );

  return (
    <Card id="appearance" className="p-6 border border-border bg-card space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <Palette className="w-5 h-5 text-primary" />
            Theme &amp; Wallpaper Studio
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Customize your look with one-click presets, accent colors, corner styles, and a private wallpaper.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Lock className="w-3.5 h-3.5 text-primary" />
            Private to your account
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleReset()}
            disabled={isResetting}
            className="gap-1.5 whitespace-nowrap"
          >
            {isResetting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5" />
            )}
            Reset all
          </Button>
        </div>
      </div>

      {/* 1. Opera Setup-Style Visual Theme Presets */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Label className="text-sm font-semibold">Theme presets</Label>
          <span className="text-xs text-muted-foreground">
            Active palette: <span className="font-medium text-foreground">{ROLE_LABELS[activeRoleTheme]}</span>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {OPERA_THEME_PRESETS.map((preset) => {
            const isSelected = appearance.presetId === preset.id;
            const isDark = resolvedTheme === "dark";
            const bg = isDark ? preset.previewBgDark : preset.previewBgLight;
            const surface = isDark ? preset.previewSurfaceDark : preset.previewSurfaceLight;
            const wall = AMBIENT_WALLPAPERS.find((w) => w.id === preset.wallpaperId);

            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => void handleApplyOperaPreset(preset)}
                className={`group text-left rounded-lg border overflow-hidden transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  isSelected
                    ? "border-primary ring-1 ring-primary"
                    : "border-border hover:border-primary/50"
                }`}
              >
                {/* Opera-style miniature browser/app preview frame */}
                <div
                  className="h-20 w-full p-2.5 relative flex flex-col justify-between overflow-hidden"
                  style={{
                    backgroundColor: bg,
                    backgroundImage: wall && wall.id !== "none" ? wall.thumbnailCss : undefined,
                  }}
                >
                  {/* Mini window chrome + accent sidebar strip */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: preset.previewAccentHex }}
                      />
                      <span
                        className="h-1.5 w-8 rounded-sm opacity-75"
                        style={{ backgroundColor: isDark ? "#E2E8F0" : "#1E293B" }}
                      />
                    </div>
                    {isSelected && (
                      <span
                        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-white"
                        style={{ backgroundColor: preset.previewAccentHex }}
                      >
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </div>

                  {/* Mini UI card mockup */}
                  <div
                    className="rounded p-1.5 flex items-center justify-between border"
                    style={{
                      backgroundColor: surface,
                      borderColor: isDark ? "rgba(255,255,255,0.12)" : "rgba(15,23,42,0.1)",
                    }}
                  >
                    <div className="space-y-1">
                      <div
                        className="h-1.5 w-12 rounded-sm opacity-80"
                        style={{ backgroundColor: isDark ? "#F8FAFC" : "#0F172A" }}
                      />
                      <div
                        className="h-1 w-8 rounded-sm opacity-45"
                        style={{ backgroundColor: isDark ? "#CBD5E1" : "#475569" }}
                      />
                    </div>
                    <div
                      className="h-3 w-7 rounded-sm"
                      style={{ backgroundColor: preset.previewAccentHex }}
                    />
                  </div>
                </div>

                <div className="px-3 py-2 bg-card border-t border-border">
                  <div className="text-xs font-semibold text-foreground truncate">{preset.name}</div>
                  <div className="text-[11px] text-muted-foreground truncate">{preset.tagline}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Base Mode + Accent Color + Corner Style */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-4 border-t border-border">
        {/* Color mode */}
        <div className="space-y-2">
          <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Color mode
          </Label>
          <div className="grid grid-cols-3 gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={theme === "light" ? "default" : "outline"}
              onClick={() => setTheme("light")}
              className="gap-1.5 px-2 whitespace-nowrap"
            >
              <Sun className="w-3.5 h-3.5" />
              Light
            </Button>
            <Button
              type="button"
              size="sm"
              variant={theme === "dark" ? "default" : "outline"}
              onClick={() => setTheme("dark")}
              className="gap-1.5 px-2 whitespace-nowrap"
            >
              <Moon className="w-3.5 h-3.5" />
              Dark
            </Button>
            <Button
              type="button"
              size="sm"
              variant={theme === "system" ? "default" : "outline"}
              onClick={() => setTheme("system")}
              className="gap-1.5 px-2 whitespace-nowrap"
            >
              <Monitor className="w-3.5 h-3.5" />
              Auto
            </Button>
          </div>
        </div>

        {/* Accent color swatches + custom picker */}
        <div className="space-y-2">
          <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Accent color
          </Label>
          <div className="flex flex-wrap items-center gap-2">
            {ACCENT_SWATCHES.map((sw) => {
              const active =
                appearance.customAccentHex?.toLowerCase() === sw.hex.toLowerCase();
              return (
                <button
                  key={sw.hex}
                  type="button"
                  title={sw.name}
                  aria-label={`Use ${sw.name} accent`}
                  onClick={() => void handleSelectAccentHex(sw.hex)}
                  className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-105 flex items-center justify-center ${
                    active ? "border-foreground scale-105" : "border-transparent"
                  }`}
                  style={{ backgroundColor: sw.hex }}
                >
                  {active && <Check className="w-3.5 h-3.5 text-white" />}
                </button>
              );
            })}
            <label
              title="Pick any custom accent color"
              className="relative h-7 px-2 rounded-full border border-border bg-muted/60 hover:bg-muted text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <input
                type="color"
                aria-label="Custom accent color picker"
                value={customHex}
                onChange={(e) => setCustomHex(e.target.value)}
                onBlur={(e) => void handleSelectAccentHex(e.target.value)}
                className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer"
              />
              <span>Custom</span>
            </label>
          </div>
        </div>

        {/* Interface Corners */}
        <div className="space-y-2">
          <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Corner style
          </Label>
          <div className="grid grid-cols-3 gap-1.5">
            {CORNER_RADIUS_OPTIONS.map((opt) => (
              <Button
                key={opt.id}
                type="button"
                size="sm"
                variant={appearance.cornerRadius === opt.id ? "default" : "outline"}
                onClick={() => void handleSelectCornerRadius(opt.id)}
                className="px-2 whitespace-nowrap"
              >
                {opt.label}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {/* Role palette selector (compact row) */}
      <div className="space-y-2 pt-4 border-t border-border">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Role theme base
          </Label>
          <div className="flex flex-wrap gap-1.5">
            {ROLE_THEME_OPTIONS.map((opt) => {
              const active = appearance.roleThemePreference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void handleSelectRoleTheme(opt.id)}
                  className={`px-3 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                    active
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background text-muted-foreground border-border hover:text-foreground"
                  }`}
                >
                  {opt.id === "auto"
                    ? `Auto (${ROLE_LABELS[profileRoleTheme]})`
                    : opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. Ambient Wallpapers + SINGLE Upload Background Image Button */}
      <div className="space-y-4 pt-4 border-t border-border">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Wallpaper &amp; Custom Background
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Pick a built-in ambient backdrop or upload a JPG, PNG, or WebP up to 5 MB.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Hidden native file input controlled by the single Upload Image button */}
            <input
              ref={fileInputRef}
              id="bg-file-upload-single"
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <Button
              type="button"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={isApplyingUpload || isApplyingUrl}
              className="gap-1.5 whitespace-nowrap"
            >
              {isApplyingUpload ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              {isApplyingUpload ? "Uploading…" : "Upload image"}
            </Button>

            <Button
              type="button"
              size="sm"
              variant={showLinkInput ? "secondary" : "outline"}
              onClick={() => setShowLinkInput((v) => !v)}
              className="gap-1.5 whitespace-nowrap"
            >
              <Link2 className="w-4 h-4" />
              Use https:// link
            </Button>

            {(activeBackgroundUrl || activeAmbientWallpaperCss) && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => void handleClearBackground()}
                className="gap-1.5 text-muted-foreground hover:text-destructive whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove
              </Button>
            )}
          </div>
        </div>

        {/* Built-in Ambient Wallpaper Swatches */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
          {AMBIENT_WALLPAPERS.map((wall) => {
            const active =
              !activeBackgroundUrl &&
              (appearance.ambientWallpaperId ?? "none") === wall.id;
            return (
              <button
                key={wall.id}
                type="button"
                onClick={() => void handleSelectAmbientWallpaper(wall.id)}
                className={`rounded-lg border overflow-hidden text-left transition-all ${
                  active
                    ? "border-primary ring-1 ring-primary"
                    : "border-border hover:border-primary/50"
                }`}
              >
                <div
                  className="h-10 w-full relative"
                  style={{ backgroundImage: wall.thumbnailCss }}
                >
                  {active && (
                    <span className="absolute right-1.5 top-1.5 h-4 w-4 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
                      <Check className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>
                <div className="px-2 py-1 text-[11px] font-medium truncate bg-card">
                  {wall.name}
                </div>
              </button>
            );
          })}
        </div>

        {/* Optional HTTPS Link input (only shown when user clicks "Use https:// link") */}
        {showLinkInput && (
          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              id="bg-https-url"
              type="url"
              inputMode="url"
              placeholder="https://example.com/calm-landscape.jpg"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              className="flex-1"
            />
            <Button
              type="button"
              size="sm"
              onClick={() => void handleApplyUrl()}
              disabled={isApplyingUrl || !urlInput.trim()}
              className="whitespace-nowrap shrink-0"
            >
              {isApplyingUrl ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                  Applying…
                </>
              ) : (
                "Apply link"
              )}
            </Button>
          </div>
        )}

        {selectedFileName && (
          <p className="text-xs text-muted-foreground">
            Uploaded image: <span className="font-medium text-foreground">{selectedFileName}</span>
          </p>
        )}

        {/* Readability Overlay Slider */}
        {(activeBackgroundUrl || activeAmbientWallpaperCss) && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="bg-overlay-range" className="text-xs font-medium">
                Readability overlay dimming
              </Label>
              <span className="text-muted-foreground font-mono tabular-nums">
                {overlayPercent}%
              </span>
            </div>
            <input
              id="bg-overlay-range"
              type="range"
              min={68}
              max={92}
              step={1}
              value={overlayPercent}
              onChange={(e) => handleOverlaySliderChange(Number(e.target.value) / 100)}
              onMouseUp={(e) =>
                void handleOverlayCommit(Number((e.target as HTMLInputElement).value) / 100)
              }
              onTouchEnd={(e) =>
                void handleOverlayCommit(Number((e.target as HTMLInputElement).value) / 100)
              }
              onKeyUp={(e) =>
                void handleOverlayCommit(Number((e.target as HTMLInputElement).value) / 100)
              }
              className="w-full accent-primary cursor-pointer"
            />
          </div>
        )}

        {statusMessage && (
          <div
            role="status"
            className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
              statusMessage.tone === "error"
                ? "border-destructive/40 bg-destructive/10 text-destructive"
                : statusMessage.tone === "warning"
                  ? "border-warning/50 bg-warning/10 text-foreground"
                  : "border-primary/30 bg-accent/50 text-foreground"
            }`}
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p>{statusMessage.text}</p>
              {contrastSummary && statusMessage.tone === "info" && (
                <p className="text-muted-foreground">
                  Verified WCAG contrast: {contrastSummary.light}:1 (Light) ·{" "}
                  {contrastSummary.dark}:1 (Dark)
                </p>
              )}
            </div>
          </div>
        )}

        {/* Live Readability Preview */}
        <div className="rounded-lg border border-border overflow-hidden">
          <div className="px-3.5 py-2 border-b border-border bg-muted/40 flex items-center justify-between text-xs">
            <span className="font-medium text-foreground flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-primary" />
              Live Theme Preview
            </span>
            <span className="text-muted-foreground">
              {activeBackgroundUrl
                ? "Custom image active"
                : activeAmbientWallpaperCss
                  ? "Ambient wallpaper active"
                  : "Clean canvas"}
            </span>
          </div>
          <div className="relative p-4 min-h-[112px] flex flex-col justify-between gap-3 bg-background">
            {activeBackgroundUrl ? (
              <>
                <img
                  src={activeBackgroundUrl}
                  alt="Private background preview"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-background opacity-[var(--private-bg-overlay,0.82)]" />
              </>
            ) : activeAmbientWallpaperCss ? (
              <>
                <div
                  className="absolute inset-0"
                  style={{ backgroundImage: activeAmbientWallpaperCss }}
                />
                <div className="absolute inset-0 bg-background opacity-[var(--private-bg-overlay,0.82)]" />
              </>
            ) : null}
            <div className="relative z-10 space-y-1">
              <p className="text-sm font-semibold text-foreground">
                Your workspace stays crisp and readable
              </p>
              <p className="text-xs text-muted-foreground">
                Accent colors and scrim opacity automatically maintain legible contrast.
              </p>
            </div>
            <div className="relative z-10 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-md bg-primary text-primary-foreground px-3 py-1 text-xs font-semibold">
                Primary Action
              </span>
              <span className="inline-flex items-center rounded-md border border-border bg-card text-foreground px-3 py-1 text-xs font-medium">
                Secondary Button
              </span>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
