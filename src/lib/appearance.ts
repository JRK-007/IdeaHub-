// Pure client utilities for role themes, Opera-style presets, image URL/file validation,
// canvas pixel color extraction, hex-to-HSL WCAG 2.1 (>= 4.5:1) contrast tuning,
// and gradient/ambient wallpaper definitions.

export type RoleTheme = "school" | "college" | "professional";
export type RoleThemePreference = "auto" | RoleTheme;
export type ColorModePreference = "light" | "dark" | "system";
export type BackgroundSourceType = "none" | "upload" | "url" | "preset";
export type CornerRadiusStyle = "sharp" | "balanced" | "rounded";

export interface OperaThemePreset {
  id: string;
  name: string;
  tagline: string;
  roleTheme: RoleThemePreference;
  recommendedMode?: ColorModePreference;
  accentHex: string;
  lightAccentHsl: string;
  darkAccentHsl: string;
  previewBgLight: string;
  previewBgDark: string;
  previewSurfaceLight: string;
  previewSurfaceDark: string;
  previewAccentHex: string;
  wallpaperId: string | null;
}

export interface AmbientWallpaperPreset {
  id: string;
  name: string;
  cssBackground: string;
  thumbnailCss: string;
  accentHex: string;
}

export const CORNER_RADIUS_OPTIONS: Array<{
  id: CornerRadiusStyle;
  label: string;
  cssValue: string;
}> = [
  { id: "sharp", label: "Sharp", cssValue: "0.25rem" },
  { id: "balanced", label: "Balanced", cssValue: "0.5rem" },
  { id: "rounded", label: "Modern", cssValue: "0.9rem" },
];

export const AMBIENT_WALLPAPERS: AmbientWallpaperPreset[] = [
  {
    id: "none",
    name: "Clean Solid",
    cssBackground: "none",
    thumbnailCss: "linear-gradient(135deg, hsl(var(--muted)) 0%, hsl(var(--background)) 100%)",
    accentHex: "#2563EB",
  },
  {
    id: "aurora-nord",
    name: "Nordic Aurora",
    cssBackground:
      "radial-gradient(1200px 700px at 15% 15%, rgba(14, 165, 233, 0.38), transparent 60%), radial-gradient(900px 600px at 85% 80%, rgba(16, 185, 129, 0.30), transparent 62%), linear-gradient(135deg, #071324 0%, #0D2238 52%, #081826 100%)",
    thumbnailCss:
      "radial-gradient(circle at 20% 25%, #0EA5E9, transparent 60%), linear-gradient(135deg, #071324 0%, #0F2942 100%)",
    accentHex: "#0284C7",
  },
  {
    id: "crimson-gx",
    name: "Crimson Studio",
    cssBackground:
      "radial-gradient(1100px 650px at 85% 12%, rgba(225, 29, 72, 0.34), transparent 58%), radial-gradient(800px 550px at 10% 88%, rgba(244, 63, 94, 0.18), transparent 60%), linear-gradient(135deg, #110912 0%, #1C0D18 50%, #0D0B12 100%)",
    thumbnailCss:
      "radial-gradient(circle at 80% 20%, #E11D48, transparent 60%), linear-gradient(135deg, #110912 0%, #240F1C 100%)",
    accentHex: "#E11D48",
  },
  {
    id: "emerald-pine",
    name: "Forest Calm",
    cssBackground:
      "radial-gradient(1000px 620px at 20% 80%, rgba(16, 185, 129, 0.30), transparent 58%), radial-gradient(900px 580px at 80% 20%, rgba(20, 184, 166, 0.24), transparent 60%), linear-gradient(135deg, #061814 0%, #0B2822 50%, #071312 100%)",
    thumbnailCss:
      "radial-gradient(circle at 30% 75%, #10B981, transparent 60%), linear-gradient(135deg, #061814 0%, #0F352C 100%)",
    accentHex: "#0D9488",
  },
  {
    id: "amber-horizon",
    name: "Amber Dusk",
    cssBackground:
      "radial-gradient(1050px 650px at 78% 22%, rgba(245, 158, 11, 0.30), transparent 58%), radial-gradient(850px 580px at 18% 82%, rgba(234, 88, 12, 0.22), transparent 60%), linear-gradient(135deg, #161009 0%, #24190C 52%, #110D0A 100%)",
    thumbnailCss:
      "radial-gradient(circle at 75% 25%, #F59E0B, transparent 60%), linear-gradient(135deg, #161009 0%, #2E1F0E 100%)",
    accentHex: "#D97706",
  },
  {
    id: "cobalt-slate",
    name: "Cobalt Slate",
    cssBackground:
      "radial-gradient(1000px 640px at 50% 0%, rgba(59, 130, 246, 0.28), transparent 65%), linear-gradient(180deg, #0B1324 0%, #111C33 100%)",
    thumbnailCss:
      "radial-gradient(circle at 50% 10%, #3B82F6, transparent 65%), linear-gradient(180deg, #0B1324 0%, #162544 100%)",
    accentHex: "#2563EB",
  },
];

