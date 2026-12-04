import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useUser, useAuth } from "@clerk/react";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { formatDuration } from "@/lib/quizzes";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  Lock,
  Maximize2,
  Mic,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";

export type ProctorEventType =
  | "fullscreen_exit"
  | "tab_switch"
  | "window_blur"
  | "copy"
  | "paste"
  | "right_click";

export interface ProctorEventRecord {
  id: string;
  eventType: ProctorEventType | string;
  warningNumber: number;
  actionTaken: "warned" | "auto_submitted" | string;
  details: string | null;
  occurredAt: string;
}

export interface ProctoredSessionData {
  id: string;
  quizId: string;
  status: string;
  startedAt: string;
  endsAt: string;
  answers: Record<string, number>;
  markedQuestions?: string[];
  sectionElapsed?: Record<string, number>;
  violationCount: number;
  fullscreenSupported: boolean;
  events: ProctorEventRecord[];
}

const PROCTOR_EVENT_LABELS: Record<string, string> = {
  fullscreen_exit: "Exited full screen",
  tab_switch: "Switched tab or app",
  window_blur: "Window lost focus",
  copy: "Copy attempt",
  paste: "Paste attempt",
  right_click: "Right-click attempt",
};

const FOCUS_COALESCE_SET = new Set<string>(["fullscreen_exit", "tab_switch", "window_blur"]);

function getFullscreenElement(): Element | null {
  if (typeof document === "undefined") return null;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
  };
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function detectFullscreenSupport(el: HTMLElement | null): boolean {
  if (typeof document === "undefined") return false;
  const doc = document as Document & { webkitFullscreenEnabled?: boolean };
  const enabledFlag =
    doc.fullscreenEnabled !== undefined
      ? Boolean(doc.fullscreenEnabled)
      : doc.webkitFullscreenEnabled !== undefined
        ? Boolean(doc.webkitFullscreenEnabled)
        : false;
  if (!enabledFlag) return false;

  const target = (el ?? document.documentElement) as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  return Boolean(target?.requestFullscreen || target?.webkitRequestFullscreen);
}

async function enterElementFullscreen(el: HTMLElement | null): Promise<boolean> {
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

async function exitExamFullscreen(): Promise<void> {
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
    // Ignore browser fullscreen exit errors
  }
}

