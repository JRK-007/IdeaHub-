import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";
import { consumeAiQuota } from "../_shared/aiQuota.ts";
import { getAiKey } from "../_shared/aiProvider.ts";

const ALLOWED_TRACKS = new Set([
  "Software Engineering",
  "Data & AI",
  "Product & Design",
  "Cloud & DevOps",
  "Core Engineering",
  "Business & Finance",
  "Research & Academia",
]);

const ALLOWED_LEVELS = new Set(["Beginner", "Intermediate", "Advanced"]);

const ALLOWED_QUESTION_TYPES = new Set([
  "Technical",
  "System Design",
  "Behavioral",
  "Case Study",
  "Problem Solving",
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface RoadmapStepInput {
  title: string;
  description: string;
  estimatedHours: number | null;
  resourceLabel: string | null;
  resourceUrl: string | null;
}

interface InterviewQuestionInput {
  prompt: string;
  questionType: string;
  difficulty: string | null;
  companyName: string | null;
  sourceUrl: string | null;
  keyPoints: string | null;
  sampleAnswer: string;
}

const jsonResponse = (
  body: Record<string, unknown>,
  status: number,
  headers: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });

function sanitizeHttpUrl(raw: unknown): { url: string | null; error?: string } {
  if (raw === null || raw === undefined) return { url: null };
  if (typeof raw !== "string") return { url: null, error: "Resource URL must be text." };
  const trimmed = raw.trim();
  if (!trimmed) return { url: null };
  if (trimmed.length > 500) {
    return { url: null, error: "Resource URL must be 500 characters or fewer." };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { url: null, error: "Resource URL must start with http:// or https://." };
    }
    return { url: parsed.toString() };
  } catch {
    return { url: null, error: "Resource URL must be a valid http:// or https:// URL." };
  }
}

const HTTPS_URL_RE = /^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?:\/.*)?$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UNVERIFIED_GUIDANCE_LABEL = "General guidance not source verified";

interface TrustedSourceRow {
  id: string;
  title: string;
  publisher: string;
  url: string;
  published_date: string;
  roles: string[];
  notes: string | null;
  is_active: boolean;
}

interface SkillRatingInput {
  skill: string;
  rating: number;
}

const AI_INTERVIEW_PRACTICE_LABEL = "AI generated practice";
const ALLOWED_INTERVIEW_CATEGORIES = new Set(["Technical", "Project", "HR"]);

interface ProfileCareerSnapshot {
  skills: string[];
  educationCount: number;
  experienceCount: number;
  educationSummary: string[];
  experienceSummary: string[];
  resumeProjects: string[];
  hasParsedResume: boolean;
  parsedResumeSkillsCount: number;
  background: string | null;
}

function validateTrustedSourcePayload(body: Record<string, unknown>): {
  error?: string;
  source?: {
    title: string;
    publisher: string;
    url: string;
    publishedDate: string;
    roles: string[];
    notes: string | null;
    isActive: boolean;
  };
} {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title.length < 2 || title.length > 180) {
    return { error: "Source title must be between 2 and 180 characters." };
  }

  const publisher = typeof body.publisher === "string" ? body.publisher.trim() : "";
  if (publisher.length < 2 || publisher.length > 140) {
    return { error: "Publisher must be between 2 and 140 characters." };
  }

  const url = typeof body.url === "string" ? body.url.trim() : "";
  if (!HTTPS_URL_RE.test(url) || url.length > 500) {
    return { error: "Trusted source URL must be a valid https:// address (max 500 chars)." };
  }

  const publishedDate = typeof body.publishedDate === "string" ? body.publishedDate.trim() : "";
  if (!DATE_RE.test(publishedDate) || Number.isNaN(Date.parse(`${publishedDate}T00:00:00Z`))) {
    return { error: "Published date must use YYYY-MM-DD format." };
  }

  const rawRoles = Array.isArray(body.roles)
    ? body.roles
    : typeof body.roles === "string"
      ? body.roles.split(",")
      : [];
  const seenRoles = new Set<string>();
  const roles: string[] = [];
  for (const r of rawRoles) {
    if (typeof r !== "string") continue;
    const clean = r.trim().slice(0, 80);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seenRoles.has(key)) continue;
    seenRoles.add(key);
    roles.push(clean);
    if (roles.length >= 25) break;
  }
  if (roles.length === 0) {
    return { error: "Add at least one target role covered by this source." };
  }

  const notesRaw = typeof body.notes === "string" ? body.notes.trim() : "";
  if (notesRaw.length > 400) {
    return { error: "Notes must be 400 characters or fewer." };
  }

  return {
    source: {
      title,
      publisher,
      url,
      publishedDate,
      roles,
      notes: notesRaw || null,
      isActive: body.isActive !== false,
    },
  };
}

function summarizeRecordLine(entry: unknown, primaryKeys: string[]): string | null {
  if (typeof entry === "string") {
    const clean = entry.trim();
    return clean ? clean.slice(0, 140) : null;
  }
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const obj = entry as Record<string, unknown>;
  const parts = primaryKeys
    .map((k) => (typeof obj[k] === "string" ? (obj[k] as string).trim() : ""))
    .filter(Boolean);
  if (parts.length === 0) return null;
  return parts.join(" — ").slice(0, 140);
}

async function loadUserProfileCareerContext(
  supa: SupabaseClient,
  userId: string,
): Promise<{ snapshot: ProfileCareerSnapshot; resumeProjects: string[] }> {
  const [{ data: profile }, { data: parseLog }, { data: importRow }] = await Promise.all([
    supa
      .from("profiles")
      .select("expertise, background, education, experience, about_me, user_type")
      .eq("user_id", userId)
      .maybeSingle(),
    supa
      .from("resume_parsing_logs")
      .select("extracted, created_at")
      .eq("user_id", userId)
      .eq("status", "success")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supa
      .from("resume_import_history")
      .select("parsed_data, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const parsedData = (
    (importRow?.parsed_data as Record<string, unknown> | null) ??
    (parseLog?.extracted as Record<string, unknown> | null) ??
    null
  );

  const skillsSet = new Map<string, string>();
  const addSkill = (raw: unknown) => {
    if (typeof raw !== "string") return;
    const clean = raw.trim().slice(0, 60);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!skillsSet.has(key)) skillsSet.set(key, clean);
  };

  if (Array.isArray(profile?.expertise)) {
    for (const s of profile.expertise) addSkill(s);
  }

  let parsedResumeSkillsCount = 0;
  if (parsedData && Array.isArray(parsedData.skills)) {
    for (const item of parsedData.skills) {
      if (typeof item === "string") {
        addSkill(item);
        parsedResumeSkillsCount += 1;
      } else if (item && typeof item === "object" && !Array.isArray(item)) {
        const name = (item as Record<string, unknown>).name;
        if (typeof name === "string" && name.trim()) {
          addSkill(name);
          parsedResumeSkillsCount += 1;
        }
      }
    }
  }

  const { data: userEduRows } = await supa
    .from("user_education")
    .select("degree, department, class, institutions(name)")
    .eq("user_id", userId);

  const profileEdu = Array.isArray(profile?.education) ? profile.education : [];
  const parsedEdu =
    parsedData && Array.isArray(parsedData.education) ? parsedData.education : [];
  const normalizedEdu = [
    ...profileEdu,
    ...parsedEdu,
    ...((userEduRows ?? []).map((row: Record<string, unknown>) => {
      const inst = row.institutions as { name?: string } | null;
      return {
        degree: row.degree || row.class || "",
        field: row.department || "",
        school: inst?.name || "",
      };
    })),
  ];

  const eduMap = new Map<string, string>();
  for (const e of normalizedEdu) {
    const line = summarizeRecordLine(e, ["degree", "field", "institution", "school"]);
    if (line) {
      const key = line.toLowerCase().replace(/\s+/g, " ").trim();
      if (!eduMap.has(key)) eduMap.set(key, line);
    }
  }

  const profileExp = Array.isArray(profile?.experience) ? profile.experience : [];
  const parsedExp =
    parsedData && Array.isArray(parsedData.experience) ? parsedData.experience : [];
  const expMap = new Map<string, string>();
  for (const ex of [...profileExp, ...parsedExp]) {
    const line = summarizeRecordLine(ex, ["title", "role", "company"]);
    if (line) {
      const key = line.toLowerCase().replace(/\s+/g, " ").trim();
      if (!expMap.has(key)) expMap.set(key, line);
    }
  }

  const resumeProjects: string[] = [];
  if (parsedData && Array.isArray(parsedData.projects)) {
    for (const pr of parsedData.projects) {
      const line = summarizeRecordLine(pr, ["title", "description"]);
      if (line) resumeProjects.push(line);
      if (pr && typeof pr === "object" && Array.isArray((pr as Record<string, unknown>).technologies)) {
        for (const tech of (pr as Record<string, unknown>).technologies as unknown[]) {
          addSkill(tech);
        }
      }
    }
  }

  const background =
    typeof profile?.background === "string" && profile.background.trim()
      ? profile.background.trim()
      : parsedData && typeof parsedData.primary_domain === "string" && parsedData.primary_domain.trim()
        ? parsedData.primary_domain.trim()
        : null;

  return {
    snapshot: {
      skills: Array.from(skillsSet.values()).slice(0, 40),
      educationCount: eduMap.size,
      experienceCount: expMap.size,
      educationSummary: Array.from(eduMap.values()).slice(0, 10),
      experienceSummary: Array.from(expMap.values()).slice(0, 8),
      resumeProjects: resumeProjects.slice(0, 8),
      hasParsedResume: Boolean(parsedData),
      parsedResumeSkillsCount,
      background,
    },
    resumeProjects: resumeProjects.slice(0, 8),
  };
}

const PERSONALIZED_ROADMAP_SCHEMA = {
  type: "object",
  properties: {
    starting_level: {
      type: "string",
      enum: ["Beginner", "Intermediate", "Advanced"],
    },
    summary: { type: "string" },
    known_skills: { type: "array", items: { type: "string" } },
    skill_gaps: { type: "array", items: { type: "string" } },
    steps: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          description: { type: "string" },
          estimated_hours: { type: "integer" },
          project_title: { type: "string" },
          project_description: { type: "string" },
          free_resource_label: { type: "string" },
          free_resource_notes: { type: "string" },
          trusted_source_id: { anyOf: [{ type: "string" }, { type: "null" }] },
        },
        required: [
          "title",
          "description",
          "estimated_hours",
          "project_title",
          "project_description",
          "free_resource_label",
          "free_resource_notes",
          "trusted_source_id",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["starting_level", "summary", "known_skills", "skill_gaps", "steps"],
  additionalProperties: false,
};

const PERSONALIZED_INTERVIEW_SCHEMA = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          category: { type: "string", enum: ["Technical", "Project", "HR"] },
          difficulty: { type: "string", enum: ["Beginner", "Intermediate", "Advanced"] },
          prompt: { type: "string" },
          what_good_answer_covers: { type: "array", items: { type: "string" } },
          sample_answer: { type: "string" },
        },
        required: [
          "category",
          "difficulty",
          "prompt",
          "what_good_answer_covers",
          "sample_answer",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["questions"],
  additionalProperties: false,
};

const INTERVIEW_FEEDBACK_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    strengths: { type: "array", items: { type: "string" } },
    gaps: { type: "array", items: { type: "string" } },
  },
  required: ["summary", "strengths", "gaps"],
  additionalProperties: false,
};

