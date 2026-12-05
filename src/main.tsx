import React from "react";
import ReactDOM from "react-dom/client";
import { ClerkProvider } from "@clerk/react";
import App from "./App";
import "./index.css";
import "./i18n/config";
import { registerExtensionErrorGuard } from "./lib/ignoreExtensionErrors";

registerExtensionErrorGuard();

const PUBLISHABLE_KEY = "pk_test_ZXhvdGljLWJvYmNhdC05MDY2LmNsZXJrLmFjY291bnRzLmRldiQ";

if (!PUBLISHABLE_KEY) {
  throw new Error("Missing Clerk Publishable Key");
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ClerkProvider publishableKey={PUBLISHABLE_KEY}>
      <App />
    </ClerkProvider>
  </React.StrictMode>
);

// Defer PWA service worker registration until after first paint so boot stays snappy
if (import.meta.env.PROD && typeof window !== "undefined") {
  const scheduleSw = () => {
    void import("virtual:pwa-register").then(({ registerSW }) => {
      registerSW({ immediate: false });
    });
  };
  if (document.readyState === "complete") {
    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(scheduleSw, { timeout: 2500 });
    } else {
      window.setTimeout(scheduleSw, 100);
    }
  } else {
    window.addEventListener("load", scheduleSw, { once: true });
  }
}
