import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useUser } from "@clerk/react";
import { supabase } from "@/integrations/supabase/client";
import { buildAppShareUrl } from "@/lib/appUrl";
import { useToast } from "@/components/ui/use-toast";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowBigDown,
  ArrowBigUp,
  Bookmark,
  Check,
  CheckCircle2,
  Compass,
  Edit3,
  Flag,
  Flame,
  HelpCircle,
  Link2,
  Loader2,
  MessageCircle,
  MessageSquare,
  MoreHorizontal,
  PenSquare,
  Plus,
  Rss,
  Search,
  Send,
  Share2,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { isMissingRelationError, type SocialMemberProfile } from "@/hooks/useSocialGraph";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useClerkTokenReady } from "@/integrations/supabase/clerkToken";
import { useAuth, useUser } from "@clerk/react";
import { ReportDialog, type ReportTarget } from "@/components/safety/ReportDialog";
import { IdeaHubAdminBadge, getEffectiveAvatarUrl } from "@/components/social/IdeaHubAdminBadge";
import {
  checkTextSafety,
  useLiveContentModeration,
  verifyContentBeforeSend,
} from "@/lib/contentSafety";
import { SafetyWarningBanner } from "@/components/safety/SafetyWarningBanner";

const QA_TOPICS = [
  "Tech & Coding",
  "Career & Internships",
  "Academics & Exams",
  "Projects & Startups",
  "Study Tips",
  "General",
] as const;

export interface QaQuestionRow {
  id: string;
  author_id: string;
  title: string;
  body: string;
  topic: string;
  post_type: "question" | "post";
  tags: string[];
  upvotes_count: number;
  downvotes_count: number;
  answers_count: number;
  followers_count: number;
  accepted_answer_id: string | null;
  created_at: string;
}

export interface QaAnswerRow {
  id: string;
  question_id: string;
  author_id: string;
  author_credential: string | null;
  body: string;
  upvotes_count: number;
  downvotes_count: number;
  comments_count: number;
  is_accepted: boolean;
  created_at: string;
}

export interface QaAnswerCommentRow {
  id: string;
  answer_id: string;
  author_id: string;
  body: string;
  created_at: string;
}

export interface QaAnswerRequestRow {
  id: string;
  question_id: string;
  requester_id: string;
  requested_user_id: string;
  status: string;
  created_at: string;
}

interface QuoraQaFeedProps {
  followingIds: Set<string>;
  isFollowing: (userId: string) => boolean;
  onToggleFollow: (userId: string) => Promise<boolean>;
  togglingUserId: string | null;
  profilesById: Record<string, SocialMemberProfile>;
  memberDirectory: SocialMemberProfile[];
  fetchProfilesByIds: (ids: string[]) => Promise<void>;
  onMessageAuthor: (authorId: string) => void;
  onDiscussInChat: (questionId: string) => void;
  selectedQuestionId: string | null;
  onSelectQuestionId: (questionId: string | null) => void;
  schemaMissing?: boolean;
  onSchemaMissingDetected?: () => void;
}

type FeedView = "home" | "following" | "requests" | "bookmarks" | "unanswered";
type SortMode = "latest" | "top" | "discussed";

