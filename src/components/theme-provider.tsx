import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useUser } from "@clerk/react";
import { supabase } from "@/integrations/supabase/client";
import {
  AMBIENT_WALLPAPERS,
  type BackgroundSourceType,
  type ColorModePreference,
  CORNER_RADIUS_OPTIONS,
  type CornerRadiusStyle,
  mapUserTypeToRoleTheme,
  type RoleTheme,
  type RoleThemePreference,
  validateHttpsImageUrl,
} from "@/lib/appearance";

type Theme = ColorModePreference;

export interface AppearanceRecord {
  roleThemePreference: RoleThemePreference;
  colorMode: ColorModePreference;
  bgSource: BackgroundSourceType;
  bgStoragePath: string | null;
  bgExternalUrl: string | null;
  customAccentLightHsl: string | null;
  customAccentDarkHsl: string | null;
  customOverlayOpacity: number;
  accentBlockedByCors: boolean;
  // Opera-style studio extensions persisted per user
  presetId: string;
  cornerRadius: CornerRadiusStyle;
  ambientWallpaperId: string | null;
  customAccentHex: string | null;
  localBgDataUrl?: string | null;
}

export interface AppearancePreviewOverride {
  roleThemePreference?: RoleThemePreference;
  colorMode?: ColorModePreference;
  backgroundUrl: string | null;
  customAccentLightHsl: string | null;
  customAccentDarkHsl: string | null;
  overlayOpacity: number;
  cornerRadius?: CornerRadiusStyle;
  ambientWallpaperId?: string | null;
}

