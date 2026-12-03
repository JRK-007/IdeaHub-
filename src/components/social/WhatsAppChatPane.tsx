import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useUser } from "@clerk/react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ArrowLeft,
  Calendar,
  CalendarPlus,
  Check,
  CheckCheck,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Flag,
  Image as ImageIcon,
  ImagePlus,
  Info,
  Loader2,
  Lock,
  MessageSquare,
  MessageSquarePlus,
  Mic,
  MoreVertical,
  Paperclip,
  Phone,
  Reply,
  Search,
  Send,
  ShieldBan,
  ShieldCheck,
  SmilePlus,
  Square,
  Star,
  Trash2,
  UserCheck,
  UserPlus,
  Video,
  X,
} from "lucide-react";
import { formatDistanceToNow, isToday, isYesterday, format } from "date-fns";
import type {
  DirectConversationItem,
  DirectConversationRow,
  DirectMessageItem,
  MeetingInviteData,
  MeetingRsvpStatus,
} from "@/hooks/useDirectMessages";
import type { SocialMemberProfile } from "@/hooks/useSocialGraph";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { ReportDialog, type ReportTarget } from "@/components/safety/ReportDialog";
import { useUserBlocks } from "@/hooks/useUserBlocks";
import { useToast } from "@/components/ui/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { ScheduleMeetingDialog } from "./ScheduleMeetingDialog";
import {
  buildGoogleCalendarUrl,
  downloadMeetingIcs,
  extractInternalMeetPath,
  useSignedDmMediaUrl,
} from "./chatCalendarUtils";

interface WhatsAppChatPaneProps {
  conversations: DirectConversationItem[];
  messages: DirectMessageItem[];
  activeConversationId: string | null;
  onSelectConversation: (conversationId: string | null) => void;
  onOpenChatWithUser: (userId: string) => Promise<void>;
  onRespondToChatRequest: (
    conversationId: string,
    accept: boolean,
  ) => Promise<DirectConversationRow | null>;
  respondingRequestId: string | null;
  onSendMessage: (args: {
    conversationId: string;
    recipientId: string;
    body: string;
    sharedQuestionId?: string | null;
    replyToMessageId?: string | null;
  }) => Promise<boolean>;
  onSendImageMessage: (args: {
    conversationId: string;
    recipientId: string;
    file: File;
    caption?: string;
    replyToMessageId?: string | null;
  }) => Promise<boolean>;
  onSendVoiceMessage: (args: {
    conversationId: string;
    recipientId: string;
    blob: Blob;
    mimeType: string;
    durationSec: number;
    replyToMessageId?: string | null;
  }) => Promise<boolean>;
  onSendDocumentMessage?: (args: {
    conversationId: string;
    recipientId: string;
    file: File;
    caption?: string;
    replyToMessageId?: string | null;
  }) => Promise<boolean>;
  onSendMeetingInvite: (args: {
    conversationId: string;
    recipientId: string;
    meeting: Omit<MeetingInviteData, "rsvps">;
    replyToMessageId?: string | null;
  }) => Promise<boolean>;
  onRespondToMeetingInvite: (
    messageId: string,
    response: MeetingRsvpStatus,
  ) => Promise<boolean>;
  onToggleReaction?: (messageId: string, emoji: string) => Promise<boolean>;
  onToggleStar?: (messageId: string) => Promise<boolean>;
  onDeleteMessage?: (messageId: string) => Promise<boolean>;
  onSearchMembers?: (term: string) => Promise<void>;
  onlineUserIds?: Set<string>;
  typingFromUserIds?: Set<string>;
  onTypingChange?: (recipientId: string | null) => void;
  loadingConversations: boolean;
  loadingMessages: boolean;
  sending: boolean;
  memberDirectory: SocialMemberProfile[];
  followingIds: Set<string>;
  isFollowing: (userId: string) => boolean;
  onToggleFollow: (userId: string) => Promise<boolean>;
  togglingUserId: string | null;
  pendingShareQuestionId: string | null;
  onClearPendingShare: () => void;
  onOpenQuestion: (questionId: string) => void;
}

type RailTab = "all" | "unread" | "requests" | "people";
type InfoDrawerTab = "media" | "docs" | "calls" | "starred";

const QUICK_REACTIONS = ["❤️", "👍", "😂", "😮", "🙏", "🎉"] as const;

// Subtle geometric WhatsApp-style tiled SVG pattern encoded cleanly for light/dark contrast
const WHATSAPP_PATTERN_DATA_URI = `url("data:image/svg+xml,%3Csvg width='80' height='80' viewBox='0 0 80 80' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='%238696a0' stroke-width='1' stroke-opacity='0.14'%3E%3Ccircle cx='18' cy='18' r='6'/%3E%3Cpath d='M54 12l8 4-3 9-8-4z'/%3E%3Cpath d='M14 56c4-4 10-4 14 0'/%3E%3Crect x='50' y='48' width='12' height='10' rx='3'/%3E%3Cpath d='M36 34h8M40 30v8'/%3E%3C/g%3E%3C/svg%3E")`;

function formatShortTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  if (isToday(date)) return format(date, "p");
  if (isYesterday(date)) return "Yesterday";
  return format(date, "MMM d");
}

function formatDayGroup(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  if (isToday(date)) return "Today";
  if (isYesterday(date)) return "Yesterday";
  return format(date, "MMMM d, yyyy");
}

