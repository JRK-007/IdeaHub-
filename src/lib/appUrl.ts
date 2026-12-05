export const IDEAHUB_BRAND_NAME = "IdeaHub+";

/**
 * Returns the active public origin for shareable IdeaHub+ links (Meet rooms,
 * Q&A links, verified badges) with zero configuration required.
 */
export function getPublicAppOrigin(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return "";
}

export function buildAppShareUrl(path: string): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const origin = getPublicAppOrigin();
  return origin ? `${origin}${cleanPath}` : cleanPath;
}
