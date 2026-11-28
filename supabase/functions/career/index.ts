import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";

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
      ] = await Promise.all([
        supa.from("career_roadmaps").select("*").order("created_at", { ascending: false }),
        supa.from("career_roadmap_steps").select("*").order("position", { ascending: true }),
        supa
          .from("interview_question_lists")
          .select("*")
          .order("created_at", { ascending: false }),
        supa.from("interview_questions").select("*").order("position", { ascending: true }),
      ]);

      if (rErr) throw rErr;
      if (sErr) throw sErr;
      if (lErr) throw lErr;
      if (qErr) throw qErr;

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