export function QuoraQaFeed({
  followingIds,
  isFollowing,
  onToggleFollow,
  togglingUserId,
  profilesById,
  memberDirectory,
  fetchProfilesByIds,
  onMessageAuthor,
  onDiscussInChat,
  selectedQuestionId,
  onSelectQuestionId,
  schemaMissing = false,
  onSchemaMissingDetected,
}: QuoraQaFeedProps) {
  const { user, isLoaded, isSignedIn } = useUser();
  const { getToken } = useAuth();
  const viewerIsAdmin = useIsAdmin();
  const tokenReady = useClerkTokenReady();
  const { toast } = useToast();
  const userId = user?.id ?? null;

  const [questions, setQuestions] = useState<QaQuestionRow[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [qaSchemaMissing, setQaSchemaMissing] = useState(false);

  const [questionUpvotes, setQuestionUpvotes] = useState<Set<string>>(new Set());
  const [questionDownvotes, setQuestionDownvotes] = useState<Set<string>>(new Set());
  const [questionFollows, setQuestionFollows] = useState<Set<string>>(new Set());
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  const [followedTopics, setFollowedTopics] = useState<Set<string>>(new Set());

  const [topAnswerByQuestion, setTopAnswerByQuestion] = useState<Record<string, QaAnswerRow>>({});
  const [answersByQuestion, setAnswersByQuestion] = useState<Record<string, QaAnswerRow[]>>({});
  const [answerUpvotes, setAnswerUpvotes] = useState<Set<string>>(new Set());
  const [answerDownvotes, setAnswerDownvotes] = useState<Set<string>>(new Set());
  const [loadingAnswersFor, setLoadingAnswersFor] = useState<string | null>(null);

  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [answerCredentials, setAnswerCredentials] = useState<Record<string, string>>({});
  const [submittingAnswerFor, setSubmittingAnswerFor] = useState<string | null>(null);

  // Comments per answer
  const [expandedCommentsFor, setExpandedCommentsFor] = useState<Set<string>>(new Set());
  const [commentsByAnswer, setCommentsByAnswer] = useState<Record<string, QaAnswerCommentRow[]>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [submittingCommentFor, setSubmittingCommentFor] = useState<string | null>(null);

  // Answer Requests (A2A)
  const [incomingRequests, setIncomingRequests] = useState<QaAnswerRequestRow[]>([]);
  const [sentRequestsByQuestion, setSentRequestsByQuestion] = useState<Record<string, Set<string>>>({});
  const [requestModalQuestion, setRequestModalQuestion] = useState<QaQuestionRow | null>(null);
  const [requestSearch, setRequestSearch] = useState("");
  const [requestBusyUserId, setRequestBusyUserId] = useState<string | null>(null);

  // Navigation, filter & sort
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [topicFilter, setTopicFilter] = useState<string>("All Topics");
  const [feedView, setFeedView] = useState<FeedView>("home");
  const [sortMode, setSortMode] = useState<SortMode>("latest");

  // Ask / Post / Edit Question Dialog
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [composerType, setComposerType] = useState<"question" | "post">("question");
  const [askTitle, setAskTitle] = useState("");
  const [askBody, setAskBody] = useState("");
  const [askTopic, setAskTopic] = useState<string>("Tech & Coding");
  const [askTags, setAskTags] = useState("");
  const [postingQuestion, setPostingQuestion] = useState(false);

  // Edit Answer state
  const [editingAnswer, setEditingAnswer] = useState<QaAnswerRow | null>(null);
  const [editAnswerBody, setEditAnswerBody] = useState("");
  const [editAnswerCredential, setEditAnswerCredential] = useState("");
  const [savingAnswerEdit, setSavingAnswerEdit] = useState(false);

  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  const questionSafety = useLiveContentModeration({
    text: `${askTitle}\n${askBody}\n${askTags}`,
    enabled: composerOpen,
    toastOnFlag: true,
  });
  const editAnswerSafety = useLiveContentModeration({
    text: `${editAnswerCredential}\n${editAnswerBody}`,
    enabled: Boolean(editingAnswer),
    toastOnFlag: true,
  });

  const isSchemaUnavailable = schemaMissing || qaSchemaMissing;
  const myDefaultCredential = userId ? profilesById[userId]?.background || "" : "";

  const loadQuestionsAndMeta = useCallback(async () => {
    if (!isLoaded) return;
    if (!isSignedIn || !userId) {
      setQuestions([]);
      setLoadError(null);
      setQaSchemaMissing(false);
      setLoading(false);
      return;
    }
    if (!tokenReady) return;
    if (schemaMissing) {
      setQuestions([]);
      setLoadError(null);
      setQaSchemaMissing(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError(null);
    try {
      const [
        qRes,
        qUpRes,
        qDownRes,
        qFollowRes,
        bmRes,
        topicFollowRes,
        reqRes,
      ] = await Promise.all([
        supabase
          .from("qa_questions")
          .select(
            "id, author_id, title, body, topic, post_type, tags, upvotes_count, downvotes_count, answers_count, followers_count, accepted_answer_id, created_at",
          )
          .eq("is_hidden", false)
          .order("created_at", { ascending: false })
          .limit(120),
        supabase.from("qa_question_upvotes").select("question_id").eq("user_id", userId),
        supabase.from("qa_question_downvotes").select("question_id").eq("user_id", userId),
        supabase.from("qa_question_follows").select("question_id").eq("user_id", userId),
        supabase.from("qa_bookmarks").select("question_id").eq("user_id", userId),
        supabase.from("qa_topic_follows").select("topic").eq("user_id", userId),
        supabase
          .from("qa_answer_requests")
          .select("id, question_id, requester_id, requested_user_id, status, created_at")
          .or(`requested_user_id.eq.${userId},requester_id.eq.${userId}`),
      ]);

      const firstErr =
        qRes.error ||
        qUpRes.error ||
        qDownRes.error ||
        qFollowRes.error ||
        bmRes.error ||
        topicFollowRes.error ||
        reqRes.error;
      if (firstErr) throw firstErr;

      setQaSchemaMissing(false);
      const list = ((qRes.data ?? []) as unknown as Array<Record<string, unknown>>).map((row) => ({
        id: String(row.id),
        author_id: String(row.author_id),
        title: String(row.title),
        body: String(row.body ?? ""),
        topic: String(row.topic ?? "General"),
        post_type: (row.post_type === "post" ? "post" : "question") as "question" | "post",
        tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
        upvotes_count: Number(row.upvotes_count ?? 0),
        downvotes_count: Number(row.downvotes_count ?? 0),
        answers_count: Number(row.answers_count ?? 0),
        followers_count: Number(row.followers_count ?? 0),
        accepted_answer_id: (row.accepted_answer_id as string | null) ?? null,
        created_at: String(row.created_at),
      }));
      setQuestions(list);
      setQuestionUpvotes(new Set((qUpRes.data ?? []).map((u) => u.question_id)));
      setQuestionDownvotes(new Set((qDownRes.data ?? []).map((d) => d.question_id)));
      setQuestionFollows(new Set((qFollowRes.data ?? []).map((f) => f.question_id)));
      setBookmarkedIds(new Set((bmRes.data ?? []).map((b) => b.question_id)));
      setFollowedTopics(new Set((topicFollowRes.data ?? []).map((t) => t.topic)));

      const allReqs = (reqRes.data ?? []) as QaAnswerRequestRow[];
      setIncomingRequests(
        allReqs.filter((r) => r.requested_user_id === userId && r.status === "pending"),
      );
      const sentMap: Record<string, Set<string>> = {};
      for (const r of allReqs) {
        if (r.requester_id === userId) {
          if (!sentMap[r.question_id]) sentMap[r.question_id] = new Set();
          sentMap[r.question_id].add(r.requested_user_id);
        }
      }
      setSentRequestsByQuestion(sentMap);

      // Fetch inline top answer preview for answered questions (Quora feed signature!)
      const answeredIds = list.filter((q) => q.answers_count > 0).slice(0, 40).map((q) => q.id);
      const profileIds = new Set<string>(list.map((q) => q.author_id));
      allReqs.forEach((r) => profileIds.add(r.requester_id));

      if (answeredIds.length > 0) {
        const { data: topRows } = await supabase
          .from("qa_answers")
          .select(
            "id, question_id, author_id, author_credential, body, upvotes_count, downvotes_count, comments_count, is_accepted, created_at",
          )
          .in("question_id", answeredIds)
          .eq("is_hidden", false)
          .order("is_accepted", { ascending: false })
          .order("upvotes_count", { ascending: false });

        const topMap: Record<string, QaAnswerRow> = {};
        for (const row of (topRows ?? []) as QaAnswerRow[]) {
          if (!topMap[row.question_id]) {
            topMap[row.question_id] = row;
            profileIds.add(row.author_id);
          }
        }
        setTopAnswerByQuestion(topMap);
      } else {
        setTopAnswerByQuestion({});
      }

      if (profileIds.size > 0) {
        void fetchProfilesByIds(Array.from(profileIds));
      }
    } catch (err) {
      const typedErr = err as { code?: string; message?: string };
      if (isMissingRelationError(typedErr)) {
        setQaSchemaMissing(true);
        setLoadError(null);
        onSchemaMissingDetected?.();
      } else {
        setLoadError(typedErr?.message || "Could not load Q&A feed.");
        console.error("[QuoraQaFeed] loadQuestions failed", err);
      }
    } finally {
      setLoading(false);
    }
  }, [
    isLoaded,
    isSignedIn,
    tokenReady,
    schemaMissing,
    userId,
    fetchProfilesByIds,
    onSchemaMissingDetected,
  ]);

  useEffect(() => {
    void loadQuestionsAndMeta();
  }, [loadQuestionsAndMeta]);

  const loadAnswers = useCallback(
    async (questionId: string) => {
      if (!userId) return;
      setLoadingAnswersFor(questionId);
      try {
        const { data: aRows, error } = await supabase
          .from("qa_answers")
          .select(
            "id, question_id, author_id, author_credential, body, upvotes_count, downvotes_count, comments_count, is_accepted, created_at",
          )
          .eq("question_id", questionId)
          .eq("is_hidden", false)
          .order("is_accepted", { ascending: false })
          .order("upvotes_count", { ascending: false })
          .order("created_at", { ascending: true });
        if (error) throw error;

        const answers = (aRows ?? []) as QaAnswerRow[];
        setAnswersByQuestion((prev) => ({ ...prev, [questionId]: answers }));
        if (answers[0]) {
          setTopAnswerByQuestion((prev) => ({ ...prev, [questionId]: answers[0] }));
        }

        const answerIds = answers.map((a) => a.id);
        if (answerIds.length > 0) {
          const [{ data: myUpvotes }, { data: myDownvotes }] = await Promise.all([
            supabase
              .from("qa_answer_upvotes")
              .select("answer_id")
              .eq("user_id", userId)
              .in("answer_id", answerIds),
            supabase
              .from("qa_answer_downvotes")
              .select("answer_id")
              .eq("user_id", userId)
              .in("answer_id", answerIds),
          ]);
          if (myUpvotes) {
            setAnswerUpvotes((prev) => {
              const next = new Set(prev);
              for (const row of myUpvotes) next.add(row.answer_id);
              return next;
            });
          }
          if (myDownvotes) {
            setAnswerDownvotes((prev) => {
              const next = new Set(prev);
              for (const row of myDownvotes) next.add(row.answer_id);
              return next;
            });
          }
          void fetchProfilesByIds(answers.map((a) => a.author_id));
        }
      } catch (err) {
        toast({
          title: "Could not load answers",
          description: err instanceof Error ? err.message : "Please try again.",
          variant: "destructive",
        });
      } finally {
        setLoadingAnswersFor(null);
      }
    },
    [userId, fetchProfilesByIds, toast],
  );

  const loadCommentsForAnswer = useCallback(
    async (answerId: string) => {
      const { data, error } = await supabase
        .from("qa_answer_comments")
        .select("id, answer_id, author_id, body, created_at")
        .eq("answer_id", answerId)
        .eq("is_hidden", false)
        .order("created_at", { ascending: true });
      if (error) return;
      const list = (data ?? []) as QaAnswerCommentRow[];
      setCommentsByAnswer((prev) => ({ ...prev, [answerId]: list }));
      if (list.length > 0) {
        void fetchProfilesByIds(list.map((c) => c.author_id));
      }
    },
    [fetchProfilesByIds],
  );

  useEffect(() => {
    if (selectedQuestionId && !answersByQuestion[selectedQuestionId]) {
      void loadAnswers(selectedQuestionId);
    }
  }, [selectedQuestionId, answersByQuestion, loadAnswers]);

  // Realtime sync on questions, answers, and comments
  useEffect(() => {
    if (!userId || !tokenReady || isSchemaUnavailable) return;
    const channel = supabase
      .channel(`qa-realtime-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "qa_questions" },
        () => {
          void loadQuestionsAndMeta();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "qa_answers" },
        (payload) => {
          const row = (payload.new || payload.old) as { question_id?: string } | null;
          if (row?.question_id && selectedQuestionId === row.question_id) {
            void loadAnswers(row.question_id);
          }
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "qa_answer_comments" },
        (payload) => {
          const row = (payload.new || payload.old) as { answer_id?: string } | null;
          if (row?.answer_id && expandedCommentsFor.has(row.answer_id)) {
            void loadCommentsForAnswer(row.answer_id);
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [
    userId,
    tokenReady,
    isSchemaUnavailable,
    selectedQuestionId,
    expandedCommentsFor,
    loadQuestionsAndMeta,
    loadAnswers,
    loadCommentsForAnswer,
  ]);

  const handleToggleQuestionUpvote = async (questionId: string) => {
    if (!userId) return;
    const currentlyUp = questionUpvotes.has(questionId);
    const currentlyDown = questionDownvotes.has(questionId);

    setQuestionUpvotes((prev) => {
      const next = new Set(prev);
      if (currentlyUp) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
    if (!currentlyUp && currentlyDown) {
      setQuestionDownvotes((prev) => {
        const next = new Set(prev);
        next.delete(questionId);
        return next;
      });
    }
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === questionId
          ? {
              ...q,
              upvotes_count: Math.max(0, q.upvotes_count + (currentlyUp ? -1 : 1)),
              downvotes_count:
                !currentlyUp && currentlyDown
                  ? Math.max(0, q.downvotes_count - 1)
                  : q.downvotes_count,
            }
          : q,
      ),
    );

    try {
      if (currentlyUp) {
        const { error } = await supabase
          .from("qa_question_upvotes")
          .delete()
          .eq("question_id", questionId)
          .eq("user_id", userId);
        if (error) throw error;
      } else {
        if (currentlyDown) {
          await supabase
            .from("qa_question_downvotes")
            .delete()
            .eq("question_id", questionId)
            .eq("user_id", userId);
        }
        const { error } = await supabase
          .from("qa_question_upvotes")
          .insert({ question_id: questionId, user_id: userId });
        if (error && error.code !== "23505") throw error;
      }
    } catch {
      void loadQuestionsAndMeta();
    }
  };

  const handleToggleQuestionDownvote = async (questionId: string) => {
    if (!userId) return;
    const currentlyDown = questionDownvotes.has(questionId);
    const currentlyUp = questionUpvotes.has(questionId);

    setQuestionDownvotes((prev) => {
      const next = new Set(prev);
      if (currentlyDown) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
    if (!currentlyDown && currentlyUp) {
      setQuestionUpvotes((prev) => {
        const next = new Set(prev);
        next.delete(questionId);
        return next;
      });
    }
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === questionId
          ? {
              ...q,
              downvotes_count: Math.max(0, q.downvotes_count + (currentlyDown ? -1 : 1)),
              upvotes_count:
                !currentlyDown && currentlyUp ? Math.max(0, q.upvotes_count - 1) : q.upvotes_count,
            }
          : q,
      ),
    );

    try {
      if (currentlyDown) {
        await supabase
          .from("qa_question_downvotes")
          .delete()
          .eq("question_id", questionId)
          .eq("user_id", userId);
      } else {
        if (currentlyUp) {
          await supabase
            .from("qa_question_upvotes")
            .delete()
            .eq("question_id", questionId)
            .eq("user_id", userId);
        }
        const { error } = await supabase
          .from("qa_question_downvotes")
          .insert({ question_id: questionId, user_id: userId });
        if (error && error.code !== "23505") throw error;
      }
    } catch {
      void loadQuestionsAndMeta();
    }
  };

  const handleToggleFollowQuestion = async (questionId: string) => {
    if (!userId) return;
    const followed = questionFollows.has(questionId);
    setQuestionFollows((prev) => {
      const next = new Set(prev);
      if (followed) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === questionId
          ? { ...q, followers_count: Math.max(0, q.followers_count + (followed ? -1 : 1)) }
          : q,
      ),
    );
    try {
      if (followed) {
        await supabase
          .from("qa_question_follows")
          .delete()
          .eq("question_id", questionId)
          .eq("user_id", userId);
      } else {
        await supabase
          .from("qa_question_follows")
          .insert({ question_id: questionId, user_id: userId });
      }
    } catch {
      void loadQuestionsAndMeta();
    }
  };

  const handleToggleBookmark = async (questionId: string) => {
    if (!userId) return;
    const saved = bookmarkedIds.has(questionId);
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (saved) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
    try {
      if (saved) {
        await supabase
          .from("qa_bookmarks")
          .delete()
          .eq("question_id", questionId)
          .eq("user_id", userId);
      } else {
        await supabase.from("qa_bookmarks").insert({ question_id: questionId, user_id: userId });
      }
      toast({
        title: saved ? "Removed from saved" : "Saved to Bookmarks",
        description: saved ? undefined : "Access saved threads anytime from your Bookmarks view.",
      });
    } catch {
      void loadQuestionsAndMeta();
    }
  };

  const handleToggleTopicFollow = async (topic: string) => {
    if (!userId) return;
    const followed = followedTopics.has(topic);
    setFollowedTopics((prev) => {
      const next = new Set(prev);
      if (followed) next.delete(topic);
      else next.add(topic);
      return next;
    });
    try {
      if (followed) {
        await supabase
          .from("qa_topic_follows")
          .delete()
          .eq("topic", topic)
          .eq("user_id", userId);
      } else {
        await supabase.from("qa_topic_follows").insert({ topic, user_id: userId });
      }
    } catch {
      void loadQuestionsAndMeta();
    }
  };

  const handleToggleAnswerUpvote = async (questionId: string, answerId: string) => {
    if (!userId) return;
    const currentlyUp = answerUpvotes.has(answerId);
    const currentlyDown = answerDownvotes.has(answerId);

    setAnswerUpvotes((prev) => {
      const next = new Set(prev);
      if (currentlyUp) next.delete(answerId);
      else next.add(answerId);
      return next;
    });
    if (!currentlyUp && currentlyDown) {
      setAnswerDownvotes((prev) => {
        const next = new Set(prev);
        next.delete(answerId);
        return next;
      });
    }
    setAnswersByQuestion((prev) => ({
      ...prev,
      [questionId]: (prev[questionId] ?? []).map((a) =>
        a.id === answerId
          ? {
              ...a,
              upvotes_count: Math.max(0, a.upvotes_count + (currentlyUp ? -1 : 1)),
              downvotes_count:
                !currentlyUp && currentlyDown
                  ? Math.max(0, a.downvotes_count - 1)
                  : a.downvotes_count,
            }
          : a,
      ),
    }));

    try {
      if (currentlyUp) {
        await supabase
          .from("qa_answer_upvotes")
          .delete()
          .eq("answer_id", answerId)
          .eq("user_id", userId);
      } else {
        if (currentlyDown) {
          await supabase
            .from("qa_answer_downvotes")
            .delete()
            .eq("answer_id", answerId)
            .eq("user_id", userId);
        }
        await supabase.from("qa_answer_upvotes").insert({ answer_id: answerId, user_id: userId });
      }
    } catch {
      void loadAnswers(questionId);
    }
  };

  const handleToggleAnswerDownvote = async (questionId: string, answerId: string) => {
    if (!userId) return;
    const currentlyDown = answerDownvotes.has(answerId);
    const currentlyUp = answerUpvotes.has(answerId);

    setAnswerDownvotes((prev) => {
      const next = new Set(prev);
      if (currentlyDown) next.delete(answerId);
      else next.add(answerId);
      return next;
    });
    if (!currentlyDown && currentlyUp) {
      setAnswerUpvotes((prev) => {
        const next = new Set(prev);
        next.delete(answerId);
        return next;
      });
    }
    setAnswersByQuestion((prev) => ({
      ...prev,
      [questionId]: (prev[questionId] ?? []).map((a) =>
        a.id === answerId
          ? {
              ...a,
              downvotes_count: Math.max(0, a.downvotes_count + (currentlyDown ? -1 : 1)),
              upvotes_count:
                !currentlyDown && currentlyUp ? Math.max(0, a.upvotes_count - 1) : a.upvotes_count,
            }
          : a,
      ),
    }));

    try {
      if (currentlyDown) {
        await supabase
          .from("qa_answer_downvotes")
          .delete()
          .eq("answer_id", answerId)
          .eq("user_id", userId);
      } else {
        if (currentlyUp) {
          await supabase
            .from("qa_answer_upvotes")
            .delete()
            .eq("answer_id", answerId)
            .eq("user_id", userId);
        }
        await supabase.from("qa_answer_downvotes").insert({ answer_id: answerId, user_id: userId });
      }
    } catch {
      void loadAnswers(questionId);
    }
  };

  const handleAcceptAnswer = async (questionId: string, answerId: string) => {
    try {
      const { error } = await supabase.rpc("accept_qa_answer", {
        p_question_id: questionId,
        p_answer_id: answerId,
      });
      if (error) throw error;
      await Promise.all([loadQuestionsAndMeta(), loadAnswers(questionId)]);
    } catch (err) {
      toast({
        title: "Could not update accepted answer",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    }
  };

  const openAskOrPostModal = (type: "question" | "post") => {
    if (isSchemaUnavailable) {
      toast({
        title: "Database setup needed",
        description: "Click Copy SQL above, run it in Supabase SQL Editor, then click Retry.",
      });
      return;
    }
    setEditingQuestionId(null);
    setComposerType(type);
    setAskTitle("");
    setAskBody("");
    setAskTopic(topicFilter !== "All Topics" ? topicFilter : "Tech & Coding");
    setAskTags("");
    setComposerOpen(true);
  };

  const openEditQuestionModal = (q: QaQuestionRow) => {
    setEditingQuestionId(q.id);
    setComposerType(q.post_type);
    setAskTitle(q.title);
    setAskBody(q.body);
    setAskTopic(q.topic);
    setAskTags(q.tags.join(", "));
    setComposerOpen(true);
  };

  const handleSubmitQuestionOrPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    const title = askTitle.trim();
    if (title.length < 8) {
      toast({
        title: "Title is too short",
        description: "Please write at least 8 characters.",
        variant: "destructive",
      });
      return;
    }

    const tags = askTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 5);

    const token = await getToken().catch(() => null);
    const safety = await verifyContentBeforeSend({
      text: `${title}\n${askBody.trim()}\n${tags.join(" ")}`,
      authToken: token,
    });
    if (!safety.safe) {
      toast({
        title: "Sending disabled — unwanted content detected",
        description:
          safety.reason || "Please revise or remove flagged text before posting.",
        variant: "destructive",
      });
      return;
    }

    setPostingQuestion(true);
    try {
      if (editingQuestionId) {
        const { error } = await supabase
          .from("qa_questions")
          .update({
            title,
            body: askBody.trim(),
            topic: askTopic,
            post_type: composerType,
            tags,
          })
          .eq("id", editingQuestionId)
          .eq("author_id", userId);
        if (error) throw error;

        setQuestions((prev) =>
          prev.map((item) =>
            item.id === editingQuestionId
              ? { ...item, title, body: askBody.trim(), topic: askTopic, post_type: composerType, tags }
              : item,
          ),
        );
        setComposerOpen(false);
        toast({ title: "Updated successfully" });
      } else {
        const { data, error } = await supabase
          .from("qa_questions")
          .insert({
            author_id: userId,
            title,
            body: askBody.trim(),
            topic: askTopic,
            post_type: composerType,
            tags,
          })
          .select(
            "id, author_id, title, body, topic, post_type, tags, upvotes_count, downvotes_count, answers_count, followers_count, accepted_answer_id, created_at",
          )
          .single();
        if (error) throw error;

        const inserted = {
          ...(data as unknown as QaQuestionRow),
          post_type: (data.post_type === "post" ? "post" : "question") as "question" | "post",
        };
        setQuestions((prev) => [inserted, ...prev]);
        setComposerOpen(false);
        onSelectQuestionId(inserted.id);
        toast({
          title: composerType === "post" ? "Post published" : "Question asked",
          description: "Peers can now upvote, answer, or request experts.",
        });
      }
    } catch (err) {
      toast({
        title: "Could not save",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setPostingQuestion(false);
    }
  };

  const handleSubmitAnswer = async (questionId: string) => {
    if (!userId) return;
    const body = (answerDrafts[questionId] || "").trim();
    if (body.length < 2) return;
    const credential = (answerCredentials[questionId] ?? myDefaultCredential).trim().slice(0, 120);

    const token = await getToken().catch(() => null);
    const safety = await verifyContentBeforeSend({
      text: `${credential}\n${body}`,
      authToken: token,
    });
    if (!safety.safe) {
      toast({
        title: "Sending disabled — unwanted content detected",
        description:
          safety.reason || "Please revise or remove flagged text before posting your answer.",
        variant: "destructive",
      });
      return;
    }

    setSubmittingAnswerFor(questionId);
    try {
      const { error } = await supabase.from("qa_answers").insert({
        question_id: questionId,
        author_id: userId,
        author_credential: credential || null,
        body,
      });
      if (error) throw error;

      setAnswerDrafts((prev) => ({ ...prev, [questionId]: "" }));
      await Promise.all([loadAnswers(questionId), loadQuestionsAndMeta()]);
    } catch (err) {
      toast({
        title: "Could not post answer",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setSubmittingAnswerFor(null);
    }
  };

  const handleSaveEditedAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAnswer || !userId) return;
    const body = editAnswerBody.trim();
    if (body.length < 2) return;

    const token = await getToken().catch(() => null);
    const safety = await verifyContentBeforeSend({
      text: `${editAnswerCredential.trim()}\n${body}`,
      authToken: token,
    });
    if (!safety.safe) {
      toast({
        title: "Saving disabled — unwanted content detected",
        description:
          safety.reason || "Please revise or remove flagged text before saving.",
        variant: "destructive",
      });
      return;
    }

    setSavingAnswerEdit(true);
    try {
      const { error } = await supabase
        .from("qa_answers")
        .update({
          body,
          author_credential: editAnswerCredential.trim().slice(0, 120) || null,
        })
        .eq("id", editingAnswer.id)
        .eq("author_id", userId);
      if (error) throw error;

      await loadAnswers(editingAnswer.question_id);
      setEditingAnswer(null);
      toast({ title: "Answer updated" });
    } catch (err) {
      toast({
        title: "Could not update answer",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setSavingAnswerEdit(false);
    }
  };

  const handleDeleteAnswer = async (questionId: string, answerId: string) => {
    try {
      const { error } = await supabase.from("qa_answers").delete().eq("id", answerId);
      if (error) throw error;
      await Promise.all([loadAnswers(questionId), loadQuestionsAndMeta()]);
      toast({ title: "Answer deleted" });
    } catch (err) {
      toast({
        title: "Could not delete answer",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleToggleComments = (answerId: string) => {
    setExpandedCommentsFor((prev) => {
      const next = new Set(prev);
      if (next.has(answerId)) {
        next.delete(answerId);
      } else {
        next.add(answerId);
        if (!commentsByAnswer[answerId]) {
          void loadCommentsForAnswer(answerId);
        }
      }
      return next;
    });
  };

  const handleSubmitComment = async (questionId: string, answerId: string) => {
    if (!userId) return;
    const body = (commentDrafts[answerId] || "").trim();
    if (!body) return;

    const token = await getToken().catch(() => null);
    const safety = await verifyContentBeforeSend({
      text: body,
      authToken: token,
    });
    if (!safety.safe) {
      toast({
        title: "Sending disabled — unwanted content detected",
        description:
          safety.reason || "Please revise or remove flagged text before replying.",
        variant: "destructive",
      });
      return;
    }

    setSubmittingCommentFor(answerId);
    try {
      const { error } = await supabase.from("qa_answer_comments").insert({
        answer_id: answerId,
        author_id: userId,
        body,
      });
      if (error) throw error;
      setCommentDrafts((prev) => ({ ...prev, [answerId]: "" }));
      await Promise.all([loadCommentsForAnswer(answerId), loadAnswers(questionId)]);
    } catch (err) {
      toast({
        title: "Could not post comment",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setSubmittingCommentFor(null);
    }
  };

  const handleDeleteComment = async (questionId: string, answerId: string, commentId: string) => {
    const { error } = await supabase.from("qa_answer_comments").delete().eq("id", commentId);
    if (!error) {
      await Promise.all([loadCommentsForAnswer(answerId), loadAnswers(questionId)]);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    try {
      const { error } = await supabase.from("qa_questions").delete().eq("id", questionId);
      if (error) throw error;
      setQuestions((prev) => prev.filter((q) => q.id !== questionId));
      if (selectedQuestionId === questionId) onSelectQuestionId(null);
      toast({ title: "Deleted" });
    } catch (err) {
      toast({
        title: "Could not delete",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleRequestAnswerFromPeer = async (targetUserId: string) => {
    if (!userId || !requestModalQuestion) return;
    setRequestBusyUserId(targetUserId);
    try {
      const { error } = await supabase.from("qa_answer_requests").insert({
        question_id: requestModalQuestion.id,
        requester_id: userId,
        requested_user_id: targetUserId,
      });
      if (error && error.code !== "23505") throw error;

      setSentRequestsByQuestion((prev) => {
        const next = new Set(prev[requestModalQuestion.id] ?? []);
        next.add(targetUserId);
        return { ...prev, [requestModalQuestion.id]: next };
      });
      toast({ title: "Answer request sent" });
    } catch (err) {
      toast({
        title: "Could not send request",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setRequestBusyUserId(null);
    }
  };

  const handleDismissIncomingRequest = async (reqId: string) => {
    await supabase.from("qa_answer_requests").update({ status: "dismissed" }).eq("id", reqId);
    setIncomingRequests((prev) => prev.filter((r) => r.id !== reqId));
  };

  const handleCopyQuestionLink = async (questionId: string) => {
    try {
      const url = buildAppShareUrl(`/messages?tab=qa&q=${questionId}`);
      await navigator.clipboard.writeText(url);
      toast({ title: "Link copied to clipboard" });
    } catch {
      toast({ title: "Could not copy link", variant: "destructive" });
    }
  };

  const incomingRequestQuestionIds = useMemo(
    () => new Set(incomingRequests.map((r) => r.question_id)),
    [incomingRequests],
  );

  const filteredQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = questions.filter((item) => {
      if (topicFilter !== "All Topics" && item.topic !== topicFilter) return false;
      if (feedView === "following") {
        const fromFollowedAuthor = followingIds.has(item.author_id) || item.author_id === userId;
        const fromFollowedTopic = followedTopics.has(item.topic);
        if (!fromFollowedAuthor && !fromFollowedTopic) return false;
      } else if (feedView === "requests") {
        if (!incomingRequestQuestionIds.has(item.id)) return false;
      } else if (feedView === "bookmarks") {
        if (!bookmarkedIds.has(item.id)) return false;
      } else if (feedView === "unanswered") {
        if (item.answers_count > 0 || item.post_type === "post") return false;
      }

      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.body.toLowerCase().includes(q) ||
        item.topic.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    if (sortMode === "top") {
      list = [...list].sort(
        (a, b) =>
          b.upvotes_count - b.downvotes_count - (a.upvotes_count - a.downvotes_count) ||
          b.answers_count - a.answers_count,
      );
    } else if (sortMode === "discussed") {
      list = [...list].sort((a, b) => b.answers_count - a.answers_count);
    } else if (feedView === "home" && followedTopics.size > 0) {
      // Gently boost followed topics first within recent items while keeping chronological order clear
      list = [...list].sort((a, b) => {
        const aBoost = followedTopics.has(a.topic) ? 1 : 0;
        const bBoost = followedTopics.has(b.topic) ? 1 : 0;
        if (aBoost !== bBoost) return bBoost - aBoost;
        return b.created_at.localeCompare(a.created_at);
      });
    }
    return list;
  }, [
    questions,
    search,
    topicFilter,
    feedView,
    sortMode,
    followingIds,
    followedTopics,
    incomingRequestQuestionIds,
    bookmarkedIds,
    userId,
  ]);

  const unansweredQueue = useMemo(
    () =>
      questions
        .filter((q) => q.post_type === "question" && q.answers_count === 0 && q.author_id !== userId)
        .slice(0, 4),
    [questions, userId],
  );

  const requestableMembers = useMemo(() => {
    const tq = requestSearch.trim().toLowerCase();
    return memberDirectory.filter((m) => {
      if (!requestModalQuestion || m.user_id === requestModalQuestion.author_id) return false;
      if (!tq) return true;
      return (
        (m.display_name || "").toLowerCase().includes(tq) ||
        (m.background || "").toLowerCase().includes(tq) ||
        (m.expertise || []).some((e) => e.toLowerCase().includes(tq))
      );
    });
  }, [memberDirectory, requestSearch, requestModalQuestion]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[215px_1fr] xl:grid-cols-[215px_1fr_275px] gap-5 items-start pb-24">
      {/* Left Rail: Quora Feeds & Spaces/Topics */}
      <aside className="space-y-4 lg:sticky lg:top-20 lg:pb-16">
        <div className="rounded-xl border border-border bg-card p-2 space-y-1">
          {(
            [
              { id: "home", label: "Home Feed", icon: Flame, badge: 0 },
              { id: "following", label: "Following", icon: Rss, badge: 0 },
              {
                id: "requests",
                label: "Answer Requests",
                icon: HelpCircle,
                badge: incomingRequests.length,
              },
              { id: "unanswered", label: "Answer Queue", icon: PenSquare, badge: 0 },
              { id: "bookmarks", label: "Bookmarks", icon: Bookmark, badge: bookmarkedIds.size },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFeedView(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  feedView === item.id
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge > 0 && (
                  <span className="min-w-4 h-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-semibold inline-flex items-center justify-center tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Spaces / Topics */}
        <div className="rounded-xl border border-border bg-card p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5" /> Spaces &amp; Topics
            </span>
            {topicFilter !== "All Topics" && (
              <button
                type="button"
                onClick={() => setTopicFilter("All Topics")}
                className="text-[11px] text-primary hover:underline"
              >
                Reset
              </button>
            )}
          </div>
          <div className="space-y-1">
            {QA_TOPICS.map((topic) => {
              const selected = topicFilter === topic;
              const isTopicFollowed = followedTopics.has(topic);
              return (
                <div
                  key={topic}
                  className={`flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 transition-colors ${
                    selected ? "bg-primary/10" : "hover:bg-muted/50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setTopicFilter(selected ? "All Topics" : topic)}
                    className={`text-xs text-left truncate flex-1 ${
                      selected ? "font-semibold text-primary" : "text-foreground"
                    }`}
                  >
                    {topic}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleTopicFollow(topic)}
                    title={isTopicFollowed ? `Unfollow ${topic}` : `Follow ${topic}`}
                    className={`text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0 transition-colors ${
                      isTopicFollowed
                        ? "bg-secondary text-secondary-foreground"
                        : "text-muted-foreground hover:text-primary"
                    }`}
                  >
                    {isTopicFollowed ? "Following" : "+ Follow"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Center Column: Prompt Bar, Search & Feed */}
      <div className="space-y-4 min-w-0">
        {/* Quora Top Prompt Card */}
        <Card>
          <CardContent className="p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center gap-3">
              <Avatar className="h-9 w-9 shrink-0">
                <AvatarImage src={user?.imageUrl || ""} />
                <AvatarFallback>{(user?.firstName || "U")[0]}</AvatarFallback>
              </Avatar>
              <button
                type="button"
                onClick={() => openAskOrPostModal("question")}
                className="flex-1 text-left rounded-full bg-muted/60 hover:bg-muted px-4 py-2 text-sm text-muted-foreground border border-border/70 transition-colors"
              >
                What do you want to ask or share?
              </button>
            </div>
            <div className="grid grid-cols-3 divide-x divide-border pt-1 border-t border-border/70">
              <button
                type="button"
                onClick={() => openAskOrPostModal("question")}
                className="flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                <HelpCircle className="w-4 h-4 text-primary" />
                Ask
              </button>
              <button
                type="button"
                onClick={() => setFeedView("unanswered")}
                className="flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                <Edit3 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Answer
              </button>
              <button
                type="button"
                onClick={() => openAskOrPostModal("post")}
                className="flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                <PenSquare className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                Post
              </button>
            </div>
          </CardContent>
        </Card>

        {/* Search & Sort Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Quora Q&A, topics, tags…"
              className="pl-9 h-9 text-sm bg-card"
            />
          </div>

          <div className="inline-flex rounded-lg bg-muted p-1 self-start sm:self-auto">
            {(
              [
                { id: "latest", label: "Latest" },
                { id: "top", label: "Top Voted" },
                { id: "discussed", label: "Most Answered" },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSortMode(s.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  sortMode === s.id
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* Feed Content */}
        {loading ? (
          <div className="flex items-center justify-center py-14 text-sm text-muted-foreground gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading Q&amp;A feed…
          </div>
        ) : isSchemaUnavailable ? (
          <Card>
            <CardContent className="py-10 text-center space-y-2">
              <p className="text-sm font-medium text-foreground">Q&amp;A Feed activates after SQL setup</p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Click Copy SQL in the banner above, run it in your Supabase SQL Editor, then click Retry.
              </p>
            </CardContent>
          </Card>
        ) : loadError ? (
          <Card className="border-destructive/30">
            <CardContent className="py-8 text-center space-y-3">
              <p className="text-sm text-destructive font-medium">{loadError}</p>
              <Button variant="outline" size="sm" onClick={() => void loadQuestionsAndMeta()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : filteredQuestions.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center space-y-3">
              <p className="text-sm text-muted-foreground">
                {feedView === "bookmarks"
                  ? "No bookmarked threads yet. Click the bookmark icon on any question to save it."
                  : feedView === "requests"
                    ? "No pending answer requests for you right now."
                    : feedView === "following"
                      ? "No posts from people or topics you follow yet."
                      : "No questions match this filter yet."}
              </p>
              <Button onClick={() => openAskOrPostModal("question")} size="sm" className="gap-1.5">
                <Plus className="w-4 h-4" /> Ask a Question
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3.5">
            {filteredQuestions.map((q) => {
              const author = profilesById[q.author_id];
              const authorName = author?.display_name || "Member";
              const isOwn = q.author_id === userId;
              const upvoted = questionUpvotes.has(q.id);
              const downvoted = questionDownvotes.has(q.id);
              const qFollowed = questionFollows.has(q.id);
              const isSaved = bookmarkedIds.has(q.id);
              const expanded = selectedQuestionId === q.id;
              const answers = answersByQuestion[q.id] ?? [];
              const previewAnswer = !expanded ? topAnswerByQuestion[q.id] : undefined;
              const previewAuthor = previewAnswer ? profilesById[previewAnswer.author_id] : null;
              const netVotes = Math.max(0, q.upvotes_count - q.downvotes_count);

              return (
                <Card key={q.id} className={expanded ? "border-primary/40 shadow-sm" : ""}>
                  <CardContent className="p-4 sm:p-5 space-y-3">
                    {/* Author & Follow / More Menu */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Link to={`/user/${q.author_id}`} className="shrink-0">
                          <Avatar className="h-9 w-9">
                            <AvatarImage
                              src={getEffectiveAvatarUrl(author?.avatar_url, author?.is_admin)}
                            />
                            <AvatarFallback>{authorName[0] || "M"}</AvatarFallback>
                          </Avatar>
                        </Link>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Link
                              to={`/user/${q.author_id}`}
                              className="font-semibold text-sm text-foreground hover:underline truncate"
                            >
                              {authorName}
                            </Link>
                            {author?.is_admin && <IdeaHubAdminBadge size="xs" />}
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-medium">
                              {q.post_type === "post" ? "Post" : "Question"}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              · {q.topic} ·{" "}
                              {formatDistanceToNow(new Date(q.created_at), { addSuffix: true })}
                            </span>
                          </div>
                          {author?.background && (
                            <p className="text-xs text-muted-foreground truncate max-w-md">
                              {author.background}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {!isOwn && (
                          <>
                            <Button
                              variant={isFollowing(q.author_id) ? "secondary" : "ghost"}
                              size="sm"
                              className="h-7 px-2 text-xs text-primary"
                              disabled={togglingUserId === q.author_id}
                              onClick={() => void onToggleFollow(q.author_id)}
                            >
                              {isFollowing(q.author_id) ? "Following" : "Follow"}
                            </Button>
                            {!author?.is_admin && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => onMessageAuthor(q.author_id)}
                                title={`Message ${authorName}`}
                                aria-label={`Message ${authorName}`}
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </>
                        )}

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Thread options">
                              <MoreHorizontal className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => void handleCopyQuestionLink(q.id)}>
                              <Link2 className="w-4 h-4 mr-2" /> Copy link
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => void handleToggleBookmark(q.id)}>
                              <Bookmark className="w-4 h-4 mr-2" />
                              {isSaved ? "Remove bookmark" : "Save bookmark"}
                            </DropdownMenuItem>
                            {isOwn && (
                              <>
                                <DropdownMenuItem onClick={() => openEditQuestionModal(q)}>
                                  <Edit3 className="w-4 h-4 mr-2" /> Edit
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="text-destructive focus:text-destructive"
                                  onClick={() => void handleDeleteQuestion(q.id)}
                                >
                                  <Trash2 className="w-4 h-4 mr-2" /> Delete
                                </DropdownMenuItem>
                              </>
                            )}
                            {!isOwn && viewerIsAdmin && (
                              <DropdownMenuItem
                                onClick={() =>
                                  setReportTarget({
                                    targetType: "post",
                                    targetId: q.id,
                                    targetUserId: q.author_id,
                                    label: q.title,
                                  })
                                }
                              >
                                <Flag className="w-4 h-4 mr-2 text-destructive" /> Report
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>

                    {/* Title & Body */}
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const nextId = expanded ? null : q.id;
                          onSelectQuestionId(nextId);
                          if (nextId) void loadAnswers(nextId);
                        }}
                        className="text-left block w-full group"
                      >
                        <h3 className="text-base sm:text-lg font-bold text-foreground group-hover:text-primary transition-colors leading-snug">
                          {q.title}
                        </h3>
                      </button>
                      {q.body && (
                        <p
                          className={`text-sm text-muted-foreground whitespace-pre-wrap break-words ${
                            expanded ? "" : "line-clamp-3"
                          }`}
                        >
                          {q.body}
                        </p>
                      )}
                      {q.tags.length > 0 && (
                        <p className="text-xs text-muted-foreground pt-0.5">
                          {q.tags.map((t) => `#${t}`).join(" · ")}
                        </p>
                      )}
                    </div>

                    {/* Inline Quora Top Answer Preview (when collapsed) */}
                    {previewAnswer && (
                      <div className="rounded-lg border border-border/80 bg-muted/25 p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Avatar className="h-6 w-6 shrink-0">
                              <AvatarImage
                                src={getEffectiveAvatarUrl(
                                  previewAuthor?.avatar_url,
                                  previewAuthor?.is_admin,
                                )}
                              />
                              <AvatarFallback>
                                {(previewAuthor?.display_name || "M")[0]}
                              </AvatarFallback>
                            </Avatar>
                            <span className="text-xs font-semibold text-foreground truncate">
                              {previewAuthor?.display_name || "Member"}
                            </span>
                            {previewAuthor?.is_admin && (
                              <IdeaHubAdminBadge size="xs" showLabel={false} />
                            )}
                            {(previewAnswer.author_credential || previewAuthor?.background) && (
                              <span className="text-[11px] text-muted-foreground truncate">
                                · {previewAnswer.author_credential || previewAuthor?.background}
                              </span>
                            )}
                          </div>
                          {previewAnswer.is_accepted && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                              <CheckCircle2 className="w-3 h-3" /> Best
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-foreground/90 line-clamp-3 leading-relaxed whitespace-pre-wrap">
                          {previewAnswer.body}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectQuestionId(q.id);
                            void loadAnswers(q.id);
                          }}
                          className="text-xs font-medium text-primary hover:underline"
                        >
                          Read full answer &amp; {q.answers_count}{" "}
                          {q.answers_count === 1 ? "response" : "responses"}
                        </button>
                      </div>
                    )}

                    {/* Quora Action Bar */}
                    <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {/* Joined Upvote + Downvote Pill */}
                        <div className="inline-flex items-center rounded-full border border-border bg-muted/40 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => void handleToggleQuestionUpvote(q.id)}
                            className={`inline-flex items-center gap-1 px-2.5 h-8 text-xs font-medium tabular-nums transition-colors ${
                              upvoted
                                ? "bg-primary text-primary-foreground"
                                : "text-foreground hover:bg-muted"
                            }`}
                          >
                            <ArrowBigUp className={`w-4 h-4 ${upvoted ? "fill-current" : ""}`} />
                            Upvote · {netVotes}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleQuestionDownvote(q.id)}
                            aria-label="Downvote"
                            title="Downvote"
                            className={`px-2 h-8 border-l border-border transition-colors ${
                              downvoted
                                ? "bg-destructive/15 text-destructive"
                                : "text-muted-foreground hover:bg-muted hover:text-foreground"
                            }`}
                          >
                            <ArrowBigDown className={`w-4 h-4 ${downvoted ? "fill-current" : ""}`} />
                          </button>
                        </div>

                        <Button
                          variant={expanded ? "secondary" : "ghost"}
                          size="sm"
                          className="h-8 gap-1.5 text-xs tabular-nums rounded-full"
                          onClick={() => {
                            const nextId = expanded ? null : q.id;
                            onSelectQuestionId(nextId);
                            if (nextId) void loadAnswers(nextId);
                          }}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          {q.answers_count}
                        </Button>

                        {q.post_type === "question" && (
                          <Button
                            variant={qFollowed ? "secondary" : "ghost"}
                            size="sm"
                            className="h-8 gap-1 text-xs tabular-nums rounded-full"
                            onClick={() => void handleToggleFollowQuestion(q.id)}
                          >
                            <Rss className="w-3.5 h-3.5" />
                            {qFollowed ? "Following" : "Follow"}
                            {q.followers_count > 0 && ` · ${q.followers_count}`}
                          </Button>
                        )}

                        {q.post_type === "question" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 gap-1 text-xs rounded-full"
                            onClick={() => {
                              setRequestSearch("");
                              setRequestModalQuestion(q);
                            }}
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            Request
                          </Button>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 gap-1 text-xs rounded-full"
                          onClick={() => onDiscussInChat(q.id)}
                          title="Discuss in WhatsApp Chat"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Chat</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-full"
                          onClick={() => void handleToggleBookmark(q.id)}
                          aria-label={isSaved ? "Remove bookmark" : "Bookmark"}
                          title={isSaved ? "Saved" : "Save"}
                        >
                          <Bookmark
                            className={`w-4 h-4 ${
                              isSaved ? "fill-primary text-primary" : "text-muted-foreground"
                            }`}
                          />
                        </Button>
                      </div>
                    </div>

                    {/* Expanded Answers & Comments Drawer */}
                    {expanded && (
                      <div className="pt-3 mt-2 border-t border-border space-y-4">
                        {/* Add Answer Composer (with Credential) */}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleSubmitAnswer(q.id);
                          }}
                          className="rounded-lg border border-border bg-muted/20 p-3 space-y-2.5"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-foreground">
                              {q.post_type === "post" ? "Write a response" : "Write your answer"}
                            </span>
                            <Input
                              value={answerCredentials[q.id] ?? myDefaultCredential}
                              onChange={(e) =>
                                setAnswerCredentials((prev) => ({
                                  ...prev,
                                  [q.id]: e.target.value.slice(0, 120),
                                }))
                              }
                              placeholder="Credential (e.g. CS Senior · Backend Intern)"
                              className="h-7 text-xs sm:max-w-[260px] bg-background"
                            />
                          </div>
                          <Textarea
                            value={answerDrafts[q.id] || ""}
                            onChange={(e) =>
                              setAnswerDrafts((prev) => ({
                                ...prev,
                                [q.id]: e.target.value.slice(0, 8000),
                              }))
                            }
                            placeholder="Share clear, structured advice or experience…"
                            rows={3}
                            className="text-sm bg-background"
                          />
                          {(() => {
                            const answerSafety = checkTextSafety(
                              `${answerCredentials[q.id] ?? ""}\n${answerDrafts[q.id] || ""}`,
                            );
                            return (
                              <>
                                {!answerSafety.safe && (
                                  <SafetyWarningBanner
                                    blocked
                                    reason={answerSafety.reason}
                                    compact
                                  />
                                )}
                                <div className="flex justify-end">
                                  <Button
                                    type="submit"
                                    size="sm"
                                    className="gap-1.5 h-8"
                                    disabled={
                                      submittingAnswerFor === q.id ||
                                      !(answerDrafts[q.id] || "").trim() ||
                                      !answerSafety.safe
                                    }
                                  >
                                    {submittingAnswerFor === q.id ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Send className="w-3.5 h-3.5" />
                                    )}
                                    Post {q.post_type === "post" ? "Response" : "Answer"}
                                  </Button>
                                </div>
                              </>
                            );
                          })()}
                        </form>

                        {loadingAnswersFor === q.id ? (
                          <div className="flex items-center gap-2 text-xs text-muted-foreground py-3">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading answers…
                          </div>
                        ) : answers.length === 0 ? (
                          <p className="text-xs text-muted-foreground py-1">
                            No answers yet. Be the first to contribute above or request an expert!
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {answers.map((ans) => {
                              const ansAuthor = profilesById[ans.author_id];
                              const ansName = ansAuthor?.display_name || "Member";
                              const isOwnAns = ans.author_id === userId;
                              const ansUpvoted = answerUpvotes.has(ans.id);
                              const ansDownvoted = answerDownvotes.has(ans.id);
                              const commentsOpen = expandedCommentsFor.has(ans.id);
                              const ansComments = commentsByAnswer[ans.id] ?? [];
                              const netAnsVotes = Math.max(
                                0,
                                ans.upvotes_count - ans.downvotes_count,
                              );

                              return (
                                <div
                                  key={ans.id}
                                  className={`rounded-lg border p-3.5 space-y-2.5 ${
                                    ans.is_accepted
                                      ? "border-emerald-500/40 bg-emerald-500/5"
                                      : "border-border bg-card"
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <Link to={`/user/${ans.author_id}`}>
                                        <Avatar className="h-8 w-8">
                                          <AvatarImage
                                            src={getEffectiveAvatarUrl(
                                              ansAuthor?.avatar_url,
                                              ansAuthor?.is_admin,
                                            )}
                                          />
                                          <AvatarFallback>{ansName[0] || "M"}</AvatarFallback>
                                        </Avatar>
                                      </Link>
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <Link
                                            to={`/user/${ans.author_id}`}
                                            className="text-xs font-semibold text-foreground hover:underline"
                                          >
                                            {ansName}
                                          </Link>
                                          {ansAuthor?.is_admin && <IdeaHubAdminBadge size="xs" />}
                                          <span className="text-[11px] text-muted-foreground">
                                            ·{" "}
                                            {formatDistanceToNow(new Date(ans.created_at), {
                                              addSuffix: true,
                                            })}
                                          </span>
                                          {ans.is_accepted && (
                                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                              <CheckCircle2 className="w-3 h-3" /> Best Answer
                                            </span>
                                          )}
                                        </div>
                                        {(ans.author_credential || ansAuthor?.background) && (
                                          <p className="text-[11px] text-muted-foreground truncate">
                                            {ans.author_credential || ansAuthor?.background}
                                          </p>
                                        )}
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-1 shrink-0">
                                      {!isOwnAns ? (
                                        <>
                                          <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-6 px-2 text-[11px]"
                                            onClick={() => void onToggleFollow(ans.author_id)}
                                          >
                                            {isFollowing(ans.author_id) ? "Following" : "Follow"}
                                          </Button>
                                          {!ansAuthor?.is_admin && (
                                            <Button
                                              variant="ghost"
                                              size="sm"
                                              className="h-6 px-2 text-[11px]"
                                              onClick={() => onMessageAuthor(ans.author_id)}
                                            >
                                              Message
                                            </Button>
                                          )}
                                        </>
                                      ) : (
                                        <>
                                          <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-6 w-6"
                                            onClick={() => {
                                              setEditingAnswer(ans);
                                              setEditAnswerBody(ans.body);
                                              setEditAnswerCredential(ans.author_credential || "");
                                            }}
                                            aria-label="Edit answer"
                                          >
                                            <Edit3 className="w-3 h-3" />
                                          </Button>
                                          <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-6 w-6 text-muted-foreground hover:text-destructive"
                                            onClick={() => void handleDeleteAnswer(q.id, ans.id)}
                                            aria-label="Delete answer"
                                          >
                                            <Trash2 className="w-3 h-3" />
                                          </Button>
                                        </>
                                      )}
                                      {!isOwnAns && viewerIsAdmin && (
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-6 w-6 text-muted-foreground"
                                          onClick={() =>
                                            setReportTarget({
                                              targetType: "comment",
                                              targetId: ans.id,
                                              targetUserId: ans.author_id,
                                              label: `Answer by ${ansName}`,
                                            })
                                          }
                                          aria-label="Report answer"
                                        >
                                          <Flag className="w-3 h-3" />
                                        </Button>
                                      )}
                                    </div>
                                  </div>

                                  <p className="text-sm text-foreground whitespace-pre-wrap break-words leading-relaxed">
                                    {ans.body}
                                  </p>

                                  <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                                    <div className="flex items-center gap-2">
                                      <div className="inline-flex items-center rounded-full border border-border bg-muted/40 overflow-hidden">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleToggleAnswerUpvote(q.id, ans.id)
                                          }
                                          className={`inline-flex items-center gap-1 px-2 h-7 text-xs font-medium tabular-nums transition-colors ${
                                            ansUpvoted
                                              ? "bg-primary text-primary-foreground"
                                              : "text-foreground hover:bg-muted"
                                          }`}
                                        >
                                          <ArrowBigUp
                                            className={`w-3.5 h-3.5 ${
                                              ansUpvoted ? "fill-current" : ""
                                            }`}
                                          />
                                          Helpful · {netAnsVotes}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleToggleAnswerDownvote(q.id, ans.id)
                                          }
                                          aria-label="Downvote answer"
                                          className={`px-1.5 h-7 border-l border-border transition-colors ${
                                            ansDownvoted
                                              ? "bg-destructive/15 text-destructive"
                                              : "text-muted-foreground hover:bg-muted"
                                          }`}
                                        >
                                          <ArrowBigDown
                                            className={`w-3.5 h-3.5 ${
                                              ansDownvoted ? "fill-current" : ""
                                            }`}
                                          />
                                        </button>
                                      </div>

                                      <Button
                                        variant={commentsOpen ? "secondary" : "ghost"}
                                        size="sm"
                                        className="h-7 px-2 text-xs gap-1 tabular-nums rounded-full"
                                        onClick={() => handleToggleComments(ans.id)}
                                      >
                                        <MessageSquare className="w-3 h-3" />
                                        {ans.comments_count > 0
                                          ? `${ans.comments_count} Comments`
                                          : "Comment"}
                                      </Button>
                                    </div>

                                    {isOwn && q.post_type === "question" && (
                                      <Button
                                        variant={ans.is_accepted ? "secondary" : "outline"}
                                        size="sm"
                                        className="h-7 px-2.5 text-xs gap-1"
                                        onClick={() => void handleAcceptAnswer(q.id, ans.id)}
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        {ans.is_accepted ? "Best Answer" : "Mark Best"}
                                      </Button>
                                    )}
                                  </div>

                                  {/* Threaded Comments under Answer */}
                                  {commentsOpen && (
                                    <div className="pt-2.5 mt-2 border-t border-border/70 space-y-2.5 pl-2 sm:pl-4">
                                      {ansComments.map((cmt) => {
                                        const cAuthor = profilesById[cmt.author_id];
                                        const cName = cAuthor?.display_name || "Member";
                                        return (
                                          <div
                                            key={cmt.id}
                                            className="flex items-start justify-between gap-2 text-xs"
                                          >
                                            <div className="flex items-start gap-2 min-w-0">
                                              <Avatar className="h-6 w-6 shrink-0 mt-0.5">
                                                <AvatarImage
                                                  src={getEffectiveAvatarUrl(
                                                    cAuthor?.avatar_url,
                                                    cAuthor?.is_admin,
                                                  )}
                                                />
                                                <AvatarFallback>{cName[0] || "M"}</AvatarFallback>
                                              </Avatar>
                                              <div className="min-w-0">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                  <Link
                                                    to={`/user/${cmt.author_id}`}
                                                    className="font-semibold text-foreground hover:underline"
                                                  >
                                                    {cName}
                                                  </Link>
                                                  {cAuthor?.is_admin && (
                                                    <IdeaHubAdminBadge size="xs" showLabel={false} />
                                                  )}
                                                  <span className="text-[10px] text-muted-foreground">
                                                    {formatDistanceToNow(new Date(cmt.created_at), {
                                                      addSuffix: true,
                                                    })}
                                                  </span>
                                                </div>
                                                <p className="text-foreground/90 whitespace-pre-wrap break-words mt-0.5">
                                                  {cmt.body}
                                                </p>
                                              </div>
                                            </div>
                                            {cmt.author_id === userId && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  void handleDeleteComment(q.id, ans.id, cmt.id)
                                                }
                                                className="text-muted-foreground hover:text-destructive shrink-0"
                                                aria-label="Delete comment"
                                              >
                                                <Trash2 className="w-3 h-3" />
                                              </button>
                                            )}
                                          </div>
                                        );
                                      })}

                                      {(() => {
                                        const ansCommentDraft = commentDrafts[ans.id] || "";
                                        const ansCommentSafety = checkTextSafety(ansCommentDraft);
                                        return (
                                          <form
                                            onSubmit={(e) => {
                                              e.preventDefault();
                                              if (!ansCommentSafety.safe) return;
                                              void handleSubmitComment(q.id, ans.id);
                                            }}
                                            className="space-y-1.5"
                                          >
                                            {!ansCommentSafety.safe && (
                                              <SafetyWarningBanner
                                                blocked
                                                reason={ansCommentSafety.reason}
                                                compact
                                              />
                                            )}
                                            <div className="flex items-center gap-2">
                                              <Input
                                                value={ansCommentDraft}
                                                onChange={(e) =>
                                                  setCommentDrafts((prev) => ({
                                                    ...prev,
                                                    [ans.id]: e.target.value.slice(0, 2000),
                                                  }))
                                                }
                                                placeholder="Add a comment…"
                                                className="h-8 text-xs flex-1"
                                              />
                                              <Button
                                                type="submit"
                                                size="sm"
                                                className="h-8 text-xs"
                                                disabled={
                                                  submittingCommentFor === ans.id ||
                                                  !ansCommentDraft.trim() ||
                                                  !ansCommentSafety.safe
                                                }
                                              >
                                                {submittingCommentFor === ans.id ? (
                                                  <Loader2 className="w-3 h-3 animate-spin" />
                                                ) : (
                                                  "Reply"
                                                )}
                                              </Button>
                                            </div>
                                          </form>
                                        );
                                      })()}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Rail: Answer Requests, Questions For You & Impact */}
      <aside className="hidden xl:block space-y-4 sticky top-20">
        {incomingRequests.length > 0 && (
          <Card className="border-primary/30">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-primary flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> Requested from you
                </h3>
                <span className="text-xs font-semibold tabular-nums">{incomingRequests.length}</span>
              </div>
              <div className="space-y-2.5">
                {incomingRequests.slice(0, 4).map((req) => {
                  const targetQ = questions.find((q) => q.id === req.question_id);
                  const requester = profilesById[req.requester_id];
                  if (!targetQ) return null;
                  return (
                    <div
                      key={req.id}
                      className="rounded-lg border border-border p-2.5 space-y-1.5 bg-muted/20"
                    >
                      <p className="text-[11px] text-muted-foreground">
                        {requester?.display_name || "A peer"} asked for your view
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectQuestionId(targetQ.id);
                          void loadAnswers(targetQ.id);
                        }}
                        className="text-xs font-semibold text-foreground hover:text-primary text-left line-clamp-2"
                      >
                        {targetQ.title}
                      </button>
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <Button
                          size="sm"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => {
                            onSelectQuestionId(targetQ.id);
                            void loadAnswers(targetQ.id);
                          }}
                        >
                          Answer
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => void handleDismissIncomingRequest(req.id)}
                        >
                          Pass
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent className="p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Questions you can answer
            </h3>
            {unansweredQueue.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Every recent question already has at least one answer!
              </p>
            ) : (
              <div className="space-y-2.5">
                {unansweredQueue.map((q) => (
                  <div key={q.id} className="space-y-1 pb-2.5 border-b border-border/60 last:border-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectQuestionId(q.id);
                        void loadAnswers(q.id);
                      }}
                      className="text-xs font-medium text-foreground hover:text-primary text-left line-clamp-2"
                    >
                      {q.title}
                    </button>
                    <p className="text-[11px] text-muted-foreground">{q.topic}</p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </aside>

      {/* Ask Question / Share Post / Edit Modal */}
      <Dialog open={composerOpen} onOpenChange={setComposerOpen}>
        <DialogContent className="sm:max-w-[540px]">
          <DialogHeader>
            <DialogTitle>
              {editingQuestionId
                ? composerType === "post"
                  ? "Edit Post"
                  : "Edit Question"
                : composerType === "post"
                  ? "Share a Post or Insight"
                  : "Ask a Question"}
            </DialogTitle>
            <DialogDescription>
              {composerType === "post"
                ? "Share study notes, project learnings, or career reflections with peers."
                : "Ask a specific question so peers and mentors can write structured answers."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitQuestionOrPost} className="space-y-4">
            {!editingQuestionId && (
              <div className="inline-flex rounded-lg bg-muted p-1">
                <button
                  type="button"
                  onClick={() => setComposerType("question")}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                    composerType === "question"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground"
                  }`}
                >
                  Ask Question
                </button>
                <button
                  type="button"
                  onClick={() => setComposerType("post")}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                    composerType === "post"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground"
                  }`}
                >
                  Create Post
                </button>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="qa-topic">Topic / Space</Label>
              <Select value={askTopic} onValueChange={setAskTopic}>
                <SelectTrigger id="qa-topic">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {QA_TOPICS.map((topic) => (
                    <SelectItem key={topic} value={topic}>
                      {topic}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qa-title">
                {composerType === "post" ? "Headline *" : "Question *"}
              </Label>
              <Input
                id="qa-title"
                value={askTitle}
                onChange={(e) => setAskTitle(e.target.value.slice(0, 240))}
                placeholder={
                  composerType === "post"
                    ? "e.g., How I structured my final-year systems project in 4 weeks"
                    : 'Start your question with "What", "How", or "Why"…'
                }
                maxLength={240}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qa-body">
                {composerType === "post" ? "Post content" : "Context & details (optional)"}
              </Label>
              <Textarea
                id="qa-body"
                value={askBody}
                onChange={(e) => setAskBody(e.target.value.slice(0, 5000))}
                placeholder="Include helpful context, links, or what you have already tried…"
                rows={4}
                maxLength={5000}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qa-tags">Tags (comma-separated, optional)</Label>
              <Input
                id="qa-tags"
                value={askTags}
                onChange={(e) => setAskTags(e.target.value)}
                placeholder="backend, internships, dsa"
              />
            </div>

            <SafetyWarningBanner
              blocked={questionSafety.blocked}
              checking={questionSafety.checking}
              reason={questionSafety.reason}
              compact
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setComposerOpen(false)}
                disabled={postingQuestion}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={postingQuestion || questionSafety.blocked || questionSafety.checking}
              >
                {postingQuestion && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {editingQuestionId
                  ? "Save Changes"
                  : composerType === "post"
                    ? "Publish Post"
                    : "Post Question"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Answer Modal */}
      <Dialog open={editingAnswer !== null} onOpenChange={(o) => !o && setEditingAnswer(null)}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Edit your answer</DialogTitle>
            <DialogDescription>Refine your explanation or update your credential.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEditedAnswer} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="edit-ans-cred">Credential</Label>
              <Input
                id="edit-ans-cred"
                value={editAnswerCredential}
                onChange={(e) => setEditAnswerCredential(e.target.value.slice(0, 120))}
                placeholder="e.g. CS Grad · Frontend Developer"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-ans-body">Answer *</Label>
              <Textarea
                id="edit-ans-body"
                value={editAnswerBody}
                onChange={(e) => setEditAnswerBody(e.target.value.slice(0, 8000))}
                rows={5}
                required
              />
            </div>
            <SafetyWarningBanner
              blocked={editAnswerSafety.blocked}
              checking={editAnswerSafety.checking}
              reason={editAnswerSafety.reason}
              compact
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingAnswer(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  savingAnswerEdit || editAnswerSafety.blocked || editAnswerSafety.checking
                }
              >
                {savingAnswerEdit && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Ask to Answer (A2A) Modal */}
      <Dialog
        open={requestModalQuestion !== null}
        onOpenChange={(o) => !o && setRequestModalQuestion(null)}
      >
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Request Answers (A2A)</DialogTitle>
            <DialogDescription className="line-clamp-2">
              {requestModalQuestion?.title}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={requestSearch}
                onChange={(e) => setRequestSearch(e.target.value)}
                placeholder="Find peers or mentors by name or expertise…"
                className="pl-9 h-9 text-sm"
              />
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-border/60">
              {requestableMembers.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No matching members found.
                </p>
              ) : (
                requestableMembers.slice(0, 30).map((m) => {
                  const requested = Boolean(
                    requestModalQuestion &&
                      sentRequestsByQuestion[requestModalQuestion.id]?.has(m.user_id),
                  );
                  const mName = m.display_name || "Member";
                  return (
                    <div key={m.user_id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar className="h-8 w-8 shrink-0">
                          <AvatarImage src={m.avatar_url || ""} />
                          <AvatarFallback>{mName[0] || "M"}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground truncate">{mName}</p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {m.background || m.expertise?.slice(0, 2).join(" · ") || "Member"}
                          </p>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant={requested ? "secondary" : "outline"}
                        disabled={requested || requestBusyUserId === m.user_id}
                        className="h-7 px-2.5 text-xs shrink-0 gap-1"
                        onClick={() => void handleRequestAnswerFromPeer(m.user_id)}
                      >
                        {requestBusyUserId === m.user_id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : requested ? (
                          <>
                            <Check className="w-3 h-3" /> Requested
                          </>
                        ) : (
                          <>
                            <UserPlus className="w-3 h-3" /> Request
                          </>
                        )}
                      </Button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => setRequestModalQuestion(null)}>
              Done
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {viewerIsAdmin && (
        <ReportDialog target={reportTarget} onOpenChange={(o) => !o && setReportTarget(null)} />
      )}
    </div>
  );
}
