import { useUser, useClerk } from "@clerk/clerk-react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  FileText,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  User,
} from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import LanguageSettings from "@/components/LanguageSettings";
import { BlockedUsersSection } from "@/components/safety/BlockedUsersSection";
import { DeleteAccountSection } from "@/components/settings/DeleteAccountSection";
import { useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function Settings() {
  const { user, isLoaded, isSignedIn } = useUser();
  const { signOut } = useClerk();
  const { theme, setTheme } = useTheme();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const handleSignOut = () => {
    queryClient.clear();
    try {
      const keys = Object.keys(localStorage);
      for (const k of keys) {
        if (
          k.startsWith("loginHistory_") ||
          k.startsWith("streak_") ||
          k.startsWith("profile_") ||
          k.startsWith("coins_") ||
          k.startsWith("goals_") ||
          k.startsWith("ideahub_")
        ) {
          localStorage.removeItem(k);
        }
      }
      sessionStorage.clear();
    } catch {
      /* ignore */
    }
    void signOut(() => navigate("/"));
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="flex-1 container mx-auto px-4 py-10 max-w-5xl">
        <div className="mb-8 border-b border-border pb-6">
          <p className="text-xs uppercase tracking-widest text-muted-foreground mb-2">
            Account · Preferences
          </p>
          <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
          <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
            Manage your account details, appearance, language, privacy controls, and permanent account deletion.
          </p>
        </div>

        {!isLoaded ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : !isSignedIn || !user ? (
          <Card className="p-8 border border-border bg-card space-y-4 max-w-xl">
            <h2 className="text-xl font-semibold">Sign in to manage account settings</h2>
            <p className="text-sm text-muted-foreground">
              You must be signed in to update your profile settings or delete your account directly
              in the app. If you cannot access your account, you can request deletion via email.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link to="/sign-in">
                <Button>Sign in</Button>
              </Link>
              <Link to="/delete-account">
                <Button variant="outline">Delete account without signing in</Button>
              </Link>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-8 items-start">
            <nav
              aria-label="Settings sections"
              className="hidden lg:flex flex-col gap-1 sticky top-24 text-sm"
            >
              <a
                href="#account"
                className="px-3 py-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
              >
                Account
              </a>
              <a
                href="#appearance"
                className="px-3 py-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
              >
                Appearance
              </a>
              <a
                href="#language"
                className="px-3 py-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
              >
                Language
              </a>
              <a
                href="#privacy"
                className="px-3 py-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
              >
                Privacy &amp; Data
              </a>
              <a
                href="#blocked-users"
                className="px-3 py-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
              >
                Blocked Users
              </a>
              <a
                href="#danger-zone"
                className="px-3 py-2 rounded-md text-destructive/80 hover:text-destructive hover:bg-destructive/10 transition-colors"
              >
                Delete Account
              </a>
            </nav>

            <div className="space-y-6">
              {/* Account */}
              <Card id="account" className="p-6 border border-border bg-card space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-semibold flex items-center gap-2">
                      <User className="w-5 h-5" />
                      Account
                    </h2>
                    <p className="text-sm text-muted-foreground mt-1">
                      Signed in as{" "}
                      <span className="font-medium text-foreground">
                        {user.fullName || user.firstName || user.username || "Member"}
                      </span>
                      {user.primaryEmailAddress?.emailAddress && (
                        <>
                          {" "}
                          <span aria-hidden="true">·</span>{" "}
                          <span>{user.primaryEmailAddress.emailAddress}</span>
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link to="/profile">
                      <Button variant="outline" size="sm">
                        Edit Profile
                      </Button>
                    </Link>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleSignOut}
                      className="gap-1.5"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign out
                    </Button>
                  </div>
                </div>
              </Card>

              {/* Appearance */}
              <Card id="appearance" className="p-6 border border-border bg-card space-y-4">
                <div>
                  <h2 className="text-xl font-semibold">Appearance</h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    Choose how IdeaHub+ looks on this device.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Button
                    type="button"
                    variant={theme === "light" ? "default" : "outline"}
                    onClick={() => setTheme("light")}
                    className="justify-start gap-2"
                  >
                    <Sun className="w-4 h-4" />
                    Light
                  </Button>
                  <Button
                    type="button"
                    variant={theme === "dark" ? "default" : "outline"}
                    onClick={() => setTheme("dark")}
                    className="justify-start gap-2"
                  >
                    <Moon className="w-4 h-4" />
                    Dark
                  </Button>
                  <Button
                    type="button"
                    variant={theme === "system" ? "default" : "outline"}
                    onClick={() => setTheme("system")}
                    className="justify-start gap-2"
                  >
                    <Monitor className="w-4 h-4" />
                    System
                  </Button>
                </div>
              </Card>

              {/* Language */}
              <div id="language">
                <LanguageSettings />
              </div>

              {/* Privacy & Data */}
              <Card id="privacy" className="p-6 border border-border bg-card space-y-4">
                <div>
                  <h2 className="text-xl font-semibold flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5" />
                    Privacy &amp; Data
                  </h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    Review what data IdeaHub+ stores, which processors handle AI requests, and how
                    to request deletion outside the app.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Link to="/privacy">
                    <Button variant="outline" size="sm" className="gap-1.5">
                      <FileText className="w-4 h-4" />
                      Privacy Policy
                    </Button>
                  </Link>
                  <Link to="/safe-community">
                    <Button variant="outline" size="sm" className="gap-1.5">
                      <ShieldCheck className="w-4 h-4" />
                      Community Guidelines &amp; Terms
                    </Button>
                  </Link>
                  <Link to="/delete-account">
                    <Button variant="outline" size="sm" className="gap-1.5">
                      <Trash2 className="w-4 h-4" />
                      External Deletion Guide
                    </Button>
                  </Link>
                </div>
              </Card>

              {/* Blocked Users */}
              <BlockedUsersSection />

              {/* Danger Zone: Delete Account */}
              <DeleteAccountSection />
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
