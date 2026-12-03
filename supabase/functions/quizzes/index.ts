import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import JSZip from "https://esm.sh/jszip@3.10.1";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";
import { consumeAiQuota } from "../_shared/aiQuota.ts";
import {
  getMockSectionLabel,
  type MockSectionBlueprint,
} from "../_shared/mockTestConfig.ts";
import { getAiKey } from "../_shared/aiProvider.ts";

const ALLOWED_CATEGORIES = new Set([
  "Programming",
  "Engineering",
  "Science",
  "Mathematics",
  "Business & Finance",
  "Competitive Exams",
  "Career & Interviews",
  "General Knowledge",
]);

const ALLOWED_DIFFICULTIES = new Set(["Beginner", "Intermediate", "Advanced"]);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_BODY_BYTES = 15_000_000;
const MAX_STANDARD_BODY_BYTES = 262_144;
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const LATE_TRANSIT_GRACE_MS = 3_000;

const ALLOWED_PROCTOR_EVENTS = new Set([
  "fullscreen_exit",
  "tab_switch",
  "window_blur",
  "copy",
  "paste",
  "right_click",
]);
const FOCUS_COALESCE_EVENTS = new Set(["fullscreen_exit", "tab_switch", "window_blur"]);

interface ProctorEventRecord {
  id: string;
  eventType: string;
  warningNumber: number;
  actionTaken: string;
  details: string | null;
  occurredAt: string;
}

interface QuestionPayloadInput {
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string | null;
}

interface GradedQuestionResult {
  questionId: string;
  position: number;
  prompt: string;
  options: string[];
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string | null;
  sectionKey?: string | null;
  topicTag?: string | null;
}

const ALLOWED_MOCK_SECTIONS = new Set([
  "aptitude",
  "reasoning",
  "verbal",
  "core_subject",
  "coding_theory",
]);

type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "file"; file: { filename: string; file_data: string } };

interface ChatMessage {
  role: "system" | "user";
  content: string | ChatContentPart[];
}

const AI_QUIZ_SCHEMA = {
  type: "object",
  properties: {
    insufficient_content: { type: "boolean" },
    insufficient_reason: { type: "string" },
    title: { type: "string" },
    description: { type: "string" },
    domain_tags: { type: "array", items: { type: "string" } },
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          prompt: { type: "string" },
          options: { type: "array", items: { type: "string" } },
          correct_option_index: { type: "integer" },
          explanation: { type: "string" },
          source_line: { type: "string" },
        },
        required: [
          "prompt",
          "options",
          "correct_option_index",
          "explanation",
          "source_line",
        ],
        additionalProperties: false,
      },
    },
  },
  required: [
    "insufficient_content",
    "insufficient_reason",
    "title",
    "description",
    "domain_tags",
    "questions",
  ],
  additionalProperties: false,
};

const jsonResponse = (
  body: Record<string, unknown>,
  status: number,
  headers: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });

function normalizeCompare(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function decodeBase64Bytes(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, "");
  const binStr = atob(cleaned);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i += 1) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

// Reuses DOCX XML paragraph extraction from supabase/functions/parse-resume
async function extractDocxText(buf: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(buf);
  const doc = zip.file("word/document.xml");
  if (!doc) throw new Error("DOCX is missing word/document.xml.");
  const xml = await doc.async("string");
  const withBreaks = xml
    .replace(/<w:p[ >][^]*?<\/w:p>/g, (m) => m.replace(/<[^>]+>/g, "") + "\n")
    .replace(/<[^>]+>/g, "");
  const decoded = withBreaks
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
  return decoded.replace(/\n{3,}/g, "\n\n").trim();
}

function sanitizeDomainTags(raw: unknown, fallbackCategory: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (val: string) => {
    const clean = val.trim().slice(0, 48);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };
  add(fallbackCategory);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string") add(item);
      if (out.length >= 8) break;
    }
  }
  return out;
}

function validateQuizPayload(body: Record<string, unknown>): {
  error?: string;
  quiz?: {
    title: string;
    description: string | null;
    category: string;
    difficulty: string;
    domainTags: string[];
    rewardCoins: number;
    timeLimitSeconds: number | null;
    isPublished: boolean;
    questions: QuestionPayloadInput[];
  };
} {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title.length < 3 || title.length > 160) {
    return { error: "Quiz title must be between 3 and 160 characters." };
  }

  const description = typeof body.description === "string" ? body.description.trim() : "";
  if (description.length > 600) {
    return { error: "Description must be 600 characters or fewer." };
  }

  const category = typeof body.category === "string" ? body.category.trim() : "";
  if (!ALLOWED_CATEGORIES.has(category)) {
    return { error: "Please choose a valid quiz domain." };
  }

  const difficulty = typeof body.difficulty === "string" ? body.difficulty.trim() : "";
  if (!ALLOWED_DIFFICULTIES.has(difficulty)) {
    return { error: "Please choose a valid difficulty level." };
  }

  const domainTags = sanitizeDomainTags(body.domainTags, category);

  const rewardRaw = Number(body.rewardCoins ?? 25);
  if (!Number.isInteger(rewardRaw) || rewardRaw < 0 || rewardRaw > 500) {
    return { error: "Reward coins must be an integer between 0 and 500." };
  }

  let timeLimitSeconds: number | null = null;
  if (
    body.timeLimitSeconds !== null &&
    body.timeLimitSeconds !== undefined &&
    body.timeLimitSeconds !== ""
  ) {
    const parsedTime = Number(body.timeLimitSeconds);
    if (!Number.isInteger(parsedTime) || parsedTime < 30 || parsedTime > 7200) {
      return { error: "Time limit must be empty or between 30 and 7200 seconds." };
    }
    timeLimitSeconds = parsedTime;
  }

  const isPublished = body.isPublished !== false;
  const rawQuestions = Array.isArray(body.questions) ? body.questions : [];
  if (rawQuestions.length < 1 || rawQuestions.length > 50) {
    return { error: "A quiz must contain between 1 and 50 questions." };
  }

  const questions: QuestionPayloadInput[] = [];
  for (let i = 0; i < rawQuestions.length; i += 1) {
    const q = rawQuestions[i] as Record<string, unknown> | null;
    if (!q || typeof q !== "object") {
      return { error: `Question ${i + 1} is invalid.` };
    }

    const prompt = typeof q.prompt === "string" ? q.prompt.trim() : "";
    if (prompt.length < 3 || prompt.length > 1000) {
      return { error: `Question ${i + 1} prompt must be 3–1000 characters.` };
    }

    const rawOptions = Array.isArray(q.options) ? q.options : [];
    const options = rawOptions
      .map((opt) => (typeof opt === "string" ? opt.trim() : ""))
      .filter((opt) => opt.length > 0);

    if (options.length < 2 || options.length > 6 || options.length !== rawOptions.length) {
      return { error: `Question ${i + 1} must have 2–6 non-empty options.` };
    }

    for (const opt of options) {
      if (opt.length > 300) {
        return { error: `Options in Question ${i + 1} must be 300 characters or fewer.` };
      }
    }

    const correctOptionIndex = Number(q.correctOptionIndex);
    if (
      !Number.isInteger(correctOptionIndex) ||
      correctOptionIndex < 0 ||
      correctOptionIndex >= options.length
    ) {
      return { error: `Question ${i + 1} must select a valid correct option.` };
    }

    const explanation = typeof q.explanation === "string" ? q.explanation.trim() : "";
    if (explanation.length > 1450) {
      return { error: `Explanation in Question ${i + 1} must be 1450 characters or fewer.` };
    }

    questions.push({
      prompt,
      options,
      correctOptionIndex,
      explanation: explanation || null,
    });
  }

  return {
    quiz: {
      title,
      description: description || null,
      category,
      difficulty,
      domainTags,
      rewardCoins: rewardRaw,
      timeLimitSeconds,
      isPublished,
      questions,
    },
  };
}

interface AiGeneratedQuizPayload {
  insufficient_content?: boolean;
  insufficient_reason?: string;
  title?: string;
  description?: string;
  domain_tags?: unknown[];
  questions?: unknown[];
}

