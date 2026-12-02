import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useUser } from "@clerk/react";
import { supabase } from "@/integrations/supabase/client";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowBigUp,
  CheckCircle2,
  Loader2,
  MessageCircle,
  MessageSquare,
  Plus,
  Search,
  Send,
  Share2,
  Trash2,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import type { SocialMemberProfile } from "@/hooks/useSocialGraph";

const QA_TOPICS = [
  "All Topics",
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
  tags: string[];
  upvotes_count: number;
  answers_count: number;
  accepted_answer_id: string | null;
  created_at: string;
}

export interface QaAnswerRow {
  id: string;
  question_id: string;
  author_id: string;
  body: string;
  upvotes_count: number;
  is_accepted: boolean;
  created_at: string;
}

interface QuoraQaFeedProps {
  followingIds: Set<string>;
  isFollowing: (userId: string) => boolean;
  onToggleFollow: (userId: string) => Promise<boolean>;
  togglingUserId: string | null;
  profilesById: Record<string, SocialMemberProfile>;
  fetchProfilesByIds: (ids: string[]) => Promise<void>;
  onMessageAuthor: (authorId: string) => void;
  onDiscussInChat: (questionId: string) => void;
  selectedQuestionId: string | null;
  onSelectQuestionId: (questionId: string | null) => void;
}

type FeedFilter = "latest" | "top" | "following" | "unanswered";

