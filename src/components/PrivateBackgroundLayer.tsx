import { useTheme } from "@/components/theme-provider";
import { useUser } from "@clerk/react";

/**
 * Renders the signed-in user's private background image or ambient wallpaper behind the app
 * with a calibrated readability scrim overlay. Visible only to that user.
 */
export function PrivateBackgroundLayer() {
  const { isSignedIn } = useUser();
  const { activeBackgroundUrl, activeAmbientWallpaperCss } = useTheme();

  if (!isSignedIn || (!activeBackgroundUrl && !activeAmbientWallpaperCss)) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 -z-20 pointer-events-none select-none overflow-hidden"
      aria-hidden="true"
    >
      {activeBackgroundUrl ? (
        <img
          src={activeBackgroundUrl}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ) : (
        <div
          className="w-full h-full"
          style={{ backgroundImage: activeAmbientWallpaperCss ?? undefined }}
        />
      )}
      <div className="absolute inset-0 bg-background opacity-[var(--private-bg-overlay,0.82)]" />
    </div>
  );
}
