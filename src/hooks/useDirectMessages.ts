import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth, useUser } from "@clerk/react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/components/ui/use-toast";
import { useClerkTokenReady } from "@/integrations/supabase/clerkToken";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { isMissingRelationError, type SocialMemberProfile } from "@/hooks/useSocialGraph";
import { verifyContentBeforeSend } from "@/lib/contentSafety";

export type ConversationStatus = "pending" | "accepted" | "declined";
export type DirectMessageType = "text" | "image" | "voice" | "meeting" | "document";
export type MeetingRsvpStatus = "accepted" | "declined" | "tentative";
export type MessageTickState = "sent" | "delivered" | "read";

export interface ConversationFlags {
  muted: boolean;
  archived: boolean;
}

export const CHAT_FLAGS_EVENT = "ideahub:chat-flags-updated";

const PENDING_REQUEST_EXPIRY_MS = 14 * 24 * 60 * 60 * 1000;
const DECLINED_REQUEST_EXPIRY_MS = 3 * 24 * 60 * 60 * 1000;

export function getChatFlagsStorageKey(userId: string): string {
  return `ideahub_chat_flags_v1_${userId}`;
}

export function readChatFlagsMap(userId: string | null | undefined): Record<string, ConversationFlags> {
  if (!userId) return {};
  try {
    const raw = localStorage.getItem(getChatFlagsStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<ConversationFlags>>;
    const result: Record<string, ConversationFlags> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v === "object") {
        result[k] = {
          muted: Boolean(v.muted),
          archived: Boolean(v.archived),
        };
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function updateChatFlagStorage(
  userId: string,
  conversationId: string,
  patch: Partial<ConversationFlags>,
): Record<string, ConversationFlags> {
  const current = readChatFlagsMap(userId);
  const prev = current[conversationId] ?? { muted: false, archived: false };
  const nextFlag: ConversationFlags = {
    muted: patch.muted ?? prev.muted,
    archived: patch.archived ?? prev.archived,
  };
  const next = { ...current };
  if (!nextFlag.muted && !nextFlag.archived) {
    delete next[conversationId];
  } else {
    next[conversationId] = nextFlag;
  }
  try {
    localStorage.setItem(getChatFlagsStorageKey(userId), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(CHAT_FLAGS_EVENT, { detail: { userId } }));
  } catch {
    // Ignore storage restriction
  }
  return next;
}

export function computeMessageTickState(params: {
  senderId: string | null | undefined;
  currentUserId: string | null | undefined;
  recipientId: string | null | undefined;
  readAt: string | null | undefined;
  onlineUserIds?: Set<string>;
  lastSeenOnlineAtMs?: number;
  messageCreatedAt?: string;
}): MessageTickState | null {
  if (!params.currentUserId || !params.senderId || params.senderId !== params.currentUserId) {
    return null;
  }
  if (params.readAt) return "read";
  if (params.recipientId && params.onlineUserIds?.has(params.recipientId)) {
    return "delivered";
  }
  if (params.lastSeenOnlineAtMs && params.messageCreatedAt) {
    const createdMs = Date.parse(params.messageCreatedAt);
    if (Number.isFinite(createdMs) && params.lastSeenOnlineAtMs >= createdMs) {
      return "delivered";
    }
  }
  return "sent";
}

export interface MeetingInviteData {
  title: string;
  starts_at: string;
  duration_min: number;
  call_type: "video" | "audio";
  room_url: string;
  community_id?: string;
  community_name?: string;
  notes?: string;
  rsvps?: Record<string, MeetingRsvpStatus>;
}

export interface DirectConversationRow {
  id: string;
  participant_a: string;
  participant_b: string;
  status: ConversationStatus;
  requested_by: string | null;
  request_note: string | null;
  accepted_at: string | null;
  declined_at: string | null;
  last_message_text: string | null;
  last_message_at: string;
  last_message_sender_id: string | null;
}

export interface DirectConversationItem extends DirectConversationRow {
  otherUserId: string;
  otherProfile: SocialMemberProfile | null;
  unreadCount: number;
  isMuted: boolean;
  isArchived: boolean;
  lastMessageReadAt: string | null;
  lastMessageCreatedAt: string | null;
  lastMessageTick: MessageTickState | null;
}

export interface SharedQuestionPreview {
  id: string;
  title: string;
  topic: string;
  answers_count: number;
  upvotes_count: number;
}

export interface DirectMessageItem {
  id: string;
  conversation_id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  message_type: DirectMessageType;
  media_path: string | null;
  media_mime: string | null;
  media_duration_sec: number | null;
  media_name: string | null;
  media_size_bytes: number | null;
  meeting_data: MeetingInviteData | null;
  shared_question_id: string | null;
  shared_question?: SharedQuestionPreview | null;
  reply_to_message_id: string | null;
  reactions: Record<string, string[]>;
  starred_by: string[];
  read_at: string | null;
  created_at: string;
}

const IMAGE_EXT_MAP: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const AUDIO_EXT_MAP: Record<string, string> = {
  "audio/webm": "webm",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/mpeg": "mp3",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
};

const DOCUMENT_MIME_EXT_MAP: Record<string, string> = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "text/plain": "txt",
  "text/csv": "csv",
  "application/rtf": "rtf",
  "application/zip": "zip",
  "application/x-zip-compressed": "zip",
};

const DOCUMENT_EXT_MIME_MAP: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
  csv: "text/csv",
  rtf: "application/rtf",
  zip: "application/zip",
};

const MAX_DM_MEDIA_BYTES = 10 * 1024 * 1024;
const MAX_DM_DOC_BYTES = 25 * 1024 * 1024;

function normalizeMime(mime: string): string {
  return mime.split(";")[0].trim().toLowerCase();
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  if (err && typeof err === "object") {
    const obj = err as {
      message?: unknown;
      details?: unknown;
      hint?: unknown;
      error_description?: unknown;
    };
    const msg =
      typeof obj.message === "string" && obj.message.trim()
        ? obj.message.trim()
        : typeof obj.error_description === "string" && obj.error_description.trim()
          ? obj.error_description.trim()
          : "";
    if (msg) return msg;
  }
  return fallback;
}

function sanitizeDocumentName(rawName: string): string {
  const cleaned = rawName.replace(/[^\w.\- ()]/g, "_").trim();
  return cleaned.slice(0, 180) || "document";
}

function normalizeReactions(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, string[]> = {};
  for (const [emoji, list] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(list)) {
      const users = list.filter((x): x is string => typeof x === "string" && x.length > 0);
      if (users.length > 0) result[emoji] = users;
    }
  }
  return result;
}

