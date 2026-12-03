import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useUser } from "@clerk/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { useAiQuota } from "@/hooks/useAiQuota";
import {
  YouTubePlayerFrame,
  type YouTubePlayerHandle,
} from "@/components/pomodoro/YouTubePlayerFrame";
import {
  DEFAULT_BREAK_SECONDS,
  TARGET_FOCUS_BLOCK_SECONDS,
  buildStudyNotesDownloadText,
  extractYouTubeVideoId,
  formatTimestamp,
  lookupYouTubeMetadataClient,
  type StudyFocusBlock,
  type StudyInterruptionEvent,
  type VideoStudySession,
} from "@/lib/videoStudy";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Bot,
  CheckCircle2,
  Clock,
  Coffee,
  Download,
  ExternalLink,
  HelpCircle,
  ListChecks,
  Loader2,
  Maximize2,
  NotebookPen,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Video,
} from "lucide-react";

const VIDEO_TIMER_PRESETS = [15, 25, 45, 60, 90] as const;

interface StudyFromVideoWorkspaceProps {
  goalId?: string;
  defaultTopic?: string;
  defaultFocusMinutes?: number;
  defaultBreakMinutes?: number;
  onGoalsChanged?: () => void;
  onSessionExit?: () => void;
}

interface DoubtChatMessage {
  role: "user" | "assistant";
  content: string;
}

const INTERRUPTION_LABELS: Record<StudyInterruptionEvent["type"], string> = {
  fullscreen_exit: "Left full screen",
  tab_switch: "Switched tab or minimized window",
  window_blur: "Window lost focus",
};