function validateRoadmapPayload(body: Record<string, unknown>): {
  error?: string;
  roadmap?: {
    title: string;
    summary: string;
    track: string;
    level: string;
    estimatedWeeks: number | null;
    isPublished: boolean;
    steps: RoadmapStepInput[];
  };
} {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title.length < 3 || title.length > 160) {
    return { error: "Roadmap title must be between 3 and 160 characters." };
  }

  const summary = typeof body.summary === "string" ? body.summary.trim() : "";
  if (summary.length < 10 || summary.length > 800) {
    return { error: "Roadmap summary must be between 10 and 800 characters." };
  }

  const track = typeof body.track === "string" ? body.track.trim() : "";
  if (!ALLOWED_TRACKS.has(track)) {
    return { error: "Please choose a valid career track." };
  }

  const level = typeof body.level === "string" ? body.level.trim() : "";
  if (!ALLOWED_LEVELS.has(level)) {
    return { error: "Please choose a valid level." };
  }

  let estimatedWeeks: number | null = null;
  if (
    body.estimatedWeeks !== null &&
    body.estimatedWeeks !== undefined &&
    body.estimatedWeeks !== ""
  ) {
    const parsedWeeks = Number(body.estimatedWeeks);
    if (!Number.isInteger(parsedWeeks) || parsedWeeks < 1 || parsedWeeks > 104) {
      return { error: "Estimated weeks must be empty or between 1 and 104." };
    }
    estimatedWeeks = parsedWeeks;
  }

  const isPublished = body.isPublished !== false;
  const rawSteps = Array.isArray(body.steps) ? body.steps : [];
  if (rawSteps.length < 1 || rawSteps.length > 30) {
    return { error: "A roadmap must include between 1 and 30 milestones." };
  }

  const steps: RoadmapStepInput[] = [];
  for (let i = 0; i < rawSteps.length; i += 1) {
    const raw = rawSteps[i] as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object") {
      return { error: `Step ${i + 1} is invalid.` };
    }

    const stepTitle = typeof raw.title === "string" ? raw.title.trim() : "";
    if (stepTitle.length < 2 || stepTitle.length > 160) {
      return { error: `Step ${i + 1} title must be between 2 and 160 characters.` };
    }

    const description = typeof raw.description === "string" ? raw.description.trim() : "";
    if (description.length < 5 || description.length > 1200) {
      return { error: `Step ${i + 1} description must be between 5 and 1200 characters.` };
    }

    let estimatedHours: number | null = null;
    if (
      raw.estimatedHours !== null &&
      raw.estimatedHours !== undefined &&
      raw.estimatedHours !== ""
    ) {
      const parsedHours = Number(raw.estimatedHours);
      if (!Number.isInteger(parsedHours) || parsedHours < 1 || parsedHours > 500) {
        return { error: `Step ${i + 1} estimated hours must be empty or 1–500.` };
      }
      estimatedHours = parsedHours;
    }

    const resourceLabelRaw =
      typeof raw.resourceLabel === "string" ? raw.resourceLabel.trim() : "";
    if (resourceLabelRaw.length > 120) {
      return { error: `Step ${i + 1} resource label must be 120 characters or fewer.` };
    }

    const urlResult = sanitizeHttpUrl(raw.resourceUrl);
    if (urlResult.error) {
      return { error: `Step ${i + 1}: ${urlResult.error}` };
    }

    steps.push({
      title: stepTitle,
      description,
      estimatedHours,
      resourceLabel: resourceLabelRaw.length > 0 ? resourceLabelRaw : null,
      resourceUrl: urlResult.url,
    });
  }

  return {
    roadmap: {
      title,
      summary,
      track,
      level,
      estimatedWeeks,
      isPublished,
      steps,
    },
  };
}

function validateInterviewListPayload(body: Record<string, unknown>): {
  error?: string;
  list?: {
    title: string;
    description: string;
    roleTrack: string;
    difficulty: string;
    isPublished: boolean;
    questions: InterviewQuestionInput[];
  };
} {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title.length < 3 || title.length > 160) {
    return { error: "Question list title must be between 3 and 160 characters." };
  }

  const description = typeof body.description === "string" ? body.description.trim() : "";
  if (description.length < 10 || description.length > 800) {
    return { error: "Description must be between 10 and 800 characters." };
  }

  const roleTrack = typeof body.roleTrack === "string" ? body.roleTrack.trim() : "";
  if (!ALLOWED_TRACKS.has(roleTrack)) {
    return { error: "Please choose a valid role track." };
  }

  const difficulty = typeof body.difficulty === "string" ? body.difficulty.trim() : "";
  if (!ALLOWED_LEVELS.has(difficulty)) {
    return { error: "Please choose a valid difficulty level." };
  }

  const isPublished = body.isPublished !== false;
  const rawQuestions = Array.isArray(body.questions) ? body.questions : [];
  if (rawQuestions.length < 1 || rawQuestions.length > 50) {
    return { error: "An interview list must contain between 1 and 50 questions." };
  }

  const questions: InterviewQuestionInput[] = [];
  for (let i = 0; i < rawQuestions.length; i += 1) {
    const raw = rawQuestions[i] as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object") {
      return { error: `Question ${i + 1} is invalid.` };
    }

    const prompt = typeof raw.prompt === "string" ? raw.prompt.trim() : "";
    if (prompt.length < 5 || prompt.length > 1000) {
      return { error: `Question ${i + 1} prompt must be between 5 and 1000 characters.` };
    }

    const questionType = typeof raw.questionType === "string" ? raw.questionType.trim() : "";
    if (!ALLOWED_QUESTION_TYPES.has(questionType)) {
      return { error: `Question ${i + 1} has an invalid question type.` };
    }

    const difficultyRaw = typeof raw.difficulty === "string" ? raw.difficulty.trim() : "";
    let qDifficulty: string | null = null;
    if (difficultyRaw.length > 0) {
      if (!ALLOWED_LEVELS.has(difficultyRaw)) {
        return { error: `Question ${i + 1} has an invalid difficulty level.` };
      }
      qDifficulty = difficultyRaw;
    }

    const companyNameRaw = typeof raw.companyName === "string" ? raw.companyName.trim() : "";
    if (companyNameRaw.length > 120 || (companyNameRaw.length > 0 && companyNameRaw.length < 2)) {
      return { error: `Question ${i + 1} company name must be between 2 and 120 characters.` };
    }

    const sourceUrlRaw = typeof raw.sourceUrl === "string" ? raw.sourceUrl.trim() : "";
    if (sourceUrlRaw.length > 0 && (!HTTPS_URL_RE.test(sourceUrlRaw) || sourceUrlRaw.length > 500)) {
      return {
        error: `Question ${i + 1} source link must be a valid https:// URL (max 500 characters).`,
      };
    }

    if (companyNameRaw.length > 0 && sourceUrlRaw.length === 0) {
      return {
        error: `Question ${i + 1} requires a verified https:// source link when naming a company.`,
      };
    }

    const keyPointsRaw = typeof raw.keyPoints === "string" ? raw.keyPoints.trim() : "";
    if (keyPointsRaw.length > 1000) {
      return { error: `Question ${i + 1} key points must be 1000 characters or fewer.` };
    }

    const sampleAnswer = typeof raw.sampleAnswer === "string" ? raw.sampleAnswer.trim() : "";
    if (sampleAnswer.length < 5 || sampleAnswer.length > 2500) {
      return {
        error: `Question ${i + 1} sample answer must be between 5 and 2500 characters.`,
      };
    }

    questions.push({
      prompt,
      questionType,
      difficulty: qDifficulty,
      companyName: companyNameRaw.length > 0 ? companyNameRaw : null,
      sourceUrl: sourceUrlRaw.length > 0 ? sourceUrlRaw : null,
      keyPoints: keyPointsRaw.length > 0 ? keyPointsRaw : null,
      sampleAnswer,
    });
  }

  return {
    list: {
      title,
      description,
      roleTrack,
      difficulty,
      isPublished,
      questions,
    },
  };
}

