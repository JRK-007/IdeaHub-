import { useEffect, useMemo, useState } from "react";
import { useUser, useClerk } from "@clerk/react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  LogOut,
  Mail,
  Palette,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  User,
  X,
} from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import LanguageSettings from "@/components/LanguageSettings";
import { BlockedUsersSection } from "@/components/safety/BlockedUsersSection";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { AppearanceSettingsSection } from "@/components/settings/AppearanceSettingsSection";
import { DeleteAccountSection } from "@/components/settings/DeleteAccountSection";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTheme } from "@/components/theme-provider";
import { useToast } from "@/hooks/use-toast";
import { useOnboardingProfile } from "@/hooks/useOnboardingProfile";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { supabase } from "@/integrations/supabase/client";
import {
  COMMUNITY_GUIDELINES_RULES,
  CURRENT_GUIDELINES_VERSION,
  CURRENT_TERMS_VERSION,
  SAFETY_CONTACT_EMAIL,
  TERMS_SUMMARY_POINTS,
} from "@/lib/policies";

type SettingsCategory =
  | "all"
  | "account"
  | "appearance"
  | "language"
  | "privacy"
  | "danger";

type PrivacyDocTab = "overview" | "privacy" | "guidelines" | "deletion";

interface UserSettingsPrefs {
  allowMessageRequests: boolean;
  showInDirectory: boolean;
  activityAlerts: boolean;
  quizFullscreenPrompt: boolean;
}

const DEFAULT_USER_PREFS: UserSettingsPrefs = {
  allowMessageRequests: true,
  showInDirectory: true,
  activityAlerts: true,
  quizFullscreenPrompt: true,
};

function prefsStorageKey(userId: string) {
  return `ideahub_settings_prefs_${userId}`;
}

function loadUserPrefs(userId: string): UserSettingsPrefs {
  try {
    const raw = localStorage.getItem(prefsStorageKey(userId));
    if (!raw) return DEFAULT_USER_PREFS;
    const parsed = JSON.parse(raw) as Partial<UserSettingsPrefs>;
    return {
      allowMessageRequests: parsed.allowMessageRequests ?? true,
      showInDirectory: parsed.showInDirectory ?? true,
      activityAlerts: parsed.activityAlerts ?? true,
      quizFullscreenPrompt: parsed.quizFullscreenPrompt ?? true,
    };
  } catch {
    return DEFAULT_USER_PREFS;
  }
}

const SECTION_KEYWORDS = {
  account:
    "account profile name about bio background email sign out messaging directory notifications alerts preferences privacy toggle",
  appearance:
    "theme opera preset appearance color mode light dark system accent swatches custom hex corner radius wallpaper background image upload overlay dimming",
  language:
    "language english hindi tamil bengali telugu marathi gujarati kannada malayalam punjabi odia assamese urdu translation search",
  privacy:
    "privacy policy data retention clerk supabase gemini community guidelines terms safety reporting blocked users unblock external deletion email",
  danger: "delete account erase permanent data removal communities transfer",
} as const;

