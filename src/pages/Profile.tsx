import { useUser, useClerk } from "@clerk/react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useTheme } from "@/components/theme-provider";
import LoginCalendar from "@/components/LoginCalendar";
import LanguageSettings from "@/components/LanguageSettings";
import {
  Sun,
  Moon,
  Monitor,
  Upload,
  Settings,
  LogOut,
  User,
  Sparkles,
  Loader2,
  FileText,
  CheckCircle2,
  MessageSquare,
  Users,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import Header from "@/components/Header";
import Background3D from "@/components/Background3D";
import AIchatbot from "@/components/AIchatbot";
import Footer from "@/components/Footer";
import { useRef, useState, useEffect, useCallback } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/components/ui/use-toast";
import { Badge } from "@/components/ui/badge";
import debounce from "lodash.debounce";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { useQueryClient } from "@tanstack/react-query";
import SectionSaveButton from "@/components/SectionSaveButton";
import AboutMeSection from "@/components/profile/AboutMeSection";
import LinksSection, { type LinkItem } from "@/components/profile/LinksSection";
import ExperienceSection, { type ExperienceItem } from "@/components/profile/ExperienceSection";
import EducationSection, { type EducationItem } from "@/components/profile/EducationSection";
import CoverImageSection from "@/components/profile/CoverImageSection";
import ProfileImageSection from "@/components/profile/ProfileImageSection";
import { ResumeReviewDialog, type ParsedResume } from "@/components/profile/ResumeReviewDialog";
import { ResumeImportProgress, type ImportStep } from "@/components/profile/ResumeImportProgress";
import { ResumeImportHistory } from "@/components/profile/ResumeImportHistory";
import { ResumeReportPanel } from "@/components/profile/ResumeReportPanel";
import { VisibilitySection } from "@/components/profile/VisibilitySection";
import { ProfileBadges } from "@/components/badges/ProfileBadges";
import { toEducation, toExperience, toLinks } from "../../supabase/functions/_shared/profileShape";
import { usePolicyAcceptance } from "@/hooks/usePolicyAcceptance";
import { PolicyAcceptanceDialog } from "@/components/safety/PolicyAcceptanceDialog";
import { useAiQuota } from "@/hooks/useAiQuota";
import { useSocialGraph } from "@/hooks/useSocialGraph";
import type { AiQuotaStatus } from "../../supabase/functions/_shared/aiLimits.ts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Trash2 } from "lucide-react";

interface ExpertiseResponse {
  suggestions: string[];
  quota?: Partial<AiQuotaStatus>;
}

interface ProfileLoaded {
  about_me: string;
  cover_url: string | null;
  social_links: LinkItem[];
  professional_links: LinkItem[];
  experience: ExperienceItem[];
  education: EducationItem[];
  background: string;
  expertise: string[];
  resume_url: string | null;
  visibility: Record<string, boolean>;
}

const toArray = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

const Profile = () => {
  const { user, isLoaded } = useUser();
  const { signOut } = useClerk();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const resumeInputRef = useRef<HTMLInputElement>(null);
  const { invokeFunction } = useClerkSupabase();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const {
    gateOpen,
    setGateOpen,
    pendingActionLabel,
    acceptPolicies,
    isAccepting,
    requirePolicyAcceptance,
  } = usePolicyAcceptance();

  const [loaded, setLoaded] = useState<ProfileLoaded | null>(null);
  // Changes after every reload so the editable sections pick up the new data.
  const [dataVersion, setDataVersion] = useState(0);
  const [profileData, setProfileData] = useState({
    background: "",
    expertise: [] as string[],
  });
  const [savedData, setSavedData] = useState({
    background: "",
    expertise: [] as string[],
  });
  const [expertiseInput, setExpertiseInput] = useState("");
  const [saveStatus, setSaveStatus] = useState<
    "idle" | "dirty" | "saving" | "saved" | "error"
  >("idle");
  const [aiSuggestions, setAiSuggestions] = useState<string[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [resumeUrl, setResumeUrl] = useState<string | null>(null);
  const [resumeUploadSignal, setResumeUploadSignal] = useState(0);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [parsingResume, setParsingResume] = useState(false);
  const [parsedResume, setParsedResume] = useState<ParsedResume | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [lastResumePath, setLastResumePath] = useState<string | null>(null);
  const [lastResumeFileName, setLastResumeFileName] = useState<string | null>(null);
  const [importSteps, setImportSteps] = useState<ImportStep[] | null>(null);
  const resumeQuota = useAiQuota("resume_parse");
  const expertiseQuota = useAiQuota("expertise");
  const { followersCount, followingCount } = useSocialGraph();
  const [resumeLimitError, setResumeLimitError] = useState<string | null>(null);
  const [expertiseLimitError, setExpertiseLimitError] = useState<string | null>(null);
  const [pendingResumeReplace, setPendingResumeReplace] = useState<{
    file: File;
    existingPaths: string[];
    existingLabel: string;
  } | null>(null);
  const [deletingExistingResume, setDeletingExistingResume] = useState(false);

  useEffect(() => {
    if (isLoaded && !user) {
      navigate("/sign-in", { replace: true });
    }
  }, [isLoaded, user, navigate]);

  useEffect(() => {
    if (!user?.id) return;
    setLoaded(null);
    setProfileData({ background: "", expertise: [] });
    setSavedData({ background: "", expertise: [] });
    setResumeUrl(null);
    setAiSuggestions([]);
    setExpertiseInput("");
    setSaveStatus("idle");
    fetchProfile(user.id);
  }, [user?.id]);

  useEffect(() => {
    if (location.hash === "#resume") {
      const el = document.getElementById("resume");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }, [location.hash]);

  const isDirty =
    profileData.background !== savedData.background ||
    profileData.expertise.length !== savedData.expertise.length ||
    profileData.expertise.some((e, i) => e !== savedData.expertise[i]);

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = "You have unsaved changes. Leave without saving?";
        return e.returnValue;
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  const fetchProfile = async (uid: string) => {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select(
          "background, expertise, resume_url, about_me, cover_url, social_links, professional_links, experience, education",
        )
        .eq("user_id", uid)
        .maybeSingle();

      if (uid !== user?.id) return;

      if (error) {
        console.error("Error fetching profile");
        return;
      }

      const row = data as {
        background?: string | null;
        expertise?: string[] | null;
        resume_url?: string | null;
        about_me?: string | null;
        cover_url?: string | null;
        social_links?: unknown;
        professional_links?: unknown;
        experience?: unknown;
        education?: unknown;
        visibility?: unknown;
      } | null;

      if (row) {
        const bg = row.background || "";
        const exp = row.expertise || [];
        setProfileData({ background: bg, expertise: exp });
        setSavedData({ background: bg, expertise: exp });
        setResumeUrl(row.resume_url || null);
        setLoaded({
          about_me: row.about_me || "",
          cover_url: row.cover_url || null,
          social_links: toLinks(row.social_links),
          professional_links: toLinks(row.professional_links),
          experience: toExperience(row.experience),
          education: toEducation(row.education),
          visibility: (row.visibility ?? {}) as Record<string, boolean>,
          background: bg,
          expertise: exp,
          resume_url: row.resume_url || null,
        });
        setDataVersion((v) => v + 1);
      } else {
        const emailVerified = user?.primaryEmailAddress?.verification?.status === "verified";
        const synced = emailVerified
          ? (await invokeFunction<{ success: boolean }>("sync-verification")).data
          : null;
        if (!synced?.success) {
          await supabase.from("profiles").insert({
            user_id: uid,
            display_name: user?.fullName || user?.firstName || "User",
            avatar_url: user?.imageUrl,
          });
        }
        if (uid === user?.id) {
          navigate("/onboarding", { replace: true });
          return;
        }
      }
    } catch {
      console.error("Error fetching profile");
    }
  };

  const deleteExistingResumeData = async (knownPaths: string[]) => {
    if (!user) return;
    const pathsToDelete = new Set<string>();
    for (const p of knownPaths) {
      if (p && !/^https?:\/\//i.test(p)) {
        pathsToDelete.add(p.replace(/^\/+/, ""));
      }
    }
    if (resumeUrl && !/^https?:\/\//i.test(resumeUrl)) {
      pathsToDelete.add(resumeUrl.replace(/^\/+/, ""));
    }
    if (lastResumePath && !/^https?:\/\//i.test(lastResumePath)) {
      pathsToDelete.add(lastResumePath.replace(/^\/+/, ""));
    }

    try {
      const { data: listed } = await supabase.storage.from("resumes").list(user.id, { limit: 100 });
      for (const item of listed ?? []) {
        if (item.name && item.id !== null) {
          pathsToDelete.add(`${user.id}/${item.name}`);
        }
      }
    } catch {
      /* ignore bucket listing failure */
    }

    try {
      const { data: histRows } = await supabase
        .from("resume_import_history" as never)
        .select("resume_url")
        .eq("user_id", user.id);
      for (const row of (histRows ?? []) as Array<{ resume_url?: string | null }>) {
        if (row.resume_url && !/^https?:\/\//i.test(row.resume_url)) {
          pathsToDelete.add(row.resume_url.replace(/^\/+/, ""));
        }
      }
    } catch {
      /* ignore history query error */
    }

    const removeList = Array.from(pathsToDelete).filter(Boolean);
    if (removeList.length > 0) {
      await supabase.storage.from("resumes").remove(removeList);
    }

    await supabase
      .from("resume_import_history" as never)
      .delete()
      .eq("user_id", user.id);

    await supabase
      .from("resume_reports")
      .delete()
      .eq("user_id", user.id);

    await supabase
      .from("profiles")
      .update({ resume_url: null })
      .eq("user_id", user.id);

    setResumeUrl(null);
    setLastResumePath(null);
    setLastResumeFileName(null);
    setParsedResume(null);
    setImportSteps(null);
    setResumeUploadSignal((n) => n + 1);
  };

  const performResumeUpload = async (
    file: File,
    opts?: { deleteExisting?: boolean; existingPaths?: string[] },
  ) => {
    if (!user) return;
    setUploadingResume(true);
    try {
      if (opts?.deleteExisting) {
        setDeletingExistingResume(true);
        try {
          await deleteExistingResumeData(opts.existingPaths ?? []);
          toast({
            title: "Existing resume deleted",
            description: `Removed your previous resume. Now uploading ${file.name}...`,
          });
        } finally {
          setDeletingExistingResume(false);
        }
      }

      const ext = file.name.split(".").pop() || "pdf";
      const path = `${user.id}/resume-${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from("resumes")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (uploadError) throw uploadError;

      const { error: updateError } = await supabase
        .from("profiles")
        .update({ resume_url: path })
        .eq("user_id", user.id);
      if (updateError) throw updateError;

      setResumeUrl(path);
      setLastResumePath(path);
      setLastResumeFileName(file.name);
      setResumeUploadSignal((n) => n + 1);
      if (resumeQuota.isLimitReached) {
        setResumeLimitError(resumeQuota.limitMessage);
        toast({
          title: "Resume uploaded (AI scan limit reached)",
          description: resumeQuota.limitMessage,
          variant: "destructive",
        });
        return;
      }

      toast({
        title: "✓ Resume uploaded",
        description: "Parsing your resume with AI...",
      });

      // Kick off AI parsing
      setParsingResume(true);
      setResumeLimitError(null);
      try {
        const fileBase64 = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => {
            const s = String(r.result || "");
            resolve(s.split(",")[1] ?? "");
          };
          r.onerror = () => reject(r.error);
          r.readAsDataURL(file);
        });

        const { data, error } = await invokeFunction<{
          success: boolean;
          data?: ParsedResume;
          error?: string;
          used_ocr?: boolean;
          used_fallback?: boolean;
          quota?: Partial<AiQuotaStatus>;
        }>("parse-resume", {
          body: {
            fileBase64,
            fileName: file.name,
            mimeType: file.type,
            resumePath: path,
          },
        });

        if (data?.quota) {
          resumeQuota.applyServerQuota(data.quota);
        }

        if (error || !data?.success || !data.data) {
          const rawMessage = error?.message || data?.error || "Failed to parse resume";
          const lowerMsg = rawMessage.toLowerCase();
          if (lowerMsg.includes("daily limit reached")) {
            resumeQuota.markLimitReached();
            setResumeLimitError(rawMessage);
          } else {
            void resumeQuota.refresh();
          }

          const friendlyMessage =
            lowerMsg.includes("402") ||
            lowerMsg.includes("not enough credits") ||
            lowerMsg.includes("payment_required") ||
            lowerMsg.includes("credits are currently exhausted")
              ? "Your resume is saved, but AI parsing credits are exhausted right now. You can still run your Resume Report or update sections manually."
              : rawMessage;

          throw new Error(friendlyMessage);
        }

        setParsedResume(data.data);
        toast({
          title: data.used_fallback
            ? "✓ Resume parsed (text scan)"
            : data.used_ocr
              ? "✓ Resume parsed (OCR)"
              : "✓ Resume parsed",
          description: data.used_fallback
            ? "AI credits were unavailable, so your profile is updating from extracted document text and links."
            : "Updating your profile...",
        });
        // Save straight away. In automatic mode the server keeps text you already
        // wrote; use "Review parsed data" to replace it.
        const found = data.data;
        await handleApplyResume(
          { ...found, background: found.primary_domain, choices: { mode: "automatic" } },
          { path, name: file.name },
        );
      } catch (parseErr: unknown) {
        const msg =
          parseErr instanceof Error && parseErr.message
            ? parseErr.message
            : "The upload worked, but automatic parsing could not complete. You can still run Resume Report or edit sections manually.";
        toast({
          title: "Resume uploaded — auto-fill paused",
          description: msg,
          variant: "destructive",
        });
      } finally {
        setParsingResume(false);
      }
    } catch (err: unknown) {
      console.error("Resume upload failed", err);
      const errObj =
        typeof err === "object" && err !== null
          ? (err as { message?: string; hint?: string; details?: string })
          : null;
      toast({
        title: "Resume upload failed",
        description: errObj?.message || errObj?.hint || errObj?.details || String(err),
        variant: "destructive",
      });
    } finally {
      setUploadingResume(false);
      if (resumeInputRef.current) resumeInputRef.current.value = "";
    }
  };

  const handleResumeUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !user) return;
    if (file.size > 10 * 1024 * 1024) {
      toast({
        title: "File too large",
        description: "Resume must be under 10MB.",
        variant: "destructive",
      });
      if (resumeInputRef.current) resumeInputRef.current.value = "";
      return;
    }

    // Check whether the user already has an uploaded resume or prior import history.
    const existingPaths: string[] = [];
    if (resumeUrl) existingPaths.push(resumeUrl);
    if (lastResumePath && !existingPaths.includes(lastResumePath)) {
      existingPaths.push(lastResumePath);
    }

    let existingLabel = lastResumeFileName || (resumeUrl ? resumeUrl.split("/").pop() || "current resume" : "");
    let hasExisting = Boolean(resumeUrl || lastResumePath);

    try {
      const { data: histRows } = await supabase
        .from("resume_import_history" as never)
        .select("id, file_name, resume_url")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(10);

      const list = (histRows ?? []) as Array<{
        id: string;
        file_name?: string | null;
        resume_url?: string | null;
      }>;
      if (list.length > 0) {
        hasExisting = true;
        if (!existingLabel) {
          existingLabel = list[0]?.file_name || "previous resume";
        }
        for (const r of list) {
          if (r.resume_url && !existingPaths.includes(r.resume_url)) {
            existingPaths.push(r.resume_url);
          }
        }
      }
    } catch {
      /* ignore */
    }

    if (hasExisting) {
      if (resumeInputRef.current) resumeInputRef.current.value = "";
      setPendingResumeReplace({
        file,
        existingPaths,
        existingLabel: existingLabel || "previous resume",
      });
      return;
    }

    await performResumeUpload(file, { deleteExisting: false });
  };

  const handleApplyResume = async (
    reviewed: Record<string, unknown>,
    source?: { path: string; name: string },
  ) => {
    if (!user) return;
    const steps: ImportStep[] = [
      { key: "supabase", label: "Saving to your profile", status: "running" },
      { key: "expertise", label: "Regenerating expertise tags", status: "pending" },
      { key: "communities", label: "Regenerating community recommendations", status: "pending" },
      { key: "tools", label: "Regenerating tool recommendations", status: "pending" },
      { key: "refresh", label: "Refreshing profile", status: "pending" },
    ];
    setImportSteps(steps);
    setReviewOpen(false);
    const update = (key: string, patch: Partial<ImportStep>) =>
      setImportSteps((prev) =>
        prev ? prev.map((s) => (s.key === key ? { ...s, ...patch } : s)) : prev,
      );

    try {
      const { data, error } = await invokeFunction<{
        success: boolean;
        coins_awarded?: number;
        inserted?: Record<string, number>;
        changes?: { skills_added?: number };
        recommended_tools?: string[];
        recommended_communities?: string[];
        error?: string;
      }>("apply-resume", {
        body: {
          ...reviewed,
          file_name: source?.name ?? lastResumeFileName,
          resume_url: source?.path ?? lastResumePath,
        },
      });
      if (error || !data?.success) throw new Error(error?.message || data?.error || "Save failed");
      update("supabase", { status: "done" });

      update("expertise", { status: "running" });
      await new Promise((r) => setTimeout(r, 250));
      const skillsAdded = data.changes?.skills_added ?? 0;
      update("expertise", {
        status: "done",
        detail: skillsAdded ? `+${skillsAdded} new tags` : "No new tags",
      });

      update("communities", { status: "running" });
      await new Promise((r) => setTimeout(r, 250));
      update("communities", {
        status: "done",
        detail: data.recommended_communities?.length
          ? `${data.recommended_communities.length} suggestions`
          : "No suggestions",
      });

      update("tools", { status: "running" });
      await new Promise((r) => setTimeout(r, 250));
      update("tools", {
        status: "done",
        detail: data.recommended_tools?.length
          ? `${data.recommended_tools.length} suggestions`
          : "No suggestions",
      });

      update("refresh", { status: "running" });
      await fetchProfile(user.id);
      queryClient.invalidateQueries();
      update("refresh", { status: "done" });

      toast({
        title: `Profile updated (+${data.coins_awarded ?? 0} coins)`,
        description: "Your profile has been refreshed from the resume.",
      });
      setTimeout(() => setImportSteps(null), 2500);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : undefined;
      update("supabase", { status: "error", detail: msg });
      toast({
        title: "Apply failed",
        description: msg || "Could not save parsed data.",
        variant: "destructive",
      });
      setTimeout(() => setImportSteps(null), 4000);
    }
  };


  const savedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveProfile = useCallback(
    async (data: { background: string; expertise: string[] }) => {
      if (!user) return;
      setSaveStatus("saving");
      try {
        const { error } = await supabase
          .from("profiles")
          .update({
            background: data.background,
            expertise: data.expertise,
          })
          .eq("user_id", user.id);

        if (error) throw error;

        setSavedData(data);
        setSaveStatus("saved");
        toast({ title: "✓ Background saved", duration: 3000 });
        if (savedTimeoutRef.current) clearTimeout(savedTimeoutRef.current);
        savedTimeoutRef.current = setTimeout(() => {
          setSaveStatus((prev) => (prev === "saved" ? "idle" : prev));
        }, 3000);
      } catch (err: unknown) {
        console.error("Error saving profile", err);
        setSaveStatus("error");
        const errObj =
          typeof err === "object" && err !== null
            ? (err as { message?: string; hint?: string; details?: string })
            : null;
        const description =
          errObj?.message || errObj?.hint || errObj?.details || JSON.stringify(err);
        toast({
          title: "Failed to save background",
          description,
          variant: "destructive",
        });
      }
    },
    [user, toast],
  );

  const autoSaveProfile = useCallback(
    debounce((data: { background: string; expertise: string[] }) => {
      saveProfile(data);
    }, 2000),
    [saveProfile],
  );

  const fetchAISuggestions = useCallback(
    debounce(async (background: string) => {
      if (!background || background.length < 20) {
        setAiSuggestions([]);
        return;
      }
      if (expertiseQuota.isLimitReached) {
        setExpertiseLimitError(expertiseQuota.limitMessage);
        return;
      }
      setLoadingSuggestions(true);
      try {
        const { data, error } = await invokeFunction<ExpertiseResponse>(
          "detect-expertise",
          {
            body: { background },
          },
        );
        if (data?.quota) {
          expertiseQuota.applyServerQuota(data.quota);
          setExpertiseLimitError(null);
        }
        if (error) {
          if (error.message.toLowerCase().includes("daily limit reached")) {
            expertiseQuota.markLimitReached();
            setExpertiseLimitError(error.message);
          } else {
            void expertiseQuota.refresh();
          }
          return;
        }
        if (data) {
          const newSuggestions = (data.suggestions || []).filter(
            (s: string) => !profileData.expertise.includes(s),
          );
          setAiSuggestions(newSuggestions);
        }
      } catch {
        console.error("Error fetching AI suggestions");
      } finally {
        setLoadingSuggestions(false);
      }
    }, 1000),
    [
      profileData.expertise,
      invokeFunction,
      expertiseQuota.isLimitReached,
      expertiseQuota.limitMessage,
      expertiseQuota.applyServerQuota,
      expertiseQuota.markLimitReached,
      expertiseQuota.refresh,
    ],
  );

  const markDirty = (data: { background: string; expertise: string[] }) => {
    setSaveStatus("dirty");
    autoSaveProfile(data);
  };

  const handleBackgroundChange = (value: string) => {
    const newData = { ...profileData, background: value };
    setProfileData(newData);
    markDirty(newData);
    fetchAISuggestions(value);
  };

  const addExpertise = (expertise?: string) => {
    const toAdd = expertise || expertiseInput.trim();
    if (
      toAdd &&
      profileData.expertise.length < 15 &&
      !profileData.expertise.includes(toAdd)
    ) {
      const newData = {
        ...profileData,
        expertise: [...profileData.expertise, toAdd],
      };
      setProfileData(newData);
      markDirty(newData);
      if (!expertise) setExpertiseInput("");
      setAiSuggestions((prev) => prev.filter((s) => s !== toAdd));
    }
  };

  const removeExpertise = (index: number) => {
    const newData = {
      ...profileData,
      expertise: profileData.expertise.filter((_, i) => i !== index),
    };
    setProfileData(newData);
    markDirty(newData);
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
          k.startsWith("goals_")
        ) {
          localStorage.removeItem(k);
        }
      }
      sessionStorage.clear();
    } catch {
      /* ignore */
    }
    signOut(() => navigate("/"));
  };

  if (!isLoaded || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-subtle relative">
      <Background3D />
      <Header />

      <main className="container mx-auto px-4 py-8">
        <div className="max-w-5xl mx-auto space-y-8">
          {/* Cover Image */}
          {loaded && (
            <CoverImageSection userId={user.id} initialPath={loaded.cover_url} />
          )}

          {/* Profile Image + identity */}
          <ProfileImageSection />

          {/* Social & Messaging Summary */}
          <Card className="p-4 sm:p-5 bg-card/50 backdrop-blur-sm border-border/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm tabular-nums">
              <div className="flex items-center gap-2 text-foreground">
                <Users className="w-4 h-4 text-primary" />
                <span>
                  <strong>{followersCount}</strong>{" "}
                  <span className="text-muted-foreground">
                    {followersCount === 1 ? "Follower" : "Followers"}
                  </span>
                </span>
              </div>
              <div>
                <strong>{followingCount}</strong>{" "}
                <span className="text-muted-foreground">Following</span>
              </div>
              <Link
                to={`/user/${user.id}`}
                className="text-primary hover:underline font-medium"
              >
                View public messaging profile
              </Link>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link to="/messages?tab=people">
                <Button variant="outline" size="sm">
                  Find People
                </Button>
              </Link>
              <Link to="/messages">
                <Button size="sm" className="gap-1.5">
                  <MessageSquare className="w-4 h-4" /> Messages
                </Button>
              </Link>
            </div>
          </Card>

          {/* About Me */}
          {loaded && <AboutMeSection key={`about-${dataVersion}`} userId={user.id} initial={loaded.about_me} />}

          {/* Background & Expertise with AI Detection */}
          <Card className="p-6 bg-card/50 backdrop-blur-sm border-border/50">
            <div className="flex items-start justify-between gap-4 mb-4 flex-wrap">
              <div>
                <h2 className="text-xl font-semibold flex items-center gap-2 text-foreground">
                  <User className="w-5 h-5" />
                  Background & Expertise
                </h2>
                <p className="text-sm text-muted-foreground mt-1">
                  Required to create communities. AI suggests expertise as you
                  type.
                </p>
              </div>
              <SectionSaveButton
                status={saveStatus === "idle" && isDirty ? "dirty" : saveStatus}
                onSave={() => saveProfile(profileData)}
              />
            </div>

            <div className="space-y-4">
              <div>
                <Label htmlFor="background" className="text-foreground">
                  Background *
                </Label>
                <Textarea
                  id="background"
                  value={profileData.background}
                  onChange={(e) => handleBackgroundChange(e.target.value)}
                  placeholder="Tell us about your background, education, experience, and areas of knowledge..."
                  className="min-h-[120px] bg-background text-foreground"
                  maxLength={1000}
                />
                <div className="flex flex-wrap items-center justify-between gap-2 mt-1">
                  <span className="text-xs text-muted-foreground">
                    {profileData.background.length}/1000
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {expertiseQuota.remaining}/{expertiseQuota.limit} AI suggestion checks left today
                  </span>
                </div>
              </div>

              {(expertiseQuota.isLimitReached || expertiseLimitError) && (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                  {expertiseLimitError || expertiseQuota.limitMessage}
                </div>
              )}

              {(loadingSuggestions || aiSuggestions.length > 0) && (
                <div className="p-4 rounded-lg bg-primary/5 border border-primary/20">
                  <div className="flex items-center gap-2 mb-3">
                    {loadingSuggestions ? (
                      <Loader2 className="w-4 h-4 animate-spin text-primary" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-primary" />
                    )}
                    <span className="text-sm font-medium text-foreground">
                      {loadingSuggestions
                        ? "Detecting expertise..."
                        : "AI Suggested Expertise"}
                    </span>
                  </div>
                  {aiSuggestions.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {aiSuggestions.map((suggestion, index) => (
                        <Badge
                          key={index}
                          variant="outline"
                          className="cursor-pointer hover:bg-primary hover:text-primary-foreground transition-colors"
                          onClick={() => addExpertise(suggestion)}
                        >
                          + {suggestion}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div>
                <Label htmlFor="expertise" className="text-foreground">
                  Areas of Expertise
                </Label>
                <div className="flex gap-2 mb-2">
                  <Input
                    id="expertise"
                    value={expertiseInput}
                    onChange={(e) => setExpertiseInput(e.target.value)}
                    placeholder="Add expertise (e.g., Python, Math, Design)"
                    onKeyPress={(e) =>
                      e.key === "Enter" && (e.preventDefault(), addExpertise())
                    }
                    className="bg-background text-foreground"
                  />
                  <Button type="button" onClick={() => addExpertise()} size="sm">
                    Add
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {profileData.expertise.map((exp, index) => (
                    <span
                      key={index}
                      className="px-3 py-1 bg-primary/10 text-primary rounded-full text-sm flex items-center gap-2"
                    >
                      {exp}
                      <button
                        onClick={() => removeExpertise(index)}
                        className="hover:text-destructive transition-colors"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </Card>

          {/* Experience */}
          {loaded && (
            <ExperienceSection key={`experience-${dataVersion}`} userId={user.id} initial={loaded.experience} />
          )}

          {/* Education */}
          {loaded && (
            <EducationSection key={`education-${dataVersion}`} userId={user.id} initial={loaded.education} />
          )}

          {/* Professional Links */}
          {loaded && (
            <LinksSection
              key={`pro-${dataVersion}`}
              userId={user.id}
              initial={loaded.professional_links}
              column="professional_links"
              title="Professional Links"
              description="Portfolio, GitHub, personal website, published work."
              labelPlaceholder="Portfolio"
              urlPlaceholder="https://your-site.com"
              variant="professional"
            />
          )}

          {/* Social Links */}
          {loaded && (
            <LinksSection
              key={`social-${dataVersion}`}
              userId={user.id}
              initial={loaded.social_links}
              column="social_links"
              title="Social Links"
              description="Where people can follow or reach out to you."
              labelPlaceholder="Twitter"
              urlPlaceholder="https://twitter.com/you"
              variant="social"
            />
          )}

          {loaded && (
            <VisibilitySection
              key={`visibility-${dataVersion}`}
              userId={user.id}
              initial={loaded.visibility}
            />
          )}

          <Card className="p-6 bg-card/50 backdrop-blur-sm border-border/50">
            <ProfileBadges userId={user.id} own />
          </Card>

          {/* Resume Upload & Private Resume Report */}
          <Card id="resume" className="p-6 bg-card/50 backdrop-blur-sm border-border/50 scroll-mt-24">
            <h2 className="text-xl font-semibold mb-4 flex items-center gap-2 text-foreground">
              <FileText className="w-5 h-5" />
              Resume &amp; Private Resume Report
              {resumeUrl && (
                <Badge variant="outline" className="ml-2">
                  <CheckCircle2 className="w-3 h-3 mr-1" /> Uploaded
                </Badge>
              )}
            </h2>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-muted-foreground">
                    Upload your resume (PDF or DOCX, max 10MB) to auto-fill your profile sections
                    and generate your private Resume Report.
                  </p>
                  <span className="text-xs font-medium text-muted-foreground">
                    {resumeQuota.remaining}/{resumeQuota.limit} AI resume scans left today
                  </span>
                </div>
                {(resumeQuota.isLimitReached || resumeLimitError) && (
                  <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
                    {resumeLimitError || resumeQuota.limitMessage} You can still store your file
                    and edit sections manually.
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    ref={resumeInputRef}
                    type="file"
                    accept=".pdf,.doc,.docx,application/pdf"
                    onChange={handleResumeUpload}
                    className="hidden"
                  />
                  <Button
                    variant="outline"
                    onClick={() =>
                      void requirePolicyAcceptance("upload a resume", () => {
                        resumeInputRef.current?.click();
                      })
                    }
                    disabled={uploadingResume || parsingResume}
                    className="gap-2"
                  >
                    {uploadingResume || parsingResume ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    {parsingResume
                      ? "Parsing with AI..."
                      : uploadingResume
                        ? "Uploading..."
                        : resumeUrl
                          ? "Replace Resume"
                          : "Upload Resume"}
                  </Button>
                  {parsedResume && !reviewOpen && (
                    <Button
                      variant="secondary"
                      onClick={() => setReviewOpen(true)}
                      className="gap-2"
                    >
                      <Sparkles className="w-4 h-4" /> Review parsed data
                    </Button>
                  )}
                  {resumeUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={uploadingResume || parsingResume || deletingExistingResume}
                      onClick={() => {
                        void (async () => {
                          setDeletingExistingResume(true);
                          try {
                            await deleteExistingResumeData([]);
                            toast({
                              title: "Resume deleted",
                              description: "Your uploaded resume and history have been removed.",
                            });
                          } finally {
                            setDeletingExistingResume(false);
                          }
                        })();
                      }}
                      className="gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="w-4 h-4" /> Delete existing
                    </Button>
                  )}
                  {resumeUrl && (
                    <span className="text-xs text-muted-foreground truncate max-w-xs">
                      {resumeUrl.split("/").pop()}
                    </span>
                  )}
                </div>
                {importSteps && (
                  <div>
                    <ResumeImportProgress steps={importSteps} />
                  </div>
                )}
                <div>
                  <ResumeImportHistory
                    userId={user!.id}
                    refreshSignal={resumeUploadSignal}
                    onProfileChanged={() => {
                      if (user) {
                        void fetchProfile(user.id);
                        setResumeUploadSignal((n) => n + 1);
                      }
                    }}
                  />
                </div>
              </div>

              <div className="lg:col-span-7">
                <ResumeReportPanel
                  userId={user!.id}
                  resumeUrl={resumeUrl}
                  uploadSignal={resumeUploadSignal}
                />
              </div>
            </div>
          </Card>

          {/* Language Settings */}
          <LanguageSettings />

          <div className="grid md:grid-cols-2 gap-8">
            <Card className="p-6 bg-card/50 backdrop-blur-sm border-border/50">
              <h2 className="text-xl font-semibold mb-4 flex items-center gap-2 text-foreground">
                <Settings className="w-5 h-5" />
                Theme Preferences
              </h2>
              <div className="space-y-3">
                <Button
                  variant={theme === "light" ? "default" : "outline"}
                  className="w-full justify-start gap-3"
                  onClick={() => setTheme("light")}
                >
                  <Sun className="w-4 h-4" />
                  Light Mode
                </Button>
                <Button
                  variant={theme === "dark" ? "default" : "outline"}
                  className="w-full justify-start gap-3"
                  onClick={() => setTheme("dark")}
                >
                  <Moon className="w-4 h-4" />
                  Dark Mode
                </Button>
                <Button
                  variant={theme === "system" ? "default" : "outline"}
                  className="w-full justify-start gap-3"
                  onClick={() => setTheme("system")}
                >
                  <Monitor className="w-4 h-4" />
                  System Theme
                </Button>
                <Link to="/settings#appearance" className="block pt-1">
                  <Button variant="ghost" size="sm" className="w-full justify-start text-primary">
                    Role theme &amp; private background →
                  </Button>
                </Link>
              </div>
            </Card>

            <Card className="p-6 bg-card/50 backdrop-blur-sm border-border/50">
              <h2 className="text-xl font-semibold mb-4 text-foreground">
                Account Settings
              </h2>
              <div className="space-y-3">
                <Link to="/settings">
                  <Button
                    variant="outline"
                    className="w-full justify-start gap-2"
                  >
                    <Settings className="w-4 h-4" />
                    Settings &amp; Delete Account
                  </Button>
                </Link>
                <Link to="/my-communities">
                  <Button
                    variant="outline"
                    className="w-full justify-start hover:scale-105 transition-transform"
                  >
                    My Communities
                  </Button>
                </Link>
                <Link to="/explore">
                  <Button
                    variant="outline"
                    className="w-full justify-start hover:scale-105 transition-transform"
                  >
                    Join Community
                  </Button>
                </Link>
                <Link to="/">
                  <Button
                    variant="outline"
                    className="w-full justify-start hover:scale-105 transition-transform"
                  >
                    Back to Home
                  </Button>
                </Link>
                <Button
                  variant="destructive"
                  className="w-full justify-start gap-2 hover:scale-105 transition-transform"
                  onClick={handleSignOut}
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </Button>
              </div>
            </Card>
          </div>
        </div>
      </main>

      <section className="container mx-auto px-4 pb-8">
        <div className="max-w-4xl mx-auto">
          <LoginCalendar />
        </div>
      </section>

      <Footer />
      <AIchatbot />
      <ResumeReviewDialog
        open={reviewOpen}
        onOpenChange={setReviewOpen}
        parsed={parsedResume}
        current={{
          full_name: user?.fullName ?? undefined,
          about_me: loaded?.about_me,
          background: loaded?.background,
          expertise: loaded?.expertise,
          experience: loaded?.experience,
          education: loaded?.education,
          social_links: loaded?.social_links,
          professional_links: loaded?.professional_links,
        }}
        onApply={handleApplyResume}
      />
      <PolicyAcceptanceDialog
        open={gateOpen}
        onOpenChange={setGateOpen}
        actionLabel={pendingActionLabel}
        isSubmitting={isAccepting}
        onAccept={acceptPolicies}
      />
      <AlertDialog
        open={Boolean(pendingResumeReplace)}
        onOpenChange={(open) => {
          if (!open && !deletingExistingResume) setPendingResumeReplace(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete existing resume before uploading new one?</AlertDialogTitle>
            <AlertDialogDescription>
              You already have an uploaded resume ({" "}
              <span className="font-medium text-foreground">
                {pendingResumeReplace?.existingLabel}
              </span>
              {" "}). Uploading{" "}
              <span className="font-medium text-foreground">
                {pendingResumeReplace?.file.name}
              </span>{" "}
              will automatically delete your already existing resume and replace it with the new file.
              Do you want to delete the already existing resume and continue?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingExistingResume}>
              Keep existing resume
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={deletingExistingResume}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const pending = pendingResumeReplace;
                setPendingResumeReplace(null);
                if (pending) {
                  void performResumeUpload(pending.file, {
                    deleteExisting: true,
                    existingPaths: pending.existingPaths,
                  });
                }
              }}
            >
              Delete existing &amp; upload new
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Profile;