export const OPERA_THEME_PRESETS: OperaThemePreset[] = [
  {
    id: "classic-auto",
    name: "Adaptive Role",
    tagline: "Matches your profile role automatically",
    roleTheme: "auto",
    accentHex: "#2563EB",
    lightAccentHsl: "224 71% 40%",
    darkAccentHsl: "217 91% 65%",
    previewBgLight: "#F8FAFC",
    previewBgDark: "#0B111E",
    previewSurfaceLight: "#FFFFFF",
    previewSurfaceDark: "#141D2F",
    previewAccentHex: "#3B82F6",
    wallpaperId: "none",
  },
  {
    id: "opera-crimson",
    name: "Crimson Studio",
    tagline: "High-contrast obsidian with ruby accent",
    roleTheme: "professional",
    accentHex: "#E11D48",
    lightAccentHsl: "347 77% 42%",
    darkAccentHsl: "347 84% 66%",
    previewBgLight: "#FDF8FA",
    previewBgDark: "#120A10",
    previewSurfaceLight: "#FFFFFF",
    previewSurfaceDark: "#1E1119",
    previewAccentHex: "#F43F5E",
    wallpaperId: "crimson-gx",
  },
  {
    id: "nordic-aurora",
    name: "Nordic Aurora",
    tagline: "Arctic teal and cool midnight depth",
    roleTheme: "college",
    accentHex: "#0284C7",
    lightAccentHsl: "200 84% 34%",
    darkAccentHsl: "198 88% 62%",
    previewBgLight: "#F4FAFD",
    previewBgDark: "#071324",
    previewSurfaceLight: "#FFFFFF",
    previewSurfaceDark: "#0F223A",
    previewAccentHex: "#0EA5E9",
    wallpaperId: "aurora-nord",
  },
  {
    id: "emerald-calm",
    name: "Forest Calm",
    tagline: "Deep emerald pine with balanced warmth",
    roleTheme: "school",
    accentHex: "#0D9488",
    lightAccentHsl: "173 76% 28%",
    darkAccentHsl: "171 68% 54%",
    previewBgLight: "#F6FAF8",
    previewBgDark: "#071713",
    previewSurfaceLight: "#FFFFFF",
    previewSurfaceDark: "#0F2821",
    previewAccentHex: "#10B981",
    wallpaperId: "emerald-pine",
  },
  {
    id: "amber-dusk",
    name: "Amber Dusk",
    tagline: "Warm charcoal with burnished gold",
    roleTheme: "professional",
    accentHex: "#D97706",
    lightAccentHsl: "32 82% 36%",
    darkAccentHsl: "38 92% 62%",
    previewBgLight: "#FCF9F4",
    previewBgDark: "#161009",
    previewSurfaceLight: "#FFFFFF",
    previewSurfaceDark: "#24190C",
    previewAccentHex: "#F59E0B",
    wallpaperId: "amber-horizon",
  },
  {
    id: "minimal-slate",
    name: "Crisp Minimal",
    tagline: "Clean graphite with scholarly cobalt",
    roleTheme: "college",
    accentHex: "#2563EB",
    lightAccentHsl: "221 76% 42%",
    darkAccentHsl: "217 90% 66%",
    previewBgLight: "#F8FAFC",
    previewBgDark: "#0B1324",
    previewSurfaceLight: "#FFFFFF",
    previewSurfaceDark: "#121D34",
    previewAccentHex: "#3B82F6",
    wallpaperId: "cobalt-slate",
  },
];

