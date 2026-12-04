import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Send,
  X,
  User,
  RotateCcw,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Paperclip,
  Minus,
  Plus,
  History,
  Trash2,
  FileText,
  Maximize2,
  Minimize2,
  GripHorizontal,
  Loader2,
  MessageSquarePlus,
} from "lucide-react";
import { MentorEmblem } from "@/components/BrandIcons";
import { useToast } from "@/components/ui/use-toast";
import { useUser, useAuth } from "@clerk/react";
import { Link } from "react-router-dom";
import { Separator } from "@/components/ui/separator";
import { sanitizeAiHtml } from "@/lib/sanitizeHtml";
import { usePortalAccess } from "@/hooks/usePortalAccess";
import { portalPersona } from "@/lib/portals";
import { useVoiceChat } from "@/hooks/useVoiceChat";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useAiQuota } from "@/hooks/useAiQuota";
import { extractDocumentForChat, type ExtractedChatDocument } from "@/lib/documentExtract";
import type { AiQuotaStatus } from "../../supabase/functions/_shared/aiLimits.ts";

const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
  "https://zqfbkmabjhckeyjrnprh.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const EDGE_CHAT_ENDPOINT = `${SUPABASE_URL}/functions/v1/ai-chatbot-with-search`;

interface Message {
  id: string;
  text: string;
  sender: "user" | "ai" | "system";
  timestamp: string;
  imageUrl?: string;
  attachmentNames?: string[];
}

interface ChatThread {
  id: string;
  title: string;
  updatedAt: string;
  messages: Message[];
}

const builtInQuestions = [
  "How can I improve my study habits?",
  "What are the best online learning resources?",
  "How do I manage my time effectively as a student?",
  "Can you help me with career guidance?",
  "How can I build better study groups?",
  "What are effective note-taking techniques?",
];

function makeWelcomeMessages(name?: string | null, signedIn?: boolean): Message[] {
  if (!signedIn) {
    return [
      {
        id: "welcome-guest",
        text: "Hello! I'm your IdeaHub+ Study Mentor. Sign in to chat, upload study PDFs/documents, or dictate questions by voice.",
        sender: "ai",
        timestamp: new Date().toISOString(),
      },
    ];
  }
  return [
    {
      id: "welcome-user",
      text: `Hi ${name || "there"}! Welcome to IdeaHub+ Study Mentor. Ask any question, upload notes (PDF, DOCX, TXT, or photos), or use voice dictation.`,
      sender: "ai",
      timestamp: new Date().toISOString(),
    },
    {
      id: "welcome-prompts",
      text: "Pick a starter prompt below or start typing to save this chat to your history:",
      sender: "system",
      timestamp: new Date().toISOString(),
    },
  ];
}

function createThread(name?: string | null, signedIn?: boolean): ChatThread {
  return {
    id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: "New Chat",
    updatedAt: new Date().toISOString(),
    messages: makeWelcomeMessages(name, signedIn),
  };
}

function deriveThreadTitle(messages: Message[]): string {
  const firstUser = messages.find((m) => m.sender === "user" && m.text.trim());
  if (!firstUser) return "New Chat";
  const cleaned = firstUser.text.trim().replace(/\s+/g, " ");
  return cleaned.length > 42 ? `${cleaned.slice(0, 42)}…` : cleaned;
}

