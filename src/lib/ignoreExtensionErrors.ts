const EXTENSION_URL_RE = /(?:chrome|moz|safari(?:-web)?)-extension:\/\//i;

function isExtensionError(message: string, source?: string, stack?: string): boolean {
  if (source && EXTENSION_URL_RE.test(source)) return true;
  if (stack && EXTENSION_URL_RE.test(stack)) return true;
  if (/failed to connect to metamask/i.test(message) && (!stack || EXTENSION_URL_RE.test(stack))) {
    return true;
  }
  return false;
}

/**
 * Prevents uncaught errors injected by third-party browser extensions (e.g. MetaMask's
 * chrome-extension://.../inpage.js) from crashing or polluting the app's error telemetry.
 */
export function registerExtensionErrorGuard(): void {
  if (typeof window === "undefined") return;

  window.addEventListener(
    "error",
    (event) => {
      const stack = event.error instanceof Error ? event.error.stack : undefined;
      if (isExtensionError(event.message || "", event.filename || "", stack)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );

  window.addEventListener(
    "unhandledrejection",
    (event) => {
      const reason = event.reason;
      const message =
        reason instanceof Error
          ? reason.message
          : typeof reason === "string"
            ? reason
            : reason && typeof reason === "object" && "message" in reason
              ? String((reason as { message?: unknown }).message ?? "")
              : "";
      const stack =
        reason instanceof Error
          ? reason.stack
          : reason && typeof reason === "object" && "stack" in reason
            ? String((reason as { stack?: unknown }).stack ?? "")
            : undefined;
      if (isExtensionError(message, undefined, stack)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );
}
