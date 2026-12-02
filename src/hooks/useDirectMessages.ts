import { useCallback, useEffect, useMemo, useState } from "react";
import { useUser } from "@clerk/react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/components/ui/use-toast";
import type { SocialMemberProfile } from "@/hooks/useSocialGraph";

export interface DirectConversationItem {
  id: string;
  participant_a: string;
  participant_b: string;
  otherUserId: string;
  otherProfile: SocialMemberProfile | null;
  last_message_text: string | null;
  last_message_at: string;
  last_message_sender_id: string | null;
  unreadCount: number;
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
  shared_question_id: string | null;
  shared_question?: SharedQuestionPreview | null;
  read_at: string | null;
  created_at: string;
}

export function useDirectMessages(activeConversationId?: string | null) {
  const { user, isLoaded, isSignedIn } = useUser();
  const { toast } = useToast();
  const userId = user?.id ?? null;

  const [rawConversations, setRawConversations] = useState<
    Array<{
      id: string;
      participant_a: string;
      participant_b: string;
      last_message_text: string | null;
      last_message_at: string;
      last_message_sender_id: string | null;
    }>
  >([]);
  const [profilesMap, setProfilesMap] = useState<Record<string, SocialMemberProfile>>({});
  const [unreadMap, setUnreadMap] = useState<Record<string, number>>({});
  const [messages, setMessages] = useState<DirectMessageItem[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);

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
      setLoadingConversations(false);
      return;
    }

    try {
      const [{ data: convos }, { data: unreadRows }] = await Promise.all([
        supabase
          .from("direct_conversations")
          .select(
            "id, participant_a, participant_b, last_message_text, last_message_at, last_message_sender_id",
          )
          .or(`participant_a.eq.${userId},participant_b.eq.${userId}`)
          .order("last_message_at", { ascending: false }),
        supabase
          .from("direct_messages")
          .select("conversation_id")
          .eq("recipient_id", userId)
          .is("read_at", null),
      ]);

      const convoList = convos ?? [];
      setRawConversations(convoList);

      const counts: Record<string, number> = {};
      for (const row of unreadRows ?? []) {
        counts[row.conversation_id] = (counts[row.conversation_id] ?? 0) + 1;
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
          .select("user_id, display_name, avatar_url, background, about_me, expertise, location")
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
      console.error("[useDirectMessages] loadConversations failed", err);
    } finally {
      setLoadingConversations(false);
    }
  }, [isLoaded, isSignedIn, userId]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const markConversationRead = useCallback(
    async (conversationId: string) => {
      if (!userId || !conversationId) return;
      const nowIso = new Date().toISOString();
      setUnreadMap((prev) => ({ ...prev, [conversationId]: 0 }));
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
    [userId],
  );

  // Load messages whenever activeConversationId changes
  useEffect(() => {
    if (!userId || !activeConversationId) {
      setMessages([]);
      return;
    }
    let active = true;
    setLoadingMessages(true);
    (async () => {
      try {
        const { data, error } = await supabase
          .from("direct_messages")
          .select(
            "id, conversation_id, sender_id, recipient_id, body, shared_question_id, read_at, created_at",
          )
          .eq("conversation_id", activeConversationId)
          .order("created_at", { ascending: true })
          .limit(200);

        if (!active) return;
        if (error) throw error;

        const rows = (data ?? []) as DirectMessageItem[];
        const qMap = await fetchSharedQuestionsMap(
          rows.map((r) => r.shared_question_id || "").filter(Boolean),
        );
        if (!active) return;

        setMessages(
          rows.map((r) => ({
            ...r,
            shared_question: r.shared_question_id ? (qMap[r.shared_question_id] ?? null) : null,
          })),
        );
        void markConversationRead(activeConversationId);
      } catch (err) {
        console.error("[useDirectMessages] loadMessages failed", err);
      } finally {
        if (active) setLoadingMessages(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [userId, activeConversationId, fetchSharedQuestionsMap, markConversationRead]);

  // Realtime subscription for incoming messages, read receipts, and conversation updates
  useEffect(() => {
    if (!userId) return;

    const channel = supabase
      .channel(`dm-realtime-${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "direct_messages" },
        async (payload) => {
          const msg = payload.new as DirectMessageItem | null;
          if (!msg) return;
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
          const updated = payload.new as DirectMessageItem | null;
          if (!updated) return;
          if (updated.sender_id !== userId && updated.recipient_id !== userId) return;
          if (updated.conversation_id === activeConversationId) {
            setMessages((prev) =>
              prev.map((m) => (m.id === updated.id ? { ...m, read_at: updated.read_at } : m)),
            );
          }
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
    activeConversationId,
    fetchSharedQuestionsMap,
    loadConversations,
    markConversationRead,
  ]);

  const openConversationWith = useCallback(
    async (otherUserId: string) => {
      if (!userId || !otherUserId || otherUserId === userId) return null;
      try {
        const { data, error } = await supabase.rpc("get_or_create_direct_conversation", {
          p_other_user_id: otherUserId,
        });
        if (error) throw error;
        const convo = data as {
          id: string;
          participant_a: string;
          participant_b: string;
          last_message_text: string | null;
          last_message_at: string;
          last_message_sender_id: string | null;
        } | null;

        if (!convo) return null;

        // Fetch profile for peer if not cached
        if (!profilesMap[otherUserId]) {
          const { data: profileData } = await supabase
            .from("public_profiles")
            .select("user_id, display_name, avatar_url, background, about_me, expertise, location")
            .eq("user_id", otherUserId)
            .maybeSingle();
          if (profileData) {
            setProfilesMap((prev) => ({
              ...prev,
              [otherUserId]: profileData as SocialMemberProfile,
            }));
          }
        }

        setRawConversations((prev) => {
          if (prev.some((c) => c.id === convo.id)) return prev;
          return [convo, ...prev];
        });
        return convo;
      } catch (err) {
        toast({
          title: "Cannot open conversation",
          description: err instanceof Error ? err.message : "Messaging is unavailable right now.",
          variant: "destructive",
        });
        return null;
      }
    },
    [userId, profilesMap, toast],
  );

  const sendMessage = useCallback(
    async ({
      conversationId,
      recipientId,
      body,
      sharedQuestionId,
    }: {
      conversationId: string;
      recipientId: string;
      body: string;
      sharedQuestionId?: string | null;
    }) => {
      const trimmed = body.trim();
      if (!userId || !conversationId || !recipientId || !trimmed) return false;
      setSending(true);
      try {
        const { data, error } = await supabase
          .from("direct_messages")
          .insert({
            conversation_id: conversationId,
            sender_id: userId,
            recipient_id: recipientId,
            body: trimmed,
            shared_question_id: sharedQuestionId ?? null,
          })
          .select(
            "id, conversation_id, sender_id, recipient_id, body, shared_question_id, read_at, created_at",
          )
          .single();

        if (error) throw error;
        let inserted = data as DirectMessageItem;
        if (inserted.shared_question_id) {
          const qMap = await fetchSharedQuestionsMap([inserted.shared_question_id]);
          inserted = { ...inserted, shared_question: qMap[inserted.shared_question_id] ?? null };
        }

        setMessages((prev) => {
          if (prev.some((m) => m.id === inserted.id)) return prev;
          return [...prev, inserted];
        });
        void loadConversations();
        return true;
      } catch (err) {
        toast({
          title: "Message not sent",
          description: err instanceof Error ? err.message : "Please try again.",
          variant: "destructive",
        });
        return false;
      } finally {
        setSending(false);
      }
    },
    [userId, fetchSharedQuestionsMap, loadConversations, toast],
  );

  const conversations: DirectConversationItem[] = useMemo(() => {
    if (!userId) return [];
    return rawConversations.map((c) => {
      const otherUserId = c.participant_a === userId ? c.participant_b : c.participant_a;
      return {
        ...c,
        otherUserId,
        otherProfile: profilesMap[otherUserId] ?? null,
        unreadCount: unreadMap[c.id] ?? 0,
      };
    });
  }, [rawConversations, userId, profilesMap, unreadMap]);

  const totalUnreadCount = useMemo(
    () => Object.values(unreadMap).reduce((sum, count) => sum + count, 0),
    [unreadMap],
  );

  return {
    conversations,
    messages,
    totalUnreadCount,
    loadingConversations,
    loadingMessages,
    sending,
    openConversationWith,
    sendMessage,
    markConversationRead,
    refreshConversations: loadConversations,
  };
}

export function useUnreadDmCount() {
  const { user, isSignedIn } = useUser();
  const userId = user?.id ?? null;
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    if (!isSignedIn || !userId) {
      setCount(0);
      return;
    }
    const { count: unread } = await supabase
      .from("direct_messages")
      .select("*", { count: "exact", head: true })
      .eq("recipient_id", userId)
      .is("read_at", null);
    setCount(unread ?? 0);
  }, [isSignedIn, userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!userId) return;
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
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, refresh]);

  return count;
}
