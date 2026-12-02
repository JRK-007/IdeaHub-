import { useCallback, useEffect, useRef, useState } from "react";
import { useUser } from "@clerk/react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  Monitor,
  Moon,
  RotateCcw,
  Save,
  Sun,
  Upload,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { type AppearanceRecord, useTheme } from "@/components/theme-provider";
import {
  extractAccentFromImageSource,
  type ImageExtractionResult,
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

type SourceTab = "upload" | "url";

const ROLE_LABELS: Record<RoleTheme, string> = {
  school: "School",
  college: "College",
  professional: "Professional",
};

function fileExtensionFor(file: File): "jpg" | "png" | "webp" {
  if (file.type === "image/png" || file.name.toLowerCase().endsWith(".png")) {
    return "png";
  }
  if (file.type === "image/webp" || file.name.toLowerCase().endsWith(".webp")) {
    return "webp";
  }
  return "jpg";
}

export function AppearanceSettingsSection() {
  const { user } = useUser();
  const { toast } = useToast();
  const {
    theme,
    setTheme,
    profileRoleTheme,
    activeRoleTheme,
    appearance,
    activeBackgroundUrl,
    setAppearanceState,
    setPreviewOverride,
  } = useTheme();

  const [rolePref, setRolePref] = useState<RoleThemePreference>(
    appearance.roleThemePreference,
  );
  const [sourceTab, setSourceTab] = useState<SourceTab>(
    appearance.bgSource === "url" ? "url" : "upload",
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [urlInput, setUrlInput] = useState<string>(appearance.bgExternalUrl ?? "");
  const [overlayOpacity, setOverlayOpacity] = useState<number>(
    appearance.customOverlayOpacity || 0.82,
  );

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewAccentLight, setPreviewAccentLight] = useState<string | null>(
    appearance.customAccentLightHsl,
  );
  const [previewAccentDark, setPreviewAccentDark] = useState<string | null>(
    appearance.customAccentDarkHsl,
  );
  const [corsBlocked, setCorsBlocked] = useState<boolean>(
    appearance.accentBlockedByCors,
  );
  const [contrastSummary, setContrastSummary] = useState<{
    light: number;
    dark: number;
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    tone: "info" | "warning" | "error";
    text: string;
  } | null>(
    appearance.accentBlockedByCors
      ? {
          tone: "warning",
          text: "The saved web link blocks reading its colors in the browser, so your role theme colors are used instead. Upload the image file directly if you want automatic accent colors.",
        }
      : null,
  );

  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [hasUnsavedDraft, setHasUnsavedDraft] = useState(false);

  const objectUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const revokeObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  // Sync saved state from ThemeProvider when not actively editing an unsaved draft
  useEffect(() => {
    if (hasUnsavedDraft) return;
    setRolePref(appearance.roleThemePreference);
    setOverlayOpacity(appearance.customOverlayOpacity || 0.82);
    setUrlInput(appearance.bgExternalUrl ?? "");
    setPreviewAccentLight(appearance.customAccentLightHsl);
    setPreviewAccentDark(appearance.customAccentDarkHsl);
    setCorsBlocked(appearance.accentBlockedByCors);
    if (appearance.bgSource === "url") {
      setSourceTab("url");
    } else if (appearance.bgSource === "upload") {
      setSourceTab("upload");
    }
  }, [appearance, hasUnsavedDraft]);

  // Clean up object URLs and live preview override on unmount
  useEffect(() => {
    return () => {
      revokeObjectUrl();
      setPreviewOverride(null);
    };
  }, [revokeObjectUrl, setPreviewOverride]);

  const applyLivePreview = useCallback(
    (params: {
      nextRole?: RoleThemePreference;
      bgUrl: string | null;
      lightHsl: string | null;
      darkHsl: string | null;
      overlay: number;
    }) => {
      setPreviewOverride({
        roleThemePreference: params.nextRole ?? rolePref,
        backgroundUrl: params.bgUrl,
        customAccentLightHsl: params.lightHsl,
        customAccentDarkHsl: params.darkHsl,
        overlayOpacity: params.overlay,
      });
    },
    [rolePref, setPreviewOverride],
  );

  const handleSelectRoleTheme = async (nextRole: RoleThemePreference) => {
    setRolePref(nextRole);
    if (hasUnsavedDraft || previewUrl !== null) {
      applyLivePreview({
        nextRole,
        bgUrl: previewUrl ?? activeBackgroundUrl,
        lightHsl: corsBlocked ? null : previewAccentLight,
        darkHsl: corsBlocked ? null : previewAccentDark,
        overlay: overlayOpacity,
      });
      return;
    }

    if (!user?.id) return;
    const { error } = await supabase
      .from("user_appearance_settings")
      .upsert(
        {
          user_id: user.id,
          role_theme: nextRole,
          color_mode: theme,
        },
        { onConflict: "user_id" },
      );

    if (error) {
      toast({
        title: "Could not save role theme",
        description: error.message,
        variant: "destructive",
      });
      return;
    }

    setAppearanceState({
      ...appearance,
      roleThemePreference: nextRole,
      colorMode: theme,
    });
    toast({
      title: "Role theme updated",
      description:
        nextRole === "auto"
          ? `Following your profile (${ROLE_LABELS[profileRoleTheme]}).`
          : `Switched to ${ROLE_LABELS[nextRole]} theme.`,
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) return;
    const validationError = validateBackgroundImageFile(file);
    if (validationError) {
      setStatusMessage({ tone: "error", text: validationError });
      e.target.value = "";
      return;
    }
    setStatusMessage(null);
    setSelectedFile(file);
    setSourceTab("upload");
    setHasUnsavedDraft(true);
  };

  const runPreviewAnalysis = async (): Promise<{
    ok: boolean;
    bgUrl: string | null;
    extraction: ImageExtractionResult | null;
    normalizedExternalUrl?: string;
  }> => {
    if (sourceTab === "upload") {
      if (!selectedFile) {
        if (appearance.bgSource === "upload" && activeBackgroundUrl) {
          setStatusMessage(null);
          applyLivePreview({
            bgUrl: activeBackgroundUrl,
            lightHsl: previewAccentLight,
            darkHsl: previewAccentDark,
            overlay: overlayOpacity,
          });
          return {
            ok: true,
            bgUrl: activeBackgroundUrl,
            extraction: null,
          };
        }
        setStatusMessage({
          tone: "error",
          text: "Select a JPG, PNG, or WebP image (up to 5 MB) to preview.",
        });
        return { ok: false, bgUrl: null, extraction: null };
      }

      const fileErr = validateBackgroundImageFile(selectedFile);
      if (fileErr) {
        setStatusMessage({ tone: "error", text: fileErr });
        return { ok: false, bgUrl: null, extraction: null };
      }

      revokeObjectUrl();
      const localUrl = URL.createObjectURL(selectedFile);
      objectUrlRef.current = localUrl;

      const extraction = await extractAccentFromImageSource(localUrl, {
        isExternalUrl: false,
      });

      if (extraction.status === "load_failed") {
        revokeObjectUrl();
        setStatusMessage({
          tone: "error",
          text:
            extraction.message ??
            "Could not load the selected image file. Try a standard JPG, PNG, or WebP.",
        });
        return { ok: false, bgUrl: null, extraction };
      }

      const nextOverlay = extraction.overlayOpacity ?? overlayOpacity;
      setOverlayOpacity(nextOverlay);
      setPreviewUrl(localUrl);
      setCorsBlocked(extraction.status === "cors_blocked");
      setPreviewAccentLight(extraction.lightHsl ?? null);
      setPreviewAccentDark(extraction.darkHsl ?? null);
      setContrastSummary(
        extraction.lightContrast && extraction.darkContrast
          ? { light: extraction.lightContrast, dark: extraction.darkContrast }
          : null,
      );
      setHasUnsavedDraft(true);
      setStatusMessage(
        extraction.status === "ok"
          ? {
              tone: "info",
              text: `Preview active with calibrated accents (${extraction.lightContrast}:1 light / ${extraction.darkContrast}:1 dark contrast). Click Save to keep it.`,
            }
          : {
              tone: "warning",
              text:
                extraction.message ??
                "Preview active using your role theme colors.",
            },
      );

      applyLivePreview({
        bgUrl: localUrl,
        lightHsl: extraction.lightHsl ?? null,
        darkHsl: extraction.darkHsl ?? null,
        overlay: nextOverlay,
      });

      return { ok: true, bgUrl: localUrl, extraction };
    }

    // URL source
    const urlCheck = validateHttpsImageUrl(urlInput);
    if (!urlCheck.valid || !urlCheck.normalized) {
      setStatusMessage({
        tone: "error",
        text: urlCheck.error ?? "Enter a valid https:// image URL.",
      });
      return { ok: false, bgUrl: null, extraction: null };
    }

    const extraction = await extractAccentFromImageSource(urlCheck.normalized, {
      isExternalUrl: true,
    });

    if (extraction.status === "load_failed") {
      setStatusMessage({
        tone: "error",
        text:
          extraction.message ??
          "Could not load an image from that link. Check the URL or upload the image file instead.",
      });
      return { ok: false, bgUrl: null, extraction };
    }

    const nextOverlay = extraction.overlayOpacity ?? overlayOpacity;
    setOverlayOpacity(nextOverlay);
    setPreviewUrl(urlCheck.normalized);
    setHasUnsavedDraft(true);

    if (extraction.status === "cors_blocked") {
      setCorsBlocked(true);
      setPreviewAccentLight(null);
      setPreviewAccentDark(null);
      setContrastSummary(null);
      setStatusMessage({
        tone: "warning",
        text:
          extraction.message ??
          "This website blocks reading its colors in the browser, so your role theme colors were kept. Upload the file directly if you want automatic accent colors.",
      });
      applyLivePreview({
        bgUrl: urlCheck.normalized,
        lightHsl: null,
        darkHsl: null,
        overlay: nextOverlay,
      });
    } else {
      setCorsBlocked(false);
      setPreviewAccentLight(extraction.lightHsl ?? null);
      setPreviewAccentDark(extraction.darkHsl ?? null);
      setContrastSummary(
        extraction.lightContrast && extraction.darkContrast
          ? { light: extraction.lightContrast, dark: extraction.darkContrast }
          : null,
      );
      setStatusMessage({
        tone: "info",
        text: `Preview active with calibrated accents (${extraction.lightContrast}:1 light / ${extraction.darkContrast}:1 dark contrast). Click Save to keep it.`,
      });
      applyLivePreview({
        bgUrl: urlCheck.normalized,
        lightHsl: extraction.lightHsl ?? null,
        darkHsl: extraction.darkHsl ?? null,
        overlay: nextOverlay,
      });
    }

    return {
      ok: true,
      bgUrl: urlCheck.normalized,
      extraction,
      normalizedExternalUrl: urlCheck.normalized,
    };
  };

  const handlePreviewClick = async () => {
    setIsPreviewing(true);
    try {
      await runPreviewAnalysis();
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleOverlaySliderChange = (nextVal: number) => {
    setOverlayOpacity(nextVal);
    setHasUnsavedDraft(true);
    const liveBg = previewUrl ?? activeBackgroundUrl;
    if (liveBg) {
      applyLivePreview({
        bgUrl: liveBg,
        lightHsl: corsBlocked ? null : previewAccentLight,
        darkHsl: corsBlocked ? null : previewAccentDark,
        overlay: nextVal,
      });
    }
  };

  const handleSave = async () => {
    if (!user?.id) return;
    setIsSaving(true);
    try {
      let nextBgSource = appearance.bgSource;
      let nextStoragePath = appearance.bgStoragePath;
      let nextExternalUrl = appearance.bgExternalUrl;
      let nextLightHsl = corsBlocked ? null : previewAccentLight;
      let nextDarkHsl = corsBlocked ? null : previewAccentDark;
      let nextCorsBlocked = corsBlocked;
      let nextOverlay = overlayOpacity;
      let nextResolvedUrl: string | null = activeBackgroundUrl;

      if (sourceTab === "upload" && selectedFile) {
        let extractionResult: ImageExtractionResult | null = null;
        if (!previewUrl || !objectUrlRef.current) {
          const analyzed = await runPreviewAnalysis();
          if (!analyzed.ok) return;
          extractionResult = analyzed.extraction;
        }
        if (extractionResult) {
          nextCorsBlocked = extractionResult.status === "cors_blocked";
          nextLightHsl = extractionResult.lightHsl ?? null;
          nextDarkHsl = extractionResult.darkHsl ?? null;
          nextOverlay = extractionResult.overlayOpacity ?? overlayOpacity;
        }

        const ext = fileExtensionFor(selectedFile);
        const path = `${user.id}/bg-${Date.now()}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from("user-backgrounds")
          .upload(path, selectedFile, {
            contentType: selectedFile.type || `image/${ext === "jpg" ? "jpeg" : ext}`,
            upsert: true,
          });

        if (uploadError) {
          toast({
            title: "Background upload failed",
            description: uploadError.message,
            variant: "destructive",
          });
          return;
        }

        if (appearance.bgStoragePath && appearance.bgStoragePath !== path) {
          await supabase.storage
            .from("user-backgrounds")
            .remove([appearance.bgStoragePath]);
        }

        const { data: signed } = await supabase.storage
          .from("user-backgrounds")
          .createSignedUrl(path, 3600);

        nextBgSource = "upload";
        nextStoragePath = path;
        nextExternalUrl = null;
        nextResolvedUrl = signed?.signedUrl ?? previewUrl;
      } else if (sourceTab === "url" && urlInput.trim()) {
        const check = validateHttpsImageUrl(urlInput);
        if (!check.valid || !check.normalized) {
          setStatusMessage({
            tone: "error",
            text: check.error ?? "Enter a valid https:// image URL.",
          });
          return;
        }

        if (previewUrl !== check.normalized) {
          const analyzed = await runPreviewAnalysis();
          if (!analyzed.ok) return;
          if (analyzed.extraction) {
            nextCorsBlocked = analyzed.extraction.status === "cors_blocked";
            nextLightHsl = analyzed.extraction.lightHsl ?? null;
            nextDarkHsl = analyzed.extraction.darkHsl ?? null;
            nextOverlay = analyzed.extraction.overlayOpacity ?? overlayOpacity;
          }
        }

        if (appearance.bgStoragePath) {
          await supabase.storage
            .from("user-backgrounds")
            .remove([appearance.bgStoragePath]);
        }

        nextBgSource = "url";
        nextStoragePath = null;
        nextExternalUrl = check.normalized;
        nextResolvedUrl = check.normalized;
      } else if (sourceTab === "url" && !urlInput.trim() && appearance.bgSource === "url") {
        nextBgSource = "none";
        nextStoragePath = null;
        nextExternalUrl = null;
        nextLightHsl = null;
        nextDarkHsl = null;
        nextCorsBlocked = false;
        nextResolvedUrl = null;
      }

      const { error: upsertError } = await supabase
        .from("user_appearance_settings")
        .upsert(
          {
            user_id: user.id,
            role_theme: rolePref,
            color_mode: theme,
            bg_source: nextBgSource,
            bg_storage_path: nextStoragePath,
            bg_external_url: nextExternalUrl,
            custom_accent_light_hsl: nextLightHsl,
            custom_accent_dark_hsl: nextDarkHsl,
            custom_overlay_opacity: nextOverlay,
            accent_blocked_by_cors: nextCorsBlocked,
          },
          { onConflict: "user_id" },
        );

      if (upsertError) {
        toast({
          title: "Could not save appearance",
          description: upsertError.message,
          variant: "destructive",
        });
        return;
      }

      const savedRecord: AppearanceRecord = {
        roleThemePreference: rolePref,
        colorMode: theme,
        bgSource: nextBgSource,
        bgStoragePath: nextStoragePath,
        bgExternalUrl: nextExternalUrl,
        customAccentLightHsl: nextLightHsl,
        customAccentDarkHsl: nextDarkHsl,
        customOverlayOpacity: nextOverlay,
        accentBlockedByCors: nextCorsBlocked,
      };

      revokeObjectUrl();
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setPreviewUrl(null);
      setHasUnsavedDraft(false);
      setPreviewOverride(null);
      setAppearanceState(savedRecord, nextResolvedUrl);

      toast({
        title: "Appearance saved",
        description: nextCorsBlocked
          ? "Saved background image. Kept your role theme colors because the remote link blocks browser color reading."
          : "Your role theme and private background preferences are saved.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    if (!user?.id) return;
    setIsResetting(true);
    try {
      if (appearance.bgStoragePath) {
        await supabase.storage
          .from("user-backgrounds")
          .remove([appearance.bgStoragePath]);
      }

      const { error } = await supabase
        .from("user_appearance_settings")
        .upsert(
          {
            user_id: user.id,
            role_theme: "auto",
            color_mode: theme,
            bg_source: "none",
            bg_storage_path: null,
            bg_external_url: null,
            custom_accent_light_hsl: null,
            custom_accent_dark_hsl: null,
            custom_overlay_opacity: 0.82,
            accent_blocked_by_cors: false,
          },
          { onConflict: "user_id" },
        );

      if (error) {
        toast({
          title: "Reset failed",
          description: error.message,
          variant: "destructive",
        });
        return;
      }

      revokeObjectUrl();
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setUrlInput("");
      setRolePref("auto");
      setOverlayOpacity(0.82);
      setPreviewUrl(null);
      setPreviewAccentLight(null);
      setPreviewAccentDark(null);
      setCorsBlocked(false);
      setContrastSummary(null);
      setStatusMessage(null);
      setHasUnsavedDraft(false);
      setPreviewOverride(null);

      setAppearanceState(
        {
          roleThemePreference: "auto",
          colorMode: theme,
          bgSource: "none",
          bgStoragePath: null,
          bgExternalUrl: null,
          customAccentLightHsl: null,
          customAccentDarkHsl: null,
          customOverlayOpacity: 0.82,
          accentBlockedByCors: false,
        },
        null,
      );

      toast({
        title: "Appearance reset",
        description: "Restored your automatic role theme and removed any custom background.",
      });
    } finally {
      setIsResetting(false);
    }
  };

  const displayedPreviewBg = previewUrl ?? activeBackgroundUrl;
  const safeOverlay = Number.isFinite(overlayOpacity) ? overlayOpacity : 0.82;
  const overlayPercent = Math.round(safeOverlay * 100);

  return (
    <Card id="appearance" className="p-6 border border-border bg-card space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold">Appearance</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Role-tailored themes in light and dark mode, plus an optional private background only
            visible to your account.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground border border-border rounded-md px-2.5 py-1 self-start">
          <Lock className="w-3.5 h-3.5 text-primary" />
          Private to you
        </span>
      </div>

      {/* Color Mode */}
      <div className="space-y-2.5">
        <Label className="text-sm font-semibold">Color mode</Label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Button
            type="button"
            variant={theme === "light" ? "default" : "outline"}
            onClick={() => setTheme("light")}
            className="justify-start gap-2"
          >
            <Sun className="w-4 h-4" />
            Light
          </Button>
          <Button
            type="button"
            variant={theme === "dark" ? "default" : "outline"}
            onClick={() => setTheme("dark")}
            className="justify-start gap-2"
          >
            <Moon className="w-4 h-4" />
            Dark
          </Button>
          <Button
            type="button"
            variant={theme === "system" ? "default" : "outline"}
            onClick={() => setTheme("system")}
            className="justify-start gap-2"
          >
            <Monitor className="w-4 h-4" />
            System
          </Button>
        </div>
      </div>

      {/* Role Theme */}
      <div className="space-y-2.5 pt-2 border-t border-border">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label className="text-sm font-semibold">Theme by role</Label>
          <span className="text-xs text-muted-foreground">
            Active palette:{" "}
            <span className="font-medium text-foreground">
              {ROLE_LABELS[activeRoleTheme]}
            </span>
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {ROLE_THEME_OPTIONS.filter((opt) => opt.id === "auto" || opt.id === profileRoleTheme).map((opt) => {
            const isSelected = rolePref === opt.id;
            const subtitle =
              opt.id === "auto"
                ? `Detected from your profile: ${ROLE_LABELS[profileRoleTheme]}`
                : opt.description;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => void handleSelectRoleTheme(opt.id)}
                className={`text-left p-3.5 rounded-lg border transition-colors ${
                  isSelected
                    ? "border-primary bg-accent/60 text-foreground"
                    : "border-border bg-background hover:bg-muted/40 text-foreground"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{opt.label}</span>
                  {isSelected && <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />}
                </div>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  {subtitle}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Private Background Image */}
      <div className="space-y-4 pt-4 border-t border-border">
        <div>
          <h3 className="text-base font-semibold text-foreground">
            Custom background image
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            Upload a JPG, PNG, or WebP up to 5 MB (stored privately for your account only) or
            paste a secure <code className="text-foreground">https://</code> image link. Accent
            colors are calibrated automatically to stay at least 4.5:1 legible.
          </p>
        </div>

        {/* Source Selector */}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={sourceTab === "upload" ? "default" : "outline"}
            onClick={() => {
              setSourceTab("upload");
              setStatusMessage(null);
            }}
            className="gap-1.5"
          >
            <Upload className="w-4 h-4" />
            Upload file (max 5 MB)
          </Button>
          <Button
            type="button"
            size="sm"
            variant={sourceTab === "url" ? "default" : "outline"}
            onClick={() => {
              setSourceTab("url");
              setStatusMessage(null);
            }}
            className="gap-1.5"
          >
            <Link2 className="w-4 h-4" />
            Paste https:// link
          </Button>
        </div>

        {sourceTab === "upload" ? (
          <div key="upload-pane" className="space-y-2">
            <Label htmlFor="bg-file-upload" className="text-sm">
              Choose JPG, PNG, or WebP image (max 5 MB)
            </Label>
            <Input
              key="bg-file-upload"
              ref={fileInputRef}
              id="bg-file-upload"
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              onChange={handleFileChange}
              className="cursor-pointer"
            />
            {selectedFile && (
              <p className="text-xs text-muted-foreground">
                Selected: <span className="font-medium text-foreground">{selectedFile.name}</span>{" "}
                ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
              </p>
            )}
          </div>
        ) : (
          <div key="url-pane" className="space-y-2">
            <Label htmlFor="bg-https-url" className="text-sm">
              HTTPS image link
            </Label>
            <Input
              key="bg-https-url"
              id="bg-https-url"
              type="url"
              inputMode="url"
              placeholder="https://example.com/calm-landscape.jpg"
              value={urlInput ?? ""}
              onChange={(e) => {
                setUrlInput(e.target.value);
                setHasUnsavedDraft(true);
              }}
            />
          </div>
        )}

        {/* Readability Overlay Slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <Label htmlFor="bg-overlay-range" className="text-xs font-medium">
              Readability overlay strength
            </Label>
            <span className="text-muted-foreground font-mono">{overlayPercent}%</span>
          </div>
          <input
            id="bg-overlay-range"
            type="range"
            min={72}
            max={92}
            step={1}
            value={overlayPercent}
            onChange={(e) => handleOverlaySliderChange(Number(e.target.value) / 100)}
            className="w-full accent-primary cursor-pointer"
          />
        </div>

        {/* Status / CORS / Error Banner */}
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

        {/* Live Readability Card Preview */}
        <div className="rounded-lg border border-border overflow-hidden">
          <div className="px-3.5 py-2 border-b border-border bg-muted/40 flex items-center justify-between text-xs">
            <span className="font-medium text-foreground flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-primary" />
              Readability &amp; Accent Preview
            </span>
            <span className="text-muted-foreground">
              {displayedPreviewBg
                ? previewUrl
                  ? "Unsaved preview"
                  : "Active background"
                : "No background image"}
            </span>
          </div>
          <div className="relative p-5 min-h-[136px] flex flex-col justify-between gap-3 bg-background">
            {displayedPreviewBg && (
              <>
                <img
                  src={displayedPreviewBg}
                  alt="Private background preview"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-background opacity-[var(--private-bg-overlay,0.82)]" />
              </>
            )}
            <div className="relative z-10 space-y-1">
              <p className="text-sm font-semibold text-foreground">
                Sample heading stays crisp and readable
              </p>
              <p className="text-xs text-muted-foreground">
                Overlay scrim and accessible accent buttons keep contrast at least 4.5:1.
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

        {/* Preview / Save / Reset Actions */}
        <div className="flex flex-wrap gap-2.5 pt-1">
          <Button
            type="button"
            variant="outline"
            onClick={() => void handlePreviewClick()}
            disabled={isPreviewing || isSaving || isResetting}
            className="gap-1.5"
          >
            {isPreviewing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Eye className="w-4 h-4" />
            )}
            Preview
          </Button>
          <Button
            type="button"
            onClick={() => void handleSave()}
            disabled={isSaving || isPreviewing || isResetting}
            className="gap-1.5"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            Save
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => void handleReset()}
            disabled={isResetting || isSaving || isPreviewing}
            className="gap-1.5 text-muted-foreground hover:text-foreground"
          >
            {isResetting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RotateCcw className="w-4 h-4" />
            )}
            Reset
          </Button>
        </div>
      </div>
    </Card>
  );
}