async function callQuizAiGateway(
  apiKey: string,
  messages: ChatMessage[],
): Promise<AiGeneratedQuizPayload> {
  const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Lovable-API-Key": apiKey,
    },
    body: JSON.stringify({
      model: "openai/gpt-5.5",
      messages,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "ai_quiz",
          strict: true,
          schema: AI_QUIZ_SCHEMA,
        },
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    if (res.status === 429) {
      throw new Error("AI service is busy right now. Please try again shortly.");
    }
    if (res.status === 402) {
      throw new Error("AI credits exhausted. Please try again later.");
    }
    throw new Error(`AI gateway ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("Empty AI response.");
  }

  const parsed = JSON.parse(content);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("AI returned invalid JSON structure.");
  }
  return parsed as AiGeneratedQuizPayload;
}

function validateAndCollectAiQuestions(
  rawQuestions: unknown[] | undefined,
  mode: "topic" | "file",
  targetCount: number,
  seenPrompts: Set<string>,
  acc: QuestionPayloadInput[],
): void {
  if (!Array.isArray(rawQuestions)) return;

  for (const item of rawQuestions) {
    if (acc.length >= targetCount) break;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const q = item as Record<string, unknown>;

    const prompt = typeof q.prompt === "string" ? q.prompt.trim().replace(/\s+/g, " ") : "";
    if (prompt.length < 8 || prompt.length > 950) continue;

    const promptKey = normalizeCompare(prompt);
    if (!promptKey || seenPrompts.has(promptKey)) continue;

    const rawOptions = Array.isArray(q.options) ? q.options : [];
    if (rawOptions.length !== 4) continue;

    const options = rawOptions.map((o) =>
      typeof o === "string" ? o.trim().replace(/\s+/g, " ") : "",
    );
    if (options.some((o) => o.length < 1 || o.length > 300)) continue;

    // Require 4 distinct options (no duplicates)
    const optionKeys = new Set(options.map((o) => normalizeCompare(o)));
    if (optionKeys.size !== 4) continue;

    const correctIdx = Number(q.correct_option_index);
    if (!Number.isInteger(correctIdx) || correctIdx < 0 || correctIdx > 3) continue;

    const explanation =
      typeof q.explanation === "string" ? q.explanation.trim().replace(/\s+/g, " ") : "";
    if (explanation.length < 5) continue;

    let finalExplanation: string;
    if (mode === "file") {
      const sourceLine =
        typeof q.source_line === "string"
          ? q.source_line.trim().replace(/\s+/g, " ")
          : "";
      const lowerSource = sourceLine.toLowerCase();
      if (
        sourceLine.length < 5 ||
        lowerSource === "n/a" ||
        lowerSource === "none" ||
        lowerSource === "not applicable"
      ) {
        continue;
      }
      const cleanExp = explanation.slice(0, 900);
      const cleanSource = sourceLine.slice(0, 450);
      finalExplanation = `${cleanExp}\nSource: "${cleanSource}"`;
    } else {
      finalExplanation = explanation.slice(0, 1000);
    }

    seenPrompts.add(promptKey);
    acc.push({
      prompt,
      options,
      correctOptionIndex: correctIdx,
      explanation: finalExplanation,
    });
  }
}

async function requireAdmin(supa: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await supa.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  return !error && Boolean(data);
}

async function replaceQuizQuestions(
  supa: SupabaseClient,
  quizId: string,
  questions: QuestionPayloadInput[],
): Promise<void> {
  // Remove existing questions (cascades to quiz_question_keys)
  const { error: delErr } = await supa.from("quiz_questions").delete().eq("quiz_id", quizId);
  if (delErr) throw delErr;

  const questionRows = questions.map((q, idx) => ({
    quiz_id: quizId,
    position: idx,
    prompt: q.prompt,
    options: q.options,
  }));

  const { data: insertedQuestions, error: insQErr } = await supa
    .from("quiz_questions")
    .insert(questionRows)
    .select("id, position")
    .order("position", { ascending: true });

  if (insQErr || !insertedQuestions) {
    throw new Error(insQErr?.message || "Failed to save quiz questions.");
  }

  const keyRows = insertedQuestions.map((row) => {
    const src = questions[row.position as number];
    return {
      question_id: row.id as string,
      quiz_id: quizId,
      correct_option_index: src.correctOptionIndex,
      explanation: src.explanation,
    };
  });

  const { error: insKeyErr } = await supa.from("quiz_question_keys").insert(keyRows);
  if (insKeyErr) {
    throw new Error(insKeyErr.message);
  }
}

function computeEffectiveDurationSeconds(
  timeLimitSeconds: number | null | undefined,
  questionCount: number,
): number {
  if (typeof timeLimitSeconds === "number" && Number.isFinite(timeLimitSeconds) && timeLimitSeconds >= 30) {
    return Math.min(10800, Math.round(timeLimitSeconds));
  }
  return Math.min(10800, Math.max(300, Math.max(1, questionCount) * 90));
}

function formatProctorEventRow(row: Record<string, unknown>): ProctorEventRecord {
  return {
    id: String(row.id ?? ""),
    eventType: String(row.event_type ?? ""),
    warningNumber: Number(row.warning_number ?? 1),
    actionTaken: String(row.action_taken ?? "warned"),
    details: typeof row.details === "string" ? row.details : null,
    occurredAt: String(row.occurred_at ?? ""),
  };
}

async function fetchSessionProctorEvents(
  supa: SupabaseClient,
  sessionId: string,
): Promise<ProctorEventRecord[]> {
  const { data, error } = await supa
    .from("quiz_proctor_events")
    .select("id, event_type, warning_number, action_taken, details, occurred_at")
    .eq("session_id", sessionId)
    .order("occurred_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => formatProctorEventRow(r as Record<string, unknown>));
}

async function verifyQuizAccessForUser(
  supa: SupabaseClient,
  quizId: string,
  callerUserId: string,
) {
  const { data: quiz, error: quizErr } = await supa
    .from("quizzes")
    .select(
      "id, title, category, difficulty, reward_coins, time_limit_seconds, is_published, is_ai_generated, quiz_kind, created_by, source_type, source_label",
    )
    .eq("id", quizId)
    .maybeSingle();

  if (quizErr) throw quizErr;
  if (!quiz) {
    return { ok: false as const, status: 404, error: "Quiz not found." };
  }

  const isAiQuiz = Boolean(quiz.is_ai_generated);
  if (isAiQuiz) {
    if (quiz.created_by !== callerUserId) {
      return {
        ok: false as const,
        status: 403,
        error: "This private AI quiz belongs to another member.",
      };
    }
  } else if (!quiz.is_published) {
    const isAdmin = await requireAdmin(supa, callerUserId);
    if (!isAdmin) {
      return { ok: false as const, status: 403, error: "This quiz is not published." };
    }
  }

  return { ok: true as const, quiz };
}

function sanitizeAnswersAgainstQuestions(
  rawAnswers: unknown,
  questions: Array<{ id: unknown; options: unknown }>,
): Record<string, number> {
  const optionLengthByQuestion = new Map<string, number>();
  for (const q of questions) {
    const opts = Array.isArray(q.options) ? q.options : [];
    optionLengthByQuestion.set(String(q.id), opts.length);
  }

  const source =
    rawAnswers && typeof rawAnswers === "object" && !Array.isArray(rawAnswers)
      ? (rawAnswers as Record<string, unknown>)
      : {};

  const sanitized: Record<string, number> = {};
  for (const [qId, len] of optionLengthByQuestion.entries()) {
    const rawVal = source[qId];
    if (
      typeof rawVal === "number" &&
      Number.isInteger(rawVal) &&
      rawVal >= 0 &&
      rawVal < len
    ) {
      sanitized[qId] = rawVal;
    }
  }
  return sanitized;
}

function sanitizeMarkedQuestions(
  rawMarked: unknown,
  questions: Array<{ id: unknown }>,
): string[] {
  if (!Array.isArray(rawMarked)) return [];
  const validIds = new Set(questions.map((q) => String(q.id)));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of rawMarked) {
    if (typeof item === "string" && validIds.has(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
      if (out.length >= 100) break;
    }
  }
  return out;
}

function sanitizeSectionElapsed(rawElapsed: unknown): Record<string, number> {
  if (!rawElapsed || typeof rawElapsed !== "object" || Array.isArray(rawElapsed)) {
    return {};
  }
  const src = rawElapsed as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const key of ALLOWED_MOCK_SECTIONS) {
    const val = Number(src[key]);
    if (Number.isFinite(val) && val >= 0) {
      out[key] = Math.min(10800, Math.round(val));
    }
  }
  return out;
}

interface MockSectionScoreSummary {
  sectionKey: string;
  label: string;
  correctCount: number;
  totalCount: number;
  scorePercent: number;
  allocatedSeconds: number;
  spentSeconds: number;
}

interface MockWeakTopicSummary {
  sectionKey: string;
  sectionLabel: string;
  topic: string;
  correctCount: number;
  totalCount: number;
  accuracyPercent: number;
}

interface MockStudyRecommendation {
  topic: string;
  sectionLabel: string;
  action: string;
  why: string;
}

async function buildStudyNextRecommendations(params: {
  company: string;
  role: string;
  sectionScores: MockSectionScoreSummary[];
  weakTopics: MockWeakTopicSummary[];
}): Promise<MockStudyRecommendation[]> {
  const { company, role, sectionScores, weakTopics } = params;

  const fallbackList: MockStudyRecommendation[] =
    weakTopics.length > 0
      ? weakTopics.slice(0, 5).map((wt) => ({
          topic: wt.topic,
          sectionLabel: wt.sectionLabel,
          action: `Review core formulas and solve 10–15 timed practice problems on ${wt.topic} tailored to ${role} interviews.`,
          why: `Scored ${wt.correctCount}/${wt.totalCount} (${wt.accuracyPercent}%) in ${wt.sectionLabel}.`,
        }))
      : sectionScores
          .slice()
          .sort((a, b) => a.scorePercent - b.scorePercent)
          .slice(0, 3)
          .map((sec) => ({
            topic: `${sec.label} Speed & Edge Cases`,
            sectionLabel: sec.label,
            action: `Practice harder timed ${sec.label} drills for ${role} to push accuracy from ${sec.scorePercent}% toward 95%+.`,
            why: `${sec.label} scored ${sec.scorePercent}% (${sec.correctCount}/${sec.totalCount}).`,
          }));

  const LOVABLE_API_KEY = getAiKey();
  if (!LOVABLE_API_KEY) return fallbackList;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8500);
  try {
    const schema = {
      type: "object",
      properties: {
        recommendations: {
          type: "array",
          items: {
            type: "object",
            properties: {
              topic: { type: "string" },
              sectionLabel: { type: "string" },
              action: { type: "string" },
              why: { type: "string" },
            },
            required: ["topic", "sectionLabel", "action", "why"],
            additionalProperties: false,
          },
        },
      },
      required: ["recommendations"],
      additionalProperties: false,
    };

    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "Lovable-API-Key": LOVABLE_API_KEY,
      },
      body: JSON.stringify({
        model: "openai/gpt-5.5",
        messages: [
          {
            role: "system",
            content:
              "You are a placement mentor. Given a student's mock test section scores and weak topics for a target company/role, output 3 to 5 concise, actionable 'what to study next' recommendations as JSON.",
          },
          {
            role: "user",
            content: `Company style: ${company}\nRole: ${role}\nSection scores: ${JSON.stringify(
              sectionScores.map((s) => ({
                section: s.label,
                scorePercent: s.scorePercent,
                correct: `${s.correctCount}/${s.totalCount}`,
              })),
            )}\nWeak topics: ${JSON.stringify(weakTopics.slice(0, 8))}`,
          },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "study_next_plan",
            strict: true,
            schema,
          },
        },
      }),
    });

    if (!res.ok) return fallbackList;
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string") return fallbackList;
    const parsed = JSON.parse(content);
    const list = Array.isArray(parsed?.recommendations) ? parsed.recommendations : [];
    const cleaned: MockStudyRecommendation[] = [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      const topic = typeof r.topic === "string" ? r.topic.trim().slice(0, 120) : "";
      const sectionLabel =
        typeof r.sectionLabel === "string" ? r.sectionLabel.trim().slice(0, 60) : "";
      const action = typeof r.action === "string" ? r.action.trim().slice(0, 320) : "";
      const why = typeof r.why === "string" ? r.why.trim().slice(0, 220) : "";
      if (topic && sectionLabel && action && why) {
        cleaned.push({ topic, sectionLabel, action, why });
      }
      if (cleaned.length >= 5) break;
    }
    return cleaned.length > 0 ? cleaned : fallbackList;
  } catch {
    return fallbackList;
  } finally {
    clearTimeout(timer);
  }
}

async function finalizeSessionAttempt(params: {
  supa: SupabaseClient;
  callerUserId: string;
  quiz: Record<string, unknown>;
  session: Record<string, unknown>;
  rawAnswers: unknown;
  rawSectionElapsed?: unknown;
  submissionReason: "manual" | "auto_violation" | "time_up";
}): Promise<
  | { ok: true; payload: Record<string, unknown> }
  | { ok: false; status: number; error: string }
> {
  const { supa, callerUserId, quiz, session, rawAnswers, rawSectionElapsed, submissionReason } =
    params;
  const quizId = String(quiz.id);
  const sessionId = String(session.id);
  const isAiQuiz = Boolean(quiz.is_ai_generated);

  const [{ data: questions, error: qErr }, { data: keys, error: kErr }, proctorEvents] =
    await Promise.all([
      supa
        .from("quiz_questions")
        .select("id, position, prompt, options, section_key, topic_tag")
        .eq("quiz_id", quizId)
        .order("position", { ascending: true }),
      supa
        .from("quiz_question_keys")
        .select("question_id, correct_option_index, explanation")
        .eq("quiz_id", quizId),
      fetchSessionProctorEvents(supa, sessionId),
    ]);

  if (qErr) throw qErr;
  if (kErr) throw kErr;

  if (!questions || questions.length === 0) {
    return { ok: false, status: 400, error: "Quiz has no questions." };
  }

  const keyMap = new Map<
    string,
    { correct_option_index: number; explanation: string | null }
  >();
  for (const k of keys ?? []) {
    keyMap.set(k.question_id as string, {
      correct_option_index: Number(k.correct_option_index),
      explanation: (k.explanation as string | null) ?? null,
    });
  }

  const mergedSource: Record<string, unknown> = {
    ...(session.answers && typeof session.answers === "object" && !Array.isArray(session.answers)
      ? (session.answers as Record<string, unknown>)
      : {}),
    ...(rawAnswers && typeof rawAnswers === "object" && !Array.isArray(rawAnswers)
      ? (rawAnswers as Record<string, unknown>)
      : {}),
  };

  const sanitizedAnswers = sanitizeAnswersAgainstQuestions(mergedSource, questions);
  const isPlacementMock = quiz.quiz_kind === "placement_mock";
  const results: GradedQuestionResult[] = [];
  let correctCount = 0;

  for (const q of questions) {
    const qId = q.id as string;
    const options = Array.isArray(q.options) ? (q.options as string[]) : [];
    const keyInfo = keyMap.get(qId);
    if (!keyInfo) {
      throw new Error("Quiz answer key is incomplete.");
    }

    const selectedIndex =
      typeof sanitizedAnswers[qId] === "number" ? sanitizedAnswers[qId] : -1;

    if (submissionReason === "manual" && selectedIndex === -1 && !isPlacementMock) {
      return {
        ok: false,
        status: 400,
        error: `Please select an answer for question ${(q.position as number) + 1}.`,
      };
    }

    const isCorrect = selectedIndex === keyInfo.correct_option_index;
    if (isCorrect) correctCount += 1;

    results.push({
      questionId: qId,
      position: q.position as number,
      prompt: q.prompt as string,
      options,
      selectedIndex,
      correctIndex: keyInfo.correct_option_index,
      isCorrect,
      explanation: keyInfo.explanation,
      sectionKey: (q.section_key as string | null) ?? null,
      topicTag: (q.topic_tag as string | null) ?? null,
    });
  }

  const startedAtMs = new Date(String(session.started_at)).getTime();
  const endsAtMs = new Date(String(session.ends_at)).getTime();
  const nowMs = Date.now();
  const maxAllowedSec = Math.max(1, Math.round((endsAtMs - startedAtMs) / 1000));
  const elapsedSec = Math.max(1, Math.round((nowMs - startedAtMs) / 1000));
  const durationSeconds = Math.min(maxAllowedSec, elapsedSec);

  const submittedIso = new Date(nowMs).toISOString();
  const nextStatus = submissionReason === "auto_violation" ? "auto_submitted" : "submitted";

  const mergedSectionElapsed =
    rawSectionElapsed !== undefined
      ? {
          ...sanitizeSectionElapsed(session.section_elapsed),
          ...sanitizeSectionElapsed(rawSectionElapsed),
        }
      : sanitizeSectionElapsed(session.section_elapsed);

  // Atomically lock session so concurrent submits cannot double-score
  const { data: lockedSession, error: lockErr } = await supa
    .from("quiz_sessions")
    .update({
      status: nextStatus,
      submitted_at: submittedIso,
      answers: sanitizedAnswers,
      section_elapsed: mergedSectionElapsed,
    })
    .eq("id", sessionId)
    .eq("user_id", callerUserId)
    .eq("status", "in_progress")
    .select("id")
    .maybeSingle();

  if (lockErr) throw lockErr;
  if (!lockedSession) {
    return { ok: false, status: 409, error: "This quiz session was already submitted." };
  }

  const totalQuestions = questions.length;
  const scorePercent = Math.round((correctCount / totalQuestions) * 100);

  const { data: attemptRow, error: attemptErr } = await supa
    .from("quiz_attempts")
    .insert({
      quiz_id: quizId,
      session_id: sessionId,
      user_id: callerUserId,
      answers: results,
      correct_count: correctCount,
      total_questions: totalQuestions,
      score_percent: scorePercent,
      coins_awarded: 0,
      duration_seconds: durationSeconds,
      submission_reason: submissionReason,
      violation_count: proctorEvents.length,
      proctor_events: proctorEvents,
    })
    .select("id, created_at")
    .single();

  if (attemptErr || !attemptRow) {
    throw new Error(attemptErr?.message || "Failed to record quiz attempt.");
  }

  await supa
    .from("quiz_sessions")
    .update({ attempt_id: attemptRow.id as string })
    .eq("id", sessionId);

  let mockResult: {
    sectionScores: MockSectionScoreSummary[];
    weakTopics: MockWeakTopicSummary[];
    studyNext: MockStudyRecommendation[];
  } | null = null;

  if (isPlacementMock) {
    const { data: mockMeta } = await supa
      .from("placement_mock_tests")
      .select("id, company, role, sections")
      .eq("quiz_id", quizId)
      .eq("user_id", callerUserId)
      .maybeSingle();

    const sectionElapsed = mergedSectionElapsed;
    const blueprintSections = Array.isArray(mockMeta?.sections)
      ? (mockMeta?.sections as MockSectionBlueprint[])
      : [];

    const orderedSectionKeys =
      blueprintSections.length > 0
        ? blueprintSections.map((s) => s.key)
        : Array.from(
            new Set(
              results
                .map((r) => r.sectionKey)
                .filter((k): k is string => typeof k === "string" && k.length > 0),
            ),
          );

    const sectionScores: MockSectionScoreSummary[] = orderedSectionKeys.map((sKey) => {
      const bp = blueprintSections.find((b) => b.key === sKey);
      const secResults = results.filter((r) => r.sectionKey === sKey);
      const secCorrect = secResults.filter((r) => r.isCorrect).length;
      const secTotal = secResults.length;
      return {
        sectionKey: sKey,
        label: bp?.label ?? getMockSectionLabel(sKey),
        correctCount: secCorrect,
        totalCount: secTotal,
        scorePercent: secTotal > 0 ? Math.round((secCorrect / secTotal) * 100) : 0,
        allocatedSeconds: bp?.allocatedSeconds ?? 0,
        spentSeconds: sectionElapsed[sKey] ?? 0,
      };
    });

    const topicMap = new Map<
      string,
      { sectionKey: string; sectionLabel: string; topic: string; correct: number; total: number }
    >();
    for (const r of results) {
      const sKey = r.sectionKey ?? "general";
      const topic = (r.topicTag ?? getMockSectionLabel(sKey)).trim();
      const mapKey = `${sKey}::${topic.toLowerCase()}`;
      const existing = topicMap.get(mapKey) ?? {
        sectionKey: sKey,
        sectionLabel: getMockSectionLabel(sKey),
        topic,
        correct: 0,
        total: 0,
      };
      existing.total += 1;
      if (r.isCorrect) existing.correct += 1;
      topicMap.set(mapKey, existing);
    }

    const weakTopics: MockWeakTopicSummary[] = Array.from(topicMap.values())
      .map((entry) => ({
        sectionKey: entry.sectionKey,
        sectionLabel: entry.sectionLabel,
        topic: entry.topic,
        correctCount: entry.correct,
        totalCount: entry.total,
        accuracyPercent: entry.total > 0 ? Math.round((entry.correct / entry.total) * 100) : 0,
      }))
      .filter((entry) => entry.accuracyPercent < 70)
      .sort((a, b) => a.accuracyPercent - b.accuracyPercent || b.totalCount - a.totalCount)
      .slice(0, 10);

    const studyNext = await buildStudyNextRecommendations({
      company: String(mockMeta?.company ?? "Target Company"),
      role: String(mockMeta?.role ?? "Target Role"),
      sectionScores,
      weakTopics,
    });

    if (mockMeta?.id) {
      await supa.from("placement_mock_results").insert({
        mock_test_id: mockMeta.id as string,
        attempt_id: attemptRow.id as string,
        quiz_id: quizId,
        user_id: callerUserId,
        section_scores: sectionScores,
        weak_topics: weakTopics,
        study_next: studyNext,
      });
    }

    mockResult = {
      sectionScores,
      weakTopics,
      studyNext,
    };
  }

  let coinsAwarded = 0;
  let alreadyAwarded = false;
  let totalCoinsBalance: number | null = null;

  const rewardCoins = isAiQuiz ? 0 : Number(quiz.reward_coins ?? 0);
  if (rewardCoins > 0) {
    const { error: claimErr } = await supa.from("quiz_coin_awards").insert({
      quiz_id: quizId,
      user_id: callerUserId,
      attempt_id: attemptRow.id as string,
      coins_awarded: rewardCoins,
    });

    if (claimErr) {
      if (claimErr.code === "23505") {
        alreadyAwarded = true;
      } else {
        throw claimErr;
      }
    } else {
      const { data: awardRes, error: awardErr } = await supa.rpc("award_coins", {
        p_user_id: callerUserId,
        p_amount: rewardCoins,
        p_type: "quiz_reward",
        p_reward_key: null,
        p_reference_id: quizId,
        p_reference_type: "quiz",
        p_notes: `Completed quiz: ${quiz.title}`,
        p_metadata: {
          quiz_id: quizId,
          attempt_id: attemptRow.id,
          score_percent: scorePercent,
        },
      });

      if (awardErr || !(awardRes as Record<string, unknown> | null)?.success) {
        await supa
          .from("quiz_coin_awards")
          .delete()
          .eq("quiz_id", quizId)
          .eq("user_id", callerUserId);
        throw new Error(awardErr?.message || "Failed to credit quiz reward coins.");
      }

      coinsAwarded = rewardCoins;
      totalCoinsBalance = Number((awardRes as Record<string, unknown>).balance ?? 0);

      await supa
        .from("quiz_attempts")
        .update({ coins_awarded: rewardCoins })
        .eq("id", attemptRow.id as string);
    }
  }

  if (totalCoinsBalance === null) {
    const { data: uc } = await supa
      .from("user_coins")
      .select("total_coins")
      .eq("user_id", callerUserId)
      .maybeSingle();
    totalCoinsBalance = Number(uc?.total_coins ?? 0);
  }

  return {
    ok: true,
    payload: {
      success: true,
      attemptId: attemptRow.id,
      sessionId,
      createdAt: attemptRow.created_at,
      startedAt: session.started_at,
      endsAt: session.ends_at,
      submittedAt: submittedIso,
      submissionReason,
      violationCount: proctorEvents.length,
      proctorEvents,
      quizId,
      quizKind: quiz.quiz_kind ?? "standard",
      isAiGenerated: isAiQuiz,
      sourceType: quiz.source_type ?? "curated",
      sourceLabel: quiz.source_label ?? null,
      correctCount,
      totalQuestions,
      scorePercent,
      durationSeconds,
      coinsAwarded,
      alreadyAwarded,
      totalCoins: totalCoinsBalance,
      results,
      ...(mockResult ? { mockResult } : {}),
    },
  };
}

Deno.serve(async (req) => {
  const { allowed: originAllowed, headers: corsHeaders } = buildAppCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response(null, { status: originAllowed ? 204 : 403, headers: corsHeaders });
  }
  if (!originAllowed) {
    return jsonResponse({ success: false, error: "Origin not allowed." }, 403, corsHeaders);
  }
  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed." }, 405, corsHeaders);
  }

  let callerUserId: string;
  try {
    callerUserId = await verifyClerkToken(req.headers.get("Authorization"));
  } catch (e) {
    return jsonResponse(
      { success: false, error: e instanceof Error ? e.message : "Authentication required." },
      401,
      corsHeaders,
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ success: false, error: "Server configuration error." }, 500, corsHeaders);
  }

  const supa = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const contentLength = Number(req.headers.get("content-length") || "0");
  if (contentLength > MAX_BODY_BYTES) {
    return jsonResponse(
      { success: false, error: "Request body too large (max 10 MB file)." },
      413,
      corsHeaders,
    );
  }

  let body: Record<string, unknown> = {};
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
      return jsonResponse(
        { success: false, error: "Request body too large (max 10 MB file)." },
        413,
        corsHeaders,
      );
    }
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonResponse({ success: false, error: "Invalid JSON body." }, 400, corsHeaders);
    }
    body = parsed as Record<string, unknown>;
    const actionPreview = typeof body.action === "string" ? body.action : "";
    if (actionPreview !== "create_ai_quiz" && raw.length > MAX_STANDARD_BODY_BYTES) {
      return jsonResponse({ success: false, error: "Request body too large." }, 413, corsHeaders);
    }
  } catch {
    return jsonResponse({ success: false, error: "Invalid JSON body." }, 400, corsHeaders);
  }

  const action = typeof body.action === "string" ? body.action : "";

  try {
    // 1A. Get Active Proctored Session (resumes timer & autosaved answers across refresh)
    if (action === "get_active_session") {
      const quizId = typeof body.quizId === "string" ? body.quizId.trim() : "";
      if (!UUID_REGEX.test(quizId)) {
        return jsonResponse({ success: false, error: "Valid quizId is required." }, 400, corsHeaders);
      }

      const access = await verifyQuizAccessForUser(supa, quizId, callerUserId);
      if (!access.ok) {
        return jsonResponse({ success: false, error: access.error }, access.status, corsHeaders);
      }

      const { data: activeRow, error: actErr } = await supa
        .from("quiz_sessions")
        .select("*")
        .eq("user_id", callerUserId)
        .eq("quiz_id", quizId)
        .eq("status", "in_progress")
        .maybeSingle();

      if (actErr) throw actErr;

      const serverNow = new Date().toISOString();
      if (!activeRow) {
        return jsonResponse({ success: true, serverNow, session: null }, 200, corsHeaders);
      }

      const endsAtMs = new Date(activeRow.ends_at as string).getTime();
      if (Date.now() > endsAtMs + LATE_TRANSIT_GRACE_MS) {
        await supa
          .from("quiz_sessions")
          .update({ status: "expired" })
          .eq("id", activeRow.id as string)
          .eq("status", "in_progress");

        return jsonResponse(
          {
            success: true,
            serverNow,
            session: null,
            expiredSession: {
              id: activeRow.id,
              quizId,
              startedAt: activeRow.started_at,
              endsAt: activeRow.ends_at,
              message:
                "Your previous timed session has ended. Late answers are rejected.",
            },
          },
          200,
          corsHeaders,
        );
      }

      const events = await fetchSessionProctorEvents(supa, activeRow.id as string);
      return jsonResponse(
        {
          success: true,
          serverNow,
          session: {
            id: activeRow.id,
            quizId,
            status: activeRow.status,
            startedAt: activeRow.started_at,
            endsAt: activeRow.ends_at,
            answers: activeRow.answers ?? {},
            markedQuestions: Array.isArray(activeRow.marked_questions)
              ? activeRow.marked_questions
              : [],
            sectionElapsed:
              activeRow.section_elapsed && typeof activeRow.section_elapsed === "object"
                ? activeRow.section_elapsed
                : {},
            violationCount: Number(activeRow.violation_count ?? 0),
            fullscreenSupported: Boolean(activeRow.fullscreen_supported),
            events,
          },
        },
        200,
        corsHeaders,
      );
    }

    // 1B. Start (or resume) a Proctored Exam Session
    if (action === "start_session") {
      const quizId = typeof body.quizId === "string" ? body.quizId.trim() : "";
      if (!UUID_REGEX.test(quizId)) {
        return jsonResponse({ success: false, error: "Valid quizId is required." }, 400, corsHeaders);
      }

      const { data: suspended } = await supa.rpc("is_user_suspended", { p_user_id: callerUserId });
      if (suspended) {
        return jsonResponse(
          { success: false, error: "Suspended accounts cannot start proctored quizzes." },
          403,
          corsHeaders,
        );
      }

      const access = await verifyQuizAccessForUser(supa, quizId, callerUserId);
      if (!access.ok) {
        return jsonResponse({ success: false, error: access.error }, access.status, corsHeaders);
      }

      const serverNowDate = new Date();
      const serverNow = serverNowDate.toISOString();

      // Resume existing active session without resetting the timer
      const { data: existing, error: exErr } = await supa
        .from("quiz_sessions")
        .select("*")
        .eq("user_id", callerUserId)
        .eq("quiz_id", quizId)
        .eq("status", "in_progress")
        .maybeSingle();

      if (exErr) throw exErr;

      if (existing) {
        const endsAtMs = new Date(existing.ends_at as string).getTime();
        if (Date.now() <= endsAtMs) {
          const events = await fetchSessionProctorEvents(supa, existing.id as string);
          return jsonResponse(
            {
              success: true,
              resumed: true,
              serverNow,
              session: {
                id: existing.id,
                quizId,
                status: existing.status,
                startedAt: existing.started_at,
                endsAt: existing.ends_at,
                answers: existing.answers ?? {},
                markedQuestions: Array.isArray(existing.marked_questions)
                  ? existing.marked_questions
                  : [],
                sectionElapsed:
                  existing.section_elapsed && typeof existing.section_elapsed === "object"
                    ? existing.section_elapsed
                    : {},
                violationCount: Number(existing.violation_count ?? 0),
                fullscreenSupported: Boolean(existing.fullscreen_supported),
                events,
              },
            },
            200,
            corsHeaders,
          );
        }

        // Previous active session ran out of time
        await supa
          .from("quiz_sessions")
          .update({ status: "expired" })
          .eq("id", existing.id as string)
          .eq("status", "in_progress");
      }

      if (body.agreedToRules !== true) {
        return jsonResponse(
          {
            success: false,
            error: "You must read and agree to the proctored exam rules before starting.",
          },
          400,
          corsHeaders,
        );
      }

      const fullscreenSupported = body.fullscreenSupported !== false;

      const { count: questionCount, error: cntErr } = await supa
        .from("quiz_questions")
        .select("id", { count: "exact", head: true })
        .eq("quiz_id", quizId);

      if (cntErr) throw cntErr;
      if (!questionCount || questionCount <= 0) {
        return jsonResponse({ success: false, error: "Quiz has no questions." }, 400, corsHeaders);
      }

      const durationSeconds = computeEffectiveDurationSeconds(
        access.quiz.time_limit_seconds as number | null,
        questionCount,
      );
      const startedAtIso = serverNow;
      const endsAtIso = new Date(serverNowDate.getTime() + durationSeconds * 1000).toISOString();

      const { data: created, error: insErr } = await supa
        .from("quiz_sessions")
        .insert({
          quiz_id: quizId,
          user_id: callerUserId,
          status: "in_progress",
          started_at: startedAtIso,
          ends_at: endsAtIso,
          answers: {},
          fullscreen_supported: fullscreenSupported,
          rules_agreed_at: startedAtIso,
          violation_count: 0,
        })
        .select("*")
        .single();

      if (insErr || !created) {
        throw new Error(insErr?.message || "Failed to start proctored session.");
      }

      return jsonResponse(
        {
          success: true,
          resumed: false,
          serverNow,
          session: {
            id: created.id,
            quizId,
            status: created.status,
            startedAt: created.started_at,
            endsAt: created.ends_at,
            answers: created.answers ?? {},
            markedQuestions: [],
            sectionElapsed: {},
            violationCount: 0,
            fullscreenSupported: Boolean(created.fullscreen_supported),
            events: [],
          },
        },
        201,
        corsHeaders,
      );
    }

    // 1C. Autosave Answers (strictly rejects late updates after ends_at)
    if (action === "save_answers") {
      const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      if (!UUID_REGEX.test(sessionId)) {
        return jsonResponse({ success: false, error: "Valid sessionId is required." }, 400, corsHeaders);
      }

      const { data: session, error: sessErr } = await supa
        .from("quiz_sessions")
        .select("*")
        .eq("id", sessionId)
        .eq("user_id", callerUserId)
        .maybeSingle();

      if (sessErr) throw sessErr;
      if (!session) {
        return jsonResponse({ success: false, error: "Exam session not found." }, 404, corsHeaders);
      }
      if (session.status !== "in_progress") {
        return jsonResponse(
          { success: false, error: "This exam session is already closed." },
          409,
          corsHeaders,
        );
      }

      const endsAtMs = new Date(session.ends_at as string).getTime();
      if (Date.now() > endsAtMs) {
        await supa
          .from("quiz_sessions")
          .update({ status: "expired" })
          .eq("id", sessionId)
          .eq("status", "in_progress");

        return jsonResponse(
          {
            success: false,
            expired: true,
            late: true,
            error: "Exam time has ended. Late answers are rejected.",
          },
          400,
          corsHeaders,
        );
      }

      const { data: questions, error: qErr } = await supa
        .from("quiz_questions")
        .select("id, options")
        .eq("quiz_id", session.quiz_id as string);

      if (qErr) throw qErr;

      const sanitized = sanitizeAnswersAgainstQuestions(body.answers, questions ?? []);
      const updatePatch: Record<string, unknown> = { answers: sanitized };
      if (body.markedQuestions !== undefined) {
        updatePatch.marked_questions = sanitizeMarkedQuestions(body.markedQuestions, questions ?? []);
      }
      if (body.sectionElapsed !== undefined) {
        updatePatch.section_elapsed = sanitizeSectionElapsed(body.sectionElapsed);
      }

      const serverNow = new Date().toISOString();

      const { error: updErr } = await supa
        .from("quiz_sessions")
        .update(updatePatch)
        .eq("id", sessionId)
        .eq("user_id", callerUserId)
        .eq("status", "in_progress");

      if (updErr) throw updErr;

      return jsonResponse(
        {
          success: true,
          savedAt: serverNow,
          serverNow,
          endsAt: session.ends_at,
        },
        200,
        corsHeaders,
      );
    }

    // 1D. Record Proctor Event (server timestamp; warn twice, auto-submit on 3rd)
    if (action === "record_proctor_event") {
      const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      const eventType = typeof body.eventType === "string" ? body.eventType.trim() : "";
      const details =
        typeof body.details === "string" ? body.details.trim().slice(0, 200) : null;

      if (!UUID_REGEX.test(sessionId) || !ALLOWED_PROCTOR_EVENTS.has(eventType)) {
        return jsonResponse(
          { success: false, error: "Valid sessionId and proctor eventType are required." },
          400,
          corsHeaders,
        );
      }

      const { data: session, error: sessErr } = await supa
        .from("quiz_sessions")
        .select("*")
        .eq("id", sessionId)
        .eq("user_id", callerUserId)
        .maybeSingle();

      if (sessErr) throw sessErr;
      if (!session) {
        return jsonResponse({ success: false, error: "Exam session not found." }, 404, corsHeaders);
      }
      if (session.status !== "in_progress") {
        return jsonResponse(
          { success: false, alreadyClosed: true, error: "Exam session is already closed." },
          409,
          corsHeaders,
        );
      }

      const endsAtMs = new Date(session.ends_at as string).getTime();
      if (Date.now() > endsAtMs + LATE_TRANSIT_GRACE_MS) {
        await supa
          .from("quiz_sessions")
          .update({ status: "expired" })
          .eq("id", sessionId)
          .eq("status", "in_progress");

        return jsonResponse(
          {
            success: false,
            expired: true,
            late: true,
            error: "Exam time has ended. Late answers are rejected.",
          },
          400,
          corsHeaders,
        );
      }

      // Coalesce burst cascade of fullscreen_exit/tab_switch/window_blur within 1.5s
      const existingEvents = await fetchSessionProctorEvents(supa, sessionId);
      const latestEvent = existingEvents[existingEvents.length - 1];
      if (
        latestEvent &&
        FOCUS_COALESCE_EVENTS.has(eventType) &&
        FOCUS_COALESCE_EVENTS.has(latestEvent.eventType) &&
        Date.now() - new Date(latestEvent.occurredAt).getTime() < 1500
      ) {
        return jsonResponse(
          {
            success: true,
            deduped: true,
            autoSubmitted: false,
            warningNumber: Number(session.violation_count ?? existingEvents.length),
            remainingWarnings: Math.max(
              0,
              3 - Number(session.violation_count ?? existingEvents.length),
            ),
            events: existingEvents,
          },
          200,
          corsHeaders,
        );
      }

      const nextWarningNumber = Math.max(
        Number(session.violation_count ?? 0),
        existingEvents.length,
      ) + 1;
      const willAutoSubmit = nextWarningNumber >= 3;

      const { data: insertedEvent, error: evErr } = await supa
        .from("quiz_proctor_events")
        .insert({
          session_id: sessionId,
          quiz_id: session.quiz_id as string,
          user_id: callerUserId,
          event_type: eventType,
          warning_number: nextWarningNumber,
          action_taken: willAutoSubmit ? "auto_submitted" : "warned",
          details: details || null,
        })
        .select("id, event_type, warning_number, action_taken, details, occurred_at")
        .single();

      if (evErr || !insertedEvent) {
        throw new Error(evErr?.message || "Failed to record proctor event.");
      }

      let updatedAnswers = session.answers ?? {};
      if (body.answers && Date.now() <= endsAtMs) {
        const { data: questions } = await supa
          .from("quiz_questions")
          .select("id, options")
          .eq("quiz_id", session.quiz_id as string);
        if (questions) {
          updatedAnswers = sanitizeAnswersAgainstQuestions(body.answers, questions);
        }
      }

      await supa
        .from("quiz_sessions")
        .update({
          violation_count: nextWarningNumber,
          answers: updatedAnswers,
        })
        .eq("id", sessionId)
        .eq("user_id", callerUserId);

      const formattedEvent = formatProctorEventRow(insertedEvent as Record<string, unknown>);
      const allEvents = [...existingEvents, formattedEvent];

      if (willAutoSubmit) {
        const access = await verifyQuizAccessForUser(
          supa,
          session.quiz_id as string,
          callerUserId,
        );
        if (!access.ok) {
          return jsonResponse({ success: false, error: access.error }, access.status, corsHeaders);
        }

        const finalized = await finalizeSessionAttempt({
          supa,
          callerUserId,
          quiz: access.quiz as Record<string, unknown>,
          session: { ...session, answers: updatedAnswers },
          rawAnswers: body.answers,
          rawSectionElapsed: body.sectionElapsed,
          submissionReason: "auto_violation",
        });

        if (!finalized.ok) {
          return jsonResponse(
            { success: false, error: finalized.error },
            finalized.status,
            corsHeaders,
          );
        }

        return jsonResponse(
          {
            success: true,
            autoSubmitted: true,
            warningNumber: nextWarningNumber,
            remainingWarnings: 0,
            event: formattedEvent,
            events: allEvents,
            submission: finalized.payload,
          },
          200,
          corsHeaders,
        );
      }

      return jsonResponse(
        {
          success: true,
          autoSubmitted: false,
          warningNumber: nextWarningNumber,
          remainingWarnings: Math.max(0, 3 - nextWarningNumber),
          event: formattedEvent,
          events: allEvents,
        },
        200,
        corsHeaders,
      );
    }

    // 1E. User Submission — requires active proctored session, rejects late answers, scores server-side
    if (action === "submit") {
      const quizId = typeof body.quizId === "string" ? body.quizId.trim() : "";
      const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      const submissionReason = body.submissionReason === "time_up" ? "time_up" : "manual";

      if (!UUID_REGEX.test(quizId) || !UUID_REGEX.test(sessionId)) {
        return jsonResponse(
          { success: false, error: "Valid quizId and proctored sessionId are required." },
          400,
          corsHeaders,
        );
      }

      const { data: suspended } = await supa.rpc("is_user_suspended", { p_user_id: callerUserId });
      if (suspended) {
        return jsonResponse(
          { success: false, error: "Suspended accounts cannot submit quizzes." },
          403,
          corsHeaders,
        );
      }

      const access = await verifyQuizAccessForUser(supa, quizId, callerUserId);
      if (!access.ok) {
        return jsonResponse({ success: false, error: access.error }, access.status, corsHeaders);
      }

      const { data: session, error: sessErr } = await supa
        .from("quiz_sessions")
        .select("*")
        .eq("id", sessionId)
        .eq("quiz_id", quizId)
        .eq("user_id", callerUserId)
        .maybeSingle();

      if (sessErr) throw sessErr;
      if (!session) {
        return jsonResponse(
          { success: false, error: "Proctored exam session not found." },
          404,
          corsHeaders,
        );
      }
      if (session.status !== "in_progress") {
        return jsonResponse(
          { success: false, error: "This exam session has already ended or been submitted." },
          409,
          corsHeaders,
        );
      }

      const endsAtMs = new Date(session.ends_at as string).getTime();
      const allowedGraceMs = submissionReason === "time_up" ? LATE_TRANSIT_GRACE_MS : 1000;
      if (Date.now() > endsAtMs + allowedGraceMs) {
        await supa
          .from("quiz_sessions")
          .update({ status: "expired" })
          .eq("id", sessionId)
          .eq("status", "in_progress");

        return jsonResponse(
          {
            success: false,
            expired: true,
            late: true,
            error: "Exam time has ended. Late answers are rejected.",
          },
          400,
          corsHeaders,
        );
      }

      const finalized = await finalizeSessionAttempt({
        supa,
        callerUserId,
        quiz: access.quiz as Record<string, unknown>,
        session,
        rawAnswers: body.answers,
        rawSectionElapsed: body.sectionElapsed,
        submissionReason,
      });

      if (!finalized.ok) {
        return jsonResponse(
          { success: false, error: finalized.error },
          finalized.status,
          corsHeaders,
        );
      }

      return jsonResponse(finalized.payload, 200, corsHeaders);
    }

    // 2. Create Private AI Quiz (topic OR PDF/DOCX up to 10 MB, 5-30 questions, strict JSON)
    if (action === "create_ai_quiz") {
      const LOVABLE_API_KEY = getAiKey();
      if (!LOVABLE_API_KEY) {
        return jsonResponse({ success: false, error: "AI service is not configured." }, 500, corsHeaders);
      }

      const { data: suspended } = await supa.rpc("is_user_suspended", { p_user_id: callerUserId });
      if (suspended) {
        return jsonResponse(
          { success: false, error: "Suspended accounts cannot generate AI quizzes." },
          403,
          corsHeaders,
        );
      }

      const mode = body.mode === "file" ? "file" : body.mode === "topic" ? "topic" : "";
      if (!mode) {
        return jsonResponse(
          { success: false, error: "Mode must be 'topic' or 'file'." },
          400,
          corsHeaders,
        );
      }

      const domain = typeof body.domain === "string" ? body.domain.trim() : "";
      if (!ALLOWED_CATEGORIES.has(domain)) {
        return jsonResponse({ success: false, error: "Please choose a valid domain." }, 400, corsHeaders);
      }

      const difficulty = typeof body.difficulty === "string" ? body.difficulty.trim() : "";
      if (!ALLOWED_DIFFICULTIES.has(difficulty)) {
        return jsonResponse(
          { success: false, error: "Please choose Beginner, Intermediate, or Advanced." },
          400,
          corsHeaders,
        );
      }

      const questionCount = Number(body.questionCount);
      if (!Number.isInteger(questionCount) || questionCount < 5 || questionCount > 30) {
        return jsonResponse(
          { success: false, error: "Question count must be an integer between 5 and 30." },
          400,
          corsHeaders,
        );
      }

      let topic = "";
      let safeFileName = "";
      let isPdf = false;
      let docxText = "";
      let pdfDataUrl = "";

      if (mode === "topic") {
        topic = typeof body.topic === "string" ? body.topic.trim().replace(/\s+/g, " ") : "";
        if (topic.length < 2 || topic.length > 160) {
          return jsonResponse(
            { success: false, error: "Topic must be between 2 and 160 characters." },
            400,
            corsHeaders,
          );
        }
      } else {
        const rawFileName = typeof body.fileName === "string" ? body.fileName.trim() : "";
        const rawMime = typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
        const fileBase64 = typeof body.fileBase64 === "string" ? body.fileBase64.trim() : "";

        if (!rawFileName || !fileBase64) {
          return jsonResponse(
            { success: false, error: "Please upload a PDF or DOCX file (max 10 MB)." },
            400,
            corsHeaders,
          );
        }

        safeFileName = rawFileName.replace(/[\r\n/\\]/g, "_").slice(0, 160);
        const lowerName = safeFileName.toLowerCase();
        isPdf = lowerName.endsWith(".pdf") || rawMime === "application/pdf";
        const isDocx =
          lowerName.endsWith(".docx") ||
          rawMime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        const isDoc = lowerName.endsWith(".doc") && !isDocx;

        if (isDoc) {
          return jsonResponse(
            {
              success: false,
              error: "Legacy .doc format is not supported. Please upload a .docx or PDF file.",
            },
            400,
            corsHeaders,
          );
        }
        if (!isPdf && !isDocx) {
          return jsonResponse(
            { success: false, error: "Only PDF and DOCX files are supported (max 10 MB)." },
            400,
            corsHeaders,
          );
        }

        let fileBytes: Uint8Array;
        try {
          fileBytes = decodeBase64Bytes(fileBase64);
        } catch {
          return jsonResponse(
            { success: false, error: "Uploaded file encoding is invalid." },
            400,
            corsHeaders,
          );
        }

        if (fileBytes.length === 0 || fileBytes.length > MAX_FILE_BYTES) {
          return jsonResponse(
            { success: false, error: "File must be non-empty and 10 MB or smaller." },
            413,
            corsHeaders,
          );
        }

        if (isPdf) {
          const headerText = new TextDecoder("latin1").decode(fileBytes.slice(0, 16));
          if (!headerText.includes("%PDF-")) {
            return jsonResponse(
              { success: false, error: "Uploaded file is not a valid PDF document." },
              400,
              corsHeaders,
            );
          }
          pdfDataUrl = `data:application/pdf;base64,${fileBase64.replace(/\s+/g, "")}`;
        } else {
          if (fileBytes[0] !== 0x50 || fileBytes[1] !== 0x4b) {
            return jsonResponse(
              { success: false, error: "Uploaded file is not a valid DOCX archive." },
              400,
              corsHeaders,
            );
          }
          try {
            docxText = await extractDocxText(fileBytes);
          } catch {
            return jsonResponse(
              { success: false, error: "Could not read text from the uploaded DOCX file." },
              422,
              corsHeaders,
            );
          }
          if (docxText.length < 80) {
            return jsonResponse(
              {
                success: false,
                error: "The uploaded DOCX file has too little text to create a quiz.",
              },
              422,
              corsHeaders,
            );
          }
          if (docxText.length > 55_000) {
            docxText = docxText.slice(0, 55_000);
          }
        }
      }

      // Enforce per-user daily AI quota only after input & file checks pass
      const quotaCheck = await consumeAiQuota(supa, callerUserId, "quiz_generate");
      if (!quotaCheck.ok) {
        return jsonResponse(
          {
            success: false,
            error: quotaCheck.error,
            ...(quotaCheck.quota
              ? {
                  quota: quotaCheck.quota,
                  limit: quotaCheck.quota.limit,
                  remaining: quotaCheck.quota.remaining,
                  resetAt: quotaCheck.quota.resetAt,
                }
              : {}),
          },
          quotaCheck.status,
          corsHeaders,
        );
      }

      const systemPrompt =
        mode === "file"
          ? `You are a strict quiz generator for IdeaHub+.
Generate a ${difficulty}-level multiple-choice quiz in domain "${domain}" using ONLY facts explicitly stated in the uploaded file.
Rules:
- NEVER use outside knowledge or facts not explicitly present in the file.
- Produce exactly ${questionCount} distinct, non-duplicate questions unless the file truly lacks enough factual material.
- Each question MUST have:
  - A clear unique "prompt" (no duplicate or reworded identical questions).
  - Exactly 4 distinct non-empty "options" (no duplicate options).
  - "correct_option_index": integer 0, 1, 2, or 3 matching the single unambiguously correct option.
  - "explanation": concise explanation of why the answer is right.
  - "source_line": an exact short line or sentence quoted verbatim from the file proving the answer.
- If the file is unreadable or does not have enough factual content for at least 5 distinct questions, set "insufficient_content": true, explain in "insufficient_reason", and leave "questions" empty.
- Otherwise set "insufficient_content": false and "insufficient_reason": "".
- Return ONLY JSON matching the schema.`
          : `You are a rigorous educational assessment designer for IdeaHub+.
Generate a challenging, thought-provoking ${difficulty}-level multiple-choice quiz in domain "${domain}" on ANY topic requested by the user ("${topic}").
Rules:
- Support ANY discipline worldwide (sciences, computer science, engineering, medicine, law, economics, philosophy, history, arts, literature, finance, competitive exams, sports, civics, or specialized crafts).
- Make every question genuinely THINKABLE and analytical — test conceptual understanding, cause-and-effect reasoning, real-world application, trade-offs, edge cases, or multi-step deduction rather than shallow rote recall.
- Craft plausible, non-trivial distractors based on common misconceptions so learners must think carefully.
- Produce exactly ${questionCount} distinct, non-duplicate questions matched to ${difficulty} difficulty.
- Each question MUST have:
  - A clear, well-framed unique "prompt" (no duplicate or trivially rephrased questions).
  - Exactly 4 distinct non-empty "options" (no duplicate options).
  - "correct_option_index": integer 0, 1, 2, or 3 matching the single unambiguously correct option.
  - "explanation": clear reasoning explaining why the right option holds and why key distractors fail.
  - "source_line": "".
- Set "insufficient_content": false and "insufficient_reason": "".
- Include 2-5 concise topic keywords in "domain_tags".
- Return ONLY JSON matching the schema.`;

      const buildUserMessage = (neededCount: number, existingPrompts: string[]): ChatMessage => {
        const avoidNote =
          existingPrompts.length > 0
            ? `\n\nDo NOT repeat or paraphrase any of these already-generated questions:\n${existingPrompts
                .map((p, idx) => `${idx + 1}. ${p}`)
                .join("\n")}`
            : "";

        if (mode === "topic") {
          return {
            role: "user",
            content: `Topic: ${topic}\nDomain: ${domain}\nLevel: ${difficulty}\nGenerate exactly ${neededCount} unique multiple-choice questions.${avoidNote}`,
          };
        }

        if (isPdf) {
          return {
            role: "user",
            content: [
              {
                type: "text",
                text: `File: ${safeFileName}\nDomain: ${domain}\nLevel: ${difficulty}\nGenerate exactly ${neededCount} unique questions strictly from this PDF only, with verbatim source_line quotes.${avoidNote}`,
              },
              {
                type: "file",
                file: { filename: safeFileName, file_data: pdfDataUrl },
              },
            ],
          };
        }

        return {
          role: "user",
          content: `File: ${safeFileName}\nDomain: ${domain}\nLevel: ${difficulty}\nGenerate exactly ${neededCount} unique questions strictly from this document text only, with verbatim source_line quotes.${avoidNote}\n\n--- DOCUMENT CONTENT ---\n${docxText}`,
        };
      };

      const firstPass = await callQuizAiGateway(LOVABLE_API_KEY, [
        { role: "system", content: systemPrompt },
        buildUserMessage(questionCount, []),
      ]);

      if (firstPass.insufficient_content) {
        return jsonResponse(
          {
            success: false,
            error:
              (typeof firstPass.insufficient_reason === "string" &&
                firstPass.insufficient_reason.trim()) ||
              "The uploaded file does not contain enough readable content to generate this quiz.",
            quota: quotaCheck.quota,
          },
          422,
          corsHeaders,
        );
      }

      const seenPrompts = new Set<string>();
      const collected: QuestionPayloadInput[] = [];
      validateAndCollectAiQuestions(firstPass.questions, mode, questionCount, seenPrompts, collected);

      // Single retry for any missing count caused by validation/deduplication filtering
      if (collected.length < questionCount) {
        const remainingNeeded = questionCount - collected.length;
        try {
          const retryPass = await callQuizAiGateway(LOVABLE_API_KEY, [
            { role: "system", content: systemPrompt },
            buildUserMessage(remainingNeeded, collected.map((q) => q.prompt)),
          ]);
          if (!retryPass.insufficient_content) {
            validateAndCollectAiQuestions(
              retryPass.questions,
              mode,
              questionCount,
              seenPrompts,
              collected,
            );
          }
        } catch {
          // Proceed with already-validated questions if minimum threshold is met
        }
      }

      if (collected.length < 5) {
        return jsonResponse(
          {
            success: false,
            error:
              mode === "file"
                ? "Could not extract enough verifiable questions from this file. Try a longer or text-rich PDF/DOCX."
                : "Could not generate enough valid unique questions. Please refine your topic and try again.",
            quota: quotaCheck.quota,
          },
          422,
          corsHeaders,
        );
      }

      const fallbackTitle =
        mode === "file"
          ? `${safeFileName.replace(/\.(pdf|docx)$/i, "").slice(0, 120)} Quiz`
          : `${topic.slice(0, 120)} Quiz`;
      const rawTitle = typeof firstPass.title === "string" ? firstPass.title.trim() : "";
      const finalTitle = (rawTitle.length >= 3 ? rawTitle : fallbackTitle).slice(0, 160);

      const rawDesc = typeof firstPass.description === "string" ? firstPass.description.trim() : "";
      const sourceNote =
        mode === "file"
          ? `Generated from uploaded file "${safeFileName}".`
          : `Generated for topic "${topic}".`;
      const finalDesc = (rawDesc || sourceNote).slice(0, 600);
      const sourceLabel = (mode === "file" ? safeFileName : topic).slice(0, 200);
      const domainTags = sanitizeDomainTags(
        [...(Array.isArray(firstPass.domain_tags) ? firstPass.domain_tags : []), sourceLabel],
        domain,
      );

      const { data: createdQuiz, error: insErr } = await supa
        .from("quizzes")
        .insert({
          title: finalTitle,
          description: finalDesc,
          category: domain,
          difficulty,
          domain_tags: domainTags,
          reward_coins: 0,
          time_limit_seconds: null,
          is_published: false,
          is_ai_generated: true,
          source_type: mode,
          source_label: sourceLabel,
          created_by: callerUserId,
        })
        .select(
          "id, title, description, category, difficulty, domain_tags, reward_coins, time_limit_seconds, is_published, is_ai_generated, source_type, source_label, created_at",
        )
        .single();

      if (insErr || !createdQuiz) {
        throw new Error(insErr?.message || "Failed to save AI quiz.");
      }

      try {
        await replaceQuizQuestions(supa, createdQuiz.id as string, collected);
      } catch (err) {
        await supa.from("quizzes").delete().eq("id", createdQuiz.id as string);
        throw err;
      }

      return jsonResponse(
        {
          success: true,
          quiz: {
            ...createdQuiz,
            question_count: collected.length,
            already_claimed_coins: false,
            best_score_percent: null,
          },
          quota: quotaCheck.quota,
        },
        201,
        corsHeaders,
      );
    }

    // 3. Report Wrong Question (available on AI quizzes and published quizzes)
    if (action === "report_question") {
      const quizId = typeof body.quizId === "string" ? body.quizId.trim() : "";
      const questionId = typeof body.questionId === "string" ? body.questionId.trim() : "";
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";

      if (!UUID_REGEX.test(quizId) || !UUID_REGEX.test(questionId)) {
        return jsonResponse(
          { success: false, error: "Valid quizId and questionId are required." },
          400,
          corsHeaders,
        );
      }
      if (reason.length < 3 || reason.length > 500) {
        return jsonResponse(
          { success: false, error: "Please provide a short reason (3 to 500 characters)." },
          400,
          corsHeaders,
        );
      }

      const { data: suspended } = await supa.rpc("is_user_suspended", { p_user_id: callerUserId });
      if (suspended) {
        return jsonResponse(
          { success: false, error: "Suspended accounts cannot report questions." },
          403,
          corsHeaders,
        );
      }

      const [{ data: quiz, error: qzErr }, { data: question, error: qqErr }] = await Promise.all([
        supa
          .from("quizzes")
          .select("id, title, is_published, is_ai_generated, created_by")
          .eq("id", quizId)
          .maybeSingle(),
        supa
          .from("quiz_questions")
          .select("id, quiz_id, prompt")
          .eq("id", questionId)
          .eq("quiz_id", quizId)
          .maybeSingle(),
      ]);

      if (qzErr) throw qzErr;
      if (qqErr) throw qqErr;
      if (!quiz || !question) {
        return jsonResponse({ success: false, error: "Quiz question not found." }, 404, corsHeaders);
      }

      const canAccess =
        (Boolean(quiz.is_published) && !quiz.is_ai_generated) ||
        (Boolean(quiz.is_ai_generated) && quiz.created_by === callerUserId);

      if (!canAccess) {
        return jsonResponse(
          { success: false, error: "You do not have access to report this question." },
          403,
          corsHeaders,
        );
      }

      const { error: repErr } = await supa
        .from("quiz_question_reports")
        .upsert(
          {
            quiz_id: quizId,
            question_id: questionId,
            user_id: callerUserId,
            reason,
            quiz_title: String(quiz.title ?? "").slice(0, 160),
            question_prompt: String(question.prompt ?? "").slice(0, 1000),
            is_ai_generated: Boolean(quiz.is_ai_generated),
            status: "open",
          },
          { onConflict: "user_id,question_id" },
        );

      if (repErr) throw repErr;

      return jsonResponse({ success: true }, 200, corsHeaders);
    }

    // 4. Delete Own Private AI Quiz
    if (action === "delete_ai_quiz") {
      const quizId = typeof body.quizId === "string" ? body.quizId.trim() : "";
      if (!UUID_REGEX.test(quizId)) {
        return jsonResponse({ success: false, error: "Valid quizId is required." }, 400, corsHeaders);
      }

      const { data: quiz, error: qzErr } = await supa
        .from("quizzes")
        .select("id, is_ai_generated, created_by")
        .eq("id", quizId)
        .maybeSingle();

      if (qzErr) throw qzErr;
      if (!quiz) {
        return jsonResponse({ success: false, error: "Quiz not found." }, 404, corsHeaders);
      }
      if (!quiz.is_ai_generated || quiz.created_by !== callerUserId) {
        return jsonResponse(
          { success: false, error: "You can only delete your own private AI quizzes." },
          403,
          corsHeaders,
        );
      }

      const { error: delErr } = await supa.from("quizzes").delete().eq("id", quizId);
      if (delErr) throw delErr;
      return jsonResponse({ success: true, deletedId: quizId }, 200, corsHeaders);
    }

    // 5. Admin Actions — require admin role on the server via has_role()
    const isAdmin = await requireAdmin(supa, callerUserId);
    if (!isAdmin) {
      return jsonResponse(
        { success: false, error: "Forbidden: administrator access required." },
        403,
        corsHeaders,
      );
    }

    if (action === "admin_list") {
      const [
        { data: quizzes, error: qzErr },
        { data: questions, error: qqErr },
        { data: keys, error: qkErr },
      ] = await Promise.all([
        supa
          .from("quizzes")
          .select("*")
          .eq("is_ai_generated", false)
          .order("created_at", { ascending: false }),
        supa
          .from("quiz_questions")
          .select("id, quiz_id, position, prompt, options")
          .order("position", { ascending: true }),
        supa
          .from("quiz_question_keys")
          .select("question_id, quiz_id, correct_option_index, explanation"),
      ]);

      if (qzErr) throw qzErr;
      if (qqErr) throw qqErr;
      if (qkErr) throw qkErr;

      const keyMap = new Map<
        string,
        { correct_option_index: number; explanation: string | null }
      >();
      for (const k of keys ?? []) {
        keyMap.set(k.question_id as string, {
          correct_option_index: Number(k.correct_option_index),
          explanation: (k.explanation as string | null) ?? null,
        });
      }

      const questionsByQuiz = new Map<string, Array<Record<string, unknown>>>();
      for (const q of questions ?? []) {
        const qid = q.quiz_id as string;
        const arr = questionsByQuiz.get(qid) ?? [];
        const keyInfo = keyMap.get(q.id as string);
        arr.push({
          id: q.id,
          position: q.position,
          prompt: q.prompt,
          options: q.options,
          correctOptionIndex: keyInfo?.correct_option_index ?? 0,
          explanation: keyInfo?.explanation ?? "",
        });
        questionsByQuiz.set(qid, arr);
      }

      const enriched = (quizzes ?? []).map((qz) => ({
        ...qz,
        questions: questionsByQuiz.get(qz.id as string) ?? [],
      }));

      return jsonResponse({ success: true, quizzes: enriched }, 200, corsHeaders);
    }

    if (action === "admin_create") {
      const parsed = validateQuizPayload(body);
      if (parsed.error || !parsed.quiz) {
        return jsonResponse(
          { success: false, error: parsed.error || "Invalid quiz payload." },
          400,
          corsHeaders,
        );
      }

      const qz = parsed.quiz;
      const { data: createdQuiz, error: insErr } = await supa
        .from("quizzes")
        .insert({
          title: qz.title,
          description: qz.description,
          category: qz.category,
          difficulty: qz.difficulty,
          domain_tags: qz.domainTags,
          reward_coins: qz.rewardCoins,
          time_limit_seconds: qz.timeLimitSeconds,
          is_published: qz.isPublished,
          is_ai_generated: false,
          source_type: "curated",
          created_by: callerUserId,
        })
        .select("*")
        .single();

      if (insErr || !createdQuiz) {
        throw new Error(insErr?.message || "Failed to create quiz.");
      }

      try {
        await replaceQuizQuestions(supa, createdQuiz.id as string, qz.questions);
      } catch (err) {
        await supa.from("quizzes").delete().eq("id", createdQuiz.id as string);
        throw err;
      }

      return jsonResponse({ success: true, quiz: createdQuiz }, 201, corsHeaders);
    }

    if (action === "admin_update") {
      const quizId = typeof body.quizId === "string" ? body.quizId.trim() : "";
      if (!UUID_REGEX.test(quizId)) {
        return jsonResponse({ success: false, error: "Valid quizId is required." }, 400, corsHeaders);
      }

      const parsed = validateQuizPayload(body);
      if (parsed.error || !parsed.quiz) {
        return jsonResponse(
          { success: false, error: parsed.error || "Invalid quiz payload." },
          400,
          corsHeaders,
        );
      }

      const qz = parsed.quiz;
      const { data: updatedQuiz, error: updErr } = await supa
        .from("quizzes")
        .update({
          title: qz.title,
          description: qz.description,
          category: qz.category,
          difficulty: qz.difficulty,
          domain_tags: qz.domainTags,
          reward_coins: qz.rewardCoins,
          time_limit_seconds: qz.timeLimitSeconds,
          is_published: qz.isPublished,
        })
        .eq("id", quizId)
        .eq("is_ai_generated", false)
        .select("*")
        .maybeSingle();

      if (updErr) throw updErr;
      if (!updatedQuiz) {
        return jsonResponse({ success: false, error: "Quiz not found." }, 404, corsHeaders);
      }

      await replaceQuizQuestions(supa, quizId, qz.questions);
      return jsonResponse({ success: true, quiz: updatedQuiz }, 200, corsHeaders);
    }

    if (action === "admin_toggle_publish") {
      const quizId = typeof body.quizId === "string" ? body.quizId.trim() : "";
      if (!UUID_REGEX.test(quizId)) {
        return jsonResponse({ success: false, error: "Valid quizId is required." }, 400, corsHeaders);
      }
      const isPublished = Boolean(body.isPublished);
      const { error: updErr } = await supa
        .from("quizzes")
        .update({ is_published: isPublished })
        .eq("id", quizId)
        .eq("is_ai_generated", false);
      if (updErr) throw updErr;
      return jsonResponse({ success: true, isPublished }, 200, corsHeaders);
    }

    if (action === "admin_delete") {
      const quizId = typeof body.quizId === "string" ? body.quizId.trim() : "";
      if (!UUID_REGEX.test(quizId)) {
        return jsonResponse({ success: false, error: "Valid quizId is required." }, 400, corsHeaders);
      }
      const { error: delErr } = await supa
        .from("quizzes")
        .delete()
        .eq("id", quizId)
        .eq("is_ai_generated", false);
      if (delErr) throw delErr;
      return jsonResponse({ success: true, deletedId: quizId }, 200, corsHeaders);
    }

    if (action === "admin_list_reports") {
      const { data: reports, error: repErr } = await supa
        .from("quiz_question_reports")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (repErr) throw repErr;
      return jsonResponse({ success: true, reports: reports ?? [] }, 200, corsHeaders);
    }

    if (action === "admin_update_report") {
      const reportId = typeof body.reportId === "string" ? body.reportId.trim() : "";
      const status = typeof body.status === "string" ? body.status.trim() : "";
      if (!UUID_REGEX.test(reportId) || !["open", "reviewed", "dismissed"].includes(status)) {
        return jsonResponse({ success: false, error: "Invalid report update request." }, 400, corsHeaders);
      }
      const { error: updErr } = await supa
        .from("quiz_question_reports")
        .update({ status })
        .eq("id", reportId);
      if (updErr) throw updErr;
      return jsonResponse({ success: true }, 200, corsHeaders);
    }

    return jsonResponse({ success: false, error: "Unsupported action." }, 400, corsHeaders);
  } catch (err) {
    console.error("[quizzes] Error:", err instanceof Error ? err.message : "Unknown error");
    return jsonResponse(
      {
        success: false,
        error: err instanceof Error ? err.message : "Quiz request failed.",
      },
      500,
      corsHeaders,
    );
  }
});
