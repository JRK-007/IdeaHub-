// Pure client utilities for role themes, image URL/file validation,
// canvas pixel color extraction, and WCAG 2.1 (>= 4.5:1) contrast tuning.

export type RoleTheme = "school" | "college" | "professional";
export type RoleThemePreference = "auto" | RoleTheme;
export type ColorModePreference = "light" | "dark" | "system";
export type BackgroundSourceType = "none" | "upload" | "url";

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

export function mapUserTypeToRoleTheme(userType?: string | null): RoleTheme {
  if (userType === "school_student") return "school";
  if (
    userType === "professional" ||
    userType === "faculty" ||
    userType === "industry_mentor" ||
    userType === "recruiter" ||
    userType === "startup_founder" ||
    userType === "organization"
  ) {
    return "professional";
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
  const lightSat = Math.min(72, Math.max(base.s < 12 ? 18 : 38, base.s));
  const darkSat = Math.min(76, Math.max(base.s < 12 ? 22 : 44, base.s));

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
          "Browser canvas color reading is unavailable; keeping your active role theme colors.",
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
          "This website blocks reading its colors in the browser, so your role theme colors were kept. Upload the file directly if you want automatic accent colors.",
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
      // Skip near-white, near-black, and muddy low-saturation tones when selecting accent
      if (hsl.l < 12 || hsl.l > 88 || hsl.s < 16) continue;

      const bucketKey = Math.floor(hsl.h / 18); // 20 hue buckets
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
    // Higher overlay opacity on mid/high-contrast images so foreground text always reads easily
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
      // Retry without crossOrigin to verify if the remote image itself is renderable
      try {
        await loadImageElement(src, false);
        return {
          status: "cors_blocked",
          previewRenderable: true,
          overlayOpacity: 0.82,
          message:
            "This website blocks reading its colors in the browser, so your role theme colors were kept. Upload the image file directly if you want automatic accent colors.",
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
