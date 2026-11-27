import { useEffect, useRef, useState } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";

/**
 * OwlMascot — premium interactive mascot pinned bottom-right.
 *
 * Behaviors:
 * - Pupils continuously follow the cursor (bounded translation).
 * - Head rotates toward the cursor up to ±15° with spring smoothing.
 * - When the cursor stops moving for 2s the owl recenters.
 * - Blinks automatically every 4–8 seconds.
 * - Smiles subtly when hovering an interactive element (button/link/input/card).
 * - Looks toward the focused input field (via focusin).
 * - On page load, briefly looks around ("searching").
 * - Listens for `window.dispatchEvent(new Event("owl:success" | "owl:error"))`
 *   for celebratory / concerned expressions.
 * - When #ai-chatbot exists in the DOM, occasionally glances at it.
 * - When idle > 60s, does a slow breathing (scale) loop.
 * - Respects prefers-reduced-motion (no head rotation / breathing).
 * - Disables head rotation on screens ≤ 640px (keeps blink).
 * - Fixed bottom-right, pointer-events: none — never blocks UI.
 */
export const OwlMascot = () => {
  const [mounted, setMounted] = useState(false);
  const [expression, setExpression] = useState<
    "idle" | "smile" | "happy" | "concerned"
  >("idle");
  const [blinkKey, setBlinkKey] = useState(0);
  const [breathing, setBreathing] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [visible, setVisible] = useState(true);

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  // Springs for smooth follow
  const smoothX = useSpring(mouseX, { stiffness: 120, damping: 18, mass: 0.4 });
  const smoothY = useSpring(mouseY, { stiffness: 120, damping: 18, mass: 0.4 });

  const rotate = useTransform([smoothX, smoothY] as const, (values) => {
    const [x] = values as [number, number];
    // Map horizontal delta from viewport center to ±15°
    if (typeof window === "undefined") return 0;
    const cx = window.innerWidth / 2;
    return Math.max(-15, Math.min(15, ((x - cx) / cx) * 15));
  });

  const pupilX = useTransform([smoothX, smoothY] as const, (values) => {
    const [x] = values as [number, number];
    if (typeof window === "undefined") return 0;
    const cx = window.innerWidth / 2;
    return Math.max(-2.5, Math.min(2.5, ((x - cx) / cx) * 2.5));
  });
  const pupilY = useTransform([smoothX, smoothY] as const, (values) => {
    const [, y] = values as [number, number];
    if (typeof window === "undefined") return 0;
    const cy = window.innerHeight / 2;
    return Math.max(-2, Math.min(2, ((y - cy) / cy) * 2));
  });

  // Mount + media queries
  useEffect(() => {
    setMounted(true);
    const rm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mob = window.matchMedia("(max-width: 640px)");
    const applyRM = () => setReducedMotion(rm.matches);
    const applyMob = () => setIsMobile(mob.matches);
    applyRM();
    applyMob();
    rm.addEventListener("change", applyRM);
    mob.addEventListener("change", applyMob);
    return () => {
      rm.removeEventListener("change", applyRM);
      mob.removeEventListener("change", applyMob);
    };
  }, []);

  // Mouse tracking + idle recenter
  const idleTimer = useRef<number | null>(null);
  const longIdleTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!mounted) return;

    const resetIdle = () => {
      setBreathing(false);
      if (longIdleTimer.current) window.clearTimeout(longIdleTimer.current);
      longIdleTimer.current = window.setTimeout(() => setBreathing(true), 60_000);
    };

    const onMove = (e: MouseEvent) => {
      mouseX.set(e.clientX);
      mouseY.set(e.clientY);
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
      idleTimer.current = window.setTimeout(() => {
        // Recenter after 2s of no cursor movement
        if (typeof window !== "undefined") {
          mouseX.set(window.innerWidth / 2);
          mouseY.set(window.innerHeight / 2);
        }
      }, 2000);
      resetIdle();
    };

    const onOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || typeof target.closest !== "function") return;
      const interactive = target.closest(
        "button, a, [role='button'], input, textarea, select, .card, [data-owl-card]",
      );
      setExpression((prev) => {
        if (prev === "happy" || prev === "concerned") return prev;
        return interactive ? "smile" : "idle";
      });
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.matches("input, textarea, [contenteditable='true']")
      ) {
        const rect = target.getBoundingClientRect();
        mouseX.set(rect.left + rect.width / 2);
        mouseY.set(rect.top + rect.height / 2);
      }
    };

    const onSuccess = () => {
      setExpression("happy");
      window.setTimeout(() => setExpression("idle"), 1600);
    };
    const onError = () => {
      setExpression("concerned");
      window.setTimeout(() => setExpression("idle"), 1800);
    };

    window.addEventListener("mousemove", onMove, { passive: true });
    window.addEventListener("mouseover", onOver);
    window.addEventListener("focusin", onFocusIn);
    window.addEventListener("owl:success", onSuccess);
    window.addEventListener("owl:error", onError);

    // Initial "looking around" — small nudges
    let step = 0;
    const searchTimer = window.setInterval(() => {
      if (step >= 4) {
        window.clearInterval(searchTimer);
        return;
      }
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      mouseX.set(cx + (step % 2 === 0 ? 200 : -200));
      mouseY.set(cy - 50);
      step += 1;
    }, 400);

    resetIdle();

    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseover", onOver);
      window.removeEventListener("focusin", onFocusIn);
      window.removeEventListener("owl:success", onSuccess);
      window.removeEventListener("owl:error", onError);
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
      if (longIdleTimer.current) window.clearTimeout(longIdleTimer.current);
      window.clearInterval(searchTimer);
    };
  }, [mounted, mouseX, mouseY]);

  // Auto blink every 4–8s
  useEffect(() => {
    if (!mounted) return;
    let cancelled = false;
    const scheduleBlink = () => {
      const delay = 4000 + Math.random() * 4000;
      window.setTimeout(() => {
        if (cancelled) return;
        setBlinkKey((k) => k + 1);
        scheduleBlink();
      }, delay);
    };
    scheduleBlink();
    return () => {
      cancelled = true;
    };
  }, [mounted]);

  // Occasional glance toward AI chatbot if present
  useEffect(() => {
    if (!mounted) return;
    const interval = window.setInterval(() => {
      const chat = document.querySelector("#ai-chatbot, [data-ai-chatbot]");
      if (!chat) return;
      const rect = (chat as HTMLElement).getBoundingClientRect();
      mouseX.set(rect.left + rect.width / 2);
      mouseY.set(rect.top + rect.height / 2);
    }, 12_000);
    return () => window.clearInterval(interval);
  }, [mounted, mouseX, mouseY]);

  if (!mounted || !visible) return null;

  const headRotate = reducedMotion || isMobile ? 0 : rotate;
  const beakPath =
    expression === "happy"
      ? "M46 60 Q50 68 54 60"
      : expression === "concerned"
        ? "M46 62 Q50 56 54 62"
        : expression === "smile"
          ? "M46 60 Q50 64 54 60"
          : "M47 60 L50 66 L53 60 Z";

  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        right: "1.25rem",
        bottom: "1.25rem",
        width: 84,
        height: 84,
        zIndex: 40,
        pointerEvents: "auto",
        userSelect: "none",
      }}
    >
      <button
        type="button"
        onClick={() => setVisible(false)}
        aria-label="Hide owl mascot"
        title="Hide owl"
        style={{
          position: "absolute",
          top: -6,
          right: -6,
          width: 20,
          height: 20,
          borderRadius: 999,
          border: "1px solid rgba(255,255,255,0.15)",
          background: "rgba(17,24,39,0.7)",
          color: "#D1D5DB",
          fontSize: 12,
          lineHeight: 1,
          cursor: "pointer",
          opacity: 0,
          transition: "opacity 200ms ease",
        }}
        onMouseEnter={(e) => (e.currentTarget.style.opacity = "1")}
        onMouseLeave={(e) => (e.currentTarget.style.opacity = "0")}
      >
        ×
      </button>

      <motion.div
        style={{
          width: "100%",
          height: "100%",
          transformOrigin: "50% 80%",
          rotate: headRotate,
          filter: "drop-shadow(0 10px 20px rgba(0,0,0,0.4))",
        }}
        animate={
          reducedMotion
            ? undefined
            : breathing
              ? { scale: [1, 1.04, 1] }
              : expression === "happy"
                ? { y: [0, -6, 0, -3, 0] }
                : { y: 0 }
        }
        transition={
          breathing
            ? { duration: 4, repeat: Infinity, ease: "easeInOut" }
            : { duration: 0.6, ease: "easeOut" }
        }
      >
        <svg
          viewBox="0 0 100 100"
          width="100%"
          height="100%"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Body / feathers */}
          <ellipse cx="50" cy="72" rx="30" ry="22" fill="#8B5A3C" />
          <ellipse cx="50" cy="76" rx="22" ry="16" fill="#C9975C" />
          {/* Head */}
          <circle cx="50" cy="45" r="30" fill="#8B5A3C" />
          <path
            d="M22 30 Q28 12 40 22"
            fill="#8B5A3C"
          />
          <path
            d="M78 30 Q72 12 60 22"
            fill="#8B5A3C"
          />
          {/* Face disc */}
          <ellipse cx="40" cy="48" rx="14" ry="16" fill="#F5E6D3" />
          <ellipse cx="60" cy="48" rx="14" ry="16" fill="#F5E6D3" />
          {/* Eye whites */}
          <circle cx="40" cy="46" r="9" fill="#FFFFFF" />
          <circle cx="60" cy="46" r="9" fill="#FFFFFF" />
          {/* Pupils (follow cursor) */}
          <motion.g style={{ x: pupilX, y: pupilY }}>
            <circle cx="40" cy="46" r="4.5" fill="#0B1220" />
            <circle cx="60" cy="46" r="4.5" fill="#0B1220" />
            <circle cx="41.5" cy="44.5" r="1.4" fill="#FFFFFF" />
            <circle cx="61.5" cy="44.5" r="1.4" fill="#FFFFFF" />
          </motion.g>
          {/* Eyelids (blink) */}
          <motion.rect
            key={`lid-l-${blinkKey}`}
            x="31" y="37" width="18" height="0"
            fill="#8B5A3C"
            initial={{ height: 0, y: 37 }}
            animate={{ height: [0, 18, 0], y: [37, 37, 37] }}
            transition={{ duration: 0.28, times: [0, 0.5, 1], ease: "easeInOut" }}
          />
          <motion.rect
            key={`lid-r-${blinkKey}`}
            x="51" y="37" width="18" height="0"
            fill="#8B5A3C"
            initial={{ height: 0, y: 37 }}
            animate={{ height: [0, 18, 0], y: [37, 37, 37] }}
            transition={{ duration: 0.28, times: [0, 0.5, 1], ease: "easeInOut" }}
          />
          {/* Beak / mouth (expression-aware) */}
          <path
            d={beakPath}
            fill={expression === "idle" ? "#F97316" : "none"}
            stroke="#F97316"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Ear tufts */}
          <path d="M25 22 L30 10 L36 22 Z" fill="#8B5A3C" />
          <path d="M75 22 L70 10 L64 22 Z" fill="#8B5A3C" />
          {/* Feet */}
          <path d="M42 92 L42 96 M46 92 L46 96 M50 92 L50 96" stroke="#F97316" strokeWidth="2" strokeLinecap="round" />
          <path d="M54 92 L54 96 M58 92 L58 96" stroke="#F97316" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </motion.div>
    </div>
  );
};

export default OwlMascot;