export function ProctorEventsLog({
  events,
  submissionReason,
  startedAt,
  endsAt,
}: {
  events: ProctorEventRecord[];
  submissionReason?: string | null;
  startedAt?: string | null;
  endsAt?: string | null;
}) {
  const reasonLabel =
    submissionReason === "auto_violation"
      ? "Automatically submitted on 3rd proctoring warning"
      : submissionReason === "time_up"
        ? "Automatically submitted when server timer expired"
        : "Submitted manually";

  return (
    <div className="rounded-lg border border-border bg-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Eye className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold">Proctoring Summary &amp; Event Log</h3>
        </div>
        <span className="text-xs text-muted-foreground">{reasonLabel}</span>
      </div>

      {(startedAt || endsAt) && (
        <p className="text-xs text-muted-foreground tabular-nums">
          {startedAt ? `Started: ${new Date(startedAt).toLocaleString()}` : ""}
          {startedAt && endsAt ? " · " : ""}
          {endsAt ? `Deadline: ${new Date(endsAt).toLocaleString()}` : ""}
        </p>
      )}

      {events.length === 0 ? (
        <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          No proctoring warnings recorded during this attempt.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full text-xs">
            <thead className="bg-muted/30 border-b border-border text-muted-foreground">
              <tr>
                <th className="text-left font-medium px-3 py-2">#</th>
                <th className="text-left font-medium px-3 py-2">Event</th>
                <th className="text-left font-medium px-3 py-2">Action</th>
                <th className="text-right font-medium px-3 py-2">Server Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {events.map((ev, idx) => (
                <tr key={ev.id || idx}>
                  <td className="px-3 py-2 font-medium">{ev.warningNumber}</td>
                  <td className="px-3 py-2 text-foreground">
                    {PROCTOR_EVENT_LABELS[ev.eventType] ?? ev.eventType}
                  </td>
                  <td className="px-3 py-2">
                    {ev.actionTaken === "auto_submitted" ? (
                      <span className="font-medium text-destructive">Auto-submitted</span>
                    ) : (
                      <span className="text-amber-600 dark:text-amber-400">
                        Warning {ev.warningNumber}/2
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right text-muted-foreground">
                    {ev.occurredAt ? new Date(ev.occurredAt).toLocaleTimeString() : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export interface ProctoredExamRenderContext {
  sessionId: string;
  remainingSeconds: number;
  savingStatus: "idle" | "saving" | "saved" | "error";
  violationCount: number;
  events: ProctorEventRecord[];
  startedAt: string;
  endsAt: string;
}

interface ProctoredExamWrapperProps {
  quizId: string;
  title: string;
  questionCount: number;
  timeLimitSeconds: number | null;
  answers: Record<string, number>;
  markedQuestionIds?: string[];
  sectionElapsed?: Record<string, number>;
  isCompleted: boolean;
  onRestoreAnswers: (saved: Record<string, number>) => void;
  onRestoreMarked?: (saved: string[]) => void;
  onRestoreSectionElapsed?: (saved: Record<string, number>) => void;
  onAutoViolationSubmit: (submissionPayload: Record<string, unknown>) => void;
  onTimeExpired: (sessionId: string) => Promise<void>;
  onExit: () => void;
  children: (ctx: ProctoredExamRenderContext) => React.ReactNode;
}

export function ProctoredExamWrapper({
  quizId,
  title,
  questionCount,
  timeLimitSeconds,
  answers,
  markedQuestionIds,
  sectionElapsed,
  isCompleted,
  onRestoreAnswers,
  onRestoreMarked,
  onRestoreSectionElapsed,
  onAutoViolationSubmit,
  onTimeExpired,
  onExit,
  children,
}: ProctoredExamWrapperProps) {
  const { isSignedIn } = useUser();
  const { getToken } = useAuth();
  const { invokeFunction } = useClerkSupabase();

  const invokeExamAction = useCallback(
    async <T,>(body: Record<string, unknown>): Promise<{ data: T | null; error: { message: string } | null }> => {
      if (quizId.startsWith("local-ai-")) {
        try {
          const token = await getToken();
          if (!token) return { data: null, error: { message: "Sign in required." } };
          const res = await fetch("/api/quizzes/local/session", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ quizId, ...body }),
          });
          const payload = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
          if (!res.ok) {
            return {
              data: payload,
              error: { message: payload?.error || `Request failed (${res.status})` },
            };
          }
          return { data: payload, error: null };
        } catch (err) {
          return {
            data: null,
            error: { message: err instanceof Error ? err.message : "Network error" },
          };
        }
      }
      return invokeFunction<T>("quizzes", { body });
    },
    [quizId, getToken, invokeFunction],
  );

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [supportsFullscreen, setSupportsFullscreen] = useState<boolean>(true);
  const [checkingSession, setCheckingSession] = useState<boolean>(true);
  const [session, setSession] = useState<ProctoredSessionData | null>(null);
  const [expiredNotice, setExpiredNotice] = useState<string | null>(null);
  const [agreedToRules, setAgreedToRules] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [needsFullscreenReentry, setNeedsFullscreenReentry] = useState(false);

  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [savingStatus, setSavingStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [warningBanner, setWarningBanner] = useState<{
    warningNumber: number;
    eventType: string;
  } | null>(null);

  const latestAnswersRef = useRef<Record<string, number>>(answers);
  latestAnswersRef.current = answers;

  const latestMarkedRef = useRef<string[] | undefined>(markedQuestionIds);
  latestMarkedRef.current = markedQuestionIds;

  const latestSectionElapsedRef = useRef<Record<string, number> | undefined>(sectionElapsed);
  latestSectionElapsedRef.current = sectionElapsed;

  const sessionRef = useRef<ProctoredSessionData | null>(null);
  sessionRef.current = session;

  const suppressProctorUntilRef = useRef<number>(0);
  const lastFocusViolationMsRef = useRef<number>(0);
  const timeExpiredTriggeredRef = useRef<boolean>(false);
  const skipNextAutosaveRef = useRef<boolean>(true);
  const eventInFlightRef = useRef<boolean>(false);

  // Live camera & microphone proctoring state
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micTimerRef = useRef<number | null>(null);
  const [avStatus, setAvStatus] = useState<"idle" | "active" | "denied" | "unsupported">("idle");
  const [micLevel, setMicLevel] = useState(0);

  const stopCameraAndMic = useCallback(() => {
    if (micTimerRef.current !== null) {
      window.clearInterval(micTimerRef.current);
      micTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
    }
    setMicLevel(0);
    setAvStatus("idle");
  }, []);

  const startCameraAndMic = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setAvStatus("unsupported");
      return false;
    }
    try {
      stopCameraAndMic();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 320 }, height: { ideal: 240 } },
        audio: true,
      });
      mediaStreamRef.current = stream;
      setAvStatus("active");

      if (previewVideoRef.current) {
        previewVideoRef.current.srcObject = stream;
      }

      if (stream.getAudioTracks().length > 0 && typeof AudioContext !== "undefined") {
        try {
          const ctx = new AudioContext();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          micTimerRef.current = window.setInterval(() => {
            analyser.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i += 1) sum += dataArray[i];
            const avg = sum / Math.max(1, dataArray.length);
            setMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
          }, 200);
        } catch {
          // AudioContext optional for level visualization
        }
      }
      return true;
    } catch {
      setAvStatus("denied");
      return false;
    }
  }, [stopCameraAndMic]);

  useEffect(() => {
    if (avStatus === "active" && previewVideoRef.current && mediaStreamRef.current) {
      previewVideoRef.current.srcObject = mediaStreamRef.current;
    }
  }, [avStatus, session, needsFullscreenReentry]);

  useEffect(() => {
    return () => {
      stopCameraAndMic();
    };
  }, [stopCameraAndMic]);

  const effectivePreviewMinutes = Math.round(
    (typeof timeLimitSeconds === "number" && timeLimitSeconds >= 30
      ? timeLimitSeconds
      : Math.min(10800, Math.max(300, Math.max(1, questionCount) * 90))) / 60,
  );

  useEffect(() => {
    setSupportsFullscreen(detectFullscreenSupport(wrapperRef.current));
  }, []);

  // Load any active server-timed session on mount (so page refresh resumes without resetting timer)
  useEffect(() => {
    let cancelled = false;
    const loadActiveSession = async () => {
      if (!isSignedIn) {
        setCheckingSession(false);
        return;
      }
      setCheckingSession(true);
      try {
        const { data, error } = await invokeExamAction<{
          success?: boolean;
          serverNow?: string;
          session?: ProctoredSessionData | null;
          expiredSession?: { message?: string };
        }>({ action: "get_active_session", quizId });
        if (cancelled) return;
        if (!error && data?.success) {
          if (data.serverNow) {
            setClockOffsetMs(new Date(data.serverNow).getTime() - Date.now());
          }
          if (data.expiredSession?.message) {
            setExpiredNotice(data.expiredSession.message);
          }
          if (data.session) {
            const fsSupported = detectFullscreenSupport(wrapperRef.current);
            setSupportsFullscreen(fsSupported);
            skipNextAutosaveRef.current = true;
            onRestoreAnswers(data.session.answers ?? {});
            if (onRestoreMarked && Array.isArray(data.session.markedQuestions)) {
              onRestoreMarked(data.session.markedQuestions);
            }
            if (
              onRestoreSectionElapsed &&
              data.session.sectionElapsed &&
              typeof data.session.sectionElapsed === "object"
            ) {
              onRestoreSectionElapsed(data.session.sectionElapsed);
            }
            setSession(data.session);
            if (fsSupported && !getFullscreenElement()) {
              setNeedsFullscreenReentry(true);
            }
          }
        }
      } catch {
        // Fallback to rules step cleanly
      } finally {
        if (!cancelled) setCheckingSession(false);
      }
    };

    void loadActiveSession();
    return () => {
      cancelled = true;
    };
  }, [quizId, isSignedIn, invokeExamAction, onRestoreAnswers, onRestoreMarked, onRestoreSectionElapsed]);

  // Exit fullscreen and stop camera/mic automatically once quiz completes
  useEffect(() => {
    if (isCompleted) {
      stopCameraAndMic();
      void exitExamFullscreen();
    }
  }, [isCompleted, stopCameraAndMic]);

  // Server-authoritative countdown timer
  useEffect(() => {
    if (!session || isCompleted) return;
    timeExpiredTriggeredRef.current = false;

    const endsAtMs = new Date(session.endsAt).getTime();
    const tick = () => {
      const serverNowApprox = Date.now() + clockOffsetMs;
      const secs = Math.max(0, Math.ceil((endsAtMs - serverNowApprox) / 1000));
      setRemainingSeconds(secs);

      if (secs <= 0 && !timeExpiredTriggeredRef.current) {
        timeExpiredTriggeredRef.current = true;
        void onTimeExpired(session.id);
      }
    };

    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [session, clockOffsetMs, isCompleted, onTimeExpired]);

  // Autosave answers & marked questions to server whenever selection changes
  useEffect(() => {
    if (!session || isCompleted) return;
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      return;
    }

    const timer = window.setTimeout(async () => {
      setSavingStatus("saving");
      try {
        const { data, error } = await invokeExamAction<{
          success?: boolean;
          expired?: boolean;
          error?: string;
        }>({
          action: "save_answers",
          sessionId: session.id,
          answers,
          ...(latestMarkedRef.current !== undefined
            ? { markedQuestions: latestMarkedRef.current }
            : {}),
          ...(latestSectionElapsedRef.current !== undefined
            ? { sectionElapsed: latestSectionElapsedRef.current }
            : {}),
        });
        if (error || !data?.success) {
          if (data?.expired) {
            suppressProctorUntilRef.current = Date.now() + 2500;
            setExpiredNotice(data.error || "Exam time has ended. Late answers are rejected.");
            setSession(null);
            void exitExamFullscreen();
          }
          setSavingStatus("error");
          return;
        }
        setSavingStatus("saved");
      } catch {
        setSavingStatus("error");
      }
    }, 650);

    return () => window.clearTimeout(timer);
  }, [answers, markedQuestionIds, session, isCompleted, invokeExamAction]);

  // Periodically sync section elapsed timers (when provided) every 15s
  const trackSectionElapsed = sectionElapsed !== undefined;
  useEffect(() => {
    if (!session || isCompleted || !trackSectionElapsed) return;
    const interval = window.setInterval(async () => {
      try {
        await invokeExamAction({
          action: "save_answers",
          sessionId: session.id,
          answers: latestAnswersRef.current,
          ...(latestMarkedRef.current !== undefined
            ? { markedQuestions: latestMarkedRef.current }
            : {}),
          sectionElapsed: latestSectionElapsedRef.current ?? {},
        });
      } catch {
        // Silent periodic sync; next answer or interval will retry
      }
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [session, isCompleted, trackSectionElapsed, invokeExamAction]);

  const recordViolation = useCallback(
    async (eventType: ProctorEventType) => {
      const current = sessionRef.current;
      if (!current || isCompleted) return;
      if (Date.now() < suppressProctorUntilRef.current) return;

      if (FOCUS_COALESCE_SET.has(eventType)) {
        const now = Date.now();
        if (now - lastFocusViolationMsRef.current < 1500) {
          return;
        }
        lastFocusViolationMsRef.current = now;
      }

      if (eventInFlightRef.current) return;
      eventInFlightRef.current = true;

      try {
        const { data, error } = await invokeExamAction<{
          success?: boolean;
          deduped?: boolean;
          expired?: boolean;
          autoSubmitted?: boolean;
          warningNumber?: number;
          events?: ProctorEventRecord[];
          submission?: Record<string, unknown>;
          error?: string;
        }>({
          action: "record_proctor_event",
          sessionId: current.id,
          eventType,
          answers: latestAnswersRef.current,
          ...(latestSectionElapsedRef.current !== undefined
            ? { sectionElapsed: latestSectionElapsedRef.current }
            : {}),
        });

        if (data?.expired) {
          suppressProctorUntilRef.current = Date.now() + 2500;
          setExpiredNotice(data.error || "Exam time has ended. Late answers are rejected.");
          setSession(null);
          stopCameraAndMic();
          void exitExamFullscreen();
          return;
        }

        if (error || !data?.success) return;

        if (data.autoSubmitted && data.submission) {
          suppressProctorUntilRef.current = Date.now() + 2500;
          stopCameraAndMic();
          void exitExamFullscreen();
          setWarningBanner(null);
          onAutoViolationSubmit(data.submission);
          return;
        }

        if (!data.deduped && typeof data.warningNumber === "number") {
          setWarningBanner({
            warningNumber: data.warningNumber,
            eventType,
          });
        }

        setSession((prev) =>
          prev
            ? {
                ...prev,
                violationCount:
                  typeof data.warningNumber === "number"
                    ? data.warningNumber
                    : prev.violationCount,
                events: Array.isArray(data.events) ? data.events : prev.events,
              }
            : prev,
        );
      } finally {
        eventInFlightRef.current = false;
      }
    },
    [invokeExamAction, isCompleted, onAutoViolationSubmit, stopCameraAndMic],
  );

  // Attach browser proctoring listeners while exam session is active
  useEffect(() => {
    if (!session || isCompleted) return;

    const onFullscreenChange = () => {
      if (supportsFullscreen && !getFullscreenElement() && !needsFullscreenReentry) {
        void recordViolation("fullscreen_exit");
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        void recordViolation("tab_switch");
      }
    };

    const onWindowBlur = () => {
      void recordViolation("window_blur");
    };

    const onCopyOrCut = (e: ClipboardEvent) => {
      e.preventDefault();
      void recordViolation("copy");
    };

    const onPaste = (e: ClipboardEvent) => {
      e.preventDefault();
      void recordViolation("paste");
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      void recordViolation("right_click");
    };

    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("webkitfullscreenchange", onFullscreenChange);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onWindowBlur);
    document.addEventListener("copy", onCopyOrCut);
    document.addEventListener("cut", onCopyOrCut);
    document.addEventListener("paste", onPaste);
    document.addEventListener("contextmenu", onContextMenu);

    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", onFullscreenChange);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
      document.removeEventListener("copy", onCopyOrCut);
      document.removeEventListener("cut", onCopyOrCut);
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("contextmenu", onContextMenu);
    };
  }, [session, isCompleted, supportsFullscreen, needsFullscreenReentry, recordViolation]);

  const handleStartExam = async () => {
    setStartError(null);
    setExpiredNotice(null);

    if (!isSignedIn) {
      setStartError("Please sign in to begin a proctored attempt.");
      return;
    }

    if (!agreedToRules) {
      setStartError("Please agree to the exam rules before starting.");
      return;
    }

    const fsTarget = typeof document !== "undefined" ? document.documentElement : wrapperRef.current;
    const fsSupported = detectFullscreenSupport(fsTarget);
    setSupportsFullscreen(fsSupported);

    if (fsSupported) {
      suppressProctorUntilRef.current = Date.now() + 1500;
      const granted = await enterElementFullscreen(fsTarget);
      if (!granted) {
        setStartError(
          "Full-screen access was declined or blocked by your browser. Please allow full screen to start.",
        );
        return;
      }
    }

    // Request camera video + microphone audio capture right after fullscreen gesture
    suppressProctorUntilRef.current = Date.now() + 2500;
    await startCameraAndMic();

    setStarting(true);
    try {
      const { data, error } = await invokeExamAction<{
        success?: boolean;
        serverNow?: string;
        session?: ProctoredSessionData;
        error?: string;
      }>({
        action: "start_session",
        quizId,
        agreedToRules: true,
        fullscreenSupported: fsSupported,
      });

      if (error || !data?.success || !data.session) {
        suppressProctorUntilRef.current = Date.now() + 1500;
        if (fsSupported) await exitExamFullscreen();
        throw new Error(error?.message || data?.error || "Could not start exam session.");
      }

      if (data.serverNow) {
        setClockOffsetMs(new Date(data.serverNow).getTime() - Date.now());
      }
      suppressProctorUntilRef.current = Date.now() + 1500;
      skipNextAutosaveRef.current = true;
      onRestoreAnswers(data.session.answers ?? {});
      if (onRestoreMarked && Array.isArray(data.session.markedQuestions)) {
        onRestoreMarked(data.session.markedQuestions);
      }
      if (
        onRestoreSectionElapsed &&
        data.session.sectionElapsed &&
        typeof data.session.sectionElapsed === "object"
      ) {
        onRestoreSectionElapsed(data.session.sectionElapsed);
      }
      setSession(data.session);
      setNeedsFullscreenReentry(false);
    } catch (err) {
      setStartError(err instanceof Error ? err.message : "Failed to start proctored session.");
    } finally {
      setStarting(false);
    }
  };

  const handleReturnFullscreen = async () => {
    const fsTarget = typeof document !== "undefined" ? document.documentElement : wrapperRef.current;
    suppressProctorUntilRef.current = Date.now() + 1500;
    const granted = await enterElementFullscreen(fsTarget);
    if (granted) {
      setNeedsFullscreenReentry(false);
      if (warningBanner?.eventType === "fullscreen_exit") {
        setWarningBanner(null);
      }
    }
  };

  // If completed, render children directly (QuizRunner shows result + ProctorEventsLog)
  if (isCompleted) {
    return (
      <div ref={wrapperRef}>
        {children({
          sessionId: session?.id ?? "",
          remainingSeconds,
          savingStatus,
          violationCount: session?.violationCount ?? 0,
          events: session?.events ?? [],
          startedAt: session?.startedAt ?? "",
          endsAt: session?.endsAt ?? "",
        })}
      </div>
    );
  }

  return (
    <div
      ref={wrapperRef}
      className={
        session && supportsFullscreen && getFullscreenElement()
          ? "fixed inset-0 z-40 overflow-y-auto bg-background text-foreground p-4 sm:p-6"
          : "bg-background text-foreground"
      }
    >
      {checkingSession ? (
        <div className="rounded-lg border border-border bg-card p-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Checking exam session…
        </div>
      ) : !isSignedIn ? (
        <div className="rounded-lg border border-border bg-card p-6 sm:p-8 text-center space-y-4">
          <Lock className="h-7 w-7 text-primary mx-auto" />
          <div className="space-y-1">
            <h3 className="text-lg font-semibold">Sign in required for proctored quiz</h3>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              All quiz attempts use server-timed sessions, autosaved answers, and proctoring checks.
              Please sign in to begin.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onExit}>
              Back to Quizzes
            </Button>
            <Link to="/sign-in">
              <Button size="sm">Sign In</Button>
            </Link>
          </div>
        </div>
      ) : !session ? (
        /* Pre-Start Rules & Agreement Gate */
        <div className="rounded-lg border border-border bg-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
            <Button type="button" variant="ghost" size="sm" onClick={onExit} className="-ml-2 gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              Back to Quizzes
            </Button>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Proctored Exam Mode
            </span>
          </div>

          <div className="space-y-1">
            <h2 className="text-xl font-bold tracking-tight">{title}</h2>
            <p className="text-xs text-muted-foreground tabular-nums">
              {questionCount} questions · Server time window: {effectivePreviewMinutes} minutes
            </p>
          </div>

          {expiredNotice && (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
            >
              {expiredNotice}
            </div>
          )}

          {!supportsFullscreen && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-foreground">
              Full-screen mode is not supported on this device or browser. Tab switching, app
              switching, copy, paste, and right-click monitoring will be used instead.
            </div>
          )}

          <div className="rounded-md border border-border bg-muted/20 p-4 space-y-2.5 text-xs sm:text-sm">
            <p className="font-semibold text-foreground">Exam Rules before you start</p>
            <ul className="list-disc pl-5 space-y-1.5 text-muted-foreground">
              <li>
                {supportsFullscreen
                  ? "This quiz starts only after full screen is granted and monitors staying in full screen."
                  : "Stay on this tab and window until you submit your quiz."}
              </li>
              <li>
                Monitored actions: leaving full screen, switching tabs or apps, window focus loss,
                copy, paste, and right-click.
              </li>
              <li>
                You receive <span className="font-medium text-foreground">2 warnings</span>; on the{" "}
                <span className="font-medium text-foreground">3rd violation</span>, your quiz is
                submitted automatically.
              </li>
              <li>
                Start and end times are set by the server. Refreshing resumes your running timer and
                autosaved answers; late answers after the deadline are rejected.
              </li>
              <li>
                Live <span className="font-medium text-foreground">camera video and microphone audio</span>{" "}
                capture activates automatically alongside full-screen mode during your attempt.
              </li>
            </ul>
            <p className="text-xs text-muted-foreground pt-2 border-t border-border">
              <span className="font-medium text-foreground">Privacy note:</span> Camera and mic feeds
              stay strictly local in your live proctoring preview and stop immediately when you submit or exit.
            </p>
          </div>

          <div className="flex items-start gap-2.5">
            <Checkbox
              id="proctor-agree-checkbox"
              checked={agreedToRules}
              onCheckedChange={(checked) => setAgreedToRules(Boolean(checked))}
              disabled={starting}
            />
            <Label
              htmlFor="proctor-agree-checkbox"
              className="text-xs sm:text-sm leading-snug cursor-pointer"
            >
              I understand the proctoring rules, two-warning limit, and server-enforced timer.
            </Label>
          </div>

          {startError && (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {startError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border">
            <Button type="button" variant="outline" size="sm" onClick={onExit} disabled={starting}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!agreedToRules || starting}
              onClick={() => void handleStartExam()}
              className="gap-1.5"
            >
              {starting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
              {starting
                ? "Starting session…"
                : supportsFullscreen
                  ? "Agree, Enter Full Screen & Start"
                  : "Agree & Start Monitored Quiz"}
            </Button>
          </div>
        </div>
      ) : needsFullscreenReentry && supportsFullscreen ? (
        /* Refresh Resume Gate (Timer continues running on server) */
        <div className="rounded-lg border border-border bg-card p-6 sm:p-8 text-center space-y-4">
          <Maximize2 className="h-7 w-7 text-primary mx-auto" />
          <div className="space-y-1">
            <h3 className="text-lg font-semibold">Re-enter Full Screen to Continue</h3>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Your exam session and autosaved answers were restored. Your server timer is still
              running (<span className="font-semibold tabular-nums">{formatDuration(remainingSeconds)}</span>{" "}
              left).
            </p>
          </div>
          <Button type="button" size="sm" onClick={() => void handleReturnFullscreen()} className="gap-1.5">
            <Maximize2 className="h-4 w-4" />
            Re-enter Full Screen
          </Button>
        </div>
      ) : (
        /* Active Monitored Exam Surface */
        <div className="space-y-4 select-none">
          {/* Proctoring Telemetry Bar (360px-friendly) */}
          <div className="rounded-lg border border-border bg-card px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
                {supportsFullscreen ? "Fullscreen Proctor" : "Tab Monitor Active"}
              </span>

              <span
                className={`inline-flex items-center gap-1 font-semibold tabular-nums ${
                  remainingSeconds <= 60 ? "text-destructive" : "text-foreground"
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {formatDuration(remainingSeconds)} left
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 tabular-nums">
              {avStatus === "active" ? (
                <div className="flex items-center gap-2 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-1">
                  <video
                    ref={previewVideoRef}
                    muted
                    autoPlay
                    playsInline
                    className="h-7 w-10 rounded object-cover bg-black"
                  />
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    <Camera className="h-3 w-3" /> Cam On
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    <Mic className="h-3 w-3" />
                    <span className="inline-block w-8 h-1.5 rounded-full bg-emerald-950/30 overflow-hidden">
                      <span
                        className="block h-full bg-emerald-500 transition-all duration-150"
                        style={{ width: `${Math.max(12, micLevel)}%` }}
                      />
                    </span>
                  </span>
                </div>
              ) : avStatus === "denied" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void startCameraAndMic()}
                  className="h-7 px-2 text-[11px] gap-1 text-amber-600 dark:text-amber-400 border-amber-500/40"
                >
                  <Camera className="h-3 w-3" /> Enable Cam &amp; Mic
                </Button>
              ) : null}

              <span
                className={
                  session.violationCount > 0
                    ? "font-medium text-amber-600 dark:text-amber-400"
                    : "text-muted-foreground"
                }
              >
                Warnings: {session.violationCount}/2
              </span>

              <span className="text-muted-foreground">
                {savingStatus === "saving"
                  ? "Autosaving…"
                  : savingStatus === "error"
                    ? "Autosave failed"
                    : savingStatus === "saved"
                      ? "Autosaved"
                      : "Autosave on"}
              </span>

              {supportsFullscreen && !getFullscreenElement() && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleReturnFullscreen()}
                  className="h-7 px-2 text-xs gap-1"
                >
                  <Maximize2 className="h-3 w-3" />
                  Full Screen
                </Button>
              )}
            </div>
          </div>

          {warningBanner && (
            <div
              role="alert"
              className="rounded-lg border border-amber-500/50 bg-amber-500/15 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-foreground">
                    Proctoring Warning {warningBanner.warningNumber} of 2:{" "}
                    {PROCTOR_EVENT_LABELS[warningBanner.eventType] ?? warningBanner.eventType}
                  </p>
                  <p className="text-muted-foreground">
                    One more violation (3rd time) will automatically submit your quiz.
                  </p>
                </div>
              </div>

              {supportsFullscreen && !getFullscreenElement() && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleReturnFullscreen()}
                  className="gap-1"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  Return to Full Screen
                </Button>
              )}
            </div>
          )}

          {!supportsFullscreen && (
            <p className="text-[11px] text-muted-foreground flex items-center gap-1.5 px-1">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
              Full-screen unavailable on this device; tab, focus, copy, paste, and right-click
              monitoring are active.
            </p>
          )}

          {children({
            sessionId: session.id,
            remainingSeconds,
            savingStatus,
            violationCount: session.violationCount,
            events: session.events,
            startedAt: session.startedAt,
            endsAt: session.endsAt,
          })}
        </div>
      )}
    </div>
  );
}