function normalizeMessage(raw: Record<string, unknown>): DirectMessageItem {
  const mt = raw.message_type;
  const message_type: DirectMessageType =
    mt === "image" || mt === "voice" || mt === "meeting" || mt === "document" ? mt : "text";
  const starredRaw = raw.starred_by;
  const starred_by = Array.isArray(starredRaw)
    ? starredRaw.filter((x): x is string => typeof x === "string")
    : [];

  return {
    id: String(raw.id),
    conversation_id: String(raw.conversation_id),
    sender_id: String(raw.sender_id),
    recipient_id: String(raw.recipient_id),
    body: String(raw.body ?? ""),
    message_type,
    media_path: (raw.media_path as string | null) ?? null,
    media_mime: (raw.media_mime as string | null) ?? null,
    media_duration_sec:
      typeof raw.media_duration_sec === "number" ? raw.media_duration_sec : null,
    media_name: (raw.media_name as string | null) ?? null,
    media_size_bytes:
      typeof raw.media_size_bytes === "number" ? raw.media_size_bytes : null,
    meeting_data: (raw.meeting_data as MeetingInviteData | null) ?? null,
    shared_question_id: (raw.shared_question_id as string | null) ?? null,
    reply_to_message_id: (raw.reply_to_message_id as string | null) ?? null,
    reactions: normalizeReactions(raw.reactions),
    starred_by,
    read_at: (raw.read_at as string | null) ?? null,
    created_at: String(raw.created_at),
  };
}

function normalizeConversation(raw: Record<string, unknown>): DirectConversationRow {
  const s = raw.status;
  const status: ConversationStatus =
    s === "accepted" || s === "declined" ? s : "pending";
  return {
    id: String(raw.id),
    participant_a: String(raw.participant_a),
    participant_b: String(raw.participant_b),
    status,
    requested_by: (raw.requested_by as string | null) ?? null,
    request_note: (raw.request_note as string | null) ?? null,
    accepted_at: (raw.accepted_at as string | null) ?? null,
    declined_at: (raw.declined_at as string | null) ?? null,
    last_message_text: (raw.last_message_text as string | null) ?? null,
    last_message_at: String(raw.last_message_at),
    last_message_sender_id: (raw.last_message_sender_id as string | null) ?? null,
  };
}

const MESSAGE_SELECT =
  "id, conversation_id, sender_id, recipient_id, body, message_type, media_path, media_mime, media_duration_sec, media_name, media_size_bytes, meeting_data, shared_question_id, reply_to_message_id, reactions, starred_by, read_at, created_at";

const CONVO_SELECT =
  "id, participant_a, participant_b, status, requested_by, request_note, accepted_at, declined_at, last_message_text, last_message_at, last_message_sender_id";

export interface DirectMessagePrivacyOptions {
  showOnlineStatus?: boolean;
  readReceiptsEnabled?: boolean;
}

