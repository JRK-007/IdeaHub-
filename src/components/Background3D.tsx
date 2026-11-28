import { lazy, Suspense, useEffect, useState } from "react";

const LazyBackground3DCanvas = lazy(() => import("./Background3DCanvas"));

/**
 * Renders the WebGL 3D background only on desktop viewports (>= 768px)
 * when the user does not prefer reduced motion. Mobile devices never download
 * or run the Three.js / R3F bundle.
 */
const Background3D = () => {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }

    const desktopQuery = window.matchMedia("(min-width: 768px)");
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const evaluate = () => {
      setEnabled(desktopQuery.matches && !motionQuery.matches);
    };

    evaluate();
    desktopQuery.addEventListener("change", evaluate);
    motionQuery.addEventListener("change", evaluate);

    return () => {
      desktopQuery.removeEventListener("change", evaluate);
      motionQuery.removeEventListener("change", evaluate);
    };
  }, []);

  if (!enabled) return null;

  return (
    <Suspense fallback={null}>
      <LazyBackground3DCanvas />
    </Suspense>
  );
};

export default Background3D;