function getFullscreenElement(): Element | null {
  if (typeof document === "undefined") return null;
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function detectFullscreenSupport(el: HTMLElement | null): boolean {
  if (typeof document === "undefined") return false;
  const doc = document as Document & { webkitFullscreenEnabled?: boolean };
  const enabled =
    doc.fullscreenEnabled !== undefined
      ? Boolean(doc.fullscreenEnabled)
      : doc.webkitFullscreenEnabled !== undefined
        ? Boolean(doc.webkitFullscreenEnabled)
        : false;
  if (!enabled) return false;
  const target = (el ?? document.documentElement) as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  return Boolean(target?.requestFullscreen || target?.webkitRequestFullscreen);
}

async function enterFullscreen(el: HTMLElement | null): Promise<boolean> {
  const target = (el ?? document.documentElement) as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  if (!target) return false;
  try {
    if (target.requestFullscreen) {
      await target.requestFullscreen();
    } else if (target.webkitRequestFullscreen) {
      await target.webkitRequestFullscreen();
    } else {
      return false;
    }
    return Boolean(getFullscreenElement());
  } catch {
    return false;
  }
}

async function leaveFullscreen(): Promise<void> {
  if (typeof document === "undefined") return;
  const doc = document as Document & {
    webkitExitFullscreen?: () => Promise<void> | void;
  };
  try {
    if (getFullscreenElement()) {
      if (doc.exitFullscreen) {
        await doc.exitFullscreen();
      } else if (doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen();
      }
    }
  } catch {
    // Ignore browser fullscreen exit failures
  }
}

export function StudyFromVideoWorkspace({
  goalId,
  defaultTopic = "",
  defaultFocusMinutes = 25,
  defaultBreakMinutes = 5,
  onGoalsChanged,
  onSessionExit,
}: StudyFromVideoWorkspaceProps) {
  const { isSignedIn, isLoaded } = useUser();
  const { invokeFunction } = useClerkSupabase();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const chatQuota = useAiQuota("chat");

  // Setup inputs
  const [topicInput, setTopicInput] = useState(defaultTopic);
  const [urlInput, setUrlInput] = useState("");
  const [focusDurationMinutes, setFocusDurationMinutes] = useState(() =>
    Math.max(5, Math.min(180, Math.round(defaultFocusMinutes || 25))),
  );
  const [breakDurationMinutes, setBreakDurationMinutes] = useState(() =>
    Math.max(1, Math.min(60, Math.round(defaultBreakMinutes || 5))),
  );
  const [detectingTopic, setDetectingTopic] = useState(false);
  const [topicAutoDetected, setTopicAutoDetected] = useState(false);
  const [loadingVideo, setLoadingVideo] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const topicManuallyEditedRef = useRef(Boolean(defaultTopic.trim()));
  const lastLookedUpVideoIdRef = useRef<string | null>(null);

  // Active study session
  const [activeSession, setActiveSession] = useState<VideoStudySession | null>(null);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [currentBlockIndex, setCurrentBlockIndex] = useState(0);
  const [timerMode, setTimerMode] = useState<"focus" | "break">("focus");
  const [timerRemainingSeconds, setTimerRemainingSeconds] = useState(
    Math.max(5, Math.min(180, Math.round(defaultFocusMinutes || 25))) * 60,
  );
  const [sessionsCompleted, setSessionsCompleted] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [notesText, setNotesText] = useState("");
  const [doubtsText, setDoubtsText] = useState("");
  const [interruptionEvents, setInterruptionEvents] = useState<
    StudyInterruptionEvent[]
  >([]);
  const [savingStatus, setSavingStatus] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");

  // Fullscreen & Focus Guard state
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YouTubePlayerHandle | null>(null);
  const [supportsFullscreen, setSupportsFullscreen] = useState(true);
  const [isFullscreenNow, setIsFullscreenNow] = useState(false);
  const [pauseNotice, setPauseNotice] = useState<{
    reason: string;
    type: StudyInterruptionEvent["type"];
  } | null>(null);

  // Manual chapters paste state (used when video has no chapters)
  const [pastedChaptersText, setPastedChaptersText] = useState("");
  const [applyingChapters, setApplyingChapters] = useState(false);

  // Side / bottom notepad tab + optional AI doubt panel (strictly OFF by default)
  const [rightTab, setRightTab] = useState<"checklist" | "notes" | "doubts">("checklist");
  const [aiDoubtEnabled, setAiDoubtEnabled] = useState(false);
  const [doubtPrompt, setDoubtPrompt] = useState("");
  const [doubtHistory, setDoubtHistory] = useState<DoubtChatMessage[]>([]);
  const [askingAi, setAskingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const suppressGuardUntilRef = useRef<number>(0);
  const lastGuardTriggerRef = useRef<number>(0);
  const skipAutosaveRef = useRef<boolean>(true);
  const pauseNoticeRef = useRef(pauseNotice);
  pauseNoticeRef.current = pauseNotice;

  const {
    data: savedSessions = [],
    isLoading: loadingSaved,
    refetch: refetchSaved,
  } = useQuery<VideoStudySession[]>({
    queryKey: ["video-study-sessions"],
    enabled: Boolean(isLoaded && isSignedIn),
    queryFn: async () => {
      const { data, error } = await invokeFunction<{
        success?: boolean;
        sessions?: VideoStudySession[];
        error?: string;
      }>("youtube-study", {
        body: { action: "list_sessions" },
      });
      if (error || !data?.success) {
        throw new Error(error?.message || data?.error || "Could not load saved sessions.");
      }
      return data.sessions ?? [];
    },
  });

  // Sync timer defaults from Pomodoro controls when starting a new setup
  useEffect(() => {
    if (activeSession) return;
    setFocusDurationMinutes(Math.max(5, Math.min(180, Math.round(defaultFocusMinutes || 25))));
  }, [activeSession, defaultFocusMinutes]);

  useEffect(() => {
    if (activeSession) return;
    setBreakDurationMinutes(Math.max(1, Math.min(60, Math.round(defaultBreakMinutes || 5))));
  }, [activeSession, defaultBreakMinutes]);

  // Auto-detect study topic from pasted YouTube link
  useEffect(() => {
    const parsed = extractYouTubeVideoId(urlInput);
    if ("error" in parsed) {
      lastLookedUpVideoIdRef.current = null;
      setDetectingTopic(false);
      return;
    }
    if (lastLookedUpVideoIdRef.current === parsed.videoId) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      lastLookedUpVideoIdRef.current = parsed.videoId;
      setDetectingTopic(true);
      try {
        const meta = await lookupYouTubeMetadataClient(
          parsed.canonicalUrl,
          isSignedIn ? invokeFunction : undefined,
        );
        if (cancelled) return;
        if (meta.ok && meta.title && !topicManuallyEditedRef.current) {
          setTopicInput(meta.title.slice(0, 160));
          setTopicAutoDetected(true);
        }
      } catch {
        // Ignore silent metadata lookup failures; submit resolves fallback title
      } finally {
        if (!cancelled) {
          setDetectingTopic(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [invokeFunction, isSignedIn, urlInput]);

  const hydrateWorkspaceFromSession = useCallback(
    (session: VideoStudySession) => {
      skipAutosaveRef.current = true;
      setActiveSession(session);
      setCompletedIds(session.completedChapterIds ?? []);
      setCurrentBlockIndex(session.currentBlockIndex ?? 0);
      setTimerMode(session.timerMode === "break" ? "break" : "focus");
      const blockSecs = session.focusBlocks?.[0]?.focusSeconds;
      if (typeof blockSecs === "number" && blockSecs > 0) {
        setFocusDurationMinutes(Math.max(5, Math.min(180, Math.round(blockSecs / 60))));
      }
      const breakSecs = session.focusBlocks?.[0]?.breakAfterSeconds;
      if (typeof breakSecs === "number" && breakSecs > 0) {
        setBreakDurationMinutes(Math.max(1, Math.min(60, Math.round(breakSecs / 60))));
      }
      setTimerRemainingSeconds(
        typeof session.timerRemainingSeconds === "number" && session.timerRemainingSeconds > 0
          ? session.timerRemainingSeconds
          : typeof blockSecs === "number" && blockSecs > 0
            ? blockSecs
            : focusDurationMinutes * 60 || TARGET_FOCUS_BLOCK_SECONDS,
      );
      setSessionsCompleted(session.sessionsCompleted ?? 0);
      setNotesText(session.notesText ?? "");
      setDoubtsText(session.doubtsText ?? "");
      setInterruptionEvents(session.interruptionEvents ?? []);
      setTimerRunning(false);
      setVideoPlaying(false);
      setPauseNotice(null);
      setAiDoubtEnabled(false);
      setDoubtHistory([]);
      setDoubtPrompt("");
      setAiError(null);
      setPastedChaptersText("");
      setSavingStatus("idle");
      setRightTab(session.chapters.length > 0 ? "checklist" : "notes");
    },
    [focusDurationMinutes],
  );

  const persistProgressNow = useCallback(
    async (overrides?: {
      completedChapterIds?: string[];
      currentBlockIndex?: number;
      timerMode?: "focus" | "break";
      timerRemainingSeconds?: number;
      sessionsCompleted?: number;
      videoPositionSeconds?: number;
      notesText?: string;
      doubtsText?: string;
      interruptionEvents?: StudyInterruptionEvent[];
      status?: "active" | "completed";
    }) => {
      if (!activeSession) return;
      setSavingStatus("saving");
      try {
        const currentVideoPos =
          overrides?.videoPositionSeconds ?? playerRef.current?.getCurrentTime() ?? 0;
        const { data, error } = await invokeFunction<{
          success?: boolean;
          error?: string;
        }>("youtube-study", {
          body: {
            action: "save_progress",
            sessionId: activeSession.id,
            completedChapterIds: overrides?.completedChapterIds ?? completedIds,
            currentBlockIndex: overrides?.currentBlockIndex ?? currentBlockIndex,
            timerMode: overrides?.timerMode ?? timerMode,
            timerRemainingSeconds:
              overrides?.timerRemainingSeconds ?? timerRemainingSeconds,
            sessionsCompleted: overrides?.sessionsCompleted ?? sessionsCompleted,
            videoPositionSeconds: currentVideoPos,
            notesText: overrides?.notesText ?? notesText,
            doubtsText: overrides?.doubtsText ?? doubtsText,
            interruptionEvents: overrides?.interruptionEvents ?? interruptionEvents,
            ...(overrides?.status ? { status: overrides.status } : {}),
          },
        });
        if (error || !data?.success) {
          setSavingStatus("error");
          return;
        }
        setSavingStatus("saved");
        if (overrides?.status === "completed") {
          onGoalsChanged?.();
        }
      } catch {
        setSavingStatus("error");
      }
    },
    [
      activeSession,
      completedIds,
      currentBlockIndex,
      doubtsText,
      interruptionEvents,
      invokeFunction,
      notesText,
      onGoalsChanged,
      sessionsCompleted,
      timerMode,
      timerRemainingSeconds,
    ],
  );

  // Debounced autosave when notes, doubts, or checklist change
  useEffect(() => {
    if (!activeSession) return;
    if (skipAutosaveRef.current) {
      skipAutosaveRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void persistProgressNow();
    }, 700);
    return () => window.clearTimeout(timer);
  }, [activeSession, completedIds, notesText, doubtsText, persistProgressNow]);

  // Periodic background progress sync (video timestamp & timer) every 20s while active
  useEffect(() => {
    if (!activeSession) return;
    const interval = window.setInterval(() => {
      void persistProgressNow();
    }, 20_000);
    return () => window.clearInterval(interval);
  }, [activeSession, persistProgressNow]);

  // Enter fullscreen cleanly after workspace mounts
  const requestWorkspaceFullscreen = useCallback(async () => {
    const fsTarget = workspaceRef.current ?? document.documentElement;
    const supported = detectFullscreenSupport(fsTarget);
    setSupportsFullscreen(supported);
    if (!supported) return false;
    suppressGuardUntilRef.current = Date.now() + 1500;
    const ok = await enterFullscreen(fsTarget);
    setIsFullscreenNow(ok);
    return ok;
  }, []);

  // Open an existing saved session & enter fullscreen
  const handleOpenSavedSession = async (session: VideoStudySession) => {
    hydrateWorkspaceFromSession(session);
    // Enter fullscreen on next microtask/frame from the user gesture
    window.requestAnimationFrame(() => {
      void requestWorkspaceFullscreen();
    });
  };

  const handleCreateOrResume = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError(null);

    if (!isSignedIn) {
      setSetupError("Please sign in to study from a YouTube video.");
      return;
    }

    const cleanTopic = topicInput.trim().replace(/\s+/g, " ");
    if (cleanTopic.length > 0 && (cleanTopic.length < 2 || cleanTopic.length > 160)) {
      setSetupError("Study topic must be between 2 and 160 characters (or leave blank to auto-detect).");
      return;
    }

    const parsedUrl = extractYouTubeVideoId(urlInput);
    if ("error" in parsedUrl) {
      setSetupError(parsedUrl.error);
      return;
    }

    setLoadingVideo(true);
    try {
      let resolvedTopic = cleanTopic;
      if (resolvedTopic.length < 2) {
        const meta = await lookupYouTubeMetadataClient(parsedUrl.canonicalUrl, invokeFunction);
        if (meta.ok && meta.title.trim().length >= 2) {
          resolvedTopic = meta.title.trim().slice(0, 160);
          setTopicInput(resolvedTopic);
          setTopicAutoDetected(true);
        } else {
          resolvedTopic = `YouTube Study (${parsedUrl.videoId})`;
        }
      }

      const { data, error } = await invokeFunction<{
        success?: boolean;
        resumedExisting?: boolean;
        hasChapters?: boolean;
        session?: VideoStudySession;
        error?: string;
      }>("youtube-study", {
        body: {
          action: "fetch_and_create",
          topic: resolvedTopic,
          youtubeUrl: parsedUrl.canonicalUrl,
          blockDurationMinutes: focusDurationMinutes,
          breakMinutes: breakDurationMinutes,
          ...(goalId ? { goalId } : {}),
        },
      });

      if (error || !data?.success || !data.session) {
        throw new Error(
          error?.message || data?.error || "Could not load YouTube video details.",
        );
      }

      hydrateWorkspaceFromSession(data.session);
      void refetchSaved();
      onGoalsChanged?.();

      if (data.resumedExisting) {
        toast({
          title: "Resumed saved video session",
          description: `Loaded your saved notes, doubts, and progress for ${data.session.videoTitle}.`,
        });
      } else {
        toast({
          title: "Video study started & added to Active Goals",
          description: `Split into ${focusDurationMinutes}-minute focus sections for "${data.session.topic}".`,
        });
      }

      window.requestAnimationFrame(() => {
        void requestWorkspaceFullscreen();
      });
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : "Failed to load video.");
    } finally {
      setLoadingVideo(false);
    }
  };

  const handleApplyChapters = async (
    mode: "manual_pasted" | "equal_blocks",
    overrideBlockMinutes?: number,
  ) => {
    if (!activeSession) return;
    const effectiveMins = Math.max(
      5,
      Math.min(180, Math.round(overrideBlockMinutes ?? focusDurationMinutes)),
    );
    setApplyingChapters(true);
    try {
      const { data, error } = await invokeFunction<{
        success?: boolean;
        session?: VideoStudySession;
        error?: string;
      }>("youtube-study", {
        body: {
          action: "apply_chapters",
          sessionId: activeSession.id,
          mode,
          blockDurationMinutes: effectiveMins,
          breakMinutes: breakDurationMinutes,
          ...(mode === "manual_pasted" ? { pastedText: pastedChaptersText } : {}),
        },
      });

      if (error || !data?.success || !data.session) {
        throw new Error(error?.message || data?.error || "Could not apply study blocks.");
      }

      setActiveSession(data.session);
      setFocusDurationMinutes(effectiveMins);
      setCompletedIds(data.session.completedChapterIds ?? []);
      setCurrentBlockIndex(0);
      setTimerMode("focus");
      setTimerRemainingSeconds(
        data.session.focusBlocks[0]?.focusSeconds ?? effectiveMins * 60,
      );
      setRightTab("checklist");
      void refetchSaved();
      toast({
        title:
          mode === "manual_pasted"
            ? "Chapters added to checklist"
            : `Video split into ${effectiveMins}-minute sections`,
        description: `Organized into ${data.session.focusBlocks.length} focus section${
          data.session.focusBlocks.length === 1 ? "" : "s"
        }.`,
      });
    } catch (err) {
      toast({
        title: "Could not apply chapters",
        description: err instanceof Error ? err.message : "Please check your format.",
        variant: "destructive",
      });
    } finally {
      setApplyingChapters(false);
    }
  };

  // Focus Block countdown timer
  const focusBlocks: StudyFocusBlock[] = useMemo(
    () => activeSession?.focusBlocks ?? [],
    [activeSession?.focusBlocks],
  );
  const currentBlock: StudyFocusBlock | null =
    focusBlocks[currentBlockIndex] ?? focusBlocks[0] ?? null;

  const handleTimerCycleComplete = useCallback(() => {
    setTimerRunning(false);

    if (timerMode === "focus") {
      const nextSessions = sessionsCompleted + 1;
      setSessionsCompleted(nextSessions);
      playerRef.current?.pause();
      setVideoPlaying(false);

      const breakLen =
        currentBlock?.breakAfterSeconds && currentBlock.breakAfterSeconds > 0
          ? currentBlock.breakAfterSeconds
          : breakDurationMinutes * 60 || DEFAULT_BREAK_SECONDS;

      setTimerMode("break");
      setTimerRemainingSeconds(breakLen);
      void persistProgressNow({
        sessionsCompleted: nextSessions,
        timerMode: "break",
        timerRemainingSeconds: breakLen,
      });

      toast({
        title: "Focus section complete!",
        description: `Take a ${Math.round(breakLen / 60)}-minute break. Video paused.`,
      });
    } else {
      const nextBlockIdx =
        focusBlocks.length > 0 && currentBlockIndex + 1 < focusBlocks.length
          ? currentBlockIndex + 1
          : currentBlockIndex;
      const nextFocusSeconds =
        focusBlocks[nextBlockIdx]?.focusSeconds ?? focusDurationMinutes * 60;

      setCurrentBlockIndex(nextBlockIdx);
      setTimerMode("focus");
      setTimerRemainingSeconds(nextFocusSeconds);
      void persistProgressNow({
        currentBlockIndex: nextBlockIdx,
        timerMode: "focus",
        timerRemainingSeconds: nextFocusSeconds,
      });

      toast({
        title: "Break complete",
        description: `Ready for Section ${nextBlockIdx + 1}. Press Start to continue studying.`,
      });
    }
  }, [
    breakDurationMinutes,
    currentBlock?.breakAfterSeconds,
    currentBlockIndex,
    focusBlocks,
    focusDurationMinutes,
    persistProgressNow,
    sessionsCompleted,
    timerMode,
    toast,
  ]);

  useEffect(() => {
    if (!activeSession || !timerRunning) return;
    const id = window.setInterval(() => {
      setTimerRemainingSeconds((prev) => {
        if (prev <= 1) {
          handleTimerCycleComplete();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeSession, timerRunning, handleTimerCycleComplete]);

  // Focus & Fullscreen Guard: pause BOTH video and timer, record event, require Resume
  const triggerFocusInterruption = useCallback(
    (type: StudyInterruptionEvent["type"]) => {
      if (!activeSession) return;
      if (Date.now() < suppressGuardUntilRef.current) return;
      // Only guard while the student is actively studying (timer running or video playing)
      if (!timerRunning && !videoPlaying) return;

      const now = Date.now();
      if (now - lastGuardTriggerRef.current < 1500) return;
      lastGuardTriggerRef.current = now;

      setTimerRunning(false);
      setVideoPlaying(false);
      playerRef.current?.pause();

      const currentVideoSec = playerRef.current?.getCurrentTime() ?? 0;
      const newEvent: StudyInterruptionEvent = {
        id: crypto.randomUUID(),
        type,
        occurredAt: new Date().toISOString(),
        videoSeconds: currentVideoSec,
      };

      setPauseNotice({ reason: INTERRUPTION_LABELS[type], type });
      setInterruptionEvents((prev) => {
        const next = [...prev, newEvent].slice(-100);
        void persistProgressNow({
          interruptionEvents: next,
          videoPositionSeconds: currentVideoSec,
        });
        return next;
      });
    },
    [activeSession, persistProgressNow, timerRunning, videoPlaying],
  );

  useEffect(() => {
    if (!activeSession) return;

    const onFullscreenChange = () => {
      const activeFs = Boolean(getFullscreenElement());
      setIsFullscreenNow(activeFs);
      if (supportsFullscreen && !activeFs) {
        triggerFocusInterruption("fullscreen_exit");
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        triggerFocusInterruption("tab_switch");
      }
    };

    const onWindowBlur = () => {
      // Clicking inside the embedded YouTube iframe triggers window.blur while activeElement becomes IFRAME
      window.setTimeout(() => {
        const el = document.activeElement;
        if (el && el.tagName === "IFRAME") return;
        if (document.hidden) return;
        triggerFocusInterruption("window_blur");
      }, 60);
    };

    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("webkitfullscreenchange", onFullscreenChange);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onWindowBlur);

    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", onFullscreenChange);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
    };
  }, [activeSession, supportsFullscreen, triggerFocusInterruption]);

  const handleStartOrResume = async () => {
    if (supportsFullscreen && !getFullscreenElement()) {
      await requestWorkspaceFullscreen();
    }
    setPauseNotice(null);
    setTimerRunning(true);
    if (timerMode === "focus") {
      playerRef.current?.play();
    }
  };

  const handlePauseBoth = () => {
    setTimerRunning(false);
    setVideoPlaying(false);
    playerRef.current?.pause();
    void persistProgressNow();
  };

  const handleResetCurrentBlock = () => {
    setTimerRunning(false);
    const defaultSec =
      timerMode === "focus"
        ? currentBlock?.focusSeconds ?? focusDurationMinutes * 60
        : currentBlock?.breakAfterSeconds && currentBlock.breakAfterSeconds > 0
          ? currentBlock.breakAfterSeconds
          : breakDurationMinutes * 60;
    setTimerRemainingSeconds(defaultSec);
  };

  const handleToggleChapterDone = (chapterId: string) => {
    setCompletedIds((prev) =>
      prev.includes(chapterId)
        ? prev.filter((id) => id !== chapterId)
        : [...prev, chapterId],
    );
  };

  const handleSeekChapter = (chapterStartSeconds: number, blockIdx: number) => {
    if (pauseNoticeRef.current) {
      toast({
        title: "Press Resume first",
        description: "Focus mode paused due to an interruption. Press Resume to play.",
        variant: "destructive",
      });
      return;
    }
    setCurrentBlockIndex(blockIdx);
    if (timerMode === "break") {
      setTimerMode("focus");
      setTimerRemainingSeconds(
        focusBlocks[blockIdx]?.focusSeconds ?? TARGET_FOCUS_BLOCK_SECONDS,
      );
    }
    playerRef.current?.seekTo(chapterStartSeconds, timerRunning);
  };

  const handleInsertTimestamp = (target: "notes" | "doubts") => {
    const secs = playerRef.current?.getCurrentTime() ?? 0;
    const stamp = `[${formatTimestamp(secs)}] `;
    if (target === "notes") {
      setNotesText((prev) => (prev ? `${prev.trimEnd()}\n${stamp}` : stamp));
    } else {
      setDoubtsText((prev) => (prev ? `${prev.trimEnd()}\n${stamp}` : stamp));
    }
  };

  const handleDownloadNotesTxt = () => {
    if (!activeSession) return;
    const content = buildStudyNotesDownloadText({
      topic: activeSession.topic,
      videoTitle: activeSession.videoTitle,
      youtubeUrl: activeSession.youtubeUrl,
      chapters: activeSession.chapters,
      completedChapterIds: completedIds,
      notesText,
      doubtsText,
    });
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeName = activeSession.topic
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    a.href = url;
    a.download = `study-notes-${safeName || activeSession.youtubeVideoId}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleAskAiDoubt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    const question = doubtPrompt.trim();
    if (!question || askingAi) return;

    setAiError(null);
    setAskingAi(true);
    const currentVideoSec = playerRef.current?.getCurrentTime() ?? 0;
    const context = `Studying "${activeSession.topic}" from video "${activeSession.videoTitle}" at ${formatTimestamp(currentVideoSec)}. Answer the student's doubt clearly and concisely.`
      .slice(0, 500);

    try {
      const { data, error } = await invokeFunction<{
        success?: boolean;
        response?: string;
        quota?: { used: number; limit: number; remaining: number };
        error?: string;
      }>("ai-chatbot", {
        body: {
          message: question.slice(0, 1000),
          context,
          history: doubtHistory.slice(-6),
        },
      });

      if (data?.quota) {
        chatQuota.applyServerQuota(data.quota);
      }

      if (error || !data?.success || !data.response) {
        const msg =
          data?.error || error?.message || "AI doubt helper is temporarily unavailable.";
        if (msg.toLowerCase().includes("daily limit")) {
          chatQuota.markLimitReached();
        }
        setAiError(msg);
        return;
      }

      setDoubtHistory((prev) => [
        ...prev,
        { role: "user", content: question },
        { role: "assistant", content: data.response! },
      ]);
      setDoubtPrompt("");
      void chatQuota.refresh();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Could not reach AI doubt helper.");
    } finally {
      setAskingAi(false);
    }
  };

  const handleSaveAndExit = async () => {
    setTimerRunning(false);
    setVideoPlaying(false);
    playerRef.current?.pause();
    await persistProgressNow();
    await leaveFullscreen();
    setActiveSession(null);
    void refetchSaved();
    onSessionExit?.();
  };

  const handleMarkVideoCompleted = async () => {
    if (!activeSession) return;
    setTimerRunning(false);
    setVideoPlaying(false);
    playerRef.current?.pause();
    await persistProgressNow({
      videoPositionSeconds: activeSession.videoDurationSeconds,
      status: "completed",
    });
    await leaveFullscreen();
    setActiveSession(null);
    void refetchSaved();
    onGoalsChanged?.();
    toast({
      title: "Video study completed!",
      description: "Your linked study goal has been moved to Completed.",
    });
    onSessionExit?.();
  };

  const handleDeleteSavedSession = async (sessionId: string) => {
    try {
      const { data, error } = await invokeFunction<{
        success?: boolean;
        error?: string;
      }>("youtube-study", {
        body: { action: "delete_session", sessionId },
      });
      if (error || !data?.success) {
        throw new Error(error?.message || data?.error || "Could not delete session.");
      }
      queryClient.setQueryData<VideoStudySession[]>(
        ["video-study-sessions"],
        (prev) => (prev ?? []).filter((s) => s.id !== sessionId),
      );
      toast({
        title: "Video study session removed",
      });
    } catch (err) {
      toast({
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    }
  };

  // Active Fullscreen Study Workspace
  if (activeSession) {
    const totalTargetSecs =
      timerMode === "focus"
        ? currentBlock?.focusSeconds ?? focusDurationMinutes * 60
        : currentBlock?.breakAfterSeconds && currentBlock.breakAfterSeconds > 0
          ? currentBlock.breakAfterSeconds
          : breakDurationMinutes * 60;
    const progressPct =
      totalTargetSecs > 0
        ? Math.min(100, Math.max(0, ((totalTargetSecs - timerRemainingSeconds) / totalTargetSecs) * 100))
        : 0;
    const completedChaptersCount = completedIds.length;
    const totalChaptersCount = activeSession.chapters.length;

    return (
      <div
        ref={workspaceRef}
        className="fixed inset-0 z-[60] overflow-y-auto bg-background text-foreground"
      >
        <div className="container mx-auto px-3 sm:px-6 py-4 max-w-7xl space-y-4">
          {/* Workspace Header */}
          <div className="rounded-lg border border-border bg-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground truncate max-w-[260px] sm:max-w-md">
                  {activeSession.topic}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {formatTimestamp(activeSession.videoDurationSeconds)}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {savingStatus === "saving"
                    ? "Autosaving…"
                    : savingStatus === "error"
                      ? "Autosave failed"
                      : "Autosaved"}
                </span>
              </div>
              <h2 className="text-sm sm:text-base font-semibold truncate">
                {activeSession.videoTitle}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {supportsFullscreen && !isFullscreenNow && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void requestWorkspaceFullscreen()}
                  className="gap-1.5"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  Enter Full Screen
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleDownloadNotesTxt}
                className="gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                Export .txt
              </Button>

              <Button
                type="button"
                size="sm"
                variant="default"
                onClick={() => void handleMarkVideoCompleted()}
                className="gap-1.5"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Mark Video Completed
              </Button>

              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void handleSaveAndExit()}
                className="gap-1.5"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Save &amp; Exit
              </Button>
            </div>
          </div>

          {!supportsFullscreen && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-foreground flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                Full-screen API is not supported on this device/browser. Tab switching and
                window focus monitoring are active.
              </span>
            </div>
          )}

          {/* Interruption Banner (requires explicit Resume) */}
          {pauseNotice && (
            <div
              role="alert"
              className="rounded-lg border border-amber-500/50 bg-amber-500/15 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-xs sm:text-sm">
                <ShieldAlert className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-foreground">
                    Video and timer paused: {pauseNotice.reason}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    This interruption was recorded ({interruptionEvents.length} total). Press
                    Resume to continue your study session.
                  </p>
                </div>
              </div>

              <Button
                type="button"
                size="sm"
                onClick={() => void handleStartOrResume()}
                className="gap-1.5"
              >
                <Play className="h-3.5 w-3.5" />
                Resume Study
              </Button>
            </div>
          )}

          {/* No-Chapters Notice & Manual / Equal Block Selector */}
          {activeSession.chapters.length === 0 && (
            <div className="rounded-lg border border-border bg-card p-4 sm:p-5 space-y-3">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  No chapter timestamps were found in this video&apos;s description
                </p>
                <p className="text-xs text-muted-foreground">
                  IdeaHub+ never invents chapter headings. Paste your own timestamps with
                  topic headings below, or divide the video into equal {focusDurationMinutes}-minute sections.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-[1.5fr_auto] gap-3 items-end">
                <div className="space-y-1.5">
                  <Label htmlFor="paste-chapters-input" className="text-xs">
                    Paste headings with timestamps (one per line)
                  </Label>
                  <Textarea
                    id="paste-chapters-input"
                    rows={3}
                    value={pastedChaptersText}
                    onChange={(e) => setPastedChaptersText(e.target.value)}
                    placeholder={"0:00 Introduction\n11:45 Core Derivation\n26:30 Worked Examples"}
                    className="text-xs font-mono"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={applyingChapters || !pastedChaptersText.trim()}
                    onClick={() => void handleApplyChapters("manual_pasted")}
                  >
                    {applyingChapters ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                    ) : null}
                    Apply Pasted Headings
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={applyingChapters}
                    onClick={() => void handleApplyChapters("equal_blocks")}
                  >
                    Use Equal {focusDurationMinutes}m Sections
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Split Study Stage: Left (Video + Timer) / Right (Checklist & Notepad) */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-4 items-start">
            {/* Left Stage */}
            <div className="space-y-4">
              <YouTubePlayerFrame
                ref={playerRef}
                videoId={activeSession.youtubeVideoId}
                initialStartSeconds={activeSession.videoPositionSeconds}
                onPlay={() => {
                  if (pauseNoticeRef.current) {
                    // Enforce pressing Resume after an interruption
                    playerRef.current?.pause();
                    setVideoPlaying(false);
                    toast({
                      title: "Press Resume to continue",
                      description:
                        "Study paused when focus or full screen was left. Click Resume Study above.",
                      variant: "destructive",
                    });
                    return;
                  }
                  setVideoPlaying(true);
                  if (timerMode === "focus" && !timerRunning) {
                    setTimerRunning(true);
                  }
                }}
                onPause={() => {
                  setVideoPlaying(false);
                }}
                onEnded={() => {
                  setVideoPlaying(false);
                  setTimerRunning(false);
                  void (async () => {
                    await persistProgressNow({
                      videoPositionSeconds: activeSession.videoDurationSeconds,
                      status: "completed",
                    });
                    void refetchSaved();
                    onGoalsChanged?.();
                    toast({
                      title: "Video completed!",
                      description: "Your linked study goal has been moved to Completed.",
                    });
                  })();
                }}
              />

              {/* Pomodoro Focus Block Control Bar */}
              <div className="rounded-lg border border-border bg-card p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {timerMode === "focus" ? (
                      <Clock className="h-5 w-5 text-primary shrink-0" />
                    ) : (
                      <Coffee className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
                    )}
                    <div>
                      <p className="text-sm font-semibold">
                        {timerMode === "focus"
                          ? focusBlocks.length > 0
                            ? `Focus Section ${currentBlockIndex + 1} of ${focusBlocks.length}`
                            : "Focus Session"
                          : `Break Time (${breakDurationMinutes} min)`}
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {currentBlock
                          ? `Video span: ${formatTimestamp(currentBlock.startSeconds)} – ${formatTimestamp(currentBlock.endSeconds)}`
                          : `${focusDurationMinutes}-minute focus · ${breakDurationMinutes}-minute break`}
                      </p>
                    </div>
                  </div>

                  <div className="text-3xl sm:text-4xl font-bold font-mono tabular-nums text-foreground">
                    {formatTimestamp(timerRemainingSeconds)}
                  </div>
                </div>

                <Progress value={progressPct} className="h-2" />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {timerRunning ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={handlePauseBoth}
                        className="gap-1.5"
                      >
                        <Pause className="h-4 w-4" />
                        Pause
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void handleStartOrResume()}
                        className="gap-1.5"
                      >
                        <Play className="h-4 w-4" />
                        {pauseNotice ? "Resume" : "Start Focus"}
                      </Button>
                    )}

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleResetCurrentBlock}
                      className="gap-1.5"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setTimerRunning(false);
                        if (timerMode === "focus") {
                          playerRef.current?.pause();
                          setVideoPlaying(false);
                          setTimerMode("break");
                          setTimerRemainingSeconds(
                            currentBlock?.breakAfterSeconds && currentBlock.breakAfterSeconds > 0
                              ? currentBlock.breakAfterSeconds
                              : breakDurationMinutes * 60,
                          );
                        } else {
                          setTimerMode("focus");
                          setTimerRemainingSeconds(
                            currentBlock?.focusSeconds ?? focusDurationMinutes * 60,
                          );
                        }
                      }}
                      className="gap-1.5"
                    >
                      {timerMode === "focus" ? (
                        <>
                          <Coffee className="h-3.5 w-3.5" />
                          Switch to Break
                        </>
                      ) : (
                        <>
                          <Clock className="h-3.5 w-3.5" />
                          Switch to Focus
                        </>
                      )}
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground tabular-nums">
                    <span>Blocks done: {sessionsCompleted}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Chapters: {completedChaptersCount}/{totalChaptersCount}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Interruptions: {interruptionEvents.length}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column (Side on Desktop, Bottom on Phones): Checklist + Notes + Doubts */}
            <aside className="rounded-lg border border-border bg-card p-4 space-y-4">
              {/* Segmented Tabs */}
              <div className="grid grid-cols-3 gap-1 rounded-md bg-muted/40 p-1">
                <button
                  type="button"
                  onClick={() => setRightTab("checklist")}
                  className={`rounded px-2.5 py-2 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                    rightTab === "checklist"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <ListChecks className="h-3.5 w-3.5 shrink-0" />
                  <span>Checklist</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab("notes")}
                  className={`rounded px-2.5 py-2 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                    rightTab === "notes"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <NotebookPen className="h-3.5 w-3.5 shrink-0" />
                  <span>Notes</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab("doubts")}
                  className={`rounded px-2.5 py-2 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                    rightTab === "doubts"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>Doubts</span>
                </button>
              </div>

              {rightTab === "checklist" && (
                <div className="space-y-3 max-h-[62vh] overflow-y-auto pr-1">
                  {/* Re-split video into custom N-minute sections matching timer */}
                  <div className="rounded-md border border-border bg-muted/20 p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-foreground">
                        Section timer ({focusDurationMinutes}m)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Input
                          type="number"
                          min={5}
                          max={180}
                          value={focusDurationMinutes}
                          onChange={(e) => {
                            const next = Math.max(
                              5,
                              Math.min(180, Math.round(Number(e.target.value) || 25)),
                            );
                            setFocusDurationMinutes(next);
                          }}
                          className="h-7 w-14 text-xs tabular-nums"
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={applyingChapters}
                          onClick={() => void handleApplyChapters("equal_blocks", focusDurationMinutes)}
                          className="h-7 px-2 text-[11px]"
                        >
                          {applyingChapters ? (
                            <Loader2 className="h-3 w-3 animate-spin mr-1" />
                          ) : null}
                          Split into {focusDurationMinutes}m sections
                        </Button>
                      </div>
                    </div>
                  </div>

                  {focusBlocks.length === 0 ? (
                    <div className="rounded-md border border-border bg-background p-4 text-xs text-muted-foreground space-y-2">
                      <p className="font-medium text-foreground">No chapters loaded yet</p>
                      <p>
                        Paste timestamped headings above or click &ldquo;Split into {focusDurationMinutes}m sections&rdquo; to divide this video into equal focus sections.
                      </p>
                    </div>
                  ) : (
                    focusBlocks.map((block, bIdx) => {
                      const isCurrentBlock = bIdx === currentBlockIndex;
                      const blockMins = Math.max(1, Math.round(block.focusSeconds / 60));

                      return (
                        <div key={block.blockNumber} className="space-y-2">
                          <div
                            className={`rounded-md border p-3 space-y-2 ${
                              isCurrentBlock
                                ? "border-primary bg-primary/5"
                                : "border-border bg-background"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-foreground">
                                Focus Block {block.blockNumber}
                              </span>
                              <span className="text-muted-foreground tabular-nums">
                                ~{blockMins} min · {formatTimestamp(block.startSeconds)}–
                                {formatTimestamp(block.endSeconds)}
                              </span>
                            </div>

                            <div className="space-y-1.5">
                              {block.chapters.map((ch) => {
                                const isChecked = completedIds.includes(ch.id);
                                return (
                                  <div
                                    key={ch.id}
                                    className="flex items-start gap-2 rounded px-1.5 py-1 hover:bg-muted/40 transition-colors"
                                  >
                                    <Checkbox
                                      id={`ch-${ch.id}`}
                                      checked={isChecked}
                                      onCheckedChange={() => handleToggleChapterDone(ch.id)}
                                      className="mt-0.5"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleSeekChapter(ch.startSeconds, bIdx)}
                                      className="flex-1 text-left text-xs leading-snug group"
                                    >
                                      <span
                                        className={`font-medium group-hover:text-primary transition-colors ${
                                          isChecked
                                            ? "line-through text-muted-foreground"
                                            : "text-foreground"
                                        }`}
                                      >
                                        {ch.title}
                                      </span>
                                      <span className="block text-[11px] text-muted-foreground tabular-nums">
                                        {formatTimestamp(ch.startSeconds)}
                                      </span>
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {block.breakAfterSeconds > 0 && (
                            <div className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground py-0.5">
                              <Coffee className="h-3 w-3" />
                              <span>
                                {Math.round(block.breakAfterSeconds / 60)}-minute break
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {rightTab === "notes" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="video-notes-area" className="text-xs font-medium">
                      Video Notes (autosaved per video)
                    </Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleInsertTimestamp("notes")}
                      className="h-7 px-2 text-xs gap-1"
                    >
                      <Plus className="h-3 w-3" />
                      Timestamp
                    </Button>
                  </div>

                  <Textarea
                    id="video-notes-area"
                    rows={12}
                    value={notesText}
                    onChange={(e) => setNotesText(e.target.value)}
                    placeholder="Write key formulas, concepts, or definitions while watching…"
                    className="text-xs sm:text-sm leading-relaxed"
                  />

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {notesText.length} characters
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleDownloadNotesTxt}
                      className="gap-1.5 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Notes (.txt)
                    </Button>
                  </div>
                </div>
              )}

              {rightTab === "doubts" && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label htmlFor="video-doubts-area" className="text-xs font-medium">
                        Doubts List (autosaved per video)
                      </Label>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleInsertTimestamp("doubts")}
                        className="h-7 px-2 text-xs gap-1"
                      >
                        <Plus className="h-3 w-3" />
                        Timestamp
                      </Button>
                    </div>

                    <Textarea
                      id="video-doubts-area"
                      rows={6}
                      value={doubtsText}
                      onChange={(e) => setDoubtsText(e.target.value)}
                      placeholder="List questions or unclear steps to revisit later…"
                      className="text-xs sm:text-sm leading-relaxed"
                    />
                  </div>

                  {/* Optional AI Doubt Panel (strictly OFF by default) */}
                  <div className="rounded-md border border-border bg-background p-3 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Bot className="h-4 w-4 text-primary shrink-0" />
                        <div>
                          <Label
                            htmlFor="toggle-ai-doubt-helper"
                            className="text-xs font-semibold cursor-pointer"
                          >
                            Ask AI about a doubt
                          </Label>
                          <p className="text-[11px] text-muted-foreground">
                            Optional · uses daily chat limit ({chatQuota.remaining}/
                            {chatQuota.limit} left)
                          </p>
                        </div>
                      </div>
                      <Switch
                        id="toggle-ai-doubt-helper"
                        checked={aiDoubtEnabled}
                        onCheckedChange={setAiDoubtEnabled}
                      />
                    </div>

                    {aiDoubtEnabled && (
                      <div className="space-y-3 pt-2 border-t border-border">
                        {chatQuota.isLimitReached && (
                          <p className="text-xs text-destructive">
                            {chatQuota.limitMessage}
                          </p>
                        )}

                        {doubtHistory.length > 0 && (
                          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                            {doubtHistory.map((msg, idx) => (
                              <div
                                key={idx}
                                className={`rounded-md px-3 py-2 text-xs space-y-1.5 ${
                                  msg.role === "user"
                                    ? "bg-primary/10 text-foreground"
                                    : "border border-border bg-card text-foreground"
                                }`}
                              >
                                <p className="font-semibold text-[11px] text-muted-foreground">
                                  {msg.role === "user" ? "Your doubt" : "AI explanation"}
                                </p>
                                <p className="whitespace-pre-wrap leading-relaxed">
                                  {msg.content}
                                </p>
                                {msg.role === "assistant" && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => {
                                      setDoubtsText((prev) =>
                                        prev
                                          ? `${prev.trimEnd()}\n\nAI Note: ${msg.content}`
                                          : `AI Note: ${msg.content}`,
                                      );
                                      toast({ title: "Added explanation to Doubts" });
                                    }}
                                    className="h-6 px-2 text-[11px]"
                                  >
                                    + Save to Doubts
                                  </Button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {aiError && (
                          <p className="text-xs text-destructive">{aiError}</p>
                        )}

                        <form onSubmit={handleAskAiDoubt} className="flex gap-2">
                          <Input
                            value={doubtPrompt}
                            onChange={(e) => setDoubtPrompt(e.target.value)}
                            placeholder="Ask a specific doubt about this video…"
                            maxLength={1000}
                            disabled={askingAi || chatQuota.isLimitReached}
                            className="text-xs h-9"
                          />
                          <Button
                            type="submit"
                            size="sm"
                            disabled={
                              askingAi ||
                              chatQuota.isLimitReached ||
                              !doubtPrompt.trim()
                            }
                            className="shrink-0 h-9 px-3"
                          >
                            {askingAi ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Send className="h-3.5 w-3.5" />
                            )}
                          </Button>
                        </form>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleDownloadNotesTxt}
                      className="gap-1.5 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Notes &amp; Doubts (.txt)
                    </Button>
                  </div>
                </div>
              )}
            </aside>
          </div>
        </div>
      </div>
    );
  }

  // Setup & Saved Video Study Sessions View
  return (
    <div className="space-y-5">
      {!isLoaded ? (
        <div className="py-6 text-center text-xs text-muted-foreground">
          Loading study workspace…
        </div>
      ) : !isSignedIn ? (
        <div className="rounded-lg border border-border bg-muted/20 p-5 text-center space-y-2">
          <p className="text-sm font-medium text-foreground">
            Sign in required for Study from Video
          </p>
          <p className="text-xs text-muted-foreground">
            Sign in to load YouTube chapters, autosave notes &amp; doubts, and resume progress
            across sessions.
          </p>
        </div>
      ) : (
        <>
          <form onSubmit={handleCreateOrResume} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="study-video-url" className="text-xs font-medium">
                  YouTube Video Link
                </Label>
                <Input
                  id="study-video-url"
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  maxLength={500}
                  disabled={loadingVideo}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="study-video-topic" className="text-xs font-medium">
                    Study Topic (auto-detected)
                  </Label>
                  {detectingTopic ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Detecting…
                    </span>
                  ) : topicAutoDetected ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-primary font-medium">
                      <Sparkles className="h-3 w-3" />
                      Detected from video
                    </span>
                  ) : null}
                </div>
                <Input
                  id="study-video-topic"
                  value={topicInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTopicInput(val);
                    topicManuallyEditedRef.current = val.trim().length > 0;
                    setTopicAutoDetected(false);
                  }}
                  placeholder="Auto-fills from YouTube video or type your own"
                  maxLength={160}
                  disabled={loadingVideo}
                />
              </div>
            </div>

            {/* Adjustable Section / Timer Length */}
            <div className="rounded-lg border border-border bg-muted/20 p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-muted-foreground mr-1">
                  Video section &amp; timer length:
                </span>
                {VIDEO_TIMER_PRESETS.map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    size="sm"
                    variant={focusDurationMinutes === preset ? "secondary" : "outline"}
                    disabled={loadingVideo}
                    onClick={() => setFocusDurationMinutes(preset)}
                    className="h-7 px-2.5 text-xs tabular-nums"
                  >
                    {preset}m
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <Label htmlFor="video-focus-mins" className="text-xs text-muted-foreground">
                    Focus (min)
                  </Label>
                  <Input
                    id="video-focus-mins"
                    type="number"
                    min={5}
                    max={180}
                    value={focusDurationMinutes}
                    disabled={loadingVideo}
                    onChange={(e) =>
                      setFocusDurationMinutes(
                        Math.max(5, Math.min(180, Math.round(Number(e.target.value) || 25))),
                      )
                    }
                    className="h-7 w-16 text-xs tabular-nums"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <Label htmlFor="video-break-mins" className="text-xs text-muted-foreground">
                    Break (min)
                  </Label>
                  <Input
                    id="video-break-mins"
                    type="number"
                    min={1}
                    max={60}
                    value={breakDurationMinutes}
                    disabled={loadingVideo}
                    onChange={(e) =>
                      setBreakDurationMinutes(
                        Math.max(1, Math.min(60, Math.round(Number(e.target.value) || 5))),
                      )
                    }
                    className="h-7 w-16 text-xs tabular-nums"
                  />
                </div>
              </div>
            </div>

            {setupError && (
              <div
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                {setupError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                Splits this video into {focusDurationMinutes}-minute focus sections, creates an Active
                Goal automatically, and moves it to Completed when you finish the video.
              </p>

              <Button
                type="submit"
                size="sm"
                disabled={loadingVideo || !urlInput.trim()}
                className="gap-1.5"
              >
                {loadingVideo ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Video className="h-4 w-4" />
                )}
                {loadingVideo ? "Loading Video…" : "Start Video Study"}
              </Button>
            </div>
          </form>

          {/* Saved Progress List */}
          <div className="border-t border-border pt-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Continue Saved Video Study
              </h3>
              {loadingSaved && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
            </div>

            {!loadingSaved && savedSessions.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No saved video study sessions yet. Paste a YouTube link above to start.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {savedSessions.map((sess) => {
                  const doneCount = sess.completedChapterIds.length;
                  const totalCount = sess.chapters.length;
                  return (
                    <div
                      key={sess.id}
                      className="rounded-md border border-border bg-background p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <BookOpen className="h-3.5 w-3.5 text-primary shrink-0" />
                          <span className="font-semibold text-foreground truncate">
                            {sess.topic}
                          </span>
                          {sess.status === "completed" && (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-500">
                              Completed
                            </span>
                          )}
                          <span className="text-muted-foreground">·</span>
                          <span className="text-muted-foreground tabular-nums">
                            {formatTimestamp(sess.videoPositionSeconds)} /{" "}
                            {formatTimestamp(sess.videoDurationSeconds)}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground truncate">
                          {sess.videoTitle}
                          {totalCount > 0 ? ` · ${doneCount}/${totalCount} chapters` : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handleOpenSavedSession(sess)}
                          className="h-8 gap-1 text-xs"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                          Continue
                        </Button>
                        <a
                          href={sess.youtubeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${sess.videoTitle} on YouTube`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground hover:text-foreground"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleDeleteSavedSession(sess.id)}
                          aria-label={`Delete ${sess.topic}`}
                          className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