const DEFAULT_RECORD: AppearanceRecord = {
  roleThemePreference: "auto",
  colorMode: "system",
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

function studioStorageKey(userId: string) {
  return `ideahub_appearance_v2_${userId}`;
}

export function saveStudioLocalAppearance(userId: string, record: AppearanceRecord) {
  try {
    localStorage.setItem(studioStorageKey(userId), JSON.stringify(record));
  } catch {
    // Ignore quota errors if very large; strip localBgDataUrl and retry
    try {
      const compact = { ...record, localBgDataUrl: null };
      localStorage.setItem(studioStorageKey(userId), JSON.stringify(compact));
    } catch {
      /* ignore */
    }
  }
}

export function loadStudioLocalAppearance(userId: string): Partial<AppearanceRecord> | null {
  try {
    const raw = localStorage.getItem(studioStorageKey(userId));
    if (!raw) return null;
    return JSON.parse(raw) as Partial<AppearanceRecord>;
  } catch {
    return null;
  }
}

type ThemeProviderProps = {
  children: React.ReactNode;
  defaultTheme?: Theme;
  storageKey?: string;
};

type ThemeProviderState = {
  theme: Theme;
  resolvedTheme: "light" | "dark";
  setTheme: (theme: Theme) => void;
  profileRoleTheme: RoleTheme;
  activeRoleTheme: RoleTheme;
  appearance: AppearanceRecord;
  appearanceLoaded: boolean;
  activeBackgroundUrl: string | null;
  activeAmbientWallpaperCss: string | null;
  activeOverlayOpacity: number;
  hasCustomAccent: boolean;
  setAppearanceState: (next: AppearanceRecord, resolvedBgUrl?: string | null) => void;
  setPreviewOverride: (preview: AppearancePreviewOverride | null) => void;
  refreshAppearance: () => Promise<void>;
};

const initialState: ThemeProviderState = {
  theme: "system",
  resolvedTheme: "light",
  setTheme: () => null,
  profileRoleTheme: "college",
  activeRoleTheme: "college",
  appearance: DEFAULT_RECORD,
  appearanceLoaded: false,
  activeBackgroundUrl: null,
  activeAmbientWallpaperCss: null,
  activeOverlayOpacity: 0.82,
  hasCustomAccent: false,
  setAppearanceState: () => null,
  setPreviewOverride: () => null,
  refreshAppearance: async () => {},
};

const ThemeProviderContext = createContext<ThemeProviderState>(initialState);

const CUSTOM_CSS_VARS = [
  "--primary",
  "--primary-foreground",
  "--primary-glow",
  "--ring",
  "--sidebar-primary",
  "--sidebar-primary-foreground",
  "--sidebar-ring",
] as const;

function clearCustomAccentCssVars(root: HTMLElement) {
  for (const key of CUSTOM_CSS_VARS) {
    root.style.removeProperty(key);
  }
}

export function ThemeProvider({
  children,
  defaultTheme = "system",
  storageKey = "ideahub-theme",
  ...props
}: ThemeProviderProps) {
  const { user, isLoaded, isSignedIn } = useUser();

  const [theme, setThemeState] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem(storageKey) as Theme | null;
      if (saved === "light" || saved === "dark" || saved === "system") return saved;
    } catch {
      /* ignore */
    }
    return defaultTheme;
  });

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  });

  const [profileRoleTheme, setProfileRoleTheme] = useState<RoleTheme>("college");
  const [appearance, setAppearance] = useState<AppearanceRecord>(DEFAULT_RECORD);
  const [appearanceLoaded, setAppearanceLoaded] = useState(false);
  const [signedBgUrl, setSignedBgUrl] = useState<string | null>(null);
  const [previewOverride, setPreviewOverride] =
    useState<AppearancePreviewOverride | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemPrefersDark(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const refreshAppearance = useCallback(async () => {
    if (!isLoaded) return;
    if (!isSignedIn || !user?.id) {
      setProfileRoleTheme("college");
      setAppearance(DEFAULT_RECORD);
      setSignedBgUrl(null);
      setPreviewOverride(null);
      setAppearanceLoaded(true);
      return;
    }

    const localExtra = loadStudioLocalAppearance(user.id);

    try {
      const [{ data: profileRow }, { data: appearanceRow }] = await Promise.all([
        supabase
          .from("profiles")
          .select("user_type, education, background")
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("user_appearance_settings")
          .select("*")
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);

      const typedProfile = profileRow as {
        user_type?: string | null;
        education?: unknown;
        background?: string | null;
      } | null;

      setProfileRoleTheme(
        mapUserTypeToRoleTheme(
          typedProfile?.user_type,
          typedProfile?.education,
          typedProfile?.background,
        ),
      );

      if (appearanceRow || localExtra) {
        const next: AppearanceRecord = {
          roleThemePreference:
            (appearanceRow?.role_theme as RoleThemePreference) ||
            localExtra?.roleThemePreference ||
            "auto",
          colorMode:
            (appearanceRow?.color_mode as ColorModePreference) ||
            localExtra?.colorMode ||
            "system",
          bgSource:
            (appearanceRow?.bg_source as BackgroundSourceType) ||
            localExtra?.bgSource ||
            "none",
          bgStoragePath: appearanceRow?.bg_storage_path ?? localExtra?.bgStoragePath ?? null,
          bgExternalUrl: appearanceRow?.bg_external_url ?? localExtra?.bgExternalUrl ?? null,
          customAccentLightHsl:
            appearanceRow?.custom_accent_light_hsl ?? localExtra?.customAccentLightHsl ?? null,
          customAccentDarkHsl:
            appearanceRow?.custom_accent_dark_hsl ?? localExtra?.customAccentDarkHsl ?? null,
          customOverlayOpacity: Number(
            appearanceRow?.custom_overlay_opacity ?? localExtra?.customOverlayOpacity ?? 0.82,
          ),
          accentBlockedByCors: Boolean(
            appearanceRow?.accent_blocked_by_cors ?? localExtra?.accentBlockedByCors,
          ),
          presetId: localExtra?.presetId ?? "classic-auto",
          cornerRadius: localExtra?.cornerRadius ?? "balanced",
          ambientWallpaperId: localExtra?.ambientWallpaperId ?? "none",
          customAccentHex: localExtra?.customAccentHex ?? null,
          localBgDataUrl: localExtra?.localBgDataUrl ?? null,
        };
        setAppearance(next);
        if (next.colorMode === "light" || next.colorMode === "dark" || next.colorMode === "system") {
          setThemeState(next.colorMode);
          try {
            localStorage.setItem(storageKey, next.colorMode);
          } catch {
            /* ignore */
          }
        }

        if (next.bgSource === "upload" && next.bgStoragePath) {
          const { data: signedData } = await supabase.storage
            .from("user-backgrounds")
            .createSignedUrl(next.bgStoragePath, 3600);
          setSignedBgUrl(signedData?.signedUrl ?? next.localBgDataUrl ?? null);
        } else if (next.bgSource === "upload" && next.localBgDataUrl) {
          setSignedBgUrl(next.localBgDataUrl);
        } else if (next.bgSource === "url" && next.bgExternalUrl) {
          const checked = validateHttpsImageUrl(next.bgExternalUrl);
          setSignedBgUrl(checked.valid && checked.normalized ? checked.normalized : null);
        } else {
          setSignedBgUrl(null);
        }
      } else {
        setAppearance(DEFAULT_RECORD);
        setSignedBgUrl(null);
      }
    } catch (err) {
      console.error("[ThemeProvider] refreshAppearance error:", err);
      if (localExtra) {
        const fallback: AppearanceRecord = { ...DEFAULT_RECORD, ...localExtra };
        setAppearance(fallback);
        setSignedBgUrl(fallback.localBgDataUrl ?? fallback.bgExternalUrl ?? null);
      }
    } finally {
      setAppearanceLoaded(true);
    }
  }, [isLoaded, isSignedIn, user?.id, storageKey]);

  useEffect(() => {
    void refreshAppearance();
  }, [refreshAppearance]);

  const effectiveColorMode = previewOverride?.colorMode ?? theme;
  const resolvedTheme: "light" | "dark" =
    effectiveColorMode === "system"
      ? systemPrefersDark
        ? "dark"
        : "light"
      : effectiveColorMode;

  const effectiveRolePref =
    previewOverride?.roleThemePreference ?? appearance.roleThemePreference;
  const activeRoleTheme: RoleTheme =
    effectiveRolePref === "auto" ? profileRoleTheme : effectiveRolePref;

  const activeAccentLight =
    previewOverride !== null
      ? previewOverride.customAccentLightHsl
      : appearance.accentBlockedByCors
        ? null
        : appearance.customAccentLightHsl;

  const activeAccentDark =
    previewOverride !== null
      ? previewOverride.customAccentDarkHsl
      : appearance.accentBlockedByCors
        ? null
        : appearance.customAccentDarkHsl;

  const activeBackgroundUrl =
    previewOverride !== null
      ? previewOverride.backgroundUrl
      : isSignedIn
        ? signedBgUrl
        : null;

  const effectiveAmbientId =
    previewOverride?.ambientWallpaperId !== undefined
      ? previewOverride.ambientWallpaperId
      : appearance.ambientWallpaperId;

  const activeAmbientWallpaperCss = useMemo(() => {
    if (!isSignedIn || activeBackgroundUrl) return null;
    if (!effectiveAmbientId || effectiveAmbientId === "none") return null;
    const found = AMBIENT_WALLPAPERS.find((w) => w.id === effectiveAmbientId);
    return found && found.cssBackground !== "none" ? found.cssBackground : null;
  }, [isSignedIn, activeBackgroundUrl, effectiveAmbientId]);

  const activeOverlayOpacity =
    previewOverride !== null
      ? previewOverride.overlayOpacity
      : appearance.customOverlayOpacity;

  const effectiveCornerRadius = previewOverride?.cornerRadius ?? appearance.cornerRadius;

  const hasCustomAccent = Boolean(
    isSignedIn && (resolvedTheme === "dark" ? activeAccentDark : activeAccentLight),
  );

  // Apply color mode class, role theme attribute, corner radius, and contrast-verified accent variables
  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(resolvedTheme);
    root.setAttribute("data-role-theme", activeRoleTheme);

    if (!isSignedIn) {
      clearCustomAccentCssVars(root);
      root.style.removeProperty("--private-bg-overlay");
      root.style.removeProperty("--radius");
      return;
    }

    const radiusObj = CORNER_RADIUS_OPTIONS.find((r) => r.id === effectiveCornerRadius);
    if (radiusObj) {
      root.style.setProperty("--radius", radiusObj.cssValue);
    } else {
      root.style.removeProperty("--radius");
    }

    root.style.setProperty("--private-bg-overlay", String(activeOverlayOpacity));

    const activeAccent = resolvedTheme === "dark" ? activeAccentDark : activeAccentLight;
    if (activeAccent) {
      const fg = resolvedTheme === "dark" ? "222 47% 8%" : "0 0% 100%";
      root.style.setProperty("--primary", activeAccent);
      root.style.setProperty("--primary-foreground", fg);
      root.style.setProperty("--primary-glow", activeAccent);
      root.style.setProperty("--ring", activeAccent);
      root.style.setProperty("--sidebar-primary", activeAccent);
      root.style.setProperty("--sidebar-primary-foreground", fg);
      root.style.setProperty("--sidebar-ring", activeAccent);
    } else {
      clearCustomAccentCssVars(root);
    }
  }, [
    resolvedTheme,
    activeRoleTheme,
    activeAccentLight,
    activeAccentDark,
    activeOverlayOpacity,
    effectiveCornerRadius,
    isSignedIn,
  ]);

  const setTheme = useCallback(
    (nextTheme: Theme) => {
      try {
        localStorage.setItem(storageKey, nextTheme);
      } catch {
        /* ignore */
      }
      setThemeState(nextTheme);
      setAppearance((prev) => {
        const updated = { ...prev, colorMode: nextTheme };
        if (user?.id) saveStudioLocalAppearance(user.id, updated);
        return updated;
      });

      if (isSignedIn && user?.id) {
        void supabase
          .from("user_appearance_settings")
          .upsert(
            {
              user_id: user.id,
              color_mode: nextTheme,
            },
            { onConflict: "user_id" },
          )
          .then(({ error }) => {
            if (error) {
              console.error("[ThemeProvider] failed to sync color_mode:", error.message);
            }
          });
      }
    },
    [storageKey, isSignedIn, user?.id],
  );

  const setAppearanceState = useCallback(
    (next: AppearanceRecord, resolvedBgUrl?: string | null) => {
      setAppearance(next);
      setThemeState(next.colorMode);
      try {
        localStorage.setItem(storageKey, next.colorMode);
      } catch {
        /* ignore */
      }
      if (user?.id) {
        saveStudioLocalAppearance(user.id, next);
      }
      if (resolvedBgUrl !== undefined) {
        setSignedBgUrl(resolvedBgUrl);
      }
    },
    [storageKey, user?.id],
  );

  const value = useMemo<ThemeProviderState>(
    () => ({
      theme,
      resolvedTheme,
      setTheme,
      profileRoleTheme,
      activeRoleTheme,
      appearance,
      appearanceLoaded,
      activeBackgroundUrl,
      activeAmbientWallpaperCss,
      activeOverlayOpacity,
      hasCustomAccent,
      setAppearanceState,
      setPreviewOverride,
      refreshAppearance,
    }),
    [
      theme,
      resolvedTheme,
      setTheme,
      profileRoleTheme,
      activeRoleTheme,
      appearance,
      appearanceLoaded,
      activeBackgroundUrl,
      activeAmbientWallpaperCss,
      activeOverlayOpacity,
      hasCustomAccent,
      setAppearanceState,
      refreshAppearance,
    ],
  );

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}

export const useTheme = () => {
  const context = useContext(ThemeProviderContext);
  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};