function formatDuration(sec: number | null | undefined) {
  const total = Math.max(0, Math.round(sec ?? 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatFileSize(bytes: number | null | undefined): string {
  const b = Math.max(0, bytes ?? 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

const ALLOWED_DOC_EXTENSIONS = [
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "txt",
  "csv",
  "rtf",
  "zip",
];

function DmImageBubble({
  mediaPath,
  caption,
  onZoom,
  compact = false,
}: {
  mediaPath: string | null;
  caption: string;
  onZoom: (url: string) => void;
  compact?: boolean;
}) {
  const { url, loading } = useSignedDmMediaUrl(mediaPath);

  if (compact) {
    return loading ? (
      <div className="aspect-square rounded-lg bg-muted/50 flex items-center justify-center">
        <Loader2 className="w-4 h-4 animate-spin opacity-70" />
      </div>
    ) : url ? (
      <button
        type="button"
        onClick={() => onZoom(url)}
        className="aspect-square rounded-lg overflow-hidden border border-border hover:opacity-90 transition-opacity"
      >
        <img src={url} alt={caption || "Media"} className="w-full h-full object-cover" loading="lazy" />
      </button>
    ) : null;
  }

  return (
    <div className="space-y-1.5">
      {loading ? (
        <div className="w-56 h-40 rounded-lg bg-black/5 dark:bg-white/5 flex items-center justify-center">
          <Loader2 className="w-4 h-4 animate-spin opacity-70" />
        </div>
      ) : url ? (
        <button
          type="button"
          onClick={() => onZoom(url)}
          className="block rounded-lg overflow-hidden border border-black/10 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          aria-label="Open image"
        >
          <img
            src={url}
            alt={caption || "Shared photo"}
            className="max-h-64 max-w-full object-cover rounded-lg"
            loading="lazy"
          />
        </button>
      ) : (
        <div className="text-xs opacity-80 italic">Photo unavailable</div>
      )}
      {caption && caption !== "Photo" && (
        <p className="whitespace-pre-wrap break-words text-sm">{caption}</p>
      )}
    </div>
  );
}

function DmVoiceBubble({
  mediaPath,
  durationSec,
}: {
  mediaPath: string | null;
  durationSec: number | null;
}) {
  const { url, loading } = useSignedDmMediaUrl(mediaPath);

  return (
    <div className="space-y-1.5 min-w-[220px] sm:min-w-[250px]">
      <div className="flex items-center justify-between gap-2 text-[11px] opacity-80">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
            <Mic className="w-3 h-3" />
          </span>
          Voice message
        </span>
        {durationSec !== null && <span className="tabular-nums">{formatDuration(durationSec)}</span>}
      </div>
      {loading ? (
        <div className="h-9 flex items-center gap-2 text-xs opacity-80">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading audio…
        </div>
      ) : url ? (
        <audio controls preload="metadata" src={url} className="w-full h-9" />
      ) : (
        <p className="text-xs opacity-75 italic">Audio unavailable</p>
      )}
    </div>
  );
}

function DmDocumentBubble({
  mediaPath,
  fileName,
  sizeBytes,
  caption,
  mine,
}: {
  mediaPath: string | null;
  fileName: string | null;
  sizeBytes: number | null;
  caption: string;
  mine: boolean;
}) {
  const { url, loading } = useSignedDmMediaUrl(mediaPath);
  const displayName = fileName || caption || "Shared document";
  const ext = (displayName.split(".").pop() || "FILE").toUpperCase().slice(0, 5);
  const hasSeparateCaption = Boolean(caption && fileName && caption !== fileName);

  return (
    <div className="space-y-1.5 min-w-[230px] sm:min-w-[270px]">
      <div
        className={`rounded-lg border p-2.5 flex items-center gap-2.5 ${
          mine
            ? "bg-black/5 dark:bg-white/10 border-emerald-700/20 dark:border-white/15"
            : "bg-muted/50 border-border"
        }`}
      >
        <div className="w-10 h-11 rounded-md bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 flex flex-col items-center justify-center shrink-0">
          <FileText className="w-4 h-4" />
          <span className="text-[9px] font-bold leading-none mt-0.5">{ext}</span>
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold leading-snug truncate" title={displayName}>
            {displayName}
          </p>
          <p className="text-[11px] opacity-75 tabular-nums mt-0.5">
            {ext} Document{sizeBytes ? ` · ${formatFileSize(sizeBytes)}` : ""}
          </p>
        </div>

        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin opacity-70 shrink-0" />
        ) : url ? (
          <a
            href={url}
            download={displayName}
            target="_blank"
            rel="noopener noreferrer"
            className="h-8 w-8 rounded-full border border-border/70 bg-background/80 hover:bg-background flex items-center justify-center shrink-0 transition-colors"
            title={`Download ${displayName}`}
            aria-label={`Download ${displayName}`}
          >
            <Download className="w-4 h-4" />
          </a>
        ) : (
          <span className="text-[10px] opacity-70 shrink-0">Unavailable</span>
        )}
      </div>
      {hasSeparateCaption && (
        <p className="whitespace-pre-wrap break-words text-sm">{caption}</p>
      )}
    </div>
  );
}

function DmMeetingCard({
  message,
  mine,
  currentUserId,
  peerName,
  onRsvp,
}: {
  message: DirectMessageItem;
  mine: boolean;
  currentUserId: string;
  peerName: string;
  onRsvp: (messageId: string, response: MeetingRsvpStatus) => Promise<boolean>;
}) {
  const [rsvpPending, setRsvpPending] = useState(false);
  const meeting = message.meeting_data;
  if (!meeting) {
    return <p className="text-sm">{message.body}</p>;
  }

  const startDate = new Date(meeting.starts_at);
  const formattedTime = Number.isNaN(startDate.getTime())
    ? meeting.starts_at
    : format(startDate, "EEE, MMM d · p");
  const myRsvp = meeting.rsvps?.[currentUserId];
  const rsvpEntries = Object.entries(meeting.rsvps ?? {});

  const handleRsvp = async (status: MeetingRsvpStatus) => {
    setRsvpPending(true);
    try {
      await onRsvp(message.id, status);
    } finally {
      setRsvpPending(false);
    }
  };

  const internalMeetPath = extractInternalMeetPath(meeting.room_url, meeting.call_type);

  return (
    <div
      className={`rounded-xl border p-3 space-y-2.5 min-w-[240px] sm:min-w-[290px] ${
        mine
          ? "bg-black/5 dark:bg-white/10 border-emerald-700/20 dark:border-white/15"
          : "bg-muted/50 border-border"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wide text-emerald-700 dark:text-emerald-300 flex items-center gap-1 font-semibold">
            {meeting.call_type === "video" ? (
              <Video className="w-3.5 h-3.5" />
            ) : (
              <Phone className="w-3.5 h-3.5" />
            )}
            IdeaHub Meet · {meeting.call_type === "video" ? "Video" : "Voice"}
          </p>
          <p className="font-semibold text-sm leading-snug mt-0.5 break-words">{meeting.title}</p>
        </div>
        <span className="text-[11px] opacity-80 shrink-0 tabular-nums">
          {meeting.duration_min} min
        </span>
      </div>

      <div className="text-xs opacity-90 flex items-center gap-1.5">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{formattedTime}</span>
      </div>

      {meeting.notes && (
        <p className="text-xs opacity-85 whitespace-pre-wrap break-words">{meeting.notes}</p>
      )}

      {/* Join & Calendar Actions */}
      <div className="flex flex-wrap gap-1.5 pt-0.5">
        {internalMeetPath ? (
          <Link
            to={internalMeetPath}
            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium bg-[#00a884] text-white hover:bg-[#008f6f] transition-colors"
          >
            <Video className="w-3 h-3" />
            Join IdeaHub Meet
          </Link>
        ) : (
          <a
            href={meeting.room_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium bg-[#00a884] text-white hover:bg-[#008f6f] transition-colors"
          >
            <ExternalLink className="w-3 h-3" />
            Join Call
          </a>
        )}

        <a
          href={buildGoogleCalendarUrl(meeting, peerName)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium border border-border bg-background/80 text-foreground hover:bg-background transition-colors"
        >
          <Calendar className="w-3 h-3" />
          Google Calendar
        </a>

        <button
          type="button"
          onClick={() => downloadMeetingIcs(meeting, peerName)}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium border border-border bg-background/80 text-foreground hover:bg-background transition-colors"
        >
          <Download className="w-3 h-3" />
          .ics
        </button>
      </div>

      {/* RSVP Row */}
      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-black/10 dark:border-white/10 flex-wrap">
        <div className="flex items-center gap-1">
          {(
            [
              { id: "accepted", label: "Going" },
              { id: "tentative", label: "Maybe" },
              { id: "declined", label: "Decline" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={rsvpPending}
              onClick={() => void handleRsvp(opt.id)}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                myRsvp === opt.id
                  ? "bg-[#00a884] text-white"
                  : "bg-background/70 text-foreground hover:bg-background"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {rsvpEntries.length > 0 && (
          <span className="text-[10px] opacity-80">
            {rsvpEntries.filter(([, s]) => s === "accepted").length} going
          </span>
        )}
      </div>
    </div>
  );
}

export function WhatsAppChatPane({
  conversations,
  messages,
  activeConversationId,
  onSelectConversation,
  onOpenChatWithUser,
  onRespondToChatRequest,
  respondingRequestId,
  onSendMessage,
  onSendImageMessage,
  onSendVoiceMessage,
  onSendDocumentMessage,
  onSendMeetingInvite,
  onRespondToMeetingInvite,
  onToggleReaction,
  onToggleStar,
  onDeleteMessage,
  onSearchMembers,
  onlineUserIds,
  typingFromUserIds,
  onTypingChange,
  loadingConversations,
  loadingMessages,
  sending,
  memberDirectory,
  isFollowing,
  onToggleFollow,
  togglingUserId,
  pendingShareQuestionId,
  onClearPendingShare,
  onOpenQuestion,
}: WhatsAppChatPaneProps) {
  const { user } = useUser();
  const viewerIsAdmin = useIsAdmin();
  const { toast } = useToast();
  const { blockUser, isBlocked } = useUserBlocks();
  const userId = user?.id ?? "";

  const [railTab, setRailTab] = useState<RailTab>("all");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [replyToMsg, setReplyToMsg] = useState<DirectMessageItem | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [reactionPickerForId, setReactionPickerForId] = useState<string | null>(null);

  // Thread search & Starred filter + Contact Info drawer
  const [threadSearchOpen, setThreadSearchOpen] = useState(false);
  const [threadSearch, setThreadSearch] = useState("");
  const [starredOnlyFilter, setStarredOnlyFilter] = useState(false);
  const [infoDrawerOpen, setInfoDrawerOpen] = useState(false);
  const [infoDrawerTab, setInfoDrawerTab] = useState<InfoDrawerTab>("media");

  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [meetingDialogOpen, setMeetingDialogOpen] = useState(false);
  const [meetingInitialCallType, setMeetingInitialCallType] = useState<"video" | "audio">("video");
  const [meetingInitialWhenMode, setMeetingInitialWhenMode] = useState<"now" | "scheduled">(
    "scheduled",
  );
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);

  // Staged image & document upload state
  const [stagedImage, setStagedImage] = useState<File | null>(null);
  const [stagedImagePreview, setStagedImagePreview] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [stagedDoc, setStagedDoc] = useState<File | null>(null);
  const docInputRef = useRef<HTMLInputElement>(null);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingStartedAtRef = useRef<number>(0);
  const recordingCancelRef = useRef<boolean>(false);
  const typingTimeoutRef = useRef<number | null>(null);

  const [pendingSharePreview, setPendingSharePreview] = useState<{
    id: string;
    title: string;
    topic: string;
  } | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId],
  );

  // Reset per-thread UI state when switching conversations
  useEffect(() => {
    setReplyToMsg(null);
    setReactionPickerForId(null);
    setThreadSearchOpen(false);
    setThreadSearch("");
    setStarredOnlyFilter(false);
    onTypingChange?.(null);
  }, [activeConversationId, onTypingChange]);

  useEffect(() => {
    if (!pendingShareQuestionId) {
      setPendingSharePreview(null);
      return;
    }
    let active = true;
    (async () => {
      const { data } = await supabase
        .from("qa_questions")
        .select("id, title, topic")
        .eq("id", pendingShareQuestionId)
        .maybeSingle();
      if (active && data) {
        setPendingSharePreview(data);
      }
    })();
    return () => {
      active = false;
    };
  }, [pendingShareQuestionId]);

  useEffect(() => {
    if (!threadSearch && !starredOnlyFilter) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, activeConversationId, threadSearch, starredOnlyFilter]);

  useEffect(() => {
    if (!onSearchMembers || search.trim().length < 2) return;
    const timer = window.setTimeout(() => {
      void onSearchMembers(search);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search, onSearchMembers]);

  useEffect(() => {
    return () => {
      if (stagedImagePreview) URL.revokeObjectURL(stagedImagePreview);
    };
  }, [stagedImagePreview]);

  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => {
      setRecordingSec(Math.floor((Date.now() - recordingStartedAtRef.current) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [isRecording]);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        recordingCancelRef.current = true;
        mediaRecorderRef.current.stop();
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const query = search.trim().toLowerCase();

  const incomingRequests = useMemo(() => {
    return conversations.filter(
      (c) => c.requested_by !== userId && (c.status === "pending" || c.status === "declined"),
    );
  }, [conversations, userId]);

  const pendingIncomingCount = useMemo(
    () => incomingRequests.filter((c) => c.status === "pending").length,
    [incomingRequests],
  );

  const mainChats = useMemo(() => {
    return conversations.filter(
      (c) => c.status === "accepted" || c.requested_by === userId,
    );
  }, [conversations, userId]);

  const filteredConversations = useMemo(() => {
    let source = mainChats;
    if (railTab === "requests") source = incomingRequests;
    else if (railTab === "unread") source = mainChats.filter((c) => c.unreadCount > 0);
    if (!query) return source;
    return source.filter((c) => {
      const name = (c.otherProfile?.display_name || "Member").toLowerCase();
      const preview = (c.last_message_text || "").toLowerCase();
      return name.includes(query) || preview.includes(query);
    });
  }, [railTab, incomingRequests, mainChats, query]);

  const filteredPeople = useMemo(() => {
    if (!query) return memberDirectory;
    return memberDirectory.filter((m) => {
      const name = (m.display_name || "Member").toLowerCase();
      const bg = (m.background || "").toLowerCase();
      const skills = (m.expertise || []).join(" ").toLowerCase();
      return name.includes(query) || bg.includes(query) || skills.includes(query);
    });
  }, [memberDirectory, query]);

  const messagesById = useMemo(() => {
    const map: Record<string, DirectMessageItem> = {};
    for (const m of messages) map[m.id] = m;
    return map;
  }, [messages]);

  const visibleMessages = useMemo(() => {
    let list = messages;
    if (starredOnlyFilter) {
      list = list.filter((m) => m.starred_by.includes(userId));
    }
    const tq = threadSearch.trim().toLowerCase();
    if (tq) {
      list = list.filter(
        (m) =>
          m.body.toLowerCase().includes(tq) ||
          (m.media_name?.toLowerCase().includes(tq) ?? false) ||
          (m.meeting_data?.title?.toLowerCase().includes(tq) ?? false) ||
          (m.shared_question?.title?.toLowerCase().includes(tq) ?? false),
      );
    }
    return list;
  }, [messages, starredOnlyFilter, userId, threadSearch]);

  const groupedMessages = useMemo(() => {
    const groups: Array<{ day: string; items: DirectMessageItem[] }> = [];
    for (const msg of visibleMessages) {
      const day = formatDayGroup(msg.created_at);
      const lastGroup = groups[groups.length - 1];
      if (!lastGroup || lastGroup.day !== day) {
        groups.push({ day, items: [msg] });
      } else {
        lastGroup.items.push(msg);
      }
    }
    return groups;
  }, [visibleMessages]);

  // Shared media & documents collections for the Info Drawer
  const sharedPhotos = useMemo(
    () => messages.filter((m) => m.message_type === "image" && m.media_path),
    [messages],
  );
  const sharedDocuments = useMemo(
    () => messages.filter((m) => m.message_type === "document" && m.media_path),
    [messages],
  );
  const sharedVoiceNotes = useMemo(
    () => messages.filter((m) => m.message_type === "voice" && m.media_path),
    [messages],
  );
  const sharedMeetings = useMemo(
    () => messages.filter((m) => m.message_type === "meeting" && m.meeting_data),
    [messages],
  );
  const starredMessages = useMemo(
    () => messages.filter((m) => m.starred_by.includes(userId)),
    [messages, userId],
  );

  const jumpToMessage = (messageId: string) => {
    const el = msgRefs.current[messageId];
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMsgId(messageId);
    window.setTimeout(() => {
      setHighlightedMsgId((prev) => (prev === messageId ? null : prev));
    }, 1600);
  };

  const clearStagedImage = () => {
    if (stagedImagePreview) URL.revokeObjectURL(stagedImagePreview);
    setStagedImage(null);
    setStagedImagePreview(null);
    if (imageInputRef.current) imageInputRef.current.value = "";
  };

  const clearStagedDoc = () => {
    setStagedDoc(null);
    if (docInputRef.current) docInputRef.current.value = "";
  };

  const handleSelectImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
      toast({
        title: "Unsupported file type",
        description: "Please choose a JPG, PNG, WebP, or GIF image.",
        variant: "destructive",
      });
      e.target.value = "";
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast({
        title: "Image too large",
        description: "Images must be under 10 MB.",
        variant: "destructive",
      });
      e.target.value = "";
      return;
    }
    clearStagedDoc();
    if (stagedImagePreview) URL.revokeObjectURL(stagedImagePreview);
    setStagedImage(file);
    setStagedImagePreview(URL.createObjectURL(file));
  };

  const handleSelectDocFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!ALLOWED_DOC_EXTENSIONS.includes(ext)) {
      toast({
        title: "Unsupported document format",
        description:
          "Supported formats: PDF, Word (.doc/.docx), Excel (.xls/.xlsx), PowerPoint (.ppt/.pptx), TXT, CSV, RTF, and ZIP.",
        variant: "destructive",
      });
      e.target.value = "";
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      toast({
        title: "Document too large",
        description: "Documents must be 25 MB or smaller.",
        variant: "destructive",
      });
      e.target.value = "";
      return;
    }
    clearStagedImage();
    setStagedDoc(file);
  };

  const handleStartRecording = async () => {
    if (!activeConversation || activeConversation.status !== "accepted") return;
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      toast({
        title: "Voice notes unavailable",
        description: "Your browser does not support audio recording.",
        variant: "destructive",
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const preferredMime =
        ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((m) =>
          MediaRecorder.isTypeSupported(m),
        ) || "";

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      recordingChunksRef.current = [];
      recordingCancelRef.current = false;
      recordingStartedAtRef.current = Date.now();
      setRecordingSec(0);
      setIsRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordingChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        const cancelled = recordingCancelRef.current;
        const elapsed = Math.max(1, Math.round((Date.now() - recordingStartedAtRef.current) / 1000));
        setIsRecording(false);
        setRecordingSec(0);

        if (cancelled || recordingChunksRef.current.length === 0) {
          recordingChunksRef.current = [];
          return;
        }

        const mime = recorder.mimeType || preferredMime || "audio/webm";
        const blob = new Blob(recordingChunksRef.current, { type: mime });
        recordingChunksRef.current = [];
        if (blob.size > 0) {
          const ok = await onSendVoiceMessage({
            conversationId: activeConversation.id,
            recipientId: activeConversation.otherUserId,
            blob,
            mimeType: mime,
            durationSec: elapsed,
            replyToMessageId: replyToMsg?.id ?? null,
          });
          if (ok) setReplyToMsg(null);
        }
      };

      recorder.start();
    } catch {
      setIsRecording(false);
      toast({
        title: "Microphone permission required",
        description: "Allow microphone access in your browser to record voice notes.",
        variant: "destructive",
      });
    }
  };

  const handleStopRecording = (cancel: boolean) => {
    recordingCancelRef.current = cancel;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    } else {
      setIsRecording(false);
    }
  };

  const handleDraftChange = (val: string) => {
    setDraft(val.slice(0, 4000));
    if (!activeConversation || activeConversation.status !== "accepted" || !onTypingChange) return;
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    if (val.trim().length > 0) {
      onTypingChange(activeConversation.otherUserId);
      typingTimeoutRef.current = window.setTimeout(() => {
        onTypingChange(null);
      }, 2500);
    } else {
      onTypingChange(null);
    }
  };

  const handleSend = async () => {
    if (!activeConversation || activeConversation.status !== "accepted" || sending) return;
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    onTypingChange?.(null);

    if (stagedImage) {
      const ok = await onSendImageMessage({
        conversationId: activeConversation.id,
        recipientId: activeConversation.otherUserId,
        file: stagedImage,
        caption: draft,
        replyToMessageId: replyToMsg?.id ?? null,
      });
      if (ok) {
        clearStagedImage();
        setDraft("");
        setReplyToMsg(null);
      }
      return;
    }

    if (stagedDoc && onSendDocumentMessage) {
      const ok = await onSendDocumentMessage({
        conversationId: activeConversation.id,
        recipientId: activeConversation.otherUserId,
        file: stagedDoc,
        caption: draft,
        replyToMessageId: replyToMsg?.id ?? null,
      });
      if (ok) {
        clearStagedDoc();
        setDraft("");
        setReplyToMsg(null);
      }
      return;
    }

    const text =
      draft.trim() ||
      (pendingSharePreview ? `Sharing this question to discuss: ${pendingSharePreview.title}` : "");
    if (!text) return;
    const ok = await onSendMessage({
      conversationId: activeConversation.id,
      recipientId: activeConversation.otherUserId,
      body: text,
      sharedQuestionId: pendingSharePreview?.id ?? null,
      replyToMessageId: replyToMsg?.id ?? null,
    });
    if (ok) {
      setDraft("");
      setReplyToMsg(null);
      if (pendingSharePreview) onClearPendingShare();
    }
  };

  const recipient = activeConversation?.otherProfile;
  const recipientName = recipient?.display_name || "Member";
  const recipientId = activeConversation?.otherUserId || "";
  const recipientIsAdmin = Boolean(recipient?.is_admin);
  const chatDisabledForAdmin = viewerIsAdmin || recipientIsAdmin;
  const recipientBlocked = recipientId ? isBlocked(recipientId) : false;
  const recipientOnline = recipientId ? Boolean(onlineUserIds?.has(recipientId)) : false;
  const recipientTyping = recipientId ? Boolean(typingFromUserIds?.has(recipientId)) : false;

  const isAccepted = activeConversation?.status === "accepted" && !chatDisabledForAdmin;
  const isIncomingRequest =
    activeConversation?.status === "pending" && activeConversation.requested_by !== userId;
  const isOutgoingRequest =
    activeConversation?.status === "pending" && activeConversation.requested_by === userId;
  const isDeclined = activeConversation?.status === "declined";
  const isIncomingDeclined = isDeclined && activeConversation?.requested_by !== userId;

  const unreadChatsCount = useMemo(
    () => mainChats.filter((c) => c.unreadCount > 0).length,
    [mainChats],
  );

  return (
    <div
      className={`grid grid-cols-1 border border-border rounded-xl bg-card overflow-hidden min-h-[580px] h-[min(740px,calc(100dvh-11.5rem))] shadow-xs ${
        infoDrawerOpen && activeConversation
          ? "md:grid-cols-[330px_1fr] xl:grid-cols-[330px_1fr_300px]"
          : "md:grid-cols-[330px_1fr]"
      }`}
    >
      {/* Left Rail: Authentic WhatsApp Web Sidebar */}
      <aside
        className={`flex flex-col border-b md:border-b-0 md:border-r border-border bg-card min-h-0 ${
          activeConversationId ? "hidden md:flex" : "flex"
        }`}
      >
        {/* WhatsApp Top Profile & Action Bar */}
        <div className="px-3.5 py-2.5 bg-[#f0f2f5] dark:bg-[#202c33] border-b border-border flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar className="h-9 w-9 shrink-0 ring-1 ring-black/10 dark:ring-white/10">
              <AvatarImage src={user?.imageUrl || ""} />
              <AvatarFallback>{(user?.firstName || "U")[0]}</AvatarFallback>
            </Avatar>
            <span className="font-semibold text-base text-foreground truncate">Chats</span>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-full"
              onClick={() => setRailTab(railTab === "people" ? "all" : "people")}
              title="Start new chat"
              aria-label="Start new chat"
            >
              <MessageSquarePlus className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Search & Filter Chips */}
        <div className="px-3 py-2.5 border-b border-border space-y-2 bg-card">
          <div className="relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search or start new chat"
              className="pl-9 h-9 text-sm bg-[#f0f2f5] dark:bg-[#202c33] border-transparent focus-visible:border-emerald-500 rounded-lg"
              aria-label="Search chats or people"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                { id: "all", label: "All", badge: 0 },
                { id: "unread", label: "Unread", badge: unreadChatsCount },
                { id: "requests", label: "Requests", badge: pendingIncomingCount },
                { id: "people", label: "People", badge: 0 },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setRailTab(item.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-full transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                  railTab === item.id
                    ? "bg-emerald-600/15 text-emerald-700 dark:text-emerald-300"
                    : "bg-muted/70 text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>{item.label}</span>
                {item.badge > 0 && (
                  <span className="min-w-4 h-4 px-1 rounded-full bg-[#25D366] text-white text-[10px] font-semibold inline-flex items-center justify-center tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {pendingIncomingCount > 0 && railTab !== "requests" && (
          <button
            type="button"
            onClick={() => setRailTab("requests")}
            className="px-3.5 py-2 bg-emerald-500/10 border-b border-emerald-500/20 text-left flex items-center justify-between text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 transition-colors"
          >
            <span>
              {pendingIncomingCount} chat {pendingIncomingCount === 1 ? "request" : "requests"} waiting
            </span>
            <span className="underline shrink-0 ml-2">Review</span>
          </button>
        )}

        {pendingSharePreview && !activeConversationId && (
          <div className="px-3 py-2 bg-primary/10 border-b border-primary/20 flex items-center justify-between gap-2 text-xs">
            <span className="truncate font-medium text-foreground">
              Select an accepted chat to share: {pendingSharePreview.title}
            </span>
            <button
              type="button"
              onClick={onClearPendingShare}
              aria-label="Cancel sharing question"
              className="text-muted-foreground hover:text-foreground shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <ScrollArea className="flex-1">
          {railTab !== "people" ? (
            loadingConversations ? (
              <div className="flex items-center justify-center py-12 text-sm text-muted-foreground gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading chats…
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-sm text-muted-foreground">
                  {query
                    ? "No matching chats."
                    : railTab === "requests"
                      ? "No incoming chat requests."
                      : railTab === "unread"
                        ? "You're all caught up — no unread chats."
                        : "No chats yet. Click People to message a peer."}
                </p>
                {railTab !== "people" && (
                  <Button variant="outline" size="sm" onClick={() => setRailTab("people")}>
                    Find People
                  </Button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-border/50">
                {filteredConversations.map((convo) => {
                  const name = convo.otherProfile?.display_name || "Member";
                  const isSelected = convo.id === activeConversationId;
                  const isOnline = Boolean(onlineUserIds?.has(convo.otherUserId));
                  const isTyping = Boolean(typingFromUserIds?.has(convo.otherUserId));

                  return (
                    <button
                      key={convo.id}
                      type="button"
                      onClick={() => onSelectConversation(convo.id)}
                      className={`w-full text-left px-3.5 py-3 flex items-center gap-3 transition-colors hover:bg-[#f5f6f6] dark:hover:bg-[#202c33]/70 ${
                        isSelected ? "bg-[#f0f2f5] dark:bg-[#2a3942]" : ""
                      }`}
                    >
                      <div className="relative shrink-0">
                        <Avatar className="h-11 w-11">
                          <AvatarImage src={convo.otherProfile?.avatar_url || ""} />
                          <AvatarFallback>{name[0] || "M"}</AvatarFallback>
                        </Avatar>
                        {isOnline && convo.status === "accepted" && (
                          <span
                            className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#25D366] ring-2 ring-card"
                            title="Online"
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-foreground truncate">
                            {name}
                          </span>
                          <span
                            className={`text-[11px] tabular-nums shrink-0 ${
                              convo.unreadCount > 0
                                ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                                : "text-muted-foreground"
                            }`}
                          >
                            {formatShortTime(convo.last_message_at)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <div className="flex items-center gap-1 min-w-0 text-xs text-muted-foreground">
                            {isTyping ? (
                              <span className="text-emerald-600 dark:text-emerald-400 font-medium truncate">
                                typing…
                              </span>
                            ) : convo.status === "pending" ? (
                              <span className="truncate">
                                {convo.requested_by === userId
                                  ? "Waiting for acceptance"
                                  : "Chat request · tap to accept"}
                              </span>
                            ) : convo.status === "declined" ? (
                              <span className="truncate">Request declined</span>
                            ) : (
                              <>
                                {convo.last_message_sender_id === userId && (
                                  <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb] shrink-0" />
                                )}
                                <span className="truncate">
                                  {convo.last_message_text || "Accepted · say hello"}
                                </span>
                              </>
                            )}
                          </div>

                          {convo.status === "pending" && convo.requested_by !== userId ? (
                            <span className="px-1.5 py-0.5 rounded bg-[#25D366] text-white text-[10px] font-semibold shrink-0">
                              Request
                            </span>
                          ) : convo.unreadCount > 0 ? (
                            <span className="min-w-[1.25rem] h-5 px-1.5 rounded-full bg-[#25D366] text-white text-[11px] font-semibold flex items-center justify-center tabular-nums shrink-0">
                              {convo.unreadCount > 99 ? "99+" : convo.unreadCount}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : filteredPeople.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">
              No members found matching your search.
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {filteredPeople.map((member) => {
                const name = member.display_name || "Member";
                const followed = isFollowing(member.user_id);
                const isOnline = Boolean(onlineUserIds?.has(member.user_id));
                return (
                  <div
                    key={member.user_id}
                    className="px-3.5 py-3 flex items-center justify-between gap-2.5 hover:bg-muted/40 transition-colors"
                  >
                    <Link
                      to={`/user/${member.user_id}`}
                      className="flex items-center gap-2.5 min-w-0 flex-1"
                    >
                      <div className="relative shrink-0">
                        <Avatar className="h-9 w-9">
                          <AvatarImage src={member.avatar_url || ""} />
                          <AvatarFallback>{name[0] || "M"}</AvatarFallback>
                        </Avatar>
                        {isOnline && (
                          <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#25D366] ring-2 ring-card" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground truncate hover:underline flex items-center gap-1.5">
                          <span className="truncate">{name}</span>
                          {member.is_admin && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-primary/10 text-primary shrink-0">
                              <ShieldCheck className="w-2.5 h-2.5" /> Admin
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {member.is_admin
                            ? "Follow only · no direct chat"
                            : member.background ||
                              member.expertise?.slice(0, 2).join(" · ") ||
                              "IdeaHub+ member"}
                        </p>
                      </div>
                    </Link>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant={followed ? "secondary" : "outline"}
                        size="icon"
                        className="h-8 w-8"
                        disabled={togglingUserId === member.user_id}
                        onClick={() => void onToggleFollow(member.user_id)}
                        title={followed ? "Unfollow" : "Follow"}
                        aria-label={followed ? `Unfollow ${name}` : `Follow ${name}`}
                      >
                        {followed ? (
                          <UserCheck className="w-3.5 h-3.5" />
                        ) : (
                          <UserPlus className="w-3.5 h-3.5" />
                        )}
                      </Button>
                      {!member.is_admin && !viewerIsAdmin && (
                        <Button
                          size="icon"
                          className="h-8 w-8 bg-[#00a884] hover:bg-[#008f6f] text-white"
                          onClick={() => {
                            setRailTab("all");
                            void onOpenChatWithUser(member.user_id);
                          }}
                          title={`Message ${name}`}
                          aria-label={`Message ${name}`}
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>
      </aside>

      {/* Center Pane: Authentic WhatsApp Thread Canvas */}
      <section
        className={`flex flex-col min-h-0 bg-[#efeae2] dark:bg-[#0b141a] relative ${
          activeConversationId ? "flex" : "hidden md:flex"
        }`}
      >
        {!activeConversation ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3 bg-[#f0f2f5] dark:bg-[#222e35]">
            <div className="w-16 h-16 rounded-full bg-[#00a884]/15 text-[#00a884] flex items-center justify-center">
              <MessageSquare className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-semibold text-foreground">IdeaHub+ Web Messaging</h2>
            <p className="text-sm text-muted-foreground max-w-md leading-relaxed">
              Send text replies, emoji reactions, photos, voice notes, and schedule video calls or calendar meetings once your chat request is accepted.
            </p>
          </div>
        ) : (
          <>
            {/* WhatsApp Chat Header */}
            <header className="px-3.5 py-2.5 border-b border-border bg-[#f0f2f5] dark:bg-[#202c33] flex items-center justify-between gap-2 shrink-0 z-10">
              <div className="flex items-center gap-2.5 min-w-0">
                <Button
                  variant="ghost"
                  size="icon"
                  className="md:hidden h-9 w-9 shrink-0"
                  onClick={() => onSelectConversation(null)}
                  aria-label="Back to chat list"
                >
                  <ArrowLeft className="w-4 h-4" />
                </Button>
                <button
                  type="button"
                  onClick={() => setInfoDrawerOpen((v) => !v)}
                  className="flex items-center gap-2.5 min-w-0 text-left group"
                >
                  <div className="relative shrink-0">
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={recipient?.avatar_url || ""} />
                      <AvatarFallback>{recipientName[0] || "M"}</AvatarFallback>
                    </Avatar>
                    {recipientOnline && isAccepted && (
                      <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#25D366] ring-2 ring-[#f0f2f5] dark:ring-[#202c33]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-foreground truncate group-hover:underline">
                      {recipientName}
                    </p>
                    <p className="text-xs truncate">
                      {recipientTyping && isAccepted ? (
                        <span className="text-[#00a884] font-medium">typing…</span>
                      ) : recipientOnline && isAccepted ? (
                        <span className="text-[#00a884]">online</span>
                      ) : (
                        <span className="text-muted-foreground">
                          {recipient?.background || "tap here for contact info"}
                        </span>
                      )}
                    </p>
                  </div>
                </button>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {isAccepted && (
                  <>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 rounded-full"
                      onClick={() => {
                        setMeetingInitialCallType("audio");
                        setMeetingInitialWhenMode("now");
                        setMeetingDialogOpen(true);
                      }}
                      title="Start IdeaHub Meet voice call"
                      aria-label="Start voice call"
                    >
                      <Phone className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 rounded-full"
                      onClick={() => {
                        setMeetingInitialCallType("video");
                        setMeetingInitialWhenMode("now");
                        setMeetingDialogOpen(true);
                      }}
                      title="Video call or schedule meeting"
                      aria-label="Schedule meeting or call"
                    >
                      <Video className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className={`h-9 w-9 rounded-full ${threadSearchOpen ? "bg-black/10 dark:bg-white/10" : ""}`}
                      onClick={() => setThreadSearchOpen((v) => !v)}
                      title="Search messages"
                      aria-label="Search messages"
                    >
                      <Search className="w-4 h-4" />
                    </Button>
                  </>
                )}

                <Button
                  variant="ghost"
                  size="icon"
                  className={`h-9 w-9 rounded-full ${infoDrawerOpen ? "bg-black/10 dark:bg-white/10" : ""}`}
                  onClick={() => setInfoDrawerOpen((v) => !v)}
                  title="Contact & shared media info"
                  aria-label="Contact info"
                >
                  <Info className="w-4 h-4" />
                </Button>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full" aria-label="Chat actions">
                      <MoreVertical className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem asChild>
                      <Link to={`/user/${recipientId}`}>View full profile</Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => void onToggleFollow(recipientId)}>
                      {isFollowing(recipientId) ? "Unfollow user" : "Follow user"}
                    </DropdownMenuItem>
                    {isAccepted && (
                      <>
                        <DropdownMenuItem
                          onClick={() => {
                            setMeetingInitialCallType("video");
                            setMeetingInitialWhenMode("scheduled");
                            setMeetingDialogOpen(true);
                          }}
                        >
                          <CalendarPlus className="w-4 h-4 mr-2" />
                          Schedule meeting / call
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setStarredOnlyFilter((v) => !v)}>
                          <Star className="w-4 h-4 mr-2" />
                          {starredOnlyFilter ? "Show all messages" : "Starred messages"}
                        </DropdownMenuItem>
                      </>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() =>
                        setReportTarget({
                          targetType: "user",
                          targetId: recipientId,
                          targetUserId: recipientId,
                          label: recipientName,
                        })
                      }
                    >
                      <Flag className="w-4 h-4 mr-2 text-destructive" />
                      Report user
                    </DropdownMenuItem>
                    {!recipientBlocked && (
                      <DropdownMenuItem
                        className="text-destructive focus:text-destructive"
                        onClick={async () => {
                          await blockUser(recipientId, recipientName);
                          onSelectConversation(null);
                        }}
                      >
                        <ShieldBan className="w-4 h-4 mr-2" />
                        Block user
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </header>

            {/* In-chat Search & Starred Filter Strip */}
            {(threadSearchOpen || starredOnlyFilter) && isAccepted && (
              <div className="px-3.5 py-2 bg-card/95 border-b border-border flex items-center gap-2 z-10">
                {threadSearchOpen && (
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                      value={threadSearch}
                      onChange={(e) => setThreadSearch(e.target.value)}
                      placeholder="Search inside this conversation…"
                      className="h-8 pl-8 pr-8 text-xs"
                      autoFocus
                    />
                    {threadSearch && (
                      <button
                        type="button"
                        onClick={() => setThreadSearch("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        aria-label="Clear search"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
                {starredOnlyFilter && (
                  <button
                    type="button"
                    onClick={() => setStarredOnlyFilter(false)}
                    className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  >
                    <Star className="w-3 h-3 fill-current" />
                    Starred ({starredMessages.length})
                    <X className="w-3 h-3 ml-1" />
                  </button>
                )}
                {threadSearchOpen && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => {
                      setThreadSearchOpen(false);
                      setThreadSearch("");
                    }}
                  >
                    Close
                  </Button>
                )}
              </div>
            )}

            {/* Approval Gate OR Admin Lock OR Authentic WhatsApp Wallpaper + Message Bubbles */}
            {!isAccepted ? (
              <div
                className="flex-1 flex items-center justify-center p-6"
                style={{ backgroundImage: WHATSAPP_PATTERN_DATA_URI }}
              >
                <div className="max-w-md w-full rounded-2xl border border-border bg-card p-6 text-center space-y-4 shadow-sm">
                  <div className="w-12 h-12 rounded-2xl bg-[#00a884]/15 text-[#00a884] flex items-center justify-center mx-auto">
                    {chatDisabledForAdmin ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                  </div>

                  {chatDisabledForAdmin ? (
                    <>
                      <div className="space-y-1.5">
                        <h3 className="text-base font-semibold text-foreground">
                          Admin accounts are follow-only
                        </h3>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          Direct messaging and calls are disabled for admin accounts. You can follow them to see their updates and Q&amp;A activity.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                        <Button
                          variant={isFollowing(recipientId) ? "secondary" : "default"}
                          size="sm"
                          disabled={togglingUserId === recipientId}
                          onClick={() => void onToggleFollow(recipientId)}
                          className="gap-1.5"
                        >
                          {isFollowing(recipientId) ? (
                            <>
                              <UserCheck className="w-3.5 h-3.5" /> Following
                            </>
                          ) : (
                            <>
                              <UserPlus className="w-3.5 h-3.5" /> Follow
                            </>
                          )}
                        </Button>
                        <Button variant="outline" size="sm" asChild>
                          <Link to={`/user/${recipientId}`}>View Profile</Link>
                        </Button>
                      </div>
                    </>
                  ) : isIncomingRequest ? (
                    <>
                      <div className="space-y-1.5">
                        <h3 className="text-base font-semibold text-foreground">
                          {recipientName} wants to chat with you
                        </h3>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          Accept to unlock WhatsApp-style messaging, reactions, document &amp; photo sharing, voice notes, and IdeaHub Meet calls. Until you accept, they cannot send anything.
                        </p>
                      </div>
                      {activeConversation.request_note && (
                        <div className="rounded-lg bg-muted/50 border border-border px-3 py-2 text-xs text-foreground italic">
                          &ldquo;{activeConversation.request_note}&rdquo;
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                        <Button
                          size="sm"
                          className="gap-1.5 bg-[#00a884] hover:bg-[#008f6f] text-white"
                          disabled={respondingRequestId === activeConversation.id}
                          onClick={() =>
                            void onRespondToChatRequest(activeConversation.id, true)
                          }
                        >
                          {respondingRequestId === activeConversation.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          Accept Chat
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={respondingRequestId === activeConversation.id}
                          onClick={() =>
                            void onRespondToChatRequest(activeConversation.id, false)
                          }
                        >
                          Decline
                        </Button>
                      </div>
                    </>
                  ) : isOutgoingRequest ? (
                    <>
                      <div className="space-y-1.5">
                        <h3 className="text-base font-semibold text-foreground">
                          Chat request sent to {recipientName}
                        </h3>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          Waiting for {recipientName} to accept your request. Once accepted, you can send messages, images, voice notes, and schedule meetings or calendar invites.
                        </p>
                      </div>
                      {activeConversation.request_note && (
                        <div className="rounded-lg bg-muted/50 border border-border px-3 py-2 text-xs text-foreground">
                          Your intro note: &ldquo;{activeConversation.request_note}&rdquo;
                        </div>
                      )}
                    </>
                  ) : isIncomingDeclined ? (
                    <>
                      <div className="space-y-1.5">
                        <h3 className="text-base font-semibold text-foreground">
                          Chat request declined
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          You declined {recipientName}&apos;s chat request. You can still accept it anytime.
                        </p>
                      </div>
                      <Button
                        size="sm"
                        className="bg-[#00a884] hover:bg-[#008f6f] text-white"
                        disabled={respondingRequestId === activeConversation.id}
                        onClick={() =>
                          void onRespondToChatRequest(activeConversation.id, true)
                        }
                      >
                        Accept Chat Anyway
                      </Button>
                    </>
                  ) : (
                    <div className="space-y-1.5">
                      <h3 className="text-base font-semibold text-foreground">
                        Chat request declined
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {recipientName} declined this chat request, so messages, media, and meeting invites cannot be sent.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <>
                <ScrollArea
                  className="flex-1 px-3 sm:px-6 py-4"
                  style={{ backgroundImage: WHATSAPP_PATTERN_DATA_URI }}
                >
                  {loadingMessages ? (
                    <div className="flex items-center justify-center py-16 text-sm text-muted-foreground gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" /> Loading messages…
                    </div>
                  ) : visibleMessages.length === 0 ? (
                    <div className="py-12 text-center space-y-2">
                      <span className="inline-block rounded-lg bg-[#fff5c4] dark:bg-[#182229] text-[#54656f] dark:text-[#ffd279] px-3.5 py-2 text-xs shadow-xs max-w-sm">
                        {starredOnlyFilter
                          ? "No starred messages in this conversation yet."
                          : threadSearch
                            ? "No messages match your search."
                            : `Messages and media are private between you and ${recipientName}. Say hello, send a voice note, or schedule a call.`}
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {groupedMessages.map((group) => (
                        <div key={group.day} className="space-y-1.5">
                          <div className="flex justify-center my-2.5">
                            <span className="text-[11px] font-medium text-[#54656f] dark:text-[#8696a0] bg-white/90 dark:bg-[#182229]/95 px-3 py-1 rounded-lg shadow-xs">
                              {group.day}
                            </span>
                          </div>

                          {group.items.map((msg) => {
                            const mine = msg.sender_id === userId;
                            const isStarred = msg.starred_by.includes(userId);
                            const quoted = msg.reply_to_message_id
                              ? messagesById[msg.reply_to_message_id]
                              : null;
                            const reactionEntries = Object.entries(msg.reactions || {});
                            const isHighlighted = highlightedMsgId === msg.id;

                            return (
                              <div
                                key={msg.id}
                                ref={(el) => {
                                  msgRefs.current[msg.id] = el;
                                }}
                                className={`group flex flex-col ${
                                  mine ? "items-end" : "items-start"
                                } transition-colors rounded-lg ${
                                  isHighlighted ? "bg-emerald-500/20 py-1 px-1" : ""
                                }`}
                              >
                                <div className="flex items-center gap-1 max-w-[88%] sm:max-w-[74%]">
                                  {/* Hover actions on left for outgoing bubbles */}
                                  {mine && (
                                    <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setReactionPickerForId(
                                            reactionPickerForId === msg.id ? null : msg.id,
                                          )
                                        }
                                        className="p-1.5 rounded-full bg-card/90 text-muted-foreground hover:text-foreground shadow-xs border border-border/50"
                                        title="React"
                                        aria-label="React to message"
                                      >
                                        <SmilePlus className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setReplyToMsg(msg)}
                                        className="p-1.5 rounded-full bg-card/90 text-muted-foreground hover:text-foreground shadow-xs border border-border/50"
                                        title="Reply"
                                        aria-label="Reply to message"
                                      >
                                        <Reply className="w-3.5 h-3.5" />
                                      </button>
                                      {onToggleStar && (
                                        <button
                                          type="button"
                                          onClick={() => void onToggleStar(msg.id)}
                                          className="p-1.5 rounded-full bg-card/90 text-muted-foreground hover:text-amber-500 shadow-xs border border-border/50"
                                          title={isStarred ? "Unstar" : "Star message"}
                                          aria-label={isStarred ? "Unstar message" : "Star message"}
                                        >
                                          <Star
                                            className={`w-3.5 h-3.5 ${
                                              isStarred ? "fill-amber-500 text-amber-500" : ""
                                            }`}
                                          />
                                        </button>
                                      )}
                                      {onDeleteMessage && (
                                        <button
                                          type="button"
                                          onClick={() => void onDeleteMessage(msg.id)}
                                          className="p-1.5 rounded-full bg-card/90 text-muted-foreground hover:text-destructive shadow-xs border border-border/50"
                                          title="Delete message"
                                          aria-label="Delete message"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  )}

                                  {/* Message Bubble */}
                                  <div
                                    className={`relative rounded-xl px-3 py-2 text-sm shadow-xs ${
                                      mine
                                        ? "bg-[#d9fdd3] text-[#111b21] dark:bg-[#005c4b] dark:text-[#e9edef] rounded-tr-none"
                                        : "bg-white text-[#111b21] dark:bg-[#202c33] dark:text-[#e9edef] rounded-tl-none"
                                    }`}
                                  >
                                    {/* Quoted Reply Block */}
                                    {quoted && (
                                      <button
                                        type="button"
                                        onClick={() => jumpToMessage(quoted.id)}
                                        className="mb-1.5 w-full text-left rounded-md border-l-4 border-[#00a884] bg-black/5 dark:bg-black/25 px-2.5 py-1.5 hover:bg-black/10 transition-colors"
                                      >
                                        <p className="text-[11px] font-semibold text-[#00a884] truncate">
                                          {quoted.sender_id === userId ? "You" : recipientName}
                                        </p>
                                        <p className="text-xs opacity-80 truncate">{quoted.body}</p>
                                      </button>
                                    )}

                                    {/* Shared Quora Thread Card */}
                                    {msg.shared_question && (
                                      <button
                                        type="button"
                                        onClick={() => onOpenQuestion(msg.shared_question!.id)}
                                        className="mb-2 w-full text-left rounded-lg p-2.5 border border-black/10 dark:border-white/15 bg-black/5 dark:bg-black/20 hover:bg-black/10 transition-colors"
                                      >
                                        <div className="flex items-center justify-between gap-2 text-[11px] opacity-80 mb-1">
                                          <span>Quora Q&amp;A · {msg.shared_question.topic}</span>
                                          <ExternalLink className="w-3 h-3 shrink-0" />
                                        </div>
                                        <p className="font-semibold text-xs leading-snug line-clamp-2">
                                          {msg.shared_question.title}
                                        </p>
                                        <p className="text-[11px] opacity-75 mt-1 tabular-nums">
                                          {msg.shared_question.answers_count} answers ·{" "}
                                          {msg.shared_question.upvotes_count} upvotes
                                        </p>
                                      </button>
                                    )}

                                    {/* Message Content */}
                                    {msg.message_type === "image" ? (
                                      <DmImageBubble
                                        mediaPath={msg.media_path}
                                        caption={msg.body}
                                        onZoom={setZoomImageUrl}
                                      />
                                    ) : msg.message_type === "document" ? (
                                      <DmDocumentBubble
                                        mediaPath={msg.media_path}
                                        fileName={msg.media_name}
                                        sizeBytes={msg.media_size_bytes}
                                        caption={msg.body}
                                        mine={mine}
                                      />
                                    ) : msg.message_type === "voice" ? (
                                      <DmVoiceBubble
                                        mediaPath={msg.media_path}
                                        durationSec={msg.media_duration_sec}
                                      />
                                    ) : msg.message_type === "meeting" ? (
                                      <DmMeetingCard
                                        message={msg}
                                        mine={mine}
                                        currentUserId={userId}
                                        peerName={recipientName}
                                        onRsvp={onRespondToMeetingInvite}
                                      />
                                    ) : (
                                      <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                                        {msg.body}
                                      </p>
                                    )}

                                    {/* Footer: Star + Time + WhatsApp Double-Blue Ticks */}
                                    <div
                                      className="flex items-center justify-end gap-1 mt-1 text-[10px] text-[#667781] dark:text-[#8696a0] tabular-nums"
                                      title={formatDistanceToNow(new Date(msg.created_at), {
                                        addSuffix: true,
                                      })}
                                    >
                                      {isStarred && (
                                        <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
                                      )}
                                      <span>{format(new Date(msg.created_at), "p")}</span>
                                      {mine &&
                                        (msg.read_at ? (
                                          <CheckCheck
                                            className="w-3.5 h-3.5 text-[#53bdeb]"
                                            aria-label="Read"
                                          />
                                        ) : (
                                          <Check
                                            className="w-3.5 h-3.5 opacity-80"
                                            aria-label="Sent"
                                          />
                                        ))}
                                    </div>
                                  </div>

                                  {/* Hover actions on right for incoming bubbles */}
                                  {!mine && (
                                    <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setReactionPickerForId(
                                            reactionPickerForId === msg.id ? null : msg.id,
                                          )
                                        }
                                        className="p-1.5 rounded-full bg-card/90 text-muted-foreground hover:text-foreground shadow-xs border border-border/50"
                                        title="React"
                                        aria-label="React to message"
                                      >
                                        <SmilePlus className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setReplyToMsg(msg)}
                                        className="p-1.5 rounded-full bg-card/90 text-muted-foreground hover:text-foreground shadow-xs border border-border/50"
                                        title="Reply"
                                        aria-label="Reply to message"
                                      >
                                        <Reply className="w-3.5 h-3.5" />
                                      </button>
                                      {onToggleStar && (
                                        <button
                                          type="button"
                                          onClick={() => void onToggleStar(msg.id)}
                                          className="p-1.5 rounded-full bg-card/90 text-muted-foreground hover:text-amber-500 shadow-xs border border-border/50"
                                          title={isStarred ? "Unstar" : "Star message"}
                                          aria-label={isStarred ? "Unstar message" : "Star message"}
                                        >
                                          <Star
                                            className={`w-3.5 h-3.5 ${
                                              isStarred ? "fill-amber-500 text-amber-500" : ""
                                            }`}
                                          />
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {/* Emoji Quick-Reaction Picker Popover */}
                                {reactionPickerForId === msg.id && onToggleReaction && (
                                  <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-card border border-border px-2 py-1 shadow-md z-10">
                                    {QUICK_REACTIONS.map((emoji) => (
                                      <button
                                        key={emoji}
                                        type="button"
                                        onClick={() => {
                                          void onToggleReaction(msg.id, emoji);
                                          setReactionPickerForId(null);
                                        }}
                                        className="text-base hover:scale-125 transition-transform px-0.5"
                                      >
                                        {emoji}
                                      </button>
                                    ))}
                                  </div>
                                )}

                                {/* Existing Reactions Strip */}
                                {reactionEntries.length > 0 && (
                                  <div className="flex flex-wrap gap-1 mt-1 px-1">
                                    {reactionEntries.map(([emoji, users]) => {
                                      const iReacted = users.includes(userId);
                                      return (
                                        <button
                                          key={emoji}
                                          type="button"
                                          onClick={() => onToggleReaction?.(msg.id, emoji)}
                                          className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] border shadow-xs transition-colors ${
                                            iReacted
                                              ? "bg-emerald-500/20 border-emerald-500/40 text-foreground"
                                              : "bg-card border-border text-muted-foreground hover:text-foreground"
                                          }`}
                                        >
                                          <span>{emoji}</span>
                                          {users.length > 1 && (
                                            <span className="tabular-nums font-medium">
                                              {users.length}
                                            </span>
                                          )}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ))}
                      <div ref={bottomRef} />
                    </div>
                  )}
                </ScrollArea>

                {/* Quoted Reply Composer Banner */}
                {replyToMsg && (
                  <div className="px-4 py-2 bg-[#f0f2f5] dark:bg-[#202c33] border-t border-border flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 border-l-4 border-[#00a884] pl-2.5 py-0.5">
                      <p className="text-[11px] font-semibold text-[#00a884]">
                        Replying to {replyToMsg.sender_id === userId ? "yourself" : recipientName}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">{replyToMsg.body}</p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0"
                      onClick={() => setReplyToMsg(null)}
                      aria-label="Cancel reply"
                    >
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                )}

                {/* Pending Shared Question Preview */}
                {pendingSharePreview && (
                  <div className="px-4 py-2 bg-primary/8 border-t border-primary/20 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-primary">
                        Attaching Q&amp;A thread · {pendingSharePreview.topic}
                      </p>
                      <p className="text-xs font-medium text-foreground truncate">
                        {pendingSharePreview.title}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0"
                      onClick={onClearPendingShare}
                      aria-label="Remove attached question"
                    >
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                )}

                {/* Staged Photo Preview */}
                {stagedImagePreview && (
                  <div className="px-4 py-2.5 bg-card/95 border-t border-border flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={stagedImagePreview}
                        alt="Selected upload"
                        className="h-12 w-12 rounded-lg object-cover border border-border shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-foreground truncate">
                          {stagedImage?.name || "Photo ready to send"}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Add an optional caption below or click Send
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0"
                      onClick={clearStagedImage}
                      aria-label="Remove selected image"
                    >
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                )}

                {/* Staged Document Preview */}
                {stagedDoc && (
                  <div className="px-4 py-2.5 bg-card/95 border-t border-border flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-11 w-11 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-foreground truncate">
                          {stagedDoc.name}
                        </p>
                        <p className="text-[11px] text-muted-foreground tabular-nums">
                          {formatFileSize(stagedDoc.size)} · Ready to send
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0"
                      onClick={clearStagedDoc}
                      aria-label="Remove selected document"
                    >
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                )}

                {/* WhatsApp Bottom Composer Bar */}
                {isRecording ? (
                  <div className="p-3 border-t border-border bg-[#f0f2f5] dark:bg-[#202c33] flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-destructive animate-pulse" />
                      <span className="text-sm font-medium text-foreground tabular-nums">
                        Recording voice note · {formatDuration(recordingSec)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-1.5 text-destructive"
                        onClick={() => handleStopRecording(true)}
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Cancel
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="gap-1.5 bg-[#00a884] hover:bg-[#008f6f] text-white"
                        onClick={() => handleStopRecording(false)}
                      >
                        <Square className="w-3 h-3 fill-current" /> Send Voice
                      </Button>
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSend();
                    }}
                    className="px-3 py-2.5 border-t border-border bg-[#f0f2f5] dark:bg-[#202c33] flex items-end gap-1 sm:gap-1.5 shrink-0"
                  >
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      onChange={handleSelectImageFile}
                    />
                    <input
                      ref={docInputRef}
                      type="file"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf,.zip"
                      className="hidden"
                      onChange={handleSelectDocFile}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-[42px] w-9 rounded-full shrink-0"
                      onClick={() => imageInputRef.current?.click()}
                      disabled={sending}
                      title="Send photo"
                      aria-label="Send photo"
                    >
                      <ImagePlus className="w-5 h-5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-[42px] w-9 rounded-full shrink-0"
                      onClick={() => docInputRef.current?.click()}
                      disabled={sending || !onSendDocumentMessage}
                      title="Share document (PDF, Word, Excel, PPT, TXT, ZIP)"
                      aria-label="Share document"
                    >
                      <Paperclip className="w-5 h-5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-[42px] w-9 rounded-full shrink-0"
                      onClick={() => setMeetingDialogOpen(true)}
                      disabled={sending}
                      title="Create IdeaHub Meet or schedule call"
                      aria-label="Create IdeaHub Meet or schedule call"
                    >
                      <CalendarPlus className="w-5 h-5" />
                    </Button>

                    <Textarea
                      value={draft}
                      onChange={(e) => handleDraftChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void handleSend();
                        }
                      }}
                      placeholder={
                        stagedImage || stagedDoc
                          ? "Add a caption (optional)…"
                          : "Type a message"
                      }
                      rows={1}
                      maxLength={4000}
                      className="min-h-[42px] max-h-32 resize-none flex-1 text-sm py-2.5 rounded-xl bg-background border-border/60"
                    />

                    {draft.trim() || stagedImage || stagedDoc || pendingSharePreview ? (
                      <Button
                        type="submit"
                        size="icon"
                        className="h-[42px] w-[42px] rounded-full bg-[#00a884] hover:bg-[#008f6f] text-white shrink-0"
                        disabled={sending}
                        aria-label="Send message"
                      >
                        {sending ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="icon"
                        className="h-[42px] w-[42px] rounded-full bg-[#00a884] hover:bg-[#008f6f] text-white shrink-0"
                        disabled={sending}
                        onClick={() => void handleStartRecording()}
                        title="Record voice note"
                        aria-label="Record voice note"
                      >
                        <Mic className="w-4 h-4" />
                      </Button>
                    )}
                  </form>
                )}
              </>
            )}
          </>
        )}
      </section>

      {/* Right Slide-in Contact Info & Shared Media Drawer */}
      {infoDrawerOpen && activeConversation && (
        <aside className="hidden xl:flex flex-col border-l border-border bg-card min-h-0">
          <div className="px-4 py-3 bg-[#f0f2f5] dark:bg-[#202c33] border-b border-border flex items-center justify-between">
            <span className="font-semibold text-sm text-foreground">Contact Info</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setInfoDrawerOpen(false)}
              aria-label="Close contact info"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>

          <ScrollArea className="flex-1 p-4">
            <div className="space-y-5">
              <div className="text-center space-y-2 pb-4 border-b border-border">
                <Avatar className="h-20 w-20 mx-auto">
                  <AvatarImage src={recipient?.avatar_url || ""} />
                  <AvatarFallback className="text-xl">{recipientName[0] || "M"}</AvatarFallback>
                </Avatar>
                <div>
                  <h3 className="font-semibold text-base text-foreground">{recipientName}</h3>
                  {recipient?.background && (
                    <p className="text-xs text-muted-foreground">{recipient.background}</p>
                  )}
                </div>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <Button
                    variant={isFollowing(recipientId) ? "secondary" : "outline"}
                    size="sm"
                    className="h-8 text-xs gap-1"
                    disabled={togglingUserId === recipientId}
                    onClick={() => void onToggleFollow(recipientId)}
                  >
                    {isFollowing(recipientId) ? "Following" : "Follow"}
                  </Button>
                  <Button variant="outline" size="sm" className="h-8 text-xs" asChild>
                    <Link to={`/user/${recipientId}`}>Profile</Link>
                  </Button>
                </div>
              </div>

              {/* Drawer Tabs: Media / Docs / Meetings / Starred */}
              <div className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">
                {(
                  [
                    { id: "media", label: `Media (${sharedPhotos.length})` },
                    { id: "docs", label: `Docs (${sharedDocuments.length})` },
                    { id: "calls", label: `Meet (${sharedVoiceNotes.length + sharedMeetings.length})` },
                    { id: "starred", label: `Star (${starredMessages.length})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setInfoDrawerTab(t.id)}
                    className={`px-1 py-1 text-[10px] font-medium rounded-md transition-colors whitespace-nowrap ${
                      infoDrawerTab === t.id
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {infoDrawerTab === "media" ? (
                sharedPhotos.length === 0 ? (
                  <div className="py-8 text-center text-xs text-muted-foreground space-y-1.5">
                    <ImageIcon className="w-6 h-6 mx-auto opacity-50" />
                    <p>No shared photos yet.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5">
                    {sharedPhotos.map((m) => (
                      <DmImageBubble
                        key={m.id}
                        mediaPath={m.media_path}
                        caption={m.body}
                        onZoom={setZoomImageUrl}
                        compact
                      />
                    ))}
                  </div>
                )
              ) : infoDrawerTab === "docs" ? (
                sharedDocuments.length === 0 ? (
                  <div className="py-8 text-center text-xs text-muted-foreground space-y-1.5">
                    <FileText className="w-6 h-6 mx-auto opacity-50" />
                    <p>No shared documents yet.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sharedDocuments.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => jumpToMessage(m.id)}
                        className="w-full text-left rounded-lg border border-border p-2.5 hover:bg-muted/40 transition-colors flex items-center gap-2.5"
                      >
                        <FileText className="w-4 h-4 text-[#00a884] shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-foreground truncate">
                            {m.media_name || m.body}
                          </p>
                          <p className="text-[10px] text-muted-foreground tabular-nums">
                            {m.media_size_bytes ? formatFileSize(m.media_size_bytes) : ""}{" "}
                            · {formatShortTime(m.created_at)}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )
              ) : infoDrawerTab === "calls" ? (
                sharedMeetings.length === 0 && sharedVoiceNotes.length === 0 ? (
                  <div className="py-8 text-center text-xs text-muted-foreground space-y-1.5">
                    <Calendar className="w-6 h-6 mx-auto opacity-50" />
                    <p>No IdeaHub Meet invites or voice notes yet.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sharedMeetings.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => jumpToMessage(m.id)}
                        className="w-full text-left rounded-lg border border-border p-2.5 hover:bg-muted/40 transition-colors space-y-1"
                      >
                        <p className="text-xs font-semibold text-foreground truncate">
                          {m.meeting_data?.title || m.body}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {m.meeting_data?.starts_at
                            ? format(new Date(m.meeting_data.starts_at), "MMM d · p")
                            : formatShortTime(m.created_at)}
                        </p>
                      </button>
                    ))}
                    {sharedVoiceNotes.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => jumpToMessage(m.id)}
                        className="w-full text-left rounded-lg border border-border p-2.5 hover:bg-muted/40 transition-colors flex items-center justify-between text-xs"
                      >
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <Mic className="w-3.5 h-3.5 text-[#00a884]" /> Voice note
                        </span>
                        <span className="text-muted-foreground tabular-nums">
                          {formatDuration(m.media_duration_sec)}
                        </span>
                      </button>
                    ))}
                  </div>
                )
              ) : starredMessages.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted-foreground space-y-1.5">
                  <Star className="w-6 h-6 mx-auto opacity-50" />
                  <p>Star important messages to find them quickly here.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {starredMessages.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => jumpToMessage(m.id)}
                      className="w-full text-left rounded-lg border border-border p-2.5 hover:bg-muted/40 transition-colors space-y-1"
                    >
                      <p className="text-xs text-foreground line-clamp-2">{m.body}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {formatShortTime(m.created_at)}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </ScrollArea>
        </aside>
      )}

      {activeConversation && (
        <ScheduleMeetingDialog
          open={meetingDialogOpen}
          onOpenChange={setMeetingDialogOpen}
          conversationId={activeConversation.id}
          recipientName={recipientName}
          sending={sending}
          initialCallType={meetingInitialCallType}
          initialWhenMode={meetingInitialWhenMode}
          onCreateMeeting={(meeting) =>
            onSendMeetingInvite({
              conversationId: activeConversation.id,
              recipientId: activeConversation.otherUserId,
              meeting,
              replyToMessageId: replyToMsg?.id ?? null,
            })
          }
        />
      )}

      <Dialog open={zoomImageUrl !== null} onOpenChange={(open) => !open && setZoomImageUrl(null)}>
        <DialogContent className="sm:max-w-3xl p-2 bg-background">
          <DialogTitle className="sr-only">Shared photo</DialogTitle>
          {zoomImageUrl && (
            <img
              src={zoomImageUrl}
              alt="Full size shared photo"
              className="max-h-[80vh] w-auto mx-auto rounded-lg object-contain"
            />
          )}
        </DialogContent>
      </Dialog>

      <ReportDialog target={reportTarget} onOpenChange={(open) => !open && setReportTarget(null)} />
    </div>
  );
}