export const ACCENT_SWATCHES: Array<{ name: string; hex: string }> = [
  { name: "Cobalt", hex: "#2563EB" },
  { name: "Crimson", hex: "#E11D48" },
  { name: "Emerald", hex: "#059669" },
  { name: "Arctic", hex: "#0284C7" },
  { name: "Amber", hex: "#D97706" },
  { name: "Violet", hex: "#7C3AED" },
  { name: "Teal", hex: "#0D9488" },
  { name: "Slate", hex: "#475569" },
];

export const ROLE_THEME_OPTIONS: Array<{
  id: RoleThemePreference;
  label: string;
  description: string;
}> = [
  {
    id: "auto",
    label: "Automatic (from profile)",
    description: "Follows your profile role: school, college, or professional.",
  },
  {
    id: "school",
    label: "School",
    description: "Warm paper canvas with deep emerald-teal accents.",
  },
  {
    id: "college",
    label: "College",
    description: "Crisp neutral slate with scholarly cobalt accents.",
  },
  {
    id: "professional",
    label: "Professional",
    description: "Restrained graphite and executive steel-navy palette.",
  },
];

export const MAX_BG_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_BG_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export function mapUserTypeToRoleTheme(
  userType?: string | null,
  education?: unknown,
  background?: string | null,
): RoleTheme {
  const normalized = (userType ?? "").trim().toLowerCase();
  if (normalized === "school_student" || normalized === "school" || normalized === "student") {
    return "school";
  }
  if (
    normalized === "college_student" ||
    normalized === "college" ||
    normalized === "research_scholar" ||
    normalized === "institution"
  ) {
    return "college";
  }
  if (
    normalized === "professional" ||
    normalized === "faculty" ||
    normalized === "industry_mentor" ||
    normalized === "recruiter" ||
    normalized === "startup_founder" ||
    normalized === "organization"
  ) {
    return "professional";
  }

  // Fallback inspection from background or education when user_type is unset or "other"
  const bg = (background ?? "").toLowerCase();
  if (/\b(school|high school|class\s*\d+|grade\s*\d+|cbse|icse|igcse)\b/i.test(bg)) {
    return "school";
  }
  if (Array.isArray(education) && education.length > 0) {
    const eduText = JSON.stringify(education).toLowerCase();
    if (
      /\b(b\.?tech|b\.?e\.?|b\.?sc|b\.?a\.?|m\.?tech|m\.?sc|mba|phd|bachelor|master|university|college|diploma)\b/i.test(
        eduText,
      )
    ) {
      return "college";
    }
    if (/\b(school|high school|secondary|class\s*\d+|grade\s*\d+)\b/i.test(eduText)) {
      return "school";
    }
  }
  return "college";
}

export function validateBackgroundImageFile(file: File): string | null {
  if (!file) return "Choose an image file first.";
  if (file.size > MAX_BG_FILE_BYTES) {
    return "Background image must be 5 MB or smaller.";
  }
  const lower = file.name.toLowerCase();
  const validExt =
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".png") ||
    lower.endsWith(".webp");
  const validMime = ALLOWED_BG_MIME_TYPES.includes(
    file.type as (typeof ALLOWED_BG_MIME_TYPES)[number],
  );
  if (!validMime && !validExt) {
    return "Only JPG, PNG, or WebP images are supported.";
  }
  return null;
}

export function validateHttpsImageUrl(raw: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: "Paste an https:// image link first." };
  }
  if (trimmed.length > 1000) {
    return { valid: false, error: "Image link must be 1,000 characters or shorter." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: "Enter a valid https:// URL." };
  }
  if (parsed.protocol !== "https:") {
    return { valid: false, error: "Only secure https:// image links are allowed." };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host.includes(".") ||
    host === "localhost" ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return { valid: false, error: "Private or local network image links are not allowed." };
  }
  return { valid: true, normalized: parsed.toString() };
}

/** Converts an uploaded File into a compressed data URL (for resilient local persistence fallback). */
export async function fileToCompactDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1440;
        const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
        const width = Math.max(1, Math.round((img.width || 1280) * scale));
        const height = Math.max(1, Math.round((img.height || 720) * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error("Canvas unavailable"));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/webp", 0.82);
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error || new Error("Could not read file"));
      reader.readAsDataURL(file);
    };
    img.src = objectUrl;
  });
}

// ---------- WCAG 2.1 Color & Contrast Math ----------

interface RGB {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
}

interface HSL {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
}

function srgbToLinear(c255: number): number {
  const c = c255 / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(rgb: RGB): number {
  return (
    0.2126 * srgbToLinear(rgb.r) +
    0.7152 * srgbToLinear(rgb.g) +
    0.0722 * srgbToLinear(rgb.b)
  );
}

export function contrastRatio(rgbA: RGB, rgbB: RGB): number {
  const l1 = relativeLuminance(rgbA);
  const l2 = relativeLuminance(rgbB);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
}

export function hslToRgb({ h, s, l }: HSL): RGB {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (h < 60) {
    r1 = c;
    g1 = x;
  } else if (h < 120) {
    r1 = x;
    g1 = c;
  } else if (h < 180) {
    g1 = c;
    b1 = x;
  } else if (h < 240) {
    g1 = x;
    b1 = c;
  } else if (h < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

function rgbToHsl({ r, g, b }: RGB): HSL {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }

  return {
    h: Math.round((h + 360) % 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hexToRgb(hex: string): RGB | null {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(clean)) return null;
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const num = Number.parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function hexToCalibratedAccentPair(hex: string): {
  lightHsl: string;
  darkHsl: string;
  lightContrast: number;
  darkContrast: number;
} {
  const rgb = hexToRgb(hex) ?? { r: 37, g: 99, b: 235 };
  return calibrateAccessibleAccentPair(rgb);
}

const WHITE_RGB: RGB = { r: 255, g: 255, b: 255 };
const LIGHT_BG_RGB: RGB = { r: 248, g: 250, b: 252 }; // ~hsl(210 25% 98%)
const DARK_BG_RGB: RGB = { r: 12, g: 17, b: 28 }; // ~hsl(222 40% 7%)
const DARK_FG_RGB: RGB = { r: 11, g: 16, b: 26 }; // primary-foreground in dark mode

export function formatHslToken(hsl: HSL): string {
  return `${Math.round(hsl.h)} ${Math.round(hsl.s)}% ${Math.round(hsl.l)}%`;
}

export function calibrateAccessibleAccentPair(sourceRgb: RGB): {
  lightHsl: string;
  darkHsl: string;
  lightContrast: number;
  darkContrast: number;
} {
  const base = rgbToHsl(sourceRgb);
  // Restrain saturation for calm, non-neon aesthetics
  const lightSat = Math.min(76, Math.max(base.s < 12 ? 18 : 42, base.s));
  const darkSat = Math.min(80, Math.max(base.s < 12 ? 22 : 48, base.s));

  let lightL = Math.min(46, Math.max(20, base.l));
  while (lightL > 14) {
    const candidate = hslToRgb({ h: base.h, s: lightSat, l: lightL });
    if (
      contrastRatio(candidate, WHITE_RGB) >= 4.65 &&
      contrastRatio(candidate, LIGHT_BG_RGB) >= 4.5
    ) {
      break;
    }
    lightL -= 1;
  }

  let darkL = Math.max(54, Math.min(78, base.l));
  while (darkL < 84) {
    const candidate = hslToRgb({ h: base.h, s: darkSat, l: darkL });
    if (
      contrastRatio(candidate, DARK_BG_RGB) >= 4.8 &&
      contrastRatio(candidate, DARK_FG_RGB) >= 4.8
    ) {
      break;
    }
    darkL += 1;
  }

  const finalLightRgb = hslToRgb({ h: base.h, s: lightSat, l: lightL });
  const finalDarkRgb = hslToRgb({ h: base.h, s: darkSat, l: darkL });

  return {
    lightHsl: formatHslToken({ h: base.h, s: lightSat, l: lightL }),
    darkHsl: formatHslToken({ h: base.h, s: darkSat, l: darkL }),
    lightContrast: Number(contrastRatio(finalLightRgb, WHITE_RGB).toFixed(2)),
    darkContrast: Number(contrastRatio(finalDarkRgb, DARK_BG_RGB).toFixed(2)),
  };
}

export interface ImageExtractionResult {
  status: "ok" | "cors_blocked" | "load_failed";
  previewRenderable: boolean;
  lightHsl?: string;
  darkHsl?: string;
  lightContrast?: number;
  darkContrast?: number;
  overlayOpacity?: number;
  message?: string;
}

function loadImageElement(src: string, withCors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (withCors) {
      img.crossOrigin = "anonymous";
    }
    img.referrerPolicy = "no-referrer";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image load failed"));
    img.src = src;
  });
}

export async function extractAccentFromImageSource(
  src: string,
  options: { isExternalUrl: boolean },
): Promise<ImageExtractionResult> {
  try {
    const img = await loadImageElement(src, options.isExternalUrl);
    const canvas = document.createElement("canvas");
    const size = 64;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      return {
        status: "cors_blocked",
        previewRenderable: true,
        overlayOpacity: 0.82,
        message:
          "Browser canvas color reading is unavailable; keeping your active theme colors.",
      };
    }

    ctx.drawImage(img, 0, 0, size, size);
    let data: Uint8ClampedArray;
    try {
      data = ctx.getImageData(0, 0, size, size).data;
    } catch {
      return {
        status: "cors_blocked",
        previewRenderable: true,
        overlayOpacity: 0.82,
        message:
          "This website blocks reading its colors in the browser, so your selected theme colors were kept.",
      };
    }

    // Hue-bucketed weighted sampling for calm dominant accent selection
    const buckets = new Map<
      number,
      { weight: number; rSum: number; gSum: number; bSum: number }
    >();
    let totalLum = 0;
    let lumCount = 0;
    let fallbackR = 0;
    let fallbackG = 0;
    let fallbackB = 0;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 120) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      const lum = relativeLuminance({ r, g, b });
      totalLum += lum;
      lumCount += 1;
      fallbackR += r;
      fallbackG += g;
      fallbackB += b;

      const hsl = rgbToHsl({ r, g, b });
      if (hsl.l < 12 || hsl.l > 88 || hsl.s < 16) continue;

      const bucketKey = Math.floor(hsl.h / 18);
      const weight = (hsl.s / 100) * (1 - Math.abs(hsl.l - 50) / 55);
      const existing = buckets.get(bucketKey);
      if (existing) {
        existing.weight += weight;
        existing.rSum += r * weight;
        existing.gSum += g * weight;
        existing.bSum += b * weight;
      } else {
        buckets.set(bucketKey, {
          weight,
          rSum: r * weight,
          gSum: g * weight,
          bSum: b * weight,
        });
      }
    }

    let chosenRgb: RGB;
    if (buckets.size > 0) {
      const best = [...buckets.values()].sort((a, b) => b.weight - a.weight)[0];
      chosenRgb = {
        r: Math.round(best.rSum / best.weight),
        g: Math.round(best.gSum / best.weight),
        b: Math.round(best.bSum / best.weight),
      };
    } else if (lumCount > 0) {
      chosenRgb = {
        r: Math.round(fallbackR / lumCount),
        g: Math.round(fallbackG / lumCount),
        b: Math.round(fallbackB / lumCount),
      };
    } else {
      chosenRgb = { r: 42, g: 82, b: 140 };
    }

    const calibrated = calibrateAccessibleAccentPair(chosenRgb);
    const avgLum = lumCount > 0 ? totalLum / lumCount : 0.5;
    const overlayOpacity = Number(
      Math.min(0.88, Math.max(0.76, 0.78 + Math.abs(avgLum - 0.5) * 0.16)).toFixed(2),
    );

    return {
      status: "ok",
      previewRenderable: true,
      lightHsl: calibrated.lightHsl,
      darkHsl: calibrated.darkHsl,
      lightContrast: calibrated.lightContrast,
      darkContrast: calibrated.darkContrast,
      overlayOpacity,
    };
  } catch {
    if (options.isExternalUrl) {
      try {
        await loadImageElement(src, false);
        return {
          status: "cors_blocked",
          previewRenderable: true,
          overlayOpacity: 0.82,
          message:
            "This website blocks reading its colors in the browser, so your selected theme colors were kept.",
        };
      } catch {
        return {
          status: "load_failed",
          previewRenderable: false,
          message:
            "Could not load an image from that link. Check the https:// URL or upload the image file instead.",
        };
      }
    }

    return {
      status: "load_failed",
      previewRenderable: false,
      message: "Could not read that image file. Try a standard JPG, PNG, or WebP.",
    };
  }
}