async function requireAdmin(supa: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await supa.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (error) {
    throw new Error(`Role verification failed: ${error.message}`);
  }
  return Boolean(data);
}

async function replaceRoadmapSteps(
  supa: SupabaseClient,
  roadmapId: string,
  steps: RoadmapStepInput[],
) {
  const { error: delErr } = await supa
    .from("career_roadmap_steps")
    .delete()
    .eq("roadmap_id", roadmapId);
  if (delErr) throw delErr;

  const rows = steps.map((step, index) => ({
    roadmap_id: roadmapId,
    position: index,
    title: step.title,
    description: step.description,
    estimated_hours: step.estimatedHours,
    resource_label: step.resourceLabel,
    resource_url: step.resourceUrl,
  }));

  const { error: insErr } = await supa.from("career_roadmap_steps").insert(rows);
  if (insErr) throw insErr;
}

async function replaceInterviewQuestions(
  supa: SupabaseClient,
  listId: string,
  questions: InterviewQuestionInput[],
) {
  const { error: delErr } = await supa
    .from("interview_questions")
    .delete()
    .eq("list_id", listId);
  if (delErr) throw delErr;

  const rows = questions.map((item, index) => ({
    list_id: listId,
    position: index,
    prompt: item.prompt,
    question_type: item.questionType,
    difficulty: item.difficulty,
    company_name: item.companyName,
    source_url: item.sourceUrl,
    key_points: item.keyPoints,
    sample_answer: item.sampleAnswer,
  }));

  const { error: insErr } = await supa.from("interview_questions").insert(rows);
  if (insErr) throw insErr;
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

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ success: false, error: "Invalid JSON payload." }, 400, corsHeaders);
  }

  const action = typeof body.action === "string" ? body.action.trim() : "";

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ success: false, error: "Server configuration error." }, 500, corsHeaders);
  }

  const supa = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  try {
    // 1. Authenticated user action: toggle completion on a roadmap step
    if (action === "toggle_step_progress") {
      const { data: suspended } = await supa.rpc("is_user_suspended", {
        _user_id: callerUserId,
      });
      if (suspended) {
        return jsonResponse(
          { success: false, error: "Your account is currently suspended." },
          403,
          corsHeaders,
        );
      }

      const stepId = typeof body.stepId === "string" ? body.stepId.trim() : "";
      if (!UUID_REGEX.test(stepId)) {
        return jsonResponse({ success: false, error: "Valid stepId is required." }, 400, corsHeaders);
      }

      const { data: stepRow, error: stepErr } = await supa
        .from("career_roadmap_steps")
        .select("id, roadmap_id, career_roadmaps!inner(is_published)")
        .eq("id", stepId)
        .maybeSingle();

      if (stepErr) throw stepErr;
      const parentRoadmap = stepRow?.career_roadmaps as { is_published?: boolean } | null | undefined;
      if (!stepRow || !parentRoadmap?.is_published) {
        return jsonResponse({ success: false, error: "Roadmap step not found." }, 404, corsHeaders);
      }

      const { data: existing, error: existErr } = await supa
        .from("career_roadmap_progress")
        .select("step_id")
        .eq("user_id", callerUserId)
        .eq("step_id", stepId)
        .maybeSingle();

      if (existErr) throw existErr;

      if (existing) {
        const { error: delErr } = await supa
          .from("career_roadmap_progress")
          .delete()
          .eq("user_id", callerUserId)
          .eq("step_id", stepId);
        if (delErr) throw delErr;
        return jsonResponse(
          {
            success: true,
            completed: false,
            stepId,
            roadmapId: stepRow.roadmap_id,
          },
          200,
          corsHeaders,
        );
      }

      const { error: insErr } = await supa.from("career_roadmap_progress").insert({
        user_id: callerUserId,
        step_id: stepId,
        roadmap_id: stepRow.roadmap_id as string,
      });
      if (insErr) throw insErr;

      return jsonResponse(
        {
          success: true,
          completed: true,
          stepId,
          roadmapId: stepRow.roadmap_id,
        },
        200,
        corsHeaders,
      );
    }

    // 1B. Load signed-in user's profile + parsed resume context, saved personalized roadmaps, and active trusted sources
    if (action === "get_profile_career_context") {
      const [{ snapshot }, { data: savedRoadmaps, error: rmErr }, { data: sources, error: srcErr }] =
        await Promise.all([
          loadUserProfileCareerContext(supa, callerUserId),
          supa
            .from("personalized_roadmaps")
            .select("*")
            .eq("user_id", callerUserId)
            .order("updated_at", { ascending: false })
            .limit(10),
          supa
            .from("career_trusted_sources")
            .select("*")
            .eq("is_active", true)
            .order("published_date", { ascending: false }),
        ]);

      if (rmErr) throw rmErr;
      if (srcErr) throw srcErr;

      return jsonResponse(
        {
          success: true,
          profileSnapshot: snapshot,
          roadmaps: savedRoadmaps ?? [],
          trustedSources: sources ?? [],
        },
        200,
        corsHeaders,
      );
    }

    // 1C. Generate a personalized AI roadmap grounded strictly in user context & admin trusted sources
    if (action === "generate_personalized_roadmap") {
      const { data: suspended } = await supa.rpc("is_user_suspended", {
        _user_id: callerUserId,
      });
      if (suspended) {
        return jsonResponse(
          { success: false, error: "Your account is currently suspended." },
          403,
          corsHeaders,
        );
      }

      const targetRole =
        typeof body.targetRole === "string" ? body.targetRole.trim().replace(/\s+/g, " ") : "";
      if (targetRole.length < 2 || targetRole.length > 140) {
        return jsonResponse(
          { success: false, error: "Target role must be between 2 and 140 characters." },
          400,
          corsHeaders,
        );
      }

      const weeklyHours = Number(body.weeklyHours);
      if (!Number.isInteger(weeklyHours) || weeklyHours < 1 || weeklyHours > 60) {
        return jsonResponse(
          { success: false, error: "Weekly study hours must be an integer between 1 and 60." },
          400,
          corsHeaders,
        );
      }

      const rawRatings = Array.isArray(body.skillRatings) ? body.skillRatings : [];
      const skillRatings: SkillRatingInput[] = [];
      const seenRatingSkills = new Set<string>();
      for (const item of rawRatings) {
        if (!item || typeof item !== "object" || Array.isArray(item)) continue;
        const obj = item as Record<string, unknown>;
        const skill = typeof obj.skill === "string" ? obj.skill.trim().slice(0, 60) : "";
        const rating = Number(obj.rating);
        if (!skill || !Number.isInteger(rating) || rating < 1 || rating > 5) continue;
        const key = skill.toLowerCase();
        if (seenRatingSkills.has(key)) continue;
        seenRatingSkills.add(key);
        skillRatings.push({ skill, rating });
        if (skillRatings.length >= 20) break;
      }

      const LOVABLE_API_KEY = getAiKey();
      if (!LOVABLE_API_KEY) {
        return jsonResponse(
          { success: false, error: "AI roadmap generator is not configured." },
          500,
          corsHeaders,
        );
      }

      // Enforce per-user daily limit server-side before invoking the model
      const quotaCheck = await consumeAiQuota(supa, callerUserId, "career_roadmap");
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

      const [{ snapshot, resumeProjects }, { data: sourceRows, error: srcErr }] =
        await Promise.all([
          loadUserProfileCareerContext(supa, callerUserId),
          supa
            .from("career_trusted_sources")
            .select("id, title, publisher, url, published_date, roles, notes, is_active")
            .eq("is_active", true)
            .order("published_date", { ascending: false }),
        ]);

      if (srcErr) throw srcErr;

      const trustedSources = (sourceRows ?? []) as TrustedSourceRow[];
      const sourceMap = new Map<string, TrustedSourceRow>(
        trustedSources.map((s) => [s.id, s]),
      );

      const sourcesPromptJson = JSON.stringify(
        trustedSources.map((s) => ({
          id: s.id,
          title: s.title,
          publisher: s.publisher,
          url: s.url,
          published_date: s.published_date,
          roles: s.roles,
          notes: s.notes ?? "",
        })),
      );

      const systemPrompt = `You are a practical career preparation planner for IdeaHub+.
Build a personalized learning roadmap starting at the student's current level.

STRICT FACTUAL & SOURCE RULES (MANDATORY):
1. NEVER invent articles, news, external URLs, hiring numbers, salary statistics, or job/internship guarantees.
2. You may cite ONLY rows from the ADMIN TRUSTED SOURCES list below by passing the exact matching "id" in "trusted_source_id".
3. Do NOT guess or fabricate a source ID. If no row in ADMIN TRUSTED SOURCES genuinely covers a given step's topic/role, set "trusted_source_id" to null.
4. For "free_resource_label", name a genuine free study resource by title/name (for example "Official Python Tutorial", "MDN Web Docs", "freeCodeCamp JavaScript Curriculum", or one of the trusted source titles) WITHOUT inventing URLs.
5. Every step MUST include:
   - "title" (concise action milestone)
   - "description" (2–3 clear sentences starting after what the student already knows)
   - "estimated_hours" (realistic integer 4 to 80 hours)
   - "project_title" and "project_description" (concrete hands-on project to prove the skill)
   - "free_resource_label" and "free_resource_notes"
   - "trusted_source_id" (exact UUID from ADMIN TRUSTED SOURCES or null)
6. Produce 4 to 8 ordered steps tailored to their weekly hours (${weeklyHours} hrs/week), known skills, and skill gaps.
7. Return ONLY JSON matching the schema.

ADMIN TRUSTED SOURCES:
${sourcesPromptJson}`;

      const userPrompt = JSON.stringify({
        target_role: targetRole,
        weekly_study_hours: weeklyHours,
        student_self_ratings_1_to_5: skillRatings,
        profile_and_parsed_resume: {
          background: snapshot.background,
          skills: snapshot.skills,
          education: snapshot.educationSummary,
          experience: snapshot.experienceSummary,
          projects: resumeProjects,
        },
      });

      const upstream = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Lovable-API-Key": LOVABLE_API_KEY,
        },
        body: JSON.stringify({
          model: "google/gemini-3.5-flash-lite",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: `Build personalized roadmap for:\n${userPrompt}` },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "personalized_career_roadmap",
              strict: true,
              schema: PERSONALIZED_ROADMAP_SCHEMA,
            },
          },
        }),
      });

      if (!upstream.ok) {
        const errTxt = await upstream.text().catch(() => "");
        console.error("[career] roadmap AI error", upstream.status, errTxt.slice(0, 300));
        if (upstream.status === 429) {
          return jsonResponse(
            { success: false, error: "AI service is busy right now. Please try again shortly." },
            429,
            corsHeaders,
          );
        }
        if (upstream.status === 402) {
          return jsonResponse(
            { success: false, error: "AI credits exhausted. Please try again later." },
            402,
            corsHeaders,
          );
        }
        return jsonResponse(
          { success: false, error: "Could not generate personalized roadmap right now." },
          502,
          corsHeaders,
        );
      }

      const aiJson = await upstream.json();
      const rawContent = aiJson?.choices?.[0]?.message?.content;
      if (typeof rawContent !== "string" || !rawContent.trim()) {
        return jsonResponse(
          { success: false, error: "AI returned an empty roadmap. Please try again." },
          502,
          corsHeaders,
        );
      }

      let parsedAi: Record<string, unknown>;
      try {
        parsedAi = JSON.parse(rawContent) as Record<string, unknown>;
      } catch {
        return jsonResponse(
          { success: false, error: "AI returned invalid roadmap JSON." },
          502,
          corsHeaders,
        );
      }

      const startingLevel = ALLOWED_LEVELS.has(String(parsedAi.starting_level))
        ? String(parsedAi.starting_level)
        : "Beginner";

      const summary =
        typeof parsedAi.summary === "string" && parsedAi.summary.trim()
          ? parsedAi.summary.trim().slice(0, 1500)
          : `Personalized ${targetRole} preparation roadmap calibrated to ${weeklyHours} hours per week.`;

      const cleanStringList = (arr: unknown, limit = 18): string[] => {
        if (!Array.isArray(arr)) return [];
        const seen = new Set<string>();
        const out: string[] = [];
        for (const v of arr) {
          if (typeof v !== "string") continue;
          const clean = v.trim().slice(0, 100);
          if (!clean) continue;
          const key = clean.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          out.push(clean);
          if (out.length >= limit) break;
        }
        return out;
      };

      const knownSkills = cleanStringList(parsedAi.known_skills);
      const skillGaps = cleanStringList(parsedAi.skill_gaps);

      const rawSteps = Array.isArray(parsedAi.steps) ? parsedAi.steps : [];
      const steps = rawSteps
        .slice(0, 10)
        .map((item, idx) => {
          const obj = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
          const title =
            typeof obj.title === "string" && obj.title.trim()
              ? obj.title.trim().slice(0, 160)
              : `Step ${idx + 1}`;
          const description =
            typeof obj.description === "string" && obj.description.trim()
              ? obj.description.trim().slice(0, 900)
              : "Focus on core skills and practice exercises.";
          const estHoursRaw = Number(obj.estimated_hours);
          const estimatedHours = Number.isFinite(estHoursRaw)
            ? Math.min(Math.max(Math.round(estHoursRaw), 2), 120)
            : 12;
          const estimatedWeeks = Math.max(1, Math.ceil(estimatedHours / weeklyHours));
          const projectTitle =
            typeof obj.project_title === "string" && obj.project_title.trim()
              ? obj.project_title.trim().slice(0, 160)
              : `Mini-project for ${title}`;
          const projectDescription =
            typeof obj.project_description === "string" && obj.project_description.trim()
              ? obj.project_description.trim().slice(0, 600)
              : "Build and document a working implementation applying this step.";
          const freeResourceLabel =
            typeof obj.free_resource_label === "string" && obj.free_resource_label.trim()
              ? obj.free_resource_label.trim().slice(0, 160)
              : "Official documentation and open practice exercises";
          const freeResourceNotes =
            typeof obj.free_resource_notes === "string" && obj.free_resource_notes.trim()
              ? obj.free_resource_notes.trim().slice(0, 300)
              : null;

          // Authoritative server-side lookup against admin-curated career_trusted_sources
          const candidateSourceId =
            typeof obj.trusted_source_id === "string" ? obj.trusted_source_id.trim() : "";
          const verifiedSource = candidateSourceId ? sourceMap.get(candidateSourceId) : undefined;

          return {
            id: `step-${idx + 1}`,
            order: idx + 1,
            title,
            description,
            estimatedHours,
            estimatedWeeks,
            projectTitle,
            projectDescription,
            freeResourceLabel,
            freeResourceNotes,
            trustedSourceId: verifiedSource ? verifiedSource.id : null,
            sourceTitle: verifiedSource ? verifiedSource.title : null,
            sourcePublisher: verifiedSource ? verifiedSource.publisher : null,
            sourceUrl: verifiedSource ? verifiedSource.url : null,
            sourceDate: verifiedSource ? verifiedSource.published_date : null,
            sourceVerified: Boolean(verifiedSource),
            guidanceLabel: verifiedSource
              ? "Verified trusted source"
              : UNVERIFIED_GUIDANCE_LABEL,
          };
        });

      if (steps.length === 0) {
        return jsonResponse(
          {
            success: false,
            error: "Could not build roadmap steps. Please try a clearer target role.",
            quota: quotaCheck.quota,
          },
          502,
          corsHeaders,
        );
      }

      const estimatedTotalHours = steps.reduce((sum, st) => sum + st.estimatedHours, 0);
      const estimatedWeeks = Math.max(1, Math.ceil(estimatedTotalHours / weeklyHours));

      const { data: inserted, error: insErr } = await supa
        .from("personalized_roadmaps")
        .insert({
          user_id: callerUserId,
          target_role: targetRole,
          weekly_hours: weeklyHours,
          skill_ratings: skillRatings,
          starting_level: startingLevel,
          summary,
          known_skills: knownSkills,
          skill_gaps: skillGaps,
          profile_snapshot: snapshot,
          estimated_total_hours: estimatedTotalHours,
          estimated_weeks: estimatedWeeks,
          steps,
          completed_step_ids: [],
        })
        .select("*")
        .single();

      if (insErr || !inserted) {
        throw new Error(insErr?.message || "Failed to save personalized roadmap.");
      }

      return jsonResponse(
        {
          success: true,
          roadmap: inserted,
          quota: quotaCheck.quota,
        },
        201,
        corsHeaders,
      );
    }

    // 1D. Toggle step completion on a user's personalized roadmap
    if (action === "toggle_personalized_step") {
      const { data: suspended } = await supa.rpc("is_user_suspended", {
        _user_id: callerUserId,
      });
      if (suspended) {
        return jsonResponse(
          { success: false, error: "Your account is currently suspended." },
          403,
          corsHeaders,
        );
      }

      const roadmapId = typeof body.roadmapId === "string" ? body.roadmapId.trim() : "";
      const stepId = typeof body.stepId === "string" ? body.stepId.trim() : "";
      if (!UUID_REGEX.test(roadmapId) || !stepId || stepId.length > 64) {
        return jsonResponse(
          { success: false, error: "Valid roadmapId and stepId are required." },
          400,
          corsHeaders,
        );
      }

      const { data: roadmapRow, error: fetchErr } = await supa
        .from("personalized_roadmaps")
        .select("id, user_id, steps, completed_step_ids")
        .eq("id", roadmapId)
        .eq("user_id", callerUserId)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      if (!roadmapRow) {
        return jsonResponse({ success: false, error: "Roadmap not found." }, 404, corsHeaders);
      }

      const stepsArr = Array.isArray(roadmapRow.steps) ? roadmapRow.steps : [];
      const validStepIds = new Set(
        stepsArr
          .map((s) => (s && typeof s === "object" ? String((s as Record<string, unknown>).id ?? "") : ""))
          .filter(Boolean),
      );
      if (!validStepIds.has(stepId)) {
        return jsonResponse({ success: false, error: "Roadmap step not found." }, 404, corsHeaders);
      }

      const currentCompleted = new Set<string>(
        Array.isArray(roadmapRow.completed_step_ids)
          ? (roadmapRow.completed_step_ids as string[])
          : [],
      );
      let completedNow = false;
      if (currentCompleted.has(stepId)) {
        currentCompleted.delete(stepId);
        completedNow = false;
      } else {
        currentCompleted.add(stepId);
        completedNow = true;
      }

      const nextCompleted = Array.from(currentCompleted);
      const { error: updErr } = await supa
        .from("personalized_roadmaps")
        .update({ completed_step_ids: nextCompleted })
        .eq("id", roadmapId)
        .eq("user_id", callerUserId);

      if (updErr) throw updErr;

      return jsonResponse(
        {
          success: true,
          roadmapId,
          stepId,
          completed: completedNow,
          completedStepIds: nextCompleted,
        },
        200,
        corsHeaders,
      );
    }

    // 1E. Delete user's own personalized roadmap
    if (action === "delete_personalized_roadmap") {
      const roadmapId = typeof body.roadmapId === "string" ? body.roadmapId.trim() : "";
      if (!UUID_REGEX.test(roadmapId)) {
        return jsonResponse({ success: false, error: "Valid roadmapId is required." }, 400, corsHeaders);
      }

      const { error: delErr } = await supa
        .from("personalized_roadmaps")
        .delete()
        .eq("id", roadmapId)
        .eq("user_id", callerUserId);

      if (delErr) throw delErr;
      return jsonResponse({ success: true, deletedId: roadmapId }, 200, corsHeaders);
    }

    // 1F. Load personalized interview context (profile + resume projects, saved sets, and saved answer feedback)
    if (action === "get_personalized_interview_context") {
      const [{ snapshot, resumeProjects }, { data: sets, error: setsErr }, { data: feedbacks, error: fbErr }] =
        await Promise.all([
          loadUserProfileCareerContext(supa, callerUserId),
          supa
            .from("personalized_interview_sets")
            .select("*")
            .eq("user_id", callerUserId)
            .order("updated_at", { ascending: false })
            .limit(10),
          supa
            .from("interview_answer_feedback")
            .select("*")
            .eq("user_id", callerUserId)
            .order("updated_at", { ascending: false })
            .limit(50),
        ]);

      if (setsErr) throw setsErr;
      if (fbErr) throw fbErr;

      return jsonResponse(
        {
          success: true,
          profileSnapshot: snapshot,
          resumeProjects,
          sets: sets ?? [],
          feedbacks: feedbacks ?? [],
        },
        200,
        corsHeaders,
      );
    }

    // 1G. Generate personalized Technical, Project, and HR interview questions
    if (action === "generate_personalized_interviews") {
      const { data: suspended } = await supa.rpc("is_user_suspended", {
        _user_id: callerUserId,
      });
      if (suspended) {
        return jsonResponse(
          { success: false, error: "Your account is currently suspended." },
          403,
          corsHeaders,
        );
      }

      const targetRole =
        typeof body.targetRole === "string" ? body.targetRole.trim().replace(/\s+/g, " ") : "";
      if (targetRole.length < 2 || targetRole.length > 140) {
        return jsonResponse(
          { success: false, error: "Target role must be between 2 and 140 characters." },
          400,
          corsHeaders,
        );
      }

      const level = typeof body.level === "string" ? body.level.trim() : "";
      if (!ALLOWED_LEVELS.has(level)) {
        return jsonResponse(
          { success: false, error: "Level must be Beginner, Intermediate, or Advanced." },
          400,
          corsHeaders,
        );
      }

      const normalizeList = (raw: unknown, maxItems: number, maxLen: number): string[] => {
        if (!Array.isArray(raw)) return [];
        const seen = new Set<string>();
        const out: string[] = [];
        for (const v of raw) {
          if (typeof v !== "string") continue;
          const clean = v.trim().slice(0, maxLen);
          if (!clean) continue;
          const k = clean.toLowerCase();
          if (seen.has(k)) continue;
          seen.add(k);
          out.push(clean);
          if (out.length >= maxItems) break;
        }
        return out;
      };

      const inputSkills = normalizeList(body.skills, 20, 60);
      const inputProjects = normalizeList(body.resumeProjects, 8, 140);

      const LOVABLE_API_KEY = getAiKey();
      if (!LOVABLE_API_KEY) {
        return jsonResponse(
          { success: false, error: "AI interview generator is not configured." },
          500,
          corsHeaders,
        );
      }

      const quotaCheck = await consumeAiQuota(supa, callerUserId, "interview_generate");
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

      const { snapshot, resumeProjects: serverProjects } = await loadUserProfileCareerContext(
        supa,
        callerUserId,
      );

      const mergedSkills = inputSkills.length > 0 ? inputSkills : snapshot.skills.slice(0, 15);
      const mergedProjects = inputProjects.length > 0 ? inputProjects : serverProjects;

      const systemPrompt = `You are a structured interview preparation coach on IdeaHub+.
Generate a balanced set of 6 to 9 practice interview questions tailored to the student's target role, level, skills, and resume projects.

MANDATORY RULES:
1. Include questions across ALL three categories:
   - "Technical" (role & core skills depth calibrated to their level)
   - "Project" (architecture, trade-offs, debugging, or impact grounded in their listed resume projects; if no resume project is listed, ask practical portfolio/capstone design questions for the target role)
   - "HR" (behavioral, teamwork, ownership, communication)
2. Assign realistic "difficulty" ("Beginner", "Intermediate", or "Advanced") aligned around their requested level (${level}).
3. For every question, include:
   - "what_good_answer_covers": 3 to 5 concise bullet points describing what a strong response addresses.
   - "sample_answer": a clear, well-structured example answer (3 to 6 sentences).
4. NEVER claim or imply that any company asked a question (e.g., never write "Asked at Google", "Amazon interview question", or similar company attribution). Keep every prompt strictly role- and skill-focused.
5. Return ONLY JSON matching the schema.`;

      const userPrompt = JSON.stringify({
        target_role: targetRole,
        level,
        skills: mergedSkills,
        resume_projects: mergedProjects,
        education: snapshot.educationSummary,
        experience: snapshot.experienceSummary,
      });

      const upstream = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Lovable-API-Key": LOVABLE_API_KEY,
        },
        body: JSON.stringify({
          model: "google/gemini-3.5-flash-lite",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: `Generate personalized interview questions:\n${userPrompt}` },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "personalized_interview_questions",
              strict: true,
              schema: PERSONALIZED_INTERVIEW_SCHEMA,
            },
          },
        }),
      });

      if (!upstream.ok) {
        const errTxt = await upstream.text().catch(() => "");
        console.error("[career] interview AI error", upstream.status, errTxt.slice(0, 300));
        if (upstream.status === 429) {
          return jsonResponse(
            { success: false, error: "AI service is busy right now. Please try again shortly." },
            429,
            corsHeaders,
          );
        }
        if (upstream.status === 402) {
          return jsonResponse(
            { success: false, error: "AI credits exhausted. Please try again later." },
            402,
            corsHeaders,
          );
        }
        return jsonResponse(
          { success: false, error: "Could not generate personalized interview questions right now." },
          502,
          corsHeaders,
        );
      }

      const aiJson = await upstream.json();
      const rawContent = aiJson?.choices?.[0]?.message?.content;
      if (typeof rawContent !== "string" || !rawContent.trim()) {
        return jsonResponse(
          { success: false, error: "AI returned an empty interview set. Please try again." },
          502,
          corsHeaders,
        );
      }

      let parsedAi: Record<string, unknown>;
      try {
        parsedAi = JSON.parse(rawContent) as Record<string, unknown>;
      } catch {
        return jsonResponse(
          { success: false, error: "AI returned invalid interview question JSON." },
          502,
          corsHeaders,
        );
      }

      const rawQuestions = Array.isArray(parsedAi.questions) ? parsedAi.questions : [];
      const questions = rawQuestions
        .slice(0, 12)
        .map((item, idx) => {
          const obj = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
          const category = ALLOWED_INTERVIEW_CATEGORIES.has(String(obj.category))
            ? String(obj.category)
            : "Technical";
          const qDiff = ALLOWED_LEVELS.has(String(obj.difficulty))
            ? String(obj.difficulty)
            : level;
          const prompt =
            typeof obj.prompt === "string" && obj.prompt.trim()
              ? obj.prompt.trim().slice(0, 900)
              : `Explain a key concept for ${targetRole}.`;
          const rawCovers = Array.isArray(obj.what_good_answer_covers)
            ? obj.what_good_answer_covers
            : [];
          const whatGoodAnswerCovers = rawCovers
            .filter((c): c is string => typeof c === "string" && c.trim().length > 0)
            .map((c) => c.trim().slice(0, 220))
            .slice(0, 6);
          if (whatGoodAnswerCovers.length === 0) {
            whatGoodAnswerCovers.push("Clear explanation of core trade-offs and concrete examples.");
          }
          const sampleAnswer =
            typeof obj.sample_answer === "string" && obj.sample_answer.trim()
              ? obj.sample_answer.trim().slice(0, 2200)
              : "Structure your response around context, technical choices, trade-offs, and measurable outcomes.";

          return {
            id: `q-${idx + 1}`,
            category,
            difficulty: qDiff,
            prompt,
            whatGoodAnswerCovers,
            sampleAnswer,
            label: AI_INTERVIEW_PRACTICE_LABEL,
          };
        });

      if (questions.length === 0) {
        return jsonResponse(
          {
            success: false,
            error: "Could not generate interview questions. Try refining your target role.",
            quota: quotaCheck.quota,
          },
          502,
          corsHeaders,
        );
      }

      const { data: insertedSet, error: insErr } = await supa
        .from("personalized_interview_sets")
        .insert({
          user_id: callerUserId,
          target_role: targetRole,
          level,
          skills: mergedSkills,
          resume_projects: mergedProjects,
          questions,
        })
        .select("*")
        .single();

      if (insErr || !insertedSet) {
        throw new Error(insErr?.message || "Failed to save personalized interview set.");
      }

      return jsonResponse(
        {
          success: true,
          set: insertedSet,
          quota: quotaCheck.quota,
        },
        201,
        corsHeaders,
      );
    }

    // 1H. Evaluate a student's typed answer for strengths & gaps (server-verified question lookup)
    if (action === "evaluate_interview_answer") {
      const { data: suspended } = await supa.rpc("is_user_suspended", {
        _user_id: callerUserId,
      });
      if (suspended) {
        return jsonResponse(
          { success: false, error: "Your account is currently suspended." },
          403,
          corsHeaders,
        );
      }

      const questionSource =
        body.questionSource === "admin" || body.questionSource === "ai"
          ? body.questionSource
          : "";
      if (!questionSource) {
        return jsonResponse(
          { success: false, error: "Valid questionSource ('admin' or 'ai') is required." },
          400,
          corsHeaders,
        );
      }

      const answerText = typeof body.answerText === "string" ? body.answerText.trim() : "";
      if (answerText.length < 10 || answerText.length > 4000) {
        return jsonResponse(
          { success: false, error: "Your answer must be between 10 and 4000 characters." },
          400,
          corsHeaders,
        );
      }

      let adminQuestionId: string | null = null;
      let personalizedSetId: string | null = null;
      let questionKey = "";
      let questionPrompt = "";
      let expectedGuidance = "";
      let referenceAnswer = "";

      if (questionSource === "admin") {
        const qId = typeof body.adminQuestionId === "string" ? body.adminQuestionId.trim() : "";
        if (!UUID_REGEX.test(qId)) {
          return jsonResponse(
            { success: false, error: "Valid adminQuestionId is required." },
            400,
            corsHeaders,
          );
        }

        const { data: qRow, error: qErr } = await supa
          .from("interview_questions")
          .select(
            "id, prompt, question_type, key_points, sample_answer, interview_question_lists!inner(is_published)",
          )
          .eq("id", qId)
          .maybeSingle();

        if (qErr) throw qErr;
        const parentList = qRow?.interview_question_lists as
          | { is_published?: boolean }
          | null
          | undefined;
        if (!qRow || !parentList?.is_published) {
          return jsonResponse({ success: false, error: "Interview question not found." }, 404, corsHeaders);
        }

        adminQuestionId = qRow.id as string;
        questionKey = `admin:${adminQuestionId}`;
        questionPrompt = String(qRow.prompt);
        expectedGuidance = String(qRow.key_points ?? "");
        referenceAnswer = String(qRow.sample_answer ?? "");
      } else {
        const setId =
          typeof body.personalizedSetId === "string" ? body.personalizedSetId.trim() : "";
        const qId = typeof body.questionId === "string" ? body.questionId.trim() : "";
        if (!UUID_REGEX.test(setId) || !qId || qId.length > 40) {
          return jsonResponse(
            { success: false, error: "Valid personalizedSetId and questionId are required." },
            400,
            corsHeaders,
          );
        }

        const { data: setRow, error: setErr } = await supa
          .from("personalized_interview_sets")
          .select("id, user_id, questions")
          .eq("id", setId)
          .eq("user_id", callerUserId)
          .maybeSingle();

        if (setErr) throw setErr;
        if (!setRow) {
          return jsonResponse(
            { success: false, error: "Personalized interview set not found." },
            404,
            corsHeaders,
          );
        }

        const qList = Array.isArray(setRow.questions) ? setRow.questions : [];
        const found = qList.find(
          (item) =>
            item &&
            typeof item === "object" &&
            String((item as Record<string, unknown>).id ?? "") === qId,
        ) as Record<string, unknown> | undefined;

        if (!found) {
          return jsonResponse({ success: false, error: "Question not found in set." }, 404, corsHeaders);
        }

        personalizedSetId = setRow.id as string;
        questionKey = `ai:${personalizedSetId}:${qId}`;
        questionPrompt = String(found.prompt ?? "");
        const covers = Array.isArray(found.whatGoodAnswerCovers)
          ? (found.whatGoodAnswerCovers as string[])
          : [];
        expectedGuidance = covers.join(" · ");
        referenceAnswer = String(found.sampleAnswer ?? "");
      }

      const LOVABLE_API_KEY = getAiKey();
      if (!LOVABLE_API_KEY) {
        return jsonResponse(
          { success: false, error: "AI feedback service is not configured." },
          500,
          corsHeaders,
        );
      }

      const quotaCheck = await consumeAiQuota(supa, callerUserId, "interview_feedback");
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

      const feedbackSystem = `You are a constructive technical and behavioral interview coach.
Evaluate the student's typed answer against the question prompt and what a good answer should cover.
Be concrete, honest, and specific to what the student actually wrote:
- "summary": 1–2 direct sentences summarizing overall readiness of this answer.
- "strengths": 2–4 specific points the student handled well (or if very brief/off-topic, note what attempt was made honestly).
- "gaps": 2–4 specific concepts, trade-offs, structure points (e.g. STAR outcomes, edge cases), or technical details missing compared to what a strong answer covers.
Return ONLY JSON matching the schema.`;

      const feedbackUser = JSON.stringify({
        question: questionPrompt,
        what_good_answer_covers: expectedGuidance,
        reference_answer_outline: referenceAnswer,
        student_answer: answerText,
      });

      const upstream = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Lovable-API-Key": LOVABLE_API_KEY,
        },
        body: JSON.stringify({
          model: "google/gemini-3.5-flash-lite",
          messages: [
            { role: "system", content: feedbackSystem },
            { role: "user", content: feedbackUser },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "interview_answer_feedback",
              strict: true,
              schema: INTERVIEW_FEEDBACK_SCHEMA,
            },
          },
        }),
      });

      if (!upstream.ok) {
        const errTxt = await upstream.text().catch(() => "");
        console.error("[career] feedback AI error", upstream.status, errTxt.slice(0, 300));
        return jsonResponse(
          { success: false, error: "Could not evaluate your answer right now. Please retry." },
          upstream.status === 429 ? 429 : 502,
          corsHeaders,
        );
      }

      const aiJson = await upstream.json();
      const rawContent = aiJson?.choices?.[0]?.message?.content;
      if (typeof rawContent !== "string" || !rawContent.trim()) {
        return jsonResponse(
          { success: false, error: "AI returned empty feedback. Please retry." },
          502,
          corsHeaders,
        );
      }

      let parsedFeedback: Record<string, unknown>;
      try {
        parsedFeedback = JSON.parse(rawContent) as Record<string, unknown>;
      } catch {
        return jsonResponse(
          { success: false, error: "AI returned invalid feedback format." },
          502,
          corsHeaders,
        );
      }

      const summary =
        typeof parsedFeedback.summary === "string" && parsedFeedback.summary.trim()
          ? parsedFeedback.summary.trim().slice(0, 1000)
          : "Feedback generated against expected answer coverage.";

      const cleanBullets = (arr: unknown, fallback: string): string[] => {
        if (!Array.isArray(arr)) return [fallback];
        const out = arr
          .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
          .map((x) => x.trim().slice(0, 300))
          .slice(0, 6);
        return out.length > 0 ? out : [fallback];
      };

      const strengths = cleanBullets(
        parsedFeedback.strengths,
        "You attempted to address the core prompt.",
      );
      const gaps = cleanBullets(
        parsedFeedback.gaps,
        "Expand with concrete technical details, trade-offs, and outcomes.",
      );

      const { data: savedFeedback, error: upsertErr } = await supa
        .from("interview_answer_feedback")
        .upsert(
          {
            user_id: callerUserId,
            question_source: questionSource,
            admin_question_id: adminQuestionId,
            personalized_set_id: personalizedSetId,
            question_key: questionKey,
            question_prompt: questionPrompt.slice(0, 1200),
            answer_text: answerText,
            summary,
            strengths,
            gaps,
          },
          { onConflict: "user_id,question_key" },
        )
        .select("*")
        .single();

      if (upsertErr || !savedFeedback) {
        throw new Error(upsertErr?.message || "Failed to save interview feedback.");
      }

      return jsonResponse(
        {
          success: true,
          feedback: savedFeedback,
          quota: quotaCheck.quota,
        },
        200,
        corsHeaders,
      );
    }

    // 1I. Delete a user's personalized interview set
    if (action === "delete_personalized_interview_set") {
      const setId = typeof body.setId === "string" ? body.setId.trim() : "";
      if (!UUID_REGEX.test(setId)) {
        return jsonResponse({ success: false, error: "Valid setId is required." }, 400, corsHeaders);
      }

      const { error: delErr } = await supa
        .from("personalized_interview_sets")
        .delete()
        .eq("id", setId)
        .eq("user_id", callerUserId);

      if (delErr) throw delErr;
      return jsonResponse({ success: true, deletedId: setId }, 200, corsHeaders);
    }

    // 2. Admin-only curation routes — always enforced server-side via has_role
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
        { data: roadmaps, error: rErr },
        { data: steps, error: sErr },
        { data: lists, error: lErr },
        { data: questions, error: qErr },
        { data: trustedSources, error: tErr },
      ] = await Promise.all([
        supa.from("career_roadmaps").select("*").order("created_at", { ascending: false }),
        supa.from("career_roadmap_steps").select("*").order("position", { ascending: true }),
        supa
          .from("interview_question_lists")
          .select("*")
          .order("created_at", { ascending: false }),
        supa.from("interview_questions").select("*").order("position", { ascending: true }),
        supa
          .from("career_trusted_sources")
          .select("*")
          .order("published_date", { ascending: false }),
      ]);

      if (rErr) throw rErr;
      if (sErr) throw sErr;
      if (lErr) throw lErr;
      if (qErr) throw qErr;
      if (tErr) throw tErr;

      const stepsByRoadmap = new Map<string, Array<Record<string, unknown>>>();
      for (const step of steps ?? []) {
        const rid = step.roadmap_id as string;
        const arr = stepsByRoadmap.get(rid) ?? [];
        arr.push(step as Record<string, unknown>);
        stepsByRoadmap.set(rid, arr);
      }

      const questionsByList = new Map<string, Array<Record<string, unknown>>>();
      for (const q of questions ?? []) {
        const lid = q.list_id as string;
        const arr = questionsByList.get(lid) ?? [];
        arr.push(q as Record<string, unknown>);
        questionsByList.set(lid, arr);
      }

      return jsonResponse(
        {
          success: true,
          roadmaps: (roadmaps ?? []).map((rm) => ({
            ...rm,
            steps: stepsByRoadmap.get(rm.id as string) ?? [],
          })),
          interviewLists: (lists ?? []).map((lst) => ({
            ...lst,
            questions: questionsByList.get(lst.id as string) ?? [],
          })),
          trustedSources: trustedSources ?? [],
        },
        200,
        corsHeaders,
      );
    }

    if (action === "admin_create_roadmap") {
      const parsed = validateRoadmapPayload(body);
      if (parsed.error || !parsed.roadmap) {
        return jsonResponse(
          { success: false, error: parsed.error || "Invalid roadmap payload." },
          400,
          corsHeaders,
        );
      }

      const rm = parsed.roadmap;
      const { data: created, error: insErr } = await supa
        .from("career_roadmaps")
        .insert({
          title: rm.title,
          summary: rm.summary,
          track: rm.track,
          level: rm.level,
          estimated_weeks: rm.estimatedWeeks,
          is_published: rm.isPublished,
          created_by: callerUserId,
        })
        .select("*")
        .single();

      if (insErr || !created) {
        throw new Error(insErr?.message || "Failed to create roadmap.");
      }

      try {
        await replaceRoadmapSteps(supa, created.id as string, rm.steps);
      } catch (err) {
        await supa.from("career_roadmaps").delete().eq("id", created.id as string);
        throw err;
      }

      return jsonResponse({ success: true, roadmap: created }, 201, corsHeaders);
    }

    if (action === "admin_update_roadmap") {
      const roadmapId = typeof body.roadmapId === "string" ? body.roadmapId.trim() : "";
      if (!UUID_REGEX.test(roadmapId)) {
        return jsonResponse(
          { success: false, error: "Valid roadmapId is required." },
          400,
          corsHeaders,
        );
      }

      const parsed = validateRoadmapPayload(body);
      if (parsed.error || !parsed.roadmap) {
        return jsonResponse(
          { success: false, error: parsed.error || "Invalid roadmap payload." },
          400,
          corsHeaders,
        );
      }

      const rm = parsed.roadmap;
      const { data: updated, error: updErr } = await supa
        .from("career_roadmaps")
        .update({
          title: rm.title,
          summary: rm.summary,
          track: rm.track,
          level: rm.level,
          estimated_weeks: rm.estimatedWeeks,
          is_published: rm.isPublished,
        })
        .eq("id", roadmapId)
        .select("*")
        .maybeSingle();

      if (updErr) throw updErr;
      if (!updated) {
        return jsonResponse({ success: false, error: "Roadmap not found." }, 404, corsHeaders);
      }

      await replaceRoadmapSteps(supa, roadmapId, rm.steps);
      return jsonResponse({ success: true, roadmap: updated }, 200, corsHeaders);
    }

    if (action === "admin_toggle_roadmap_publish") {
      const roadmapId = typeof body.roadmapId === "string" ? body.roadmapId.trim() : "";
      if (!UUID_REGEX.test(roadmapId)) {
        return jsonResponse(
          { success: false, error: "Valid roadmapId is required." },
          400,
          corsHeaders,
        );
      }
      const isPublished = Boolean(body.isPublished);
      const { error: updErr } = await supa
        .from("career_roadmaps")
        .update({ is_published: isPublished })
        .eq("id", roadmapId);
      if (updErr) throw updErr;
      return jsonResponse({ success: true, isPublished }, 200, corsHeaders);
    }

    if (action === "admin_delete_roadmap") {
      const roadmapId = typeof body.roadmapId === "string" ? body.roadmapId.trim() : "";
      if (!UUID_REGEX.test(roadmapId)) {
        return jsonResponse(
          { success: false, error: "Valid roadmapId is required." },
          400,
          corsHeaders,
        );
      }
      const { error: delErr } = await supa.from("career_roadmaps").delete().eq("id", roadmapId);
      if (delErr) throw delErr;
      return jsonResponse({ success: true, deletedId: roadmapId }, 200, corsHeaders);
    }

    if (action === "admin_create_interview_list") {
      const parsed = validateInterviewListPayload(body);
      if (parsed.error || !parsed.list) {
        return jsonResponse(
          { success: false, error: parsed.error || "Invalid interview list payload." },
          400,
          corsHeaders,
        );
      }

      const lst = parsed.list;
      const { data: created, error: insErr } = await supa
        .from("interview_question_lists")
        .insert({
          title: lst.title,
          description: lst.description,
          role_track: lst.roleTrack,
          difficulty: lst.difficulty,
          is_published: lst.isPublished,
          created_by: callerUserId,
        })
        .select("*")
        .single();

      if (insErr || !created) {
        throw new Error(insErr?.message || "Failed to create interview question list.");
      }

      try {
        await replaceInterviewQuestions(supa, created.id as string, lst.questions);
      } catch (err) {
        await supa.from("interview_question_lists").delete().eq("id", created.id as string);
        throw err;
      }

      return jsonResponse({ success: true, list: created }, 201, corsHeaders);
    }

    if (action === "admin_update_interview_list") {
      const listId = typeof body.listId === "string" ? body.listId.trim() : "";
      if (!UUID_REGEX.test(listId)) {
        return jsonResponse(
          { success: false, error: "Valid listId is required." },
          400,
          corsHeaders,
        );
      }

      const parsed = validateInterviewListPayload(body);
      if (parsed.error || !parsed.list) {
        return jsonResponse(
          { success: false, error: parsed.error || "Invalid interview list payload." },
          400,
          corsHeaders,
        );
      }

      const lst = parsed.list;
      const { data: updated, error: updErr } = await supa
        .from("interview_question_lists")
        .update({
          title: lst.title,
          description: lst.description,
          role_track: lst.roleTrack,
          difficulty: lst.difficulty,
          is_published: lst.isPublished,
        })
        .eq("id", listId)
        .select("*")
        .maybeSingle();

      if (updErr) throw updErr;
      if (!updated) {
        return jsonResponse(
          { success: false, error: "Interview question list not found." },
          404,
          corsHeaders,
        );
      }

      await replaceInterviewQuestions(supa, listId, lst.questions);
      return jsonResponse({ success: true, list: updated }, 200, corsHeaders);
    }

    if (action === "admin_toggle_interview_list_publish") {
      const listId = typeof body.listId === "string" ? body.listId.trim() : "";
      if (!UUID_REGEX.test(listId)) {
        return jsonResponse(
          { success: false, error: "Valid listId is required." },
          400,
          corsHeaders,
        );
      }
      const isPublished = Boolean(body.isPublished);
      const { error: updErr } = await supa
        .from("interview_question_lists")
        .update({ is_published: isPublished })
        .eq("id", listId);
      if (updErr) throw updErr;
      return jsonResponse({ success: true, isPublished }, 200, corsHeaders);
    }

    if (action === "admin_delete_interview_list") {
      const listId = typeof body.listId === "string" ? body.listId.trim() : "";
      if (!UUID_REGEX.test(listId)) {
        return jsonResponse(
          { success: false, error: "Valid listId is required." },
          400,
          corsHeaders,
        );
      }
      const { error: delErr } = await supa
        .from("interview_question_lists")
        .delete()
        .eq("id", listId);
      if (delErr) throw delErr;
      return jsonResponse({ success: true, deletedId: listId }, 200, corsHeaders);
    }

    if (action === "admin_create_trusted_source") {
      const parsed = validateTrustedSourcePayload(body);
      if (parsed.error || !parsed.source) {
        return jsonResponse(
          { success: false, error: parsed.error || "Invalid trusted source payload." },
          400,
          corsHeaders,
        );
      }
      const src = parsed.source;
      const { data: created, error: insErr } = await supa
        .from("career_trusted_sources")
        .insert({
          title: src.title,
          publisher: src.publisher,
          url: src.url,
          published_date: src.publishedDate,
          roles: src.roles,
          notes: src.notes,
          is_active: src.isActive,
          created_by: callerUserId,
        })
        .select("*")
        .single();

      if (insErr) {
        const msg =
          insErr.code === "23505"
            ? "A trusted source with this URL already exists."
            : insErr.message;
        return jsonResponse({ success: false, error: msg }, 400, corsHeaders);
      }
      return jsonResponse({ success: true, source: created }, 201, corsHeaders);
    }

    if (action === "admin_update_trusted_source") {
      const sourceId = typeof body.sourceId === "string" ? body.sourceId.trim() : "";
      if (!UUID_REGEX.test(sourceId)) {
        return jsonResponse({ success: false, error: "Valid sourceId is required." }, 400, corsHeaders);
      }
      const parsed = validateTrustedSourcePayload(body);
      if (parsed.error || !parsed.source) {
        return jsonResponse(
          { success: false, error: parsed.error || "Invalid trusted source payload." },
          400,
          corsHeaders,
        );
      }
      const src = parsed.source;
      const { data: updated, error: updErr } = await supa
        .from("career_trusted_sources")
        .update({
          title: src.title,
          publisher: src.publisher,
          url: src.url,
          published_date: src.publishedDate,
          roles: src.roles,
          notes: src.notes,
          is_active: src.isActive,
        })
        .eq("id", sourceId)
        .select("*")
        .maybeSingle();

      if (updErr) {
        const msg =
          updErr.code === "23505"
            ? "Another trusted source already uses this URL."
            : updErr.message;
        return jsonResponse({ success: false, error: msg }, 400, corsHeaders);
      }
      if (!updated) {
        return jsonResponse({ success: false, error: "Trusted source not found." }, 404, corsHeaders);
      }
      return jsonResponse({ success: true, source: updated }, 200, corsHeaders);
    }

    if (action === "admin_toggle_trusted_source") {
      const sourceId = typeof body.sourceId === "string" ? body.sourceId.trim() : "";
      if (!UUID_REGEX.test(sourceId)) {
        return jsonResponse({ success: false, error: "Valid sourceId is required." }, 400, corsHeaders);
      }
      const isActive = Boolean(body.isActive);
      const { error: updErr } = await supa
        .from("career_trusted_sources")
        .update({ is_active: isActive })
        .eq("id", sourceId);
      if (updErr) throw updErr;
      return jsonResponse({ success: true, isActive }, 200, corsHeaders);
    }

    if (action === "admin_delete_trusted_source") {
      const sourceId = typeof body.sourceId === "string" ? body.sourceId.trim() : "";
      if (!UUID_REGEX.test(sourceId)) {
        return jsonResponse({ success: false, error: "Valid sourceId is required." }, 400, corsHeaders);
      }
      const { error: delErr } = await supa
        .from("career_trusted_sources")
        .delete()
        .eq("id", sourceId);
      if (delErr) throw delErr;
      return jsonResponse({ success: true, deletedId: sourceId }, 200, corsHeaders);
    }

    return jsonResponse({ success: false, error: "Unsupported action." }, 400, corsHeaders);
  } catch (err) {
    console.error("[career] Error:", err instanceof Error ? err.message : "Unknown error");
    return jsonResponse(
      {
        success: false,
        error: err instanceof Error ? err.message : "Career request failed.",
      },
      500,
      corsHeaders,
    );
  }
});