export function QuoraQaFeed({
  followingIds,
  isFollowing,
  onToggleFollow,
  togglingUserId,
  profilesById,
  fetchProfilesByIds,
  onMessageAuthor,
  onDiscussInChat,
  selectedQuestionId,
  onSelectQuestionId,
}: QuoraQaFeedProps) {
  const { user, isLoaded, isSignedIn } = useUser();
  const { toast } = useToast();
  const userId = user?.id ?? null;

  const [questions, setQuestions] = useState<QaQuestionRow[]>([]);
  const [questionUpvotes, setQuestionUpvotes] = useState<Set<string>>(new Set());
  const [answersByQuestion, setAnswersByQuestion] = useState<Record<string, QaAnswerRow[]>>({});
  const [answerUpvotes, setAnswerUpvotes] = useState<Set<string>>(new Set());
  const [loadingAnswersFor, setLoadingAnswersFor] = useState<string | null>(null);
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [submittingAnswerFor, setSubmittingAnswerFor] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [topicFilter, setTopicFilter] = useState<string>("All Topics");
  const [feedFilter, setFeedFilter] = useState<FeedFilter>("latest");

  // Ask Question modal state
  const [askOpen, setAskOpen] = useState(false);
  const [askTitle, setAskTitle] = useState("");
  const [askBody, setAskBody] = useState("");
  const [askTopic, setAskTopic] = useState<string>("Tech & Coding");
  const [askTags, setAskTags] = useState("");
  const [postingQuestion, setPostingQuestion] = useState(false);

  const loadQuestions = useCallback(async () => {
    if (!isLoaded || !isSignedIn || !userId) {
      setQuestions([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [{ data: qRows, error: qErr }, { data: upvoteRows }] = await Promise.all([
        supabase
          .from("qa_questions")
          .select(
            "id, author_id, title, body, topic, tags, upvotes_count, answers_count, accepted_answer_id, created_at",
          )
          .eq("is_hidden", false)
          .order("created_at", { ascending: false })
          .limit(100),
        supabase
          .from("qa_question_upvotes")
          .select("question_id")
          .eq("user_id", userId),
      ]);

      if (qErr) throw qErr;

      const list = (qRows ?? []) as QaQuestionRow[];
      setQuestions(list);
      setQuestionUpvotes(new Set((upvoteRows ?? []).map((u) => u.question_id)));

      const authorIds = Array.from(new Set(list.map((q) => q.author_id)));
      if (authorIds.length > 0) {
        void fetchProfilesByIds(authorIds);
      }
    } catch (err) {
      console.error("[QuoraQaFeed] loadQuestions failed", err);
    } finally {
      setLoading(false);
    }
  }, [isLoaded, isSignedIn, userId, fetchProfilesByIds]);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  const loadAnswers = useCallback(
    async (questionId: string) => {
      if (!userId) return;
      setLoadingAnswersFor(questionId);
      try {
        const { data: aRows, error } = await supabase
          .from("qa_answers")
          .select("id, question_id, author_id, body, upvotes_count, is_accepted, created_at")
          .eq("question_id", questionId)
          .eq("is_hidden", false)
          .order("is_accepted", { ascending: false })
          .order("upvotes_count", { ascending: false })
          .order("created_at", { ascending: true });
        if (error) throw error;

        const answers = (aRows ?? []) as QaAnswerRow[];
        setAnswersByQuestion((prev) => ({ ...prev, [questionId]: answers }));

        const answerIds = answers.map((a) => a.id);
        if (answerIds.length > 0) {
          const { data: myUpvotes } = await supabase
            .from("qa_answer_upvotes")
            .select("answer_id")
            .eq("user_id", userId)
            .in("answer_id", answerIds);
          if (myUpvotes) {
            setAnswerUpvotes((prev) => {
              const next = new Set(prev);
              for (const row of myUpvotes) next.add(row.answer_id);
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

  // Auto-load answers when a question is selected via query param or click
  useEffect(() => {
    if (selectedQuestionId && !answersByQuestion[selectedQuestionId]) {
      void loadAnswers(selectedQuestionId);
    }
  }, [selectedQuestionId, answersByQuestion, loadAnswers]);

  // Realtime sync on questions and answers
  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`qa-realtime-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "qa_questions" },
        () => {
          void loadQuestions();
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
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, selectedQuestionId, loadQuestions, loadAnswers]);

  const handleToggleQuestionUpvote = async (questionId: string) => {
    if (!userId) return;
    const currentlyUpvoted = questionUpvotes.has(questionId);

    setQuestionUpvotes((prev) => {
      const next = new Set(prev);
      if (currentlyUpvoted) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
    setQuestions((prev) =>
      prev.map((q) =>
        q.id === questionId
          ? { ...q, upvotes_count: Math.max(0, q.upvotes_count + (currentlyUpvoted ? -1 : 1)) }
          : q,
      ),
    );

    try {
      if (currentlyUpvoted) {
        const { error } = await supabase
          .from("qa_question_upvotes")
          .delete()
          .eq("question_id", questionId)
          .eq("user_id", userId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("qa_question_upvotes")
          .insert({ question_id: questionId, user_id: userId });
        if (error && error.code !== "23505") throw error;
      }
    } catch {
      void loadQuestions();
    }
  };

  const handleToggleAnswerUpvote = async (questionId: string, answerId: string) => {
    if (!userId) return;
    const currentlyUpvoted = answerUpvotes.has(answerId);

    setAnswerUpvotes((prev) => {
      const next = new Set(prev);
      if (currentlyUpvoted) next.delete(answerId);
      else next.add(answerId);
      return next;
    });
    setAnswersByQuestion((prev) => ({
      ...prev,
      [questionId]: (prev[questionId] ?? []).map((a) =>
        a.id === answerId
          ? { ...a, upvotes_count: Math.max(0, a.upvotes_count + (currentlyUpvoted ? -1 : 1)) }
          : a,
      ),
    }));

    try {
      if (currentlyUpvoted) {
        const { error } = await supabase
          .from("qa_answer_upvotes")
          .delete()
          .eq("answer_id", answerId)
          .eq("user_id", userId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("qa_answer_upvotes")
          .insert({ answer_id: answerId, user_id: userId });
        if (error && error.code !== "23505") throw error;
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
      await Promise.all([loadQuestions(), loadAnswers(questionId)]);
    } catch (err) {
      toast({
        title: "Could not update accepted answer",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleSubmitQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    const title = askTitle.trim();
    if (title.length < 8) {
      toast({
        title: "Question title is too short",
        description: "Please write a clear question title (at least 8 characters).",
        variant: "destructive",
      });
      return;
    }

    const tags = askTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 5);

    setPostingQuestion(true);
    try {
      const { data, error } = await supabase
        .from("qa_questions")
        .insert({
          author_id: userId,
          title,
          body: askBody.trim(),
          topic: askTopic,
          tags,
        })
        .select(
          "id, author_id, title, body, topic, tags, upvotes_count, answers_count, accepted_answer_id, created_at",
        )
        .single();
      if (error) throw error;

      setQuestions((prev) => [data as QaQuestionRow, ...prev]);
      setAskOpen(false);
      setAskTitle("");
      setAskBody("");
      setAskTags("");
      onSelectQuestionId((data as QaQuestionRow).id);
      toast({ title: "Question posted", description: "Peers can now answer and discuss it." });
    } catch (err) {
      toast({
        title: "Could not post question",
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

    setSubmittingAnswerFor(questionId);
    try {
      const { error } = await supabase.from("qa_answers").insert({
        question_id: questionId,
        author_id: userId,
        body,
      });
      if (error) throw error;

      setAnswerDrafts((prev) => ({ ...prev, [questionId]: "" }));
      await Promise.all([loadAnswers(questionId), loadQuestions()]);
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

  const handleDeleteQuestion = async (questionId: string) => {
    try {
      const { error } = await supabase.from("qa_questions").delete().eq("id", questionId);
      if (error) throw error;
      setQuestions((prev) => prev.filter((q) => q.id !== questionId));
      if (selectedQuestionId === questionId) onSelectQuestionId(null);
      toast({ title: "Question deleted" });
    } catch (err) {
      toast({
        title: "Could not delete question",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    }
  };

  const filteredQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = questions.filter((item) => {
      if (topicFilter !== "All Topics" && item.topic !== topicFilter) return false;
      if (feedFilter === "following" && !followingIds.has(item.author_id) && item.author_id !== userId) {
        return false;
      }
      if (feedFilter === "unanswered" && item.answers_count > 0) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.body.toLowerCase().includes(q) ||
        item.topic.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    if (feedFilter === "top") {
      list = [...list].sort(
        (a, b) => b.upvotes_count - a.upvotes_count || b.answers_count - a.answers_count,
      );
    }
    return list;
  }, [questions, search, topicFilter, feedFilter, followingIds, userId]);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-card border border-border rounded-xl p-3.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search questions, topics, tags..."
              className="pl-9 h-9 text-sm"
            />
          </div>

          <Select value={topicFilter} onValueChange={setTopicFilter}>
            <SelectTrigger className="w-[175px] h-9 text-sm">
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

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg bg-muted p-1">
            {(
              [
                { id: "latest", label: "Latest" },
                { id: "top", label: "Top" },
                { id: "following", label: "Following" },
                { id: "unanswered", label: "Unanswered" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFeedFilter(f.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  feedFilter === f.id
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <Button onClick={() => setAskOpen(true)} size="sm" className="gap-1.5 h-9">
            <Plus className="w-4 h-4" />
            Ask Question
          </Button>
        </div>
      </div>

      {/* Question Feed */}
      {loading ? (
        <div className="flex items-center justify-center py-14 text-sm text-muted-foreground gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading Q&amp;A feed…
        </div>
      ) : filteredQuestions.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <p className="text-sm text-muted-foreground">
              {feedFilter === "following"
                ? "No questions from people you follow yet. Follow peers or ask the first question."
                : "No questions match this filter yet."}
            </p>
            <Button onClick={() => setAskOpen(true)} size="sm" className="gap-1.5">
              <Plus className="w-4 h-4" /> Ask a Question
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredQuestions.map((q) => {
            const author = profilesById[q.author_id];
            const authorName = author?.display_name || "Member";
            const isOwn = q.author_id === userId;
            const upvoted = questionUpvotes.has(q.id);
            const expanded = selectedQuestionId === q.id;
            const answers = answersByQuestion[q.id] ?? [];

            return (
              <Card key={q.id} className={expanded ? "border-primary/40 shadow-sm" : ""}>
                <CardContent className="p-4 sm:p-5 space-y-3">
                  {/* Author & Follow/Message row */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Link to={`/user/${q.author_id}`} className="shrink-0">
                        <Avatar className="h-9 w-9">
                          <AvatarImage src={author?.avatar_url || ""} />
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

                    {!isOwn && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          variant={isFollowing(q.author_id) ? "secondary" : "outline"}
                          size="sm"
                          className="h-7 px-2.5 text-xs gap-1"
                          disabled={togglingUserId === q.author_id}
                          onClick={() => void onToggleFollow(q.author_id)}
                        >
                          {isFollowing(q.author_id) ? (
                            <>
                              <UserCheck className="w-3.5 h-3.5" /> Following
                            </>
                          ) : (
                            <>
                              <UserPlus className="w-3.5 h-3.5" /> Follow
                            </>
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs gap-1"
                          onClick={() => onMessageAuthor(q.author_id)}
                          title={`Message ${authorName}`}
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Message</span>
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Question title & body */}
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
                      <h3 className="text-base sm:text-lg font-semibold text-foreground group-hover:text-primary transition-colors leading-snug">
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

                  {/* Action Bar */}
                  <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Button
                        variant={upvoted ? "default" : "outline"}
                        size="sm"
                        className="h-8 gap-1 text-xs tabular-nums"
                        onClick={() => void handleToggleQuestionUpvote(q.id)}
                      >
                        <ArrowBigUp className={`w-4 h-4 ${upvoted ? "fill-current" : ""}`} />
                        Upvote · {q.upvotes_count}
                      </Button>

                      <Button
                        variant={expanded ? "secondary" : "outline"}
                        size="sm"
                        className="h-8 gap-1.5 text-xs tabular-nums"
                        onClick={() => {
                          const nextId = expanded ? null : q.id;
                          onSelectQuestionId(nextId);
                          if (nextId) void loadAnswers(nextId);
                        }}
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        {q.answers_count} {q.answers_count === 1 ? "Answer" : "Answers"}
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 gap-1.5 text-xs"
                        onClick={() => onDiscussInChat(q.id)}
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        Discuss in Chat
                      </Button>
                    </div>

                    <div className="flex items-center gap-2">
                      {q.accepted_answer_id && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Answered
                        </span>
                      )}
                      {isOwn && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => void handleDeleteQuestion(q.id)}
                          aria-label="Delete question"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Expanded Answers Drawer */}
                  {expanded && (
                    <div className="pt-3 mt-2 border-t border-border space-y-4">
                      {loadingAnswersFor === q.id ? (
                        <div className="flex items-center gap-2 text-xs text-muted-foreground py-3">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading answers…
                        </div>
                      ) : answers.length === 0 ? (
                        <p className="text-xs text-muted-foreground py-1">
                          No answers yet. Be the first to share a helpful response below.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {answers.map((ans) => {
                            const ansAuthor = profilesById[ans.author_id];
                            const ansName = ansAuthor?.display_name || "Member";
                            const ansUpvoted = answerUpvotes.has(ans.id);
                            return (
                              <div
                                key={ans.id}
                                className={`rounded-lg border p-3.5 space-y-2 ${
                                  ans.is_accepted
                                    ? "border-emerald-500/40 bg-emerald-500/5"
                                    : "border-border bg-muted/20"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <Link to={`/user/${ans.author_id}`}>
                                      <Avatar className="h-7 w-7">
                                        <AvatarImage src={ansAuthor?.avatar_url || ""} />
                                        <AvatarFallback>{ansName[0] || "M"}</AvatarFallback>
                                      </Avatar>
                                    </Link>
                                    <Link
                                      to={`/user/${ans.author_id}`}
                                      className="text-xs font-semibold text-foreground hover:underline"
                                    >
                                      {ansName}
                                    </Link>
                                    <span className="text-[11px] text-muted-foreground">
                                      ·{" "}
                                      {formatDistanceToNow(new Date(ans.created_at), {
                                        addSuffix: true,
                                      })}
                                    </span>
                                    {ans.is_accepted && (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                        · Best Answer
                                      </span>
                                    )}
                                  </div>

                                  {ans.author_id !== userId && (
                                    <div className="flex items-center gap-1">
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-6 px-2 text-[11px]"
                                        onClick={() => void onToggleFollow(ans.author_id)}
                                      >
                                        {isFollowing(ans.author_id) ? "Following" : "Follow"}
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-6 px-2 text-[11px]"
                                        onClick={() => onMessageAuthor(ans.author_id)}
                                      >
                                        Message
                                      </Button>
                                    </div>
                                  )}
                                </div>

                                <p className="text-sm text-foreground whitespace-pre-wrap break-words leading-relaxed">
                                  {ans.body}
                                </p>

                                <div className="flex items-center justify-between gap-2 pt-1">
                                  <Button
                                    variant={ansUpvoted ? "default" : "ghost"}
                                    size="sm"
                                    className="h-7 px-2 text-xs gap-1 tabular-nums"
                                    onClick={() => void handleToggleAnswerUpvote(q.id, ans.id)}
                                  >
                                    <ArrowBigUp
                                      className={`w-3.5 h-3.5 ${ansUpvoted ? "fill-current" : ""}`}
                                    />
                                    Helpful · {ans.upvotes_count}
                                  </Button>

                                  {isOwn && (
                                    <Button
                                      variant={ans.is_accepted ? "secondary" : "outline"}
                                      size="sm"
                                      className="h-7 px-2.5 text-xs gap-1"
                                      onClick={() => void handleAcceptAnswer(q.id, ans.id)}
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      {ans.is_accepted ? "Best Answer" : "Mark Best Answer"}
                                    </Button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Add Answer Composer */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSubmitAnswer(q.id);
                        }}
                        className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end"
                      >
                        <Textarea
                          value={answerDrafts[q.id] || ""}
                          onChange={(e) =>
                            setAnswerDrafts((prev) => ({
                              ...prev,
                              [q.id]: e.target.value.slice(0, 8000),
                            }))
                          }
                          placeholder="Write a thoughtful answer…"
                          rows={2}
                          className="flex-1 text-sm min-h-[60px]"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          className="gap-1.5 h-9 sm:self-end"
                          disabled={
                            submittingAnswerFor === q.id ||
                            !(answerDrafts[q.id] || "").trim()
                          }
                        >
                          {submittingAnswerFor === q.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          Post Answer
                        </Button>
                      </form>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Ask Question Modal */}
      <Dialog open={askOpen} onOpenChange={setAskOpen}>
        <DialogContent className="sm:max-w-[540px]">
          <DialogHeader>
            <DialogTitle>Ask the Community</DialogTitle>
            <DialogDescription>
              Post a clear question for peers, seniors, and mentors. Anyone can answer or discuss it with you in chat.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitQuestion} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="qa-topic">Topic</Label>
              <Select value={askTopic} onValueChange={setAskTopic}>
                <SelectTrigger id="qa-topic">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {QA_TOPICS.filter((t) => t !== "All Topics").map((topic) => (
                    <SelectItem key={topic} value={topic}>
                      {topic}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qa-title">Question *</Label>
              <Input
                id="qa-title"
                value={askTitle}
                onChange={(e) => setAskTitle(e.target.value.slice(0, 240))}
                placeholder="e.g., How should I structure system design prep for a backend internship?"
                maxLength={240}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qa-body">Context &amp; details (optional)</Label>
              <Textarea
                id="qa-body"
                value={askBody}
                onChange={(e) => setAskBody(e.target.value.slice(0, 5000))}
                placeholder="Share what you have already tried, your background, or specific constraints…"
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

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAskOpen(false)}
                disabled={postingQuestion}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={postingQuestion}>
                {postingQuestion && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Post Question
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