const AIChatbot = () => {
  const { user, isSignedIn, isLoaded } = useUser();
  const { getToken } = useAuth();
  const { toast } = useToast();
  const { portalKey, config: portalConfig } = usePortalAccess();
  const isOnline = useOnlineStatus();
  const chatQuota = useAiQuota("chat");
  const { refresh: refreshChatQuota } = chatQuota;

  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>("");

  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [lastFailed, setLastFailed] = useState<string | null>(null);
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [attachedDocs, setAttachedDocs] = useState<ExtractedChatDocument[]>([]);
  const [parsingFile, setParsingFile] = useState(false);

  // Dragging offset relative to default bottom-right position
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const windowRef = useRef<HTMLDivElement>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const storageKey = useMemo(
    () => `ideahub_ai_conversations_${isSignedIn && user?.id ? user.id : "guest"}`,
    [isSignedIn, user?.id],
  );

  const voice = useVoiceChat(
    (transcript) => setInput(transcript),
    {
      getToken,
      onError: (msg) =>
        toast({
          title: "Voice Input",
          description: msg,
          variant: "destructive",
        }),
    },
  );

  // Load saved threads for this user on mount / auth change
  useEffect(() => {
    if (!isLoaded) return;
    const displayName = user?.firstName || user?.fullName;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as ChatThread[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setThreads(parsed);
          setActiveThreadId(parsed[0].id);
          return;
        }
      }
    } catch {
      // Ignore corrupt storage
    }
    const fresh = createThread(displayName, isSignedIn);
    setThreads([fresh]);
    setActiveThreadId(fresh.id);
  }, [isLoaded, isSignedIn, storageKey, user?.firstName, user?.fullName]);

  // Persist conversation history whenever threads update
  useEffect(() => {
    if (!isLoaded || threads.length === 0) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(threads.slice(0, 30)));
    } catch {
      // Ignore storage quota issues
    }
  }, [isLoaded, storageKey, threads]);

  useEffect(() => {
    if (isOpen && !isMinimized && isSignedIn) {
      void refreshChatQuota();
    }
  }, [isOpen, isMinimized, isSignedIn, refreshChatQuota]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? threads[0],
    [threads, activeThreadId],
  );
  const messages = activeThread?.messages ?? [];

  useEffect(() => {
    if (isOpen && !isMinimized) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, isOpen, isMinimized]);

  // Global pointer listeners for dragging the chatbot window smoothly
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!dragStateRef.current.active) return;
      const dx = e.clientX - dragStateRef.current.startX;
      const dy = e.clientY - dragStateRef.current.startY;
      const winW = window.innerWidth;
      const winH = window.innerHeight;
      const boxW = windowRef.current?.offsetWidth ?? 400;
      const boxH = windowRef.current?.offsetHeight ?? 560;
      const minX = -(winW - boxW - 24);
      const maxX = 16;
      const minY = -(winH - boxH - 24);
      const maxY = 16;
      setDragOffset({
        x: Math.max(Math.min(0, minX), Math.min(maxX, dragStateRef.current.origX + dx)),
        y: Math.max(Math.min(0, minY), Math.min(maxY, dragStateRef.current.origY + dy)),
      });
    };
    const handlePointerUp = () => {
      dragStateRef.current.active = false;
    };
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("button")) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: dragOffset.x,
      origY: dragOffset.y,
    };
  };

  const appendMessagesToThread = useCallback((threadId: string, newMsgs: Message[]) => {
    setThreads((prev) =>
      prev.map((thread) => {
        if (thread.id !== threadId) return thread;
        const nextMsgs = [...thread.messages, ...newMsgs];
        return {
          ...thread,
          title:
            thread.title === "New Chat" ? deriveThreadTitle(nextMsgs) : thread.title,
          updatedAt: new Date().toISOString(),
          messages: nextMsgs,
        };
      }),
    );
  }, []);

  const handleNewChat = () => {
    const fresh = createThread(user?.firstName || user?.fullName, isSignedIn);
    setThreads((prev) => [fresh, ...prev]);
    setActiveThreadId(fresh.id);
    setShowHistory(false);
    setLastFailed(null);
    setInput("");
    setAttachedImage(null);
    setAttachedDocs([]);
  };

  const handleDeleteThread = (id: string) => {
    setThreads((prev) => {
      const remaining = prev.filter((t) => t.id !== id);
      if (remaining.length === 0) {
        const fresh = createThread(user?.firstName || user?.fullName, isSignedIn);
        setActiveThreadId(fresh.id);
        return [fresh];
      }
      if (id === activeThreadId) {
        setActiveThreadId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleClearAllThreads = () => {
    const fresh = createThread(user?.firstName || user?.fullName, isSignedIn);
    setThreads([fresh]);
    setActiveThreadId(fresh.id);
    setShowHistory(false);
  };

  const handleFilePick = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setParsingFile(true);
    try {
      const token = await getToken();
      for (const file of Array.from(files).slice(0, 4)) {
        if (file.type.startsWith("image/")) {
          if (file.size > 5 * 1024 * 1024) {
            toast({
              title: "Image too large",
              description: "Please attach images under 5 MB.",
              variant: "destructive",
            });
            continue;
          }
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error("Could not read image."));
            reader.readAsDataURL(file);
          });
          setAttachedImage(dataUrl);
        } else {
          const doc = await extractDocumentForChat(file, token);
          setAttachedDocs((prev) => [...prev.slice(0, 3), doc]);
        }
      }
    } catch (err) {
      toast({
        title: "Unsupported file",
        description: err instanceof Error ? err.message : "Could not attach file.",
        variant: "destructive",
      });
    } finally {
      setParsingFile(false);
    }
  };

  type ChatResult =
    | { ok: true; message: string }
    | { ok: false; error: string; retryable: boolean };

  const callChatbot = async (
    textToSend: string,
    history: { role: "user" | "assistant"; content: string }[],
    imageDataUrl?: string | null,
    docs: ExtractedChatDocument[] = [],
  ): Promise<ChatResult> => {
    const token = await getToken();
    if (!isSignedIn || !token) {
      return {
        ok: false,
        error: "Authentication required. Please sign in to use the AI assistant.",
        retryable: false,
      };
    }

    const context = user
      ? `Signed-in user: ${user.firstName || user.fullName || "User"}`.slice(0, 200)
      : "";
    const persona = portalPersona(portalKey).slice(0, 500);

    // 1. Primary path: local Express + @google/genai backend (handles images + PDF/DOCX/TXT docs)
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 110000);

    try {
      const localRes = await fetch("/api/ai/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: textToSend.slice(0, 4000),
          history: history.slice(-12),
          context,
          persona,
          imageDataUrl: imageDataUrl ?? null,
          documents: docs.map((d) => ({
            name: d.name,
            mimeType: d.mimeType,
            textContent: d.textContent,
            base64Data: d.base64Data,
          })),
        }),
        signal: controller.signal,
      });

      const localPayload = (await localRes.json().catch(() => ({}))) as {
        success?: boolean;
        code?: string;
        message?: string;
        error?: string;
      };

      if (localRes.ok && localPayload.success && localPayload.message) {
        return { ok: true, message: localPayload.message };
      }

      const localErrLower = (localPayload.error || "").toLowerCase();
      const shouldFallbackToEdge =
        localPayload.code === "NOT_CONFIGURED" ||
        localRes.status === 404 ||
        localRes.status === 503 ||
        localErrLower.includes("api_key_invalid") ||
        localErrLower.includes("api key not valid");

      // If local Gemini key is not configured or invalid, seamlessly fall back to Supabase Edge Function
      if (!shouldFallbackToEdge) {
        return {
          ok: false,
          error:
            localPayload.error ||
            (localRes.status === 413
              ? "Attached file is too large for one message. Please upload a PDF under 10 MB."
              : "AI assistant could not process your request."),
          retryable: localRes.status >= 500,
        };
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        clearTimeout(timeout);
        return {
          ok: false,
          error: "The AI took too long to process that document. Please try a shorter excerpt or ask again.",
          retryable: true,
        };
      }
      // Continue to Edge Function fallback on local network failure
    } finally {
      clearTimeout(timeout);
    }

    // 2. Fallback: Supabase Edge Function (strictly keep message <= 1950 chars & context <= 480 chars)
    const hasBinaryOnlyPdf =
      docs.length > 0 && docs.every((d) => !d.textContent && d.mimeType === "application/pdf");
    if (hasBinaryOnlyPdf) {
      return {
        ok: false,
        error:
          "That PDF has no selectable text (scanned PDF) and local Gemini is not configured. Check GEMINI_API_KEY in Settings > Secrets, or attach a text-based PDF/DOCX.",
        retryable: false,
      };
    }

    const edgeDocsText = docs
      .filter((d) => d.textContent)
      .map((d) => `\n\n[Document: ${d.name}]\n${d.textContent?.slice(0, 1400)}`)
      .join("");
    const combinedPrompt = `${textToSend}${edgeDocsText}`.slice(0, 1950);
    const edgeContext = [
      context,
      docs.length > 0 ? `Attached: ${docs.map((d) => d.name).join(", ")}` : "",
    ]
      .filter(Boolean)
      .join(" | ")
      .slice(0, 480);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    };
    if (SUPABASE_PUBLISHABLE_KEY) {
      headers.apikey = SUPABASE_PUBLISHABLE_KEY;
    }

    try {
      const response = await fetch(EDGE_CHAT_ENDPOINT, {
        method: "POST",
        headers,
        body: JSON.stringify({
          message: combinedPrompt,
          history: history.slice(-10).map((m) => ({
            role: m.role,
            content: m.content.slice(0, 2000),
          })),
          context: edgeContext,
          imageDataUrl: imageDataUrl ?? null,
          persona,
        }),
      });

      const raw = await response.text();
      let payload: {
        success?: boolean;
        message?: string;
        error?: string;
        quota?: Partial<AiQuotaStatus>;
      } = {};
      try {
        payload = raw ? JSON.parse(raw) : {};
      } catch {
        return { ok: false, error: "AI server returned an invalid response.", retryable: true };
      }

      if (payload.quota) {
        chatQuota.applyServerQuota(payload.quota);
      } else if (response.status === 429) {
        chatQuota.markLimitReached();
      }

      if (!response.ok || payload.success === false || !payload.message) {
        return {
          ok: false,
          error:
            payload.error ||
            "The AI assistant is temporarily unavailable. Please try again in a moment.",
          retryable: response.status === 0 || response.status >= 500,
        };
      }

      return { ok: true, message: payload.message };
    } catch {
      return {
        ok: false,
        error: "Could not reach AI service. Check your connection and try again.",
        retryable: true,
      };
    }
  };

  const sendMessage = async (messageText?: string) => {
    const textToSend = (messageText ?? input).trim();
    const image = attachedImage;
    const docs = attachedDocs;
    if ((!textToSend && !image && docs.length === 0) || isLoading || !activeThread) return;

    if (!isOnline) {
      toast({
        title: "You are offline",
        description: "Reconnect to the internet to chat with the AI assistant.",
        variant: "destructive",
      });
      return;
    }
    if (isSignedIn && chatQuota.isLimitReached) {
      toast({
        title: "Daily limit reached",
        description: chatQuota.limitMessage,
        variant: "destructive",
      });
      return;
    }
    if (voice.listening) voice.stopListening();

    const targetThreadId = activeThread.id;
    const attachmentNames = docs.map((d) => d.name);

    const userMessage: Message = {
      id: `${Date.now()}`,
      text:
        textToSend ||
        (attachmentNames.length > 0
          ? `Please summarize or answer questions about ${attachmentNames.join(", ")}.`
          : "Please look at this image."),
      sender: "user",
      timestamp: new Date().toISOString(),
      imageUrl: image ?? undefined,
      attachmentNames: attachmentNames.length > 0 ? attachmentNames : undefined,
    };

    appendMessagesToThread(targetThreadId, [userMessage]);
    setInput("");
    setAttachedImage(null);
    setAttachedDocs([]);
    setIsLoading(true);
    setLastFailed(null);

    const history = messages
      .filter((m) => m.sender === "user" || m.sender === "ai")
      .slice(-10)
      .map((m) => ({
        role: (m.sender === "user" ? "user" : "assistant") as "user" | "assistant",
        content: m.text.slice(0, 2000),
      }));

    let result: Awaited<ReturnType<typeof callChatbot>> = await callChatbot(userMessage.text, history, image, docs);
    if (result.ok === false && result.retryable) {
      await new Promise((r) => setTimeout(r, 700));
      result = await callChatbot(userMessage.text, history, image, docs);
    }

    if (result.ok) {
      const aiMessage: Message = {
        id: `${Date.now() + 1}`,
        text: result.message,
        sender: "ai",
        timestamp: new Date().toISOString(),
      };
      appendMessagesToThread(targetThreadId, [aiMessage]);
      if (voice.voiceReplies) voice.speak(result.message);
    } else {
      const errText = (result as { ok: false; error: string }).error;
      appendMessagesToThread(targetThreadId, [
        {
          id: `${Date.now() + 1}`,
          text: errText,
          sender: "system",
          timestamp: new Date().toISOString(),
        },
      ]);
      setLastFailed(userMessage.text);
      toast({
        title: "AI Assistant",
        description: errText,
        variant: "destructive",
      });
    }

    setIsLoading(false);
  };

  const handleRetry = () => {
    if (!lastFailed || isLoading || !activeThread) return;
    const text = lastFailed;
    setLastFailed(null);
    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== activeThread.id) return t;
        const idx = [...t.messages].reverse().findIndex((m) => m.sender === "system");
        if (idx === -1) return t;
        const realIdx = t.messages.length - 1 - idx;
        return { ...t, messages: t.messages.filter((_, i) => i !== realIdx) };
      }),
    );
    void sendMessage(text);
  };

  return (
    <>
      {/* Launcher Button when completely closed */}
      {!isOpen && (
        <Button
          onClick={() => {
            setIsOpen(true);
            setIsMinimized(false);
          }}
          aria-label="Open IdeaHub+ Study Mentor"
          title="IdeaHub+ Study Mentor"
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 h-14 w-14 rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground shadow-xl ring-1 ring-white/15"
          size="icon"
        >
          <MentorEmblem className="h-7 w-7" />
        </Button>
      )}

      {/* Minimized Floating Bar */}
      {isOpen && isMinimized && (
        <div
          style={{ transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)` }}
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 shadow-2xl max-w-[92vw]"
        >
          <div
            onPointerDown={startDrag}
            className="flex items-center gap-2 cursor-grab active:cursor-grabbing select-none min-w-0"
            title="Drag to move"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground shrink-0">
              <MentorEmblem className="h-4 w-4" />
            </span>
            <div className="min-w-0 pr-2">
              <p className="text-xs font-semibold truncate max-w-[160px]">
                {activeThread?.title || "Study Mentor"}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {isLoading ? "Thinking…" : "Minimized · Click to restore"}
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            aria-label="Restore chat window"
            onClick={() => setIsMinimized(false)}
          >
            <Maximize2 className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            aria-label="Close assistant"
            onClick={() => {
              setIsOpen(false);
              setIsMinimized(false);
            }}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* Open Chat Window (Draggable + Resizable Width + Saved History Drawer) */}
      {isOpen && !isMinimized && (
        <Card
          ref={windowRef}
          style={{ transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)` }}
          className={`fixed bottom-3 left-3 right-3 sm:left-auto sm:bottom-6 sm:right-6 z-50 flex flex-col shadow-2xl border-2 transition-[width] duration-150 ${
            isExpanded
              ? "w-auto sm:w-[min(680px,calc(100vw-2rem))] h-[min(680px,calc(100dvh-3rem))]"
              : "w-auto sm:w-[420px] max-w-[calc(100vw-1.5rem)] h-[min(600px,calc(100dvh-4.5rem))]"
          }`}
        >
          {/* Draggable Header */}
          <CardHeader
            onPointerDown={startDrag}
            onDoubleClick={() => setDragOffset({ x: 0, y: 0 })}
            className="flex flex-row items-center justify-between gap-1.5 pb-2.5 pt-3 px-3 sm:px-4 bg-gradient-to-r from-primary/5 to-primary/10 shrink-0 cursor-grab active:cursor-grabbing select-none"
            title="Drag header to move · Double-click to reset position"
          >
            <CardTitle className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground shrink-0">
                <MentorEmblem className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm sm:text-base font-semibold truncate">
                    Study Mentor
                  </span>
                  <GripHorizontal className="h-3.5 w-3.5 text-muted-foreground/70 hidden sm:inline shrink-0" />
                </div>
                <p className="text-[11px] font-normal text-muted-foreground truncate">
                  {portalConfig.name}
                  {isSignedIn ? ` · ${threads.length} saved chats` : ""}
                </p>
              </div>
            </CardTitle>

            <div className="flex items-center gap-0.5 shrink-0">
              <Button
                variant={showHistory ? "secondary" : "ghost"}
                size="icon"
                className="h-8 w-8"
                onClick={() => setShowHistory((v) => !v)}
                aria-label="Conversation history"
                title="Saved chats & history"
              >
                <History className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={handleNewChat}
                aria-label="New chat"
                title="New chat"
              >
                <MessageSquarePlus className="h-4 w-4" />
              </Button>
              {voice.ttsSupported && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  aria-label={voice.voiceReplies ? "Turn off spoken replies" : "Turn on spoken replies"}
                  title={voice.voiceReplies ? "Spoken replies on" : "Spoken replies off"}
                  onClick={() => {
                    if (voice.voiceReplies) voice.stopSpeaking();
                    voice.setVoiceReplies(!voice.voiceReplies);
                  }}
                >
                  {voice.voiceReplies ? (
                    <Volume2 className="h-4 w-4 text-primary" />
                  ) : (
                    <VolumeX className="h-4 w-4" />
                  )}
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 hidden sm:inline-flex"
                onClick={() => setIsExpanded((v) => !v)}
                aria-label={isExpanded ? "Compact size" : "Expand size"}
                title={isExpanded ? "Compact window" : "Expand window"}
              >
                {isExpanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => setIsMinimized(true)}
                aria-label="Minimize chat"
                title="Minimize"
              >
                <Minus className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => setIsOpen(false)}
                aria-label="Close assistant"
                title="Close"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-0 flex flex-1 min-h-0 relative overflow-hidden">
            {/* Saved Chat History Sidebar Drawer */}
            {showHistory && (
              <aside className="w-56 sm:w-64 border-r border-border bg-muted/30 flex flex-col shrink-0 min-h-0">
                <div className="p-2.5 border-b border-border flex items-center justify-between gap-2">
                  <Button
                    size="sm"
                    variant="default"
                    className="flex-1 h-8 text-xs gap-1.5"
                    onClick={handleNewChat}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Chat
                  </Button>
                  {threads.length > 1 && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      onClick={handleClearAllThreads}
                      aria-label="Clear all chats"
                      title="Clear all history"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
                <ScrollArea className="flex-1 p-2">
                  <div className="space-y-1">
                    {threads.map((thread) => {
                      const active = thread.id === activeThread?.id;
                      return (
                        <div
                          key={thread.id}
                          className={`group flex items-center gap-1 rounded-md px-2 py-1.5 text-xs transition-colors ${
                            active
                              ? "bg-primary/15 text-foreground font-medium"
                              : "hover:bg-muted text-muted-foreground"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setActiveThreadId(thread.id);
                              setShowHistory(false);
                              setLastFailed(null);
                            }}
                            className="flex-1 text-left truncate min-w-0"
                          >
                            <div className="truncate">{thread.title}</div>
                            <div className="text-[10px] opacity-70">
                              {new Date(thread.updatedAt).toLocaleDateString([], {
                                month: "short",
                                day: "numeric",
                              })}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteThread(thread.id)}
                            aria-label={`Delete ${thread.title}`}
                            className="opacity-60 hover:opacity-100 hover:text-destructive p-1 shrink-0"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </ScrollArea>
              </aside>
            )}

            {/* Active Conversation Area */}
            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              <ScrollArea className="flex-1 p-3 sm:p-4">
                <div className="space-y-4">
                  {messages.map((message) => (
                    <div
                      key={message.id}
                      className={`flex items-start gap-2 ${
                        message.sender === "user" ? "justify-end" : "justify-start"
                      }`}
                    >
                      {(message.sender === "ai" || message.sender === "system") && (
                        <div className="h-7 w-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center mt-0.5 flex-shrink-0">
                          <MentorEmblem className="h-4 w-4" />
                        </div>
                      )}
                      <div
                        className={`max-w-[85%] min-w-0 p-3 rounded-lg break-words [overflow-wrap:anywhere] ${
                          message.sender === "user"
                            ? "bg-primary text-primary-foreground ml-auto"
                            : message.sender === "system"
                              ? "bg-accent text-accent-foreground"
                              : "bg-muted"
                        }`}
                      >
                        {message.imageUrl && (
                          <img
                            src={message.imageUrl}
                            alt="Attached image"
                            className="mb-2 rounded-md max-h-40 w-auto object-cover"
                          />
                        )}
                        {message.attachmentNames && message.attachmentNames.length > 0 && (
                          <div className="mb-2 flex flex-wrap gap-1">
                            {message.attachmentNames.map((name, i) => (
                              <span
                                key={`${name}-${i}`}
                                className="inline-flex items-center gap-1 rounded bg-background/20 px-2 py-0.5 text-[11px]"
                              >
                                <FileText className="h-3 w-3 shrink-0" />
                                <span className="truncate max-w-[160px]">{name}</span>
                              </span>
                            ))}
                          </div>
                        )}
                        <div
                          className="text-sm whitespace-pre-wrap prose prose-sm max-w-none dark:prose-invert break-words [overflow-wrap:anywhere]"
                          dangerouslySetInnerHTML={{
                            __html: sanitizeAiHtml(message.text),
                          }}
                        />
                        <span className="text-[11px] opacity-70 mt-1 block">
                          {new Date(message.timestamp).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      {message.sender === "user" && (
                        <User className="h-6 w-6 text-muted-foreground mt-1 flex-shrink-0" />
                      )}
                    </div>
                  ))}

                  {/* Built-in Starter Prompts on fresh chat */}
                  {isSignedIn && messages.length <= 2 && (
                    <div className="space-y-2">
                      <div className="text-xs text-muted-foreground text-center">
                        Quick Questions
                      </div>
                      <div className="grid grid-cols-1 gap-1.5">
                        {builtInQuestions.map((question, index) => (
                          <Button
                            key={index}
                            variant="outline"
                            size="sm"
                            className="text-xs p-2 h-auto whitespace-normal text-left justify-start"
                            onClick={() => void sendMessage(question)}
                            disabled={isLoading || !isOnline || chatQuota.isLimitReached}
                          >
                            {question}
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}

                  {!isSignedIn && (
                    <div className="space-y-3 p-4 bg-muted/40 rounded-lg border border-border/60 text-center">
                      <p className="text-sm text-muted-foreground">
                        Sign in to chat with IdeaHub+ Study Mentor, save chat history, and analyze uploaded documents.
                      </p>
                      <Link to="/sign-in">
                        <Button className="w-full h-9 text-xs">Sign in to continue</Button>
                      </Link>
                    </div>
                  )}

                  {isLoading && (
                    <div className="flex items-start gap-2">
                      <div className="h-7 w-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center mt-0.5 flex-shrink-0">
                        <MentorEmblem className="h-4 w-4" />
                      </div>
                      <div className="bg-muted p-3 rounded-lg flex items-center gap-2">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                        <span className="text-xs text-muted-foreground">Thinking...</span>
                      </div>
                    </div>
                  )}

                  {!isLoading && lastFailed && (
                    <div className="flex justify-center">
                      <Button variant="outline" size="sm" onClick={handleRetry} className="gap-2">
                        <RotateCcw className="h-3.5 w-3.5" />
                        Retry last message
                      </Button>
                    </div>
                  )}
                </div>
                <div ref={messagesEndRef} />
              </ScrollArea>

              {isSignedIn && (
                <>
                  <Separator />
                  <div className="p-3 space-y-2 shrink-0">
                    {chatQuota.isLimitReached && (
                      <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-300">
                        {chatQuota.limitMessage}
                      </div>
                    )}

                    {(attachedImage || attachedDocs.length > 0) && (
                      <div className="flex flex-wrap items-center gap-2">
                        {attachedImage && (
                          <div className="relative inline-block">
                            <img
                              src={attachedImage}
                              alt="Selected attachment preview"
                              className="h-12 rounded-md border border-border"
                            />
                            <Button
                              variant="secondary"
                              size="icon"
                              className="absolute -top-1.5 -right-1.5 h-5 w-5"
                              onClick={() => setAttachedImage(null)}
                              aria-label="Remove attached image"
                            >
                              <X className="h-3 w-3" />
                            </Button>
                          </div>
                        )}
                        {attachedDocs.map((doc) => (
                          <div
                            key={doc.id}
                            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/60 px-2 py-1 text-xs"
                          >
                            <FileText className="h-3.5 w-3.5 text-primary shrink-0" />
                            <span className="truncate max-w-[140px]">{doc.name}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setAttachedDocs((prev) => prev.filter((d) => d.id !== doc.id))
                              }
                              aria-label={`Remove ${doc.name}`}
                              className="text-muted-foreground hover:text-destructive"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex gap-1.5">
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept="image/*,.pdf,.docx,.txt,.md,.csv,.json"
                        className="hidden"
                        onChange={(e) => {
                          void handleFilePick(e.target.files);
                          e.target.value = "";
                        }}
                      />
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isLoading || parsingFile || chatQuota.isLimitReached}
                        aria-label="Upload document or image"
                        title="Attach PDF, DOCX, TXT, CSV, or image"
                      >
                        {parsingFile ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Paperclip className="h-4 w-4" />
                        )}
                      </Button>

                      {voice.sttSupported && (
                        <Button
                          variant={voice.listening ? "default" : "outline"}
                          size="icon"
                          onClick={voice.toggleListening}
                          disabled={isLoading || voice.transcribing || chatQuota.isLimitReached}
                          aria-label={voice.listening ? "Stop recording" : "Speak question"}
                          title={
                            voice.listening
                              ? "Click to stop and transcribe"
                              : voice.transcribing
                                ? "Transcribing..."
                                : "Voice input"
                          }
                        >
                          {voice.transcribing ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : voice.listening ? (
                            <MicOff className="h-4 w-4" />
                          ) : (
                            <Mic className="h-4 w-4" />
                          )}
                        </Button>
                      )}

                      <Input
                        value={input}
                        onChange={(e) => setInput(e.target.value.slice(0, 4000))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            void sendMessage();
                          }
                        }}
                        maxLength={4000}
                        placeholder={
                          chatQuota.isLimitReached
                            ? "Daily limit reached"
                            : voice.listening
                              ? "Listening… click mic to finish"
                              : voice.transcribing
                                ? "Transcribing voice…"
                                : "Ask, attach docs, or speak…"
                        }
                        disabled={isLoading || chatQuota.isLimitReached}
                        className="flex-1 min-w-0"
                      />
                      <Button
                        onClick={() => void sendMessage()}
                        disabled={
                          (!input.trim() && !attachedImage && attachedDocs.length === 0) ||
                          isLoading ||
                          chatQuota.isLimitReached
                        }
                        size="icon"
                        aria-label="Send message"
                      >
                        <Send className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
};

export default AIChatbot;