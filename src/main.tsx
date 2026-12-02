import React from "react";
import ReactDOM from "react-dom/client";
import { ClerkProvider } from "@clerk/react";
import App from "./App";
import "./index.css";
import "./i18n/config";
import { registerSW } from "virtual:pwa-register";
import { registerExtensionErrorGuard } from "./lib/ignoreExtensionErrors";

registerExtensionErrorGuard();
registerSW({ immediate: true });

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