export default function Settings() {
  const { user, isLoaded, isSignedIn } = useUser();
  const viewerIsAdmin = useIsAdmin();
  const { signOut } = useClerk();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { refreshAppearance } = useTheme();
  const {
    duplicateNotice,
    cleaningDuplicates,
    cleanupDuplicatesNow,
    dismissDuplicateNotice,
  } = useOnboardingProfile();

  const [activeCategory, setActiveCategory] = useState<SettingsCategory>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [privacyDocTab, setPrivacyDocTab] = useState<PrivacyDocTab>("overview");
  const [copiedEmail, setCopiedEmail] = useState(false);

  // Inline Profile Quick-Editor State
  const [displayName, setDisplayName] = useState("");
  const [aboutMe, setAboutMe] = useState("");
  const [backgroundSummary, setBackgroundSummary] = useState("");
  const [roleLabel, setRoleLabel] = useState<string>("college_student");
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Communication & Experience Preferences State
  const [prefs, setPrefs] = useState<UserSettingsPrefs>(DEFAULT_USER_PREFS);

  useEffect(() => {
    if (!user?.id) return;
    setPrefs(loadUserPrefs(user.id));

    let cancelled = false;
    setIsLoadingProfile(true);
    void (async () => {
      try {
        const { data, error } = await supabase
          .from("profiles")
          .select("display_name, about_me, background, user_type")
          .eq("user_id", user.id)
          .maybeSingle();

        if (cancelled) return;
        if (!error && data) {
          setDisplayName(
            data.display_name || user.fullName || user.firstName || user.username || "",
          );
          setAboutMe(data.about_me || "");
          setBackgroundSummary(data.background || "");
          setRoleLabel(data.user_type || "college_student");
        } else {
          setDisplayName(user.fullName || user.firstName || user.username || "");
        }
      } catch {
        if (!cancelled) {
          setDisplayName(user.fullName || user.firstName || user.username || "");
        }
      } finally {
        if (!cancelled) setIsLoadingProfile(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.fullName, user?.firstName, user?.username]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      toast({
        title: "Display name required",
        description: "Please enter a name before saving.",
        variant: "destructive",
      });
      return;
    }

    setIsSavingProfile(true);
    try {
      const { error } = await supabase.from("profiles").upsert(
        {
          user_id: user.id,
          display_name: trimmedName,
          about_me: aboutMe.trim() || null,
          background: backgroundSummary.trim() || null,
          user_type: roleLabel || null,
          email: user.primaryEmailAddress?.emailAddress ?? null,
          avatar_url: user.imageUrl ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );

      if (error) {
        toast({
          title: "Could not save profile",
          description: error.message,
          variant: "destructive",
        });
        return;
      }

      await refreshAppearance();

      toast({
        title: "Profile updated",
        description: "Your profile, account role, and automatic theme base are saved.",
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleTogglePref = (key: keyof UserSettingsPrefs, value: boolean) => {
    if (!user?.id) return;
    const next: UserSettingsPrefs = { ...prefs, [key]: value };
    setPrefs(next);
    try {
      localStorage.setItem(prefsStorageKey(user.id), JSON.stringify(next));
    } catch {
      /* ignore */
    }
    toast({
      title: "Preference updated",
      description: "Saved for your account on this device.",
    });
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(SAFETY_CONTACT_EMAIL);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      /* ignore */
    }
  };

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

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visibility = useMemo(() => {
    const matchesSearch = (key: keyof typeof SECTION_KEYWORDS) => {
      if (!normalizedQuery) return true;
      return SECTION_KEYWORDS[key].includes(normalizedQuery);
    };

    const showAccount =
      (activeCategory === "all" || activeCategory === "account") && matchesSearch("account");
    const showAppearance =
      (activeCategory === "all" || activeCategory === "appearance") &&
      matchesSearch("appearance");
    const showLanguage =
      (activeCategory === "all" || activeCategory === "language") && matchesSearch("language");
    const showPrivacy =
      (activeCategory === "all" || activeCategory === "privacy") && matchesSearch("privacy");
    const showDanger =
      (activeCategory === "all" || activeCategory === "danger") && matchesSearch("danger");

    return {
      account: showAccount,
      appearance: showAppearance,
      language: showLanguage,
      privacy: showPrivacy,
      danger: showDanger,
      hasAny: showAccount || showAppearance || showLanguage || showPrivacy || showDanger,
    };
  }, [activeCategory, normalizedQuery]);

  const categoryTabs: Array<{
    id: SettingsCategory;
    label: string;
    icon: typeof User;
  }> = [
    { id: "all", label: "All Settings", icon: SlidersHorizontal },
    { id: "account", label: "Account & Profile", icon: User },
    { id: "appearance", label: "Theme Studio", icon: Palette },
    { id: "language", label: "Language", icon: Globe },
    { id: "privacy", label: "Privacy & Safety", icon: ShieldCheck },
    { id: "danger", label: "Delete Account", icon: Trash2 },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <Header />

      <main className="flex-1 container mx-auto px-4 py-8 max-w-6xl">
        {/* Compact Single-Page Settings Header + Instant Filter */}
        <div className="mb-6 border-b border-border pb-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-widest text-muted-foreground mb-1">
                Unified Control Center
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Settings</h1>
              <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
                Edit your profile, Opera-style theme, language, safety policies, blocked users, and
                account settings in one place.
              </p>
            </div>

            {isSignedIn && (
              <div className="relative w-full md:w-72 shrink-0">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Find a setting (e.g. theme, bio, language)..."
                  aria-label="Filter settings"
                  className="pl-9 pr-8 h-9 text-sm"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear settings filter"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Horizontal Category Filter Bar (Mobile + Quick Desktop Jump) */}
          {isSignedIn && (
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Settings categories">
              {categoryTabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeCategory === tab.id;
                const isDanger = tab.id === "danger";
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveCategory(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? isDanger
                          ? "bg-destructive text-destructive-foreground border-destructive"
                          : "bg-primary text-primary-foreground border-primary"
                        : isDanger
                          ? "bg-card text-destructive border-border hover:bg-destructive/10"
                          : "bg-card text-muted-foreground border-border hover:text-foreground hover:bg-muted/50"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {!isLoaded ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : !isSignedIn || !user ? (
          <Card className="p-8 border border-border bg-card space-y-4 max-w-xl">
            <h2 className="text-xl font-semibold">Sign in to manage account settings</h2>
            <p className="text-sm text-muted-foreground">
              You must be signed in to update your profile, theme, language, or delete your account
              directly in the app.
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
          <div className="grid grid-cols-1 lg:grid-cols-[210px_1fr] gap-6 items-start">
            {/* Sticky Left Sidebar Nav */}
            <aside className="hidden lg:flex flex-col gap-1 sticky top-24 text-sm">
              {categoryTabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeCategory === tab.id;
                const isDanger = tab.id === "danger";
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveCategory(tab.id);
                      setSearchQuery("");
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-left transition-colors ${
                      active
                        ? isDanger
                          ? "bg-destructive/15 text-destructive font-medium"
                          : "bg-accent text-foreground font-medium"
                        : isDanger
                          ? "text-destructive/80 hover:text-destructive hover:bg-destructive/10"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}

              <div className="pt-4 mt-3 border-t border-border px-1 space-y-2">
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground px-2">
                  Session
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleSignOut}
                  className="w-full justify-start gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  Sign out
                </Button>
              </div>
            </aside>

            {/* Main Content Column */}
            <div className="space-y-6">
              {!visibility.hasAny && (
                <Card className="p-8 border border-border bg-card text-center space-y-3">
                  <p className="text-sm text-muted-foreground">
                    No settings matched &ldquo;{searchQuery}&rdquo;.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchQuery("");
                      setActiveCategory("all");
                    }}
                  >
                    Show all settings
                  </Button>
                </Card>
              )}

              {/* 1. Account & Inline Profile + Communication Preferences */}
              {visibility.account && (
                <Card id="account" className="p-6 border border-border bg-card space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border pb-4">
                    <div>
                      <h2 className="text-xl font-semibold flex items-center gap-2">
                        <User className="w-5 h-5 text-primary" />
                        Account &amp; Profile
                      </h2>
                      <p className="text-sm text-muted-foreground mt-1">
                        {user.primaryEmailAddress?.emailAddress ?? "Signed in member"}
                        {roleLabel ? ` · ${roleLabel}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Link to="/profile">
                        <Button variant="outline" size="sm" className="gap-1.5 whitespace-nowrap">
                          <ExternalLink className="w-3.5 h-3.5" />
                          Resume &amp; Education
                        </Button>
                      </Link>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleSignOut}
                        className="gap-1.5 whitespace-nowrap lg:hidden"
                      >
                        <LogOut className="w-4 h-4" />
                        Sign out
                      </Button>
                    </div>
                  </div>

                  {duplicateNotice && (
                    <Alert className="border-amber-500/40 bg-amber-500/10">
                      <ShieldAlert className="h-4 w-4 text-amber-500" />
                      <AlertTitle className="text-sm font-semibold">
                        Existing account detected on {duplicateNotice.email}
                      </AlertTitle>
                      <AlertDescription className="mt-1 space-y-2 text-xs text-muted-foreground">
                        {duplicateNotice.remainingProfiles.length === 0 ? (
                          <p>
                            Detected {duplicateNotice.foundProfiles.length} duplicate profile(s) on
                            this email ID and automatically deleted them.
                          </p>
                        ) : (
                          <p>
                            Detected {duplicateNotice.remainingProfiles.length} other profile(s)
                            sharing {duplicateNotice.email} (
                            {duplicateNotice.remainingProfiles
                              .map((p) => p.display_name || p.user_id)
                              .join(", ")}
                            ).
                          </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                          {duplicateNotice.remainingProfiles.length > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              disabled={cleaningDuplicates}
                              onClick={() => void cleanupDuplicatesNow()}
                              className="h-7 text-xs gap-1"
                            >
                              <Trash2 className="h-3 w-3" />
                              {cleaningDuplicates ? "Removing..." : "Delete other profiles"}
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={dismissDuplicateNotice}
                            className="h-7 text-xs"
                          >
                            Dismiss
                          </Button>
                        </div>
                      </AlertDescription>
                    </Alert>
                  )}

                  {/* Inline Quick Profile Editor */}
                  <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="settings-display-name" className="text-xs font-semibold">
                          Display Name
                        </Label>
                        <Input
                          id="settings-display-name"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Your full name"
                          disabled={isLoadingProfile || isSavingProfile}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="settings-user-type" className="text-xs font-semibold">
                          Account Role (Role Theme)
                        </Label>
                        <Select
                          value={roleLabel}
                          onValueChange={setRoleLabel}
                          disabled={isLoadingProfile || isSavingProfile}
                        >
                          <SelectTrigger id="settings-user-type">
                            <SelectValue placeholder="Choose role" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="school_student">School Student (School theme)</SelectItem>
                            <SelectItem value="college_student">College Student (College theme)</SelectItem>
                            <SelectItem value="professional">Working Professional</SelectItem>
                            <SelectItem value="faculty">Faculty / Teacher</SelectItem>
                            <SelectItem value="research_scholar">Researcher / Scholar</SelectItem>
                            <SelectItem value="industry_mentor">Industry Mentor</SelectItem>
                            <SelectItem value="recruiter">Recruiter</SelectItem>
                            <SelectItem value="startup_founder">Startup Founder</SelectItem>
                            <SelectItem value="institution">Institution</SelectItem>
                            <SelectItem value="organization">Organization</SelectItem>
                            <SelectItem value="other">Other</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="settings-background" className="text-xs font-semibold">
                          Headline / Background
                        </Label>
                        <Input
                          id="settings-background"
                          value={backgroundSummary}
                          onChange={(e) => setBackgroundSummary(e.target.value)}
                          placeholder="e.g. B.Tech CSE · Embedded Systems & AI"
                          disabled={isLoadingProfile || isSavingProfile}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="settings-about-me" className="text-xs font-semibold">
                        About Me (visible on your profile &amp; messaging bio)
                      </Label>
                      <Textarea
                        id="settings-about-me"
                        rows={2}
                        value={aboutMe}
                        onChange={(e) => setAboutMe(e.target.value)}
                        placeholder="Share what you are learning, researching, or building..."
                        disabled={isLoadingProfile || isSavingProfile}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs text-muted-foreground">
                        Updates apply directly to your public profile and chat card.
                      </span>
                      <Button
                        type="submit"
                        size="sm"
                        disabled={isLoadingProfile || isSavingProfile}
                        className="gap-1.5 whitespace-nowrap shrink-0"
                      >
                        {isSavingProfile ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Save className="w-4 h-4" />
                        )}
                        Save profile
                      </Button>
                    </div>
                  </form>

                  {/* Communication & Activity Toggles */}
                  <div className="pt-4 border-t border-border space-y-2">
                    <h3 className="text-sm font-semibold flex items-center gap-2 text-foreground">
                      <Bell className="w-4 h-4 text-primary" />
                      Messaging &amp; Activity Controls
                    </h3>
                    <div className="divide-y divide-border">
                      <div className="py-3 flex items-center justify-between gap-4">
                        <div className="space-y-0.5">
                          <Label htmlFor="pref-message-req" className="text-sm font-medium">
                            Allow incoming chat requests
                          </Label>
                          <p className="text-xs text-muted-foreground">
                            Other members can send a chat invite (you must accept before messages arrive).
                          </p>
                        </div>
                        <Switch
                          id="pref-message-req"
                          checked={prefs.allowMessageRequests}
                          onCheckedChange={(checked) =>
                            handleTogglePref("allowMessageRequests", checked)
                          }
                        />
                      </div>

                      <div className="py-3 flex items-center justify-between gap-4">
                        <div className="space-y-0.5">
                          <Label htmlFor="pref-directory" className="text-sm font-medium">
                            Appear in People discovery
                          </Label>
                          <p className="text-xs text-muted-foreground">
                            Allow learners and peers to discover your profile in People search.
                          </p>
                        </div>
                        <Switch
                          id="pref-directory"
                          checked={prefs.showInDirectory}
                          onCheckedChange={(checked) =>
                            handleTogglePref("showInDirectory", checked)
                          }
                        />
                      </div>

                      <div className="py-3 flex items-center justify-between gap-4">
                        <div className="space-y-0.5">
                          <Label htmlFor="pref-alerts" className="text-sm font-medium">
                            In-app notification alerts
                          </Label>
                          <p className="text-xs text-muted-foreground">
                            Show alerts for accepted chats, community posts, and quiz reminders.
                          </p>
                        </div>
                        <Switch
                          id="pref-alerts"
                          checked={prefs.activityAlerts}
                          onCheckedChange={(checked) => handleTogglePref("activityAlerts", checked)}
                        />
                      </div>

                      <div className="py-3 pb-1 flex items-center justify-between gap-4">
                        <div className="space-y-0.5">
                          <Label htmlFor="pref-quiz-fs" className="text-sm font-medium">
                            Auto-fullscreen proctored quizzes
                          </Label>
                          <p className="text-xs text-muted-foreground">
                            Automatically launch focus fullscreen mode when attempting assessments.
                          </p>
                        </div>
                        <Switch
                          id="pref-quiz-fs"
                          checked={prefs.quizFullscreenPrompt}
                          onCheckedChange={(checked) =>
                            handleTogglePref("quizFullscreenPrompt", checked)
                          }
                        />
                      </div>
                    </div>
                  </div>
                </Card>
              )}

              {/* 2. Opera-Style Editable Theme & Background Studio */}
              {visibility.appearance && <AppearanceSettingsSection />}

              {/* 3. Searchable Language Preferences */}
              {visibility.language && (
                <div id="language">
                  <LanguageSettings />
                </div>
              )}

              {/* 4. Privacy Policy, Guidelines & Safety (Readable In-Page + Blocked Users) */}
              {visibility.privacy && (
                <>
                  <Card id="privacy" className="p-6 border border-border bg-card space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div>
                        <h2 className="text-xl font-semibold flex items-center gap-2">
                          <ShieldCheck className="w-5 h-5 text-primary" />
                          Privacy, Guidelines &amp; Data Controls
                        </h2>
                        <p className="text-sm text-muted-foreground mt-1">
                          Read our Privacy Policy, Community Guidelines, and deletion rules directly
                          here without leaving Settings.
                        </p>
                      </div>
                    </div>

                    {/* Inline Policy Switcher */}
                    <div className="flex flex-wrap gap-2 border-b border-border pb-3">
                      <Button
                        type="button"
                        size="sm"
                        variant={privacyDocTab === "overview" ? "default" : "outline"}
                        onClick={() => setPrivacyDocTab("overview")}
                      >
                        Summary
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={privacyDocTab === "privacy" ? "default" : "outline"}
                        onClick={() => setPrivacyDocTab("privacy")}
                        className="gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Privacy Policy
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={privacyDocTab === "guidelines" ? "default" : "outline"}
                        onClick={() => setPrivacyDocTab("guidelines")}
                        className="gap-1.5"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Community Guidelines &amp; Terms
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={privacyDocTab === "deletion" ? "default" : "outline"}
                        onClick={() => setPrivacyDocTab("deletion")}
                        className="gap-1.5"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Off-App Deletion Guide
                      </Button>
                    </div>

                    {privacyDocTab === "overview" && (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                        <div className="space-y-1">
                          <p className="font-semibold text-foreground">Private Uploads</p>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            Custom wallpapers, resumes, and verification files are scoped privately
                            to your user ID and never shared publicly.
                          </p>
                        </div>
                        <div className="space-y-1">
                          <p className="font-semibold text-foreground">AI &amp; Storage</p>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            Auth runs on Clerk, data on Supabase PostgreSQL with RLS, and AI tools
                            run only when you explicitly invoke them.
                          </p>
                        </div>
                        <div className="space-y-1">
                          <p className="font-semibold text-foreground">Instant Control</p>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            Block any user below, manage message requests above, or delete your
                            entire account instantly in Delete Account.
                          </p>
                        </div>
                      </div>
                    )}

                    {privacyDocTab === "privacy" && (
                      <div className="space-y-4 text-sm text-muted-foreground leading-relaxed">
                        <div>
                          <h3 className="font-semibold text-foreground mb-1">
                            1. Data We Store
                          </h3>
                          <p>
                            We store your Clerk identity (name, email, avatar), profile details,
                            communities, posts, chat metadata, quiz records, goals, and private
                            theme/wallpaper preferences. User-scoped browser storage keys are
                            automatically cleared when you sign out.
                          </p>
                        </div>
                        <div>
                          <h3 className="font-semibold text-foreground mb-1">
                            2. Infrastructure Processors
                          </h3>
                          <p>
                            Clerk manages authentication; Supabase hosts PostgreSQL tables and
                            private storage buckets; Google Gemini API processes AI prompts and
                            uploaded study attachments strictly on request. We never sell personal
                            data.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border text-xs">
                          <span>Privacy contact: {SAFETY_CONTACT_EMAIL}</span>
                          <Link
                            to="/privacy"
                            className="text-primary font-medium hover:underline inline-flex items-center gap-1"
                          >
                            Open standalone Privacy page
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                      </div>
                    )}

                    {privacyDocTab === "guidelines" && (
                      <div className="space-y-4 text-sm">
                        <p className="text-xs text-muted-foreground">
                          Terms v{CURRENT_TERMS_VERSION} · Community Guidelines v
                          {CURRENT_GUIDELINES_VERSION}
                        </p>
                        <div className="divide-y divide-border">
                          {COMMUNITY_GUIDELINES_RULES.map((rule, idx) => (
                            <div key={rule.title} className="py-2.5 first:pt-0 space-y-0.5">
                              <p className="font-semibold text-foreground flex items-center gap-1.5">
                                <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                                {idx + 1}. {rule.title}
                              </p>
                              <p className="text-xs text-muted-foreground pl-5">{rule.summary}</p>
                            </div>
                          ))}
                          {TERMS_SUMMARY_POINTS.map((point) => (
                            <div key={point.title} className="py-2.5 last:pb-0 space-y-0.5">
                              <p className="font-semibold text-foreground">{point.title}</p>
                              <p className="text-xs text-muted-foreground">{point.summary}</p>
                            </div>
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border text-xs">
                          <span>Safety team: {SAFETY_CONTACT_EMAIL}</span>
                          <Link
                            to="/safe-community"
                            className="text-primary font-medium hover:underline inline-flex items-center gap-1"
                          >
                            Open full Safety Center
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                      </div>
                    )}

                    {privacyDocTab === "deletion" && (
                      <div className="space-y-3 text-sm text-muted-foreground leading-relaxed">
                        <p>
                          If you are signed in, you can delete your account immediately inside the{" "}
                          <button
                            type="button"
                            onClick={() => setActiveCategory("danger")}
                            className="text-primary font-medium hover:underline"
                          >
                            Delete Account
                          </button>{" "}
                          section. If you ever lose login access, send an email from your registered
                          address to:
                        </p>
                        <div className="flex flex-wrap items-center gap-3 p-3 rounded-lg border border-border bg-muted/40">
                          <Mail className="w-4 h-4 text-primary shrink-0" />
                          <span className="font-mono text-xs font-medium text-foreground">
                            {SAFETY_CONTACT_EMAIL}
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void handleCopyEmail()}
                            className="ml-auto gap-1.5 h-8"
                          >
                            {copiedEmail ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            {copiedEmail ? "Copied" : "Copy"}
                          </Button>
                        </div>
                        <div className="flex items-start gap-2 text-xs">
                          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-foreground" />
                          <span>
                            Email requests are verified and permanently completed within 7 business
                            days.
                          </span>
                        </div>
                      </div>
                    )}
                  </Card>

                  {/* Blocked Users (Admin only) */}
                  {viewerIsAdmin && (
                    <div id="blocked-users">
                      <BlockedUsersSection />
                    </div>
                  )}
                </>
              )}

              {/* 5. Danger Zone: Permanent Account Deletion */}
              {visibility.danger && <DeleteAccountSection />}
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