export function useDirectMessages(
  activeConversationId?: string | null,
  options?: DirectMessagePrivacyOptions,
) {
  const { user, isLoaded, isSignedIn } = useUser();
  const { getToken } = useAuth();
  const viewerIsAdmin = useIsAdmin();
  const tokenReady = useClerkTokenReady();
  const { toast } = useToast();
  const userId = user?.id ?? null;
  const showOnlineStatus = options?.showOnlineStatus ?? true;
  const readReceiptsEnabled = options?.readReceiptsEnabled ?? true;

  const [rawConversations, setRawConversations] = useState<DirectConversationRow[]>([]);
  const [profilesMap, setProfilesMap] = useState<Record<string, SocialMemberProfile>>({});
  const [unreadMap, setUnreadMap] = useState<Record<string, number>>({});
  const [latestOutgoingByConvo, setLatestOutgoingByConvo] = useState<
    Record<string, { id: string; read_at: string | null; created_at: string }>
  >({});
  const [chatFlagsMap, setChatFlagsMap] = useState<Record<string, ConversationFlags>>(() =>
    readChatFlagsMap(userId),
  );
  const [peerLastSeenAtMap, setPeerLastSeenAtMap] = useState<Record<string, number>>({});
  const [messages, setMessages] = useState<DirectMessageItem[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [respondingRequestId, setRespondingRequestId] = useState<string | null>(null);
  const [deletingConversationId, setDeletingConversationId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);

  // Track conversations viewed while read receipts are disabled so unread badge stays cleared locally
  const locallyReadConvoIdsRef = useRef<Set<string>>(new Set());

  // Realtime Presence: online members & live typing indicators
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [typingFromUserIds, setTypingFromUserIds] = useState<Set<string>>(new Set());
  const presenceChannelRef = useRef<RealtimeChannel | null>(null);

  // Sync per-conversation mute/archive flags across tabs & Profile actions
  useEffect(() => {
    setChatFlagsMap(readChatFlagsMap(userId));
    if (!userId) return;
    const onFlagsUpdated = () => {
      setChatFlagsMap(readChatFlagsMap(userId));
    };
    window.addEventListener(CHAT_FLAGS_EVENT, onFlagsUpdated);
    window.addEventListener("storage", onFlagsUpdated);
    return () => {
      window.removeEventListener(CHAT_FLAGS_EVENT, onFlagsUpdated);
      window.removeEventListener("storage", onFlagsUpdated);
    };
  }, [userId]);

  const toggleMuteConversation = useCallback(
    (conversationId: string) => {
      if (!userId || !conversationId) return false;
      const cur = readChatFlagsMap(userId)[conversationId]?.muted ?? false;
      const next = updateChatFlagStorage(userId, conversationId, { muted: !cur });
      setChatFlagsMap(next);
      toast({
        title: !cur ? "Notifications muted" : "Notifications unmuted",
        description: !cur
          ? "Alerts for this conversation are muted."
          : "You will receive notifications for this chat again.",
      });
      return !cur;
    },
    [userId, toast],
  );

  const toggleArchiveConversation = useCallback(
    (conversationId: string) => {
      if (!userId || !conversationId) return false;
      const cur = readChatFlagsMap(userId)[conversationId]?.archived ?? false;
      const next = updateChatFlagStorage(userId, conversationId, { archived: !cur });
      setChatFlagsMap(next);
      toast({
        title: !cur ? "Chat archived" : "Chat unarchived",
        description: !cur
          ? "Moved to Archived chats. You can restore it anytime."
          : "Moved back to your main chat list.",
      });
      return !cur;
    },
    [userId, toast],
  );

  const fetchSharedQuestionsMap = useCallback(async (questionIds: string[]) => {
    const uniqueIds = Array.from(new Set(questionIds.filter(Boolean)));
    if (uniqueIds.length === 0) return {} as Record<string, SharedQuestionPreview>;
    const { data } = await supabase
      .from("qa_questions")
      .select("id, title, topic, answers_count, upvotes_count")
      .in("id", uniqueIds);
    const map: Record<string, SharedQuestionPreview> = {};
    for (const q of (data ?? []) as SharedQuestionPreview[]) {
      map[q.id] = q;
    }
    return map;
  }, []);

  const loadConversations = useCallback(async () => {
    if (!isLoaded) return;
    if (!isSignedIn || !userId) {
      setRawConversations([]);
      setUnreadMap({});
      setError(null);
      setSchemaMissing(false);
      setLoadingConversations(false);
      return;
    }
    if (!tokenReady) return;

    setError(null);
    try {
      const [
        { data: convos, error: convosErr },
        { data: unreadRows, error: unreadErr },
        { data: recentSentRows },
      ] = await Promise.all([
        supabase
          .from("direct_conversations")
          .select(CONVO_SELECT)
          .or(`participant_a.eq.${userId},participant_b.eq.${userId}`)
          .order("last_message_at", { ascending: false }),
        supabase
          .from("direct_messages")
          .select("conversation_id, reply_to_message_id")
          .eq("recipient_id", userId)
          .is("read_at", null),
        supabase
          .from("direct_messages")
          .select("id, conversation_id, read_at, created_at")
          .eq("sender_id", userId)
          .order("created_at", { ascending: false })
          .limit(200),
      ]);

      if (convosErr || unreadErr) {
        const firstErr = convosErr || unreadErr;
        if (isMissingRelationError(firstErr)) {
          setSchemaMissing(true);
          setError("Messaging database tables are not applied in Supabase yet.");
        } else {
          setError(firstErr?.message ?? "Could not load conversations");
        }
        return;
      }

      setSchemaMissing(false);
      const nowMs = Date.now();
      const allNormalized = (convos ?? []).map((c) =>
        normalizeConversation(c as unknown as Record<string, unknown>),
      );

      // Automatically clean up long-unaccepted or declined requests
      const expiredIds: string[] = [];
      const convoList = allNormalized.filter((c) => {
        if (c.status === "pending") {
          const ts = Date.parse(c.last_message_at);
          if (Number.isFinite(ts) && nowMs - ts > PENDING_REQUEST_EXPIRY_MS) {
            expiredIds.push(c.id);
            return false;
          }
        } else if (c.status === "declined") {
          const ts = Date.parse(c.declined_at || c.last_message_at);
          if (Number.isFinite(ts) && nowMs - ts > DECLINED_REQUEST_EXPIRY_MS) {
            expiredIds.push(c.id);
            return false;
          }
        }
        return true;
      });

      if (expiredIds.length > 0) {
        for (const expId of expiredIds) {
          void supabase.rpc("delete_direct_conversation", { p_conversation_id: expId });
        }
      }

      setRawConversations(convoList);

      const latestSentMap: Record<string, { id: string; read_at: string | null; created_at: string }> = {};
      for (const row of (recentSentRows ?? []) as Array<{
        id: string;
        conversation_id: string;
        read_at: string | null;
        created_at: string;
      }>) {
        if (!latestSentMap[row.conversation_id]) {
          latestSentMap[row.conversation_id] = {
            id: row.id,
            read_at: row.read_at,
            created_at: row.created_at,
          };
        }
      }
      setLatestOutgoingByConvo(latestSentMap);

      const counts: Record<string, number> = {};
      for (const row of unreadRows ?? []) {
        if (!locallyReadConvoIdsRef.current.has(row.conversation_id)) {
          counts[row.conversation_id] = (counts[row.conversation_id] ?? 0) + 1;
        }
      }
      setUnreadMap(counts);

      const peerIds = Array.from(
        new Set(
          convoList.map((c) => (c.participant_a === userId ? c.participant_b : c.participant_a)),
        ),
      );

      if (peerIds.length > 0) {
        const { data: profiles } = await supabase
          .from("public_profiles")
          .select(
            "user_id, display_name, avatar_url, background, about_me, expertise, location, is_admin",
          )
          .in("user_id", peerIds);
        if (profiles) {
          setProfilesMap((prev) => {
            const next = { ...prev };
            for (const p of profiles as SocialMemberProfile[]) {
              if (p.user_id) next[p.user_id] = p;
            }
            return next;
          });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load conversations");
      console.error("[useDirectMessages] loadConversations failed", err);
    } finally {
      setLoadingConversations(false);
    }
  }, [isLoaded, isSignedIn, tokenReady, userId]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  // Presence channel for online status + live typing indicator
  useEffect(() => {
    if (!userId || !tokenReady) {
      setOnlineUserIds(new Set());
      setTypingFromUserIds(new Set());
      presenceChannelRef.current = null;
      return;
    }

    const channel = supabase.channel("dm-presence-global", {
      config: { presence: { key: userId } },
    });

    const syncPresenceState = () => {
      const state = channel.presenceState<{
        user_id?: string;
        online?: boolean;
        typing_to?: string | null;
      }>();
      const nextOnline = new Set<string>();
      const nextTyping = new Set<string>();
      for (const [key, presences] of Object.entries(state)) {
        for (const p of presences) {
          const uid = p.user_id || key;
          if (uid && uid !== userId) {
            if (p.online !== false) {
              nextOnline.add(uid);
            }
            if (p.typing_to === userId) {
              nextTyping.add(uid);
            }
          }
        }
      }
      setOnlineUserIds(nextOnline);
      setTypingFromUserIds(nextTyping);
      if (nextOnline.size > 0) {
        const seenNow = Date.now();
        setPeerLastSeenAtMap((prev) => {
          const updated = { ...prev };
          for (const uid of nextOnline) {
            updated[uid] = seenNow;
          }
          return updated;
        });
      }
    };

    channel
      .on("presence", { event: "sync" }, syncPresenceState)
      .on("presence", { event: "join" }, syncPresenceState)
      .on("presence", { event: "leave" }, syncPresenceState)
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({
            user_id: userId,
            online: showOnlineStatus,
            online_at: new Date().toISOString(),
            typing_to: null,
          });
        }
      });

    presenceChannelRef.current = channel;

    return () => {
      presenceChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [userId, tokenReady, showOnlineStatus]);

  const setTypingTo = useCallback(
    (recipientId: string | null) => {
      const ch = presenceChannelRef.current;
      if (!ch || !userId) return;
      void ch.track({
        user_id: userId,
        online: showOnlineStatus,
        online_at: new Date().toISOString(),
        typing_to: recipientId,
      });
    },
    [userId, showOnlineStatus],
  );

  const markConversationRead = useCallback(
    async (conversationId: string) => {
      if (!userId || !tokenReady || !conversationId) return;
      locallyReadConvoIdsRef.current.add(conversationId);
      setUnreadMap((prev) => ({ ...prev, [conversationId]: 0 }));
      if (!readReceiptsEnabled) return;

      const nowIso = new Date().toISOString();
      setMessages((prev) =>
        prev.map((m) =>
          m.conversation_id === conversationId && m.recipient_id === userId && !m.read_at
            ? { ...m, read_at: nowIso }
            : m,
        ),
      );
      await supabase
        .from("direct_messages")
        .update({ read_at: nowIso })
        .eq("conversation_id", conversationId)
        .eq("recipient_id", userId)
        .is("read_at", null);
    },
    [userId, tokenReady, readReceiptsEnabled],
  );

  const loadMessagesForConversation = useCallback(
    async (conversationId: string, showSpinner = true) => {
      if (!userId || !tokenReady || !conversationId) return;
      if (showSpinner) setLoadingMessages(true);
      try {
        const { data, error: msgErr } = await supabase
          .from("direct_messages")
          .select(MESSAGE_SELECT)
          .eq("conversation_id", conversationId)
          .order("created_at", { ascending: true })
          .limit(300);

        if (msgErr) throw msgErr;

        const rows = (data ?? []).map((r) =>
          normalizeMessage(r as unknown as Record<string, unknown>),
        );
        const qMap = await fetchSharedQuestionsMap(
          rows.map((r) => r.shared_question_id || "").filter(Boolean),
        );

        setMessages(
          rows.map((r) => ({
            ...r,
            shared_question: r.shared_question_id ? (qMap[r.shared_question_id] ?? null) : null,
          })),
        );
        void markConversationRead(conversationId);
      } catch (err) {
        const typedErr = err as { code?: string; message?: string };
        if (isMissingRelationError(typedErr)) {
          setSchemaMissing(true);
        } else {
          console.error("[useDirectMessages] loadMessages failed", err);
        }
      } finally {
        if (showSpinner) setLoadingMessages(false);
      }
    },
    [userId, tokenReady, fetchSharedQuestionsMap, markConversationRead],
  );

  useEffect(() => {
    if (!userId || !tokenReady || !activeConversationId) {
      if (!activeConversationId) setMessages([]);
      return;
    }
    void loadMessagesForConversation(activeConversationId, true);
  }, [userId, tokenReady, activeConversationId, loadMessagesForConversation]);

  useEffect(() => {
    if (!userId || !tokenReady) return;
    const onFocus = () => {
      void loadConversations();
      if (activeConversationId) {
        void loadMessagesForConversation(activeConversationId, false);
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [userId, tokenReady, activeConversationId, loadConversations, loadMessagesForConversation]);

  useEffect(() => {
    if (!userId || !tokenReady || schemaMissing) return;

    const channel = supabase
      .channel(`dm-realtime-${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "direct_messages" },
        async (payload) => {
          const raw = payload.new as Record<string, unknown> | null;
          if (!raw) return;
          const msg = normalizeMessage(raw);
          if (msg.sender_id !== userId && msg.recipient_id !== userId) return;

          let hydrated = msg;
          if (msg.shared_question_id) {
            const qMap = await fetchSharedQuestionsMap([msg.shared_question_id]);
            hydrated = { ...msg, shared_question: qMap[msg.shared_question_id] ?? null };
          }

          if (msg.conversation_id === activeConversationId) {
            setMessages((prev) => {
              if (prev.some((existing) => existing.id === hydrated.id)) return prev;
              return [...prev, hydrated];
            });
            if (msg.recipient_id === userId) {
              void markConversationRead(msg.conversation_id);
            }
          } else if (msg.recipient_id === userId) {
            setUnreadMap((prev) => ({
              ...prev,
              [msg.conversation_id]: (prev[msg.conversation_id] ?? 0) + 1,
            }));
          }

          void loadConversations();
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "direct_messages" },
        (payload) => {
          const raw = payload.new as Record<string, unknown> | null;
          if (!raw) return;
          const updated = normalizeMessage(raw);
          if (updated.sender_id !== userId && updated.recipient_id !== userId) return;
          if (updated.sender_id === userId) {
            setLatestOutgoingByConvo((prev) => {
              const cur = prev[updated.conversation_id];
              if (!cur || cur.id === updated.id) {
                return {
                  ...prev,
                  [updated.conversation_id]: {
                    id: updated.id,
                    read_at: updated.read_at,
                    created_at: updated.created_at,
                  },
                };
              }
              return prev;
            });
          }
          if (updated.conversation_id === activeConversationId) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === updated.id
                  ? {
                      ...m,
                      read_at: updated.read_at,
                      meeting_data: updated.meeting_data,
                      reactions: updated.reactions,
                      starred_by: updated.starred_by,
                    }
                  : m,
              ),
            );
          }
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "direct_messages" },
        (payload) => {
          const deleted = payload.old as { id?: string; conversation_id?: string } | null;
          if (!deleted?.id) return;
          if (!deleted.conversation_id || deleted.conversation_id === activeConversationId) {
            setMessages((prev) => prev.filter((m) => m.id !== deleted.id));
          }
          void loadConversations();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "direct_conversations" },
        () => {
          void loadConversations();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [
    userId,
    tokenReady,
    schemaMissing,
    activeConversationId,
    fetchSharedQuestionsMap,
    loadConversations,
    markConversationRead,
  ]);

  const upsertLocalConversation = useCallback((convo: DirectConversationRow) => {
    setRawConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === convo.id);
      if (idx === -1) return [convo, ...prev];
      const next = [...prev];
      next[idx] = convo;
      return next;
    });
  }, []);

  const openConversationWith = useCallback(
    async (otherUserId: string, requestNote?: string) => {
      if (!userId || !tokenReady || !otherUserId || otherUserId === userId || schemaMissing) {
        return null;
      }
      try {
        // Ensure target profile & admin status are known before opening/creating chat
        let targetProfile = profilesMap[otherUserId];
        if (!targetProfile) {
          const { data: profileData } = await supabase
            .from("public_profiles")
            .select(
              "user_id, display_name, avatar_url, background, about_me, expertise, location, is_admin",
            )
            .eq("user_id", otherUserId)
            .maybeSingle();
          if (profileData) {
            targetProfile = profileData as SocialMemberProfile;
            setProfilesMap((prev) => ({
              ...prev,
              [otherUserId]: targetProfile!,
            }));
          }
        }

        if (targetProfile?.is_admin) {
          toast({
            title: "Follow-only admin account",
            description: "Admin accounts cannot be messaged. You can follow them for updates.",
          });
          return null;
        }

        const noteVal = requestNote?.trim().slice(0, 280) || null;
        if (noteVal) {
          const authToken = await getToken();
          const safety = await verifyContentBeforeSend({ text: noteVal, authToken });
          if (!safety.safe) {
            toast({
              title: "Chat request blocked",
              description: safety.reason || "Remove unwanted or abusive language before sending.",
              variant: "destructive",
            });
            return null;
          }
        }
        // Always pass p_request_note explicitly (even null) to avoid Postgres PGRST203 overload ambiguity
        let { data, error: rpcErr } = await supabase.rpc(
          "get_or_create_direct_conversation",
          { p_other_user_id: otherUserId, p_request_note: noteVal },
        );

        // Fallback if remote schema only defines the 1-arg signature
        if (rpcErr && (rpcErr.code === "PGRST202" || rpcErr.code === "42883")) {
          const retry = await supabase.rpc("get_or_create_direct_conversation", {
            p_other_user_id: otherUserId,
          });
          data = retry.data;
          rpcErr = retry.error;
        }

        // Direct table fallback if RPC fails due to signature/overload mismatch
        if (
          rpcErr &&
          (rpcErr.code === "PGRST203" ||
            rpcErr.code === "PGRST202" ||
            rpcErr.code === "42883" ||
            (rpcErr.message ?? "").includes("Could not choose the best candidate"))
        ) {
          const minId = userId < otherUserId ? userId : otherUserId;
          const maxId = userId < otherUserId ? otherUserId : userId;
          const pair = `${minId}:${maxId}`;
          const { data: existingRow } = await supabase
            .from("direct_conversations")
            .select(CONVO_SELECT)
            .eq("participant_pair", pair)
            .maybeSingle();

          if (existingRow) {
            data = existingRow as never;
            rpcErr = null;
          } else {
            const { data: insertedRow, error: insErr } = await supabase
              .from("direct_conversations")
              .insert({
                participant_a: minId,
                participant_b: maxId,
                participant_pair: pair,
                status: viewerIsAdmin ? "accepted" : "pending",
                accepted_at: viewerIsAdmin ? new Date().toISOString() : null,
                requested_by: userId,
                request_note: noteVal,
                last_message_text:
                  noteVal || (viewerIsAdmin ? "Official IdeaHub+ thread opened" : "Chat request sent"),
                last_message_sender_id: userId,
                last_message_at: new Date().toISOString(),
              } as never)
              .select(CONVO_SELECT)
              .single();

            if (!insErr && insertedRow) {
              data = insertedRow as never;
              rpcErr = null;
            } else if (insErr?.code === "23505") {
              const { data: refetchRow } = await supabase
                .from("direct_conversations")
                .select(CONVO_SELECT)
                .eq("participant_pair", pair)
                .maybeSingle();
              if (refetchRow) {
                data = refetchRow as never;
                rpcErr = null;
              }
            } else if (insErr) {
              rpcErr = insErr;
            }
          }
        }

        if (rpcErr) throw rpcErr;
        if (!data) return null;

        const convo = normalizeConversation(data as unknown as Record<string, unknown>);
        upsertLocalConversation(convo);
        return convo;
      } catch (err) {
        const typedErr = err as { code?: string; message?: string };
        if (isMissingRelationError(typedErr)) {
          setSchemaMissing(true);
          return null;
        }
        toast({
          title: "Cannot open conversation",
          description: extractErrorMessage(err, "Messaging is unavailable right now."),
          variant: "destructive",
        });
        return null;
      }
    },
    [userId, tokenReady, schemaMissing, profilesMap, viewerIsAdmin, upsertLocalConversation, toast],
  );

  const respondToChatRequest = useCallback(
    async (conversationId: string, accept: boolean) => {
      if (!userId || !tokenReady || !conversationId) return null;
      setRespondingRequestId(conversationId);
      try {
        let { data, error: rpcErr } = await supabase.rpc("respond_to_chat_request", {
          p_conversation_id: conversationId,
          p_accept: accept,
        });

        if (rpcErr && (rpcErr.code === "PGRST202" || rpcErr.code === "42883")) {
          const nowIso = new Date().toISOString();
          const direct = await supabase
            .from("direct_conversations")
            .update({
              status: accept ? "accepted" : "declined",
              accepted_at: accept ? nowIso : null,
              declined_at: accept ? null : nowIso,
              last_message_text: accept ? "Chat request accepted" : "Chat request sent",
              last_message_at: nowIso,
            } as never)
            .eq("id", conversationId)
            .select(CONVO_SELECT)
            .single();
          data = direct.data as never;
          rpcErr = direct.error;
        }

        if (rpcErr) throw rpcErr;
        if (!data) return null;

        const updated = normalizeConversation(data as unknown as Record<string, unknown>);
        upsertLocalConversation(updated);
        toast({
          title: accept ? "Chat request accepted" : "Chat request hidden",
          description: accept
            ? "You can now send messages, images, voice notes, and schedule meetings."
            : "The sender will not see a decline notice, and unanswered requests auto-delete after inactivity.",
        });
        return updated;
      } catch (err) {
        toast({
          title: "Could not update chat request",
          description: extractErrorMessage(err, "Please try again."),
          variant: "destructive",
        });
        return null;
      } finally {
        setRespondingRequestId(null);
      }
    },
    [userId, tokenReady, upsertLocalConversation, toast],
  );

  const insertMessageRow = useCallback(
    async (payload: {
      conversation_id: string;
      sender_id: string;
      recipient_id: string;
      body: string;
      message_type: DirectMessageType;
      media_path?: string | null;
      media_mime?: string | null;
      media_duration_sec?: number | null;
      media_name?: string | null;
      media_size_bytes?: number | null;
      meeting_data?: MeetingInviteData | null;
      shared_question_id?: string | null;
      reply_to_message_id?: string | null;
    }) => {
      const { data, error: insErr } = await supabase
        .from("direct_messages")
        .insert({
          conversation_id: payload.conversation_id,
          sender_id: payload.sender_id,
          recipient_id: payload.recipient_id,
          body: payload.body,
          message_type: payload.message_type,
          media_path: payload.media_path ?? null,
          media_mime: payload.media_mime ?? null,
          media_duration_sec: payload.media_duration_sec ?? null,
          media_name: payload.media_name ?? null,
          media_size_bytes: payload.media_size_bytes ?? null,
          meeting_data: (payload.meeting_data ?? null) as never,
          shared_question_id: payload.shared_question_id ?? null,
          reply_to_message_id: payload.reply_to_message_id ?? null,
        })
        .select(MESSAGE_SELECT)
        .single();

      if (insErr) throw insErr;
      let inserted = normalizeMessage(data as unknown as Record<string, unknown>);
      if (inserted.shared_question_id) {
        const qMap = await fetchSharedQuestionsMap([inserted.shared_question_id]);
        inserted = { ...inserted, shared_question: qMap[inserted.shared_question_id] ?? null };
      }
      setMessages((prev) => {
        if (prev.some((m) => m.id === inserted.id)) return prev;
        return [...prev, inserted];
      });
      setTypingTo(null);
      void loadConversations();
      return inserted;
    },
    [fetchSharedQuestionsMap, loadConversations, setTypingTo],
  );

  const sendMessage = useCallback(
    async ({
      conversationId,
      recipientId,
      body,
      sharedQuestionId,
      replyToMessageId,
    }: {
      conversationId: string;
      recipientId: string;
      body: string;
      sharedQuestionId?: string | null;
      replyToMessageId?: string | null;
    }) => {
      const trimmed = body.trim();
      if (!userId || !tokenReady || !conversationId || !recipientId || !trimmed) return false;
      const authToken = await getToken();
      const safety = await verifyContentBeforeSend({ text: trimmed, authToken });
      if (!safety.safe) {
        toast({
          title: "Message blocked",
          description: safety.reason || "Remove unwanted or abusive content before sending.",
          variant: "destructive",
        });
        return false;
      }
      setSending(true);
      try {
        await insertMessageRow({
          conversation_id: conversationId,
          sender_id: userId,
          recipient_id: recipientId,
          body: trimmed,
          message_type: "text",
          shared_question_id: sharedQuestionId ?? null,
          reply_to_message_id: replyToMessageId ?? null,
        });
        return true;
      } catch (err) {
        const typedErr = err as { code?: string; message?: string };
        if (isMissingRelationError(typedErr)) {
          setSchemaMissing(true);
          return false;
        }
        toast({
          title: "Message not sent",
          description: extractErrorMessage(
            err,
            "Messages can only be sent after the recipient accepts your chat request.",
          ),
          variant: "destructive",
        });
        return false;
      } finally {
        setSending(false);
      }
    },
    [userId, tokenReady, insertMessageRow, toast],
  );

  const sendImageMessage = useCallback(
    async ({
      conversationId,
      recipientId,
      file,
      caption,
      replyToMessageId,
    }: {
      conversationId: string;
      recipientId: string;
      file: File;
      caption?: string;
      replyToMessageId?: string | null;
    }) => {
      if (!userId || !tokenReady || !conversationId || !recipientId) return false;
      const mime = normalizeMime(file.type);
      const ext = IMAGE_EXT_MAP[mime];
      if (!ext) {
        toast({
          title: "Unsupported image format",
          description: "Please upload a JPG, PNG, WebP, or GIF image.",
          variant: "destructive",
        });
        return false;
      }
      if (file.size > MAX_DM_MEDIA_BYTES) {
        toast({
          title: "Image too large",
          description: "Images must be under 10 MB.",
          variant: "destructive",
        });
        return false;
      }

      const authToken = await getToken();
      const safety = await verifyContentBeforeSend({
        text: caption?.trim() || "",
        file,
        authToken,
      });
      if (!safety.safe) {
        toast({
          title: "Image blocked",
          description: safety.reason || "This image or caption violates safety rules.",
          variant: "destructive",
        });
        return false;
      }

      setSending(true);
      try {
        const path = `${conversationId}/${userId}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from("dm-media")
          .upload(path, file, { contentType: mime, upsert: false });
        if (uploadErr) throw uploadErr;

        await insertMessageRow({
          conversation_id: conversationId,
          sender_id: userId,
          recipient_id: recipientId,
          body: caption?.trim() || "Photo",
          message_type: "image",
          media_path: path,
          media_mime: mime,
          reply_to_message_id: replyToMessageId ?? null,
        });
        return true;
      } catch (err) {
        toast({
          title: "Could not send image",
          description: extractErrorMessage(err, "Please try again."),
          variant: "destructive",
        });
        return false;
      } finally {
        setSending(false);
      }
    },
    [userId, tokenReady, insertMessageRow, toast],
  );

  const sendVoiceMessage = useCallback(
    async ({
      conversationId,
      recipientId,
      blob,
      mimeType,
      durationSec,
      replyToMessageId,
    }: {
      conversationId: string;
      recipientId: string;
      blob: Blob;
      mimeType: string;
      durationSec: number;
      replyToMessageId?: string | null;
    }) => {
      if (!userId || !tokenReady || !conversationId || !recipientId) return false;
      const mime = normalizeMime(mimeType) || "audio/webm";
      const ext = AUDIO_EXT_MAP[mime] ?? "webm";
      if (blob.size > MAX_DM_MEDIA_BYTES) {
        toast({
          title: "Voice note too large",
          description: "Voice notes must be under 10 MB.",
          variant: "destructive",
        });
        return false;
      }

      setSending(true);
      try {
        const path = `${conversationId}/${userId}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from("dm-media")
          .upload(path, blob, { contentType: mime, upsert: false });
        if (uploadErr) throw uploadErr;

        const safeDuration = Math.max(1, Math.min(1800, Math.round(durationSec)));
        await insertMessageRow({
          conversation_id: conversationId,
          sender_id: userId,
          recipient_id: recipientId,
          body: `Voice note (${safeDuration}s)`,
          message_type: "voice",
          media_path: path,
          media_mime: mime,
          media_duration_sec: safeDuration,
          reply_to_message_id: replyToMessageId ?? null,
        });
        return true;
      } catch (err) {
        toast({
          title: "Could not send voice note",
          description: extractErrorMessage(err, "Please try again."),
          variant: "destructive",
        });
        return false;
      } finally {
        setSending(false);
      }
    },
    [userId, tokenReady, insertMessageRow, toast],
  );

  const sendDocumentMessage = useCallback(
    async ({
      conversationId,
      recipientId,
      file,
      caption,
      replyToMessageId,
    }: {
      conversationId: string;
      recipientId: string;
      file: File;
      caption?: string;
      replyToMessageId?: string | null;
    }) => {
      if (!userId || !tokenReady || !conversationId || !recipientId) return false;
      const rawExt = file.name.split(".").pop()?.toLowerCase() ?? "";
      const normalizedType = normalizeMime(file.type || "");
      const extFromMime = normalizedType ? DOCUMENT_MIME_EXT_MAP[normalizedType] : undefined;
      const safeExt = extFromMime ?? (DOCUMENT_EXT_MIME_MAP[rawExt] ? rawExt : undefined);
      const safeMime =
        (safeExt ? DOCUMENT_EXT_MIME_MAP[safeExt] : undefined) ||
        (normalizedType && DOCUMENT_MIME_EXT_MAP[normalizedType] ? normalizedType : "");

      if (!safeExt || !safeMime) {
        toast({
          title: "Unsupported document type",
          description:
            "Supported formats: PDF, Word (.doc/.docx), Excel (.xls/.xlsx), PowerPoint (.ppt/.pptx), TXT, CSV, RTF, and ZIP.",
          variant: "destructive",
        });
        return false;
      }

      if (file.size > MAX_DM_DOC_BYTES) {
        toast({
          title: "Document too large",
          description: "Documents must be 25 MB or smaller.",
          variant: "destructive",
        });
        return false;
      }

      const safeFileName = sanitizeDocumentName(file.name);
      const authToken = await getToken();
      const safety = await verifyContentBeforeSend({
        text: caption?.trim() || "",
        file,
        authToken,
      });
      if (!safety.safe) {
        toast({
          title: "Document blocked",
          description: safety.reason || "This document or caption contains unwanted content.",
          variant: "destructive",
        });
        return false;
      }

      setSending(true);
      try {
        const path = `${conversationId}/${userId}/${crypto.randomUUID()}.${safeExt}`;
        const { error: uploadErr } = await supabase.storage
          .from("dm-media")
          .upload(path, file, { contentType: safeMime, upsert: false });
        if (uploadErr) throw uploadErr;

        await insertMessageRow({
          conversation_id: conversationId,
          sender_id: userId,
          recipient_id: recipientId,
          body: caption?.trim() || safeFileName,
          message_type: "document",
          media_path: path,
          media_mime: safeMime,
          media_name: safeFileName,
          media_size_bytes: Math.max(0, Math.round(file.size)),
          reply_to_message_id: replyToMessageId ?? null,
        });
        return true;
      } catch (err) {
        const typedErr = err as { code?: string; message?: string };
        if (isMissingRelationError(typedErr)) {
          setSchemaMissing(true);
        } else {
          toast({
            title: "Could not send document",
            description: extractErrorMessage(err, "Please try again."),
            variant: "destructive",
          });
        }
        return false;
      } finally {
        setSending(false);
      }
    },
    [userId, tokenReady, insertMessageRow, toast],
  );

  const sendMeetingInvite = useCallback(
    async ({
      conversationId,
      recipientId,
      meeting,
      replyToMessageId,
    }: {
      conversationId: string;
      recipientId: string;
      meeting: Omit<MeetingInviteData, "rsvps">;
      replyToMessageId?: string | null;
    }) => {
      if (!userId || !tokenReady || !conversationId || !recipientId) return false;
      const authToken = await getToken();
      const safety = await verifyContentBeforeSend({
        text: `${meeting.title}\n${meeting.notes ?? ""}`,
        authToken,
      });
      if (!safety.safe) {
        toast({
          title: "Meeting invite blocked",
          description: safety.reason || "Remove unwanted language from the meeting title or notes.",
          variant: "destructive",
        });
        return false;
      }
      setSending(true);
      try {
        const meetingData: MeetingInviteData = {
          ...meeting,
          rsvps: { [userId]: "accepted" },
        };
        await insertMessageRow({
          conversation_id: conversationId,
          sender_id: userId,
          recipient_id: recipientId,
          body: `Meeting: ${meeting.title}`,
          message_type: "meeting",
          meeting_data: meetingData,
          reply_to_message_id: replyToMessageId ?? null,
        });
        return true;
      } catch (err) {
        toast({
          title: "Could not send meeting invite",
          description: extractErrorMessage(err, "Please try again."),
          variant: "destructive",
        });
        return false;
      } finally {
        setSending(false);
      }
    },
    [userId, tokenReady, insertMessageRow, toast],
  );

  const respondToMeetingInvite = useCallback(
    async (messageId: string, response: MeetingRsvpStatus) => {
      if (!userId || !tokenReady || !messageId) return false;
      try {
        const { data, error: rpcErr } = await supabase.rpc("respond_to_meeting_invite", {
          p_message_id: messageId,
          p_response: response,
        });
        if (rpcErr) throw rpcErr;
        if (data) {
          const updated = normalizeMessage(data as unknown as Record<string, unknown>);
          setMessages((prev) =>
            prev.map((m) => (m.id === updated.id ? { ...m, meeting_data: updated.meeting_data } : m)),
          );
        }
        return true;
      } catch (err) {
        toast({
          title: "Could not update RSVP",
          description: extractErrorMessage(err, "Please try again."),
          variant: "destructive",
        });
        return false;
      }
    },
    [userId, tokenReady, toast],
  );

  const toggleReaction = useCallback(
    async (messageId: string, emoji: string) => {
      if (!userId || !tokenReady || !messageId || !emoji) return false;
      const previous = messages;
      // Optimistic reaction toggle
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          const nextReactions = { ...m.reactions };
          const list = nextReactions[emoji] ? [...nextReactions[emoji]] : [];
          if (list.includes(userId)) {
            const filtered = list.filter((id) => id !== userId);
            if (filtered.length === 0) delete nextReactions[emoji];
            else nextReactions[emoji] = filtered;
          } else {
            nextReactions[emoji] = [...list, userId];
          }
          return { ...m, reactions: nextReactions };
        }),
      );

      try {
        const { data, error: rpcErr } = await supabase.rpc("toggle_dm_reaction", {
          p_message_id: messageId,
          p_emoji: emoji,
        });
        if (rpcErr) throw rpcErr;
        if (data) {
          const updated = normalizeMessage(data as unknown as Record<string, unknown>);
          setMessages((prev) =>
            prev.map((m) => (m.id === updated.id ? { ...m, reactions: updated.reactions } : m)),
          );
        }
        return true;
      } catch (err) {
        setMessages(previous);
        const typedErr = err as { code?: string; message?: string };
        if (isMissingRelationError(typedErr)) {
          setSchemaMissing(true);
        } else {
          toast({
            title: "Could not update reaction",
            description: extractErrorMessage(err, "Please try again."),
            variant: "destructive",
          });
        }
        return false;
      }
    },
    [userId, tokenReady, messages, toast],
  );

  const toggleStar = useCallback(
    async (messageId: string) => {
      if (!userId || !tokenReady || !messageId) return false;
      const previous = messages;
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          const exists = m.starred_by.includes(userId);
          return {
            ...m,
            starred_by: exists
              ? m.starred_by.filter((id) => id !== userId)
              : [...m.starred_by, userId],
          };
        }),
      );

      try {
        const { data, error: rpcErr } = await supabase.rpc("toggle_dm_star", {
          p_message_id: messageId,
        });
        if (rpcErr) throw rpcErr;
        if (data) {
          const updated = normalizeMessage(data as unknown as Record<string, unknown>);
          setMessages((prev) =>
            prev.map((m) => (m.id === updated.id ? { ...m, starred_by: updated.starred_by } : m)),
          );
        }
        return true;
      } catch (err) {
        setMessages(previous);
        const typedErr = err as { code?: string; message?: string };
        if (isMissingRelationError(typedErr)) {
          setSchemaMissing(true);
        } else {
          toast({
            title: "Could not star message",
            description: extractErrorMessage(err, "Please try again."),
            variant: "destructive",
          });
        }
        return false;
      }
    },
    [userId, tokenReady, messages, toast],
  );

  const deleteMessage = useCallback(
    async (messageId: string) => {
      if (!userId || !messageId) return false;
      const previous = messages;
      const target = messages.find((m) => m.id === messageId);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
      try {
        const { error: delErr } = await supabase
          .from("direct_messages")
          .delete()
          .eq("id", messageId)
          .eq("sender_id", userId);
        if (delErr) throw delErr;
        if (target?.media_path) {
          void supabase.storage.from("dm-media").remove([target.media_path]);
        }
        void loadConversations();
        return true;
      } catch (err) {
        setMessages(previous);
        const typedErr = err as { code?: string; message?: string };
        if (isMissingRelationError(typedErr)) {
          setSchemaMissing(true);
          return false;
        }
        toast({
          title: "Could not delete message",
          description: extractErrorMessage(err, "Please try again."),
          variant: "destructive",
        });
        return false;
      }
    },
    [userId, messages, loadConversations, toast],
  );

  const deleteConversation = useCallback(
    async (conversationId: string) => {
      if (!userId || !tokenReady || !conversationId) return false;
      setDeletingConversationId(conversationId);
      try {
        let { error: rpcErr } = await supabase.rpc("delete_direct_conversation", {
          p_conversation_id: conversationId,
        });
        if (rpcErr && (rpcErr.code === "PGRST202" || rpcErr.code === "42883")) {
          const targetConvo = rawConversations.find((c) => c.id === conversationId);
          if (targetConvo) {
            const nowIso = new Date().toISOString();
            const patch =
              targetConvo.participant_a === userId
                ? { deleted_for_a_at: nowIso }
                : { deleted_for_b_at: nowIso };
            const upd = await supabase
              .from("direct_conversations")
              .update(patch as never)
              .eq("id", conversationId);
            rpcErr = upd.error;
          }
        }
        if (rpcErr) throw rpcErr;

        locallyReadConvoIdsRef.current.delete(conversationId);
        setRawConversations((prev) => prev.filter((c) => c.id !== conversationId));
        setUnreadMap((prev) => {
          const next = { ...prev };
          delete next[conversationId];
          return next;
        });
        if (conversationId === activeConversationId) {
          setMessages([]);
        }
        toast({
          title: "Chat deleted",
          description: "This conversation has been removed from your chat list.",
        });
        return true;
      } catch (err) {
        const typedErr = err as { code?: string; message?: string };
        if (isMissingRelationError(typedErr)) {
          setSchemaMissing(true);
          toast({
            title: "Migration needed",
            description: "Apply the latest SQL migration to enable Delete Chat.",
            variant: "destructive",
          });
          return false;
        }
        toast({
          title: "Could not delete chat",
          description: extractErrorMessage(err, "Please try again."),
          variant: "destructive",
        });
        return false;
      } finally {
        setDeletingConversationId(null);
      }
    },
    [userId, tokenReady, activeConversationId, rawConversations, toast],
  );

  // Keep sidebar outgoing tick synchronized with active thread messages
  const activeLastOutgoing = useMemo(() => {
    if (!userId || !activeConversationId || messages.length === 0) return null;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if (m.conversation_id === activeConversationId && m.sender_id === userId) {
        return { id: m.id, read_at: m.read_at, created_at: m.created_at };
      }
    }
    return null;
  }, [userId, activeConversationId, messages]);

  const conversations: DirectConversationItem[] = useMemo(() => {
    if (!userId) return [];
    return rawConversations.map((c) => {
      const otherUserId = c.participant_a === userId ? c.participant_b : c.participant_a;
      const flags = chatFlagsMap[c.id] ?? { muted: false, archived: false };
      const latestOutgoing =
        c.id === activeConversationId && activeLastOutgoing
          ? activeLastOutgoing
          : latestOutgoingByConvo[c.id];
      const lastReadAt = latestOutgoing?.read_at ?? null;
      const lastCreatedAt = latestOutgoing?.created_at ?? c.last_message_at;
      const lastMessageTick =
        c.last_message_sender_id === userId && c.status === "accepted"
          ? computeMessageTickState({
              senderId: userId,
              currentUserId: userId,
              recipientId: otherUserId,
              readAt: lastReadAt,
              onlineUserIds,
              lastSeenOnlineAtMs: peerLastSeenAtMap[otherUserId],
              messageCreatedAt: lastCreatedAt,
            })
          : null;

      return {
        ...c,
        otherUserId,
        otherProfile: profilesMap[otherUserId] ?? null,
        unreadCount: unreadMap[c.id] ?? 0,
        isMuted: flags.muted,
        isArchived: flags.archived,
        lastMessageReadAt: lastReadAt,
        lastMessageCreatedAt: lastCreatedAt,
        lastMessageTick,
      };
    });
  }, [
    rawConversations,
    userId,
    profilesMap,
    unreadMap,
    chatFlagsMap,
    activeConversationId,
    activeLastOutgoing,
    latestOutgoingByConvo,
    onlineUserIds,
    peerLastSeenAtMap,
  ]);

  const pendingIncomingCount = useMemo(() => {
    if (!userId) return 0;
    return conversations.filter((c) => c.status === "pending" && c.requested_by !== userId).length;
  }, [conversations, userId]);

  const totalUnreadCount = useMemo(
    () =>
      conversations.reduce(
        (sum, c) => sum + (c.isMuted || c.isArchived ? 0 : c.unreadCount),
        0,
      ) + pendingIncomingCount,
    [conversations, pendingIncomingCount],
  );

  return {
    conversations,
    messages,
    totalUnreadCount,
    pendingIncomingCount,
    loadingConversations,
    loadingMessages,
    sending,
    respondingRequestId,
    deletingConversationId,
    error,
    schemaMissing,
    onlineUserIds,
    typingFromUserIds,
    peerLastSeenAtMap,
    setTypingTo,
    openConversationWith,
    respondToChatRequest,
    deleteConversation,
    toggleMuteConversation,
    toggleArchiveConversation,
    sendMessage,
    sendImageMessage,
    sendVoiceMessage,
    sendDocumentMessage,
    sendMeetingInvite,
    respondToMeetingInvite,
    toggleReaction,
    toggleStar,
    deleteMessage,
    markConversationRead,
    refreshConversations: loadConversations,
  };
}

export function useUnreadDmCount() {
  const { user, isSignedIn } = useUser();
  const tokenReady = useClerkTokenReady();
  const userId = user?.id ?? null;
  const [count, setCount] = useState(0);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const refresh = useCallback(async () => {
    if (!isSignedIn || !userId || !tokenReady) {
      if (!isSignedIn) {
        setCount(0);
        setSchemaMissing(false);
      }
      return;
    }
    const [{ count: unread, error: msgErr }, { count: pendingReq, error: reqErr }] =
      await Promise.all([
        supabase
          .from("direct_messages")
          .select("*", { count: "exact", head: true })
          .eq("recipient_id", userId)
          .is("read_at", null),
        supabase
          .from("direct_conversations")
          .select("*", { count: "exact", head: true })
          .or(`participant_a.eq.${userId},participant_b.eq.${userId}`)
          .eq("status", "pending")
          .neq("requested_by", userId),
      ]);

    if (msgErr || reqErr) {
      if (isMissingRelationError(msgErr || reqErr)) {
        setSchemaMissing(true);
      }
      return;
    }
    setSchemaMissing(false);
    setCount((unread ?? 0) + (pendingReq ?? 0));
  }, [isSignedIn, userId, tokenReady]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!userId || !tokenReady || schemaMissing) return;
    const channel = supabase
      .channel(`dm-unread-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "direct_messages",
          filter: `recipient_id=eq.${userId}`,
        },
        () => {
          void refresh();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "direct_conversations",
        },
        () => {
          void refresh();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, tokenReady, schemaMissing, refresh]);

  return count;
}
