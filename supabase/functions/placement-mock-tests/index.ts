import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";
import { consumeAiQuota } from "../_shared/aiQuota.ts";
import {
  MOCK_TEST_DURATIONS,
  buildMockTestSectionBlueprint,
  type MockSectionBlueprint,
  type MockTestDuration,
} from "../_shared/mockTestConfig.ts";
import { getAiKey } from "../_shared/aiProvider.ts";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_GENERATION_ATTEMPTS_PER_TEST = 45;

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

const MOCK_BATCH_SCHEMA = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          prompt: { type: "string" },
          options: { type: "array", items: { type: "string" } },
          correct_option_index: { type: "integer" },
          explanation: { type: "string" },
          topic_tag: { type: "string" },
        },
        required: [
          "prompt",
          "options",
          "correct_option_index",
          "explanation",
          "topic_tag",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["questions"],
  additionalProperties: false,
};

interface ValidatedBatchQuestion {
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
  topicTag: string;
}

function getSectionGuidance(
  sectionKey: string,
  company: string,
  role: string,
): string {
  switch (sectionKey) {
    case "aptitude":
      return `Quantitative Aptitude suited for ${company} screening (${role}): percentages, ratios, probability, combinatorics, time/work/speed, number systems, and data interpretation word problems.`;
    case "reasoning":
      return `Logical & Analytical Reasoning suited for ${company} screening (${role}): syllogisms, seating/scheduling constraints, blood relations, number/letter series, statement-assumption, and deductive puzzles.`;
    case "verbal":
      return `Verbal Ability & Technical Comprehension suited for ${company} screening (${role}): short reading passages, inference, sentence correction, precise word usage, and logical paragraph completion.`;
    case "core_subject":
      return `Core Subject Fundamentals specifically for the "${role}" role (such as architecture, hardware/embedded systems, OS, DBMS, networking, signals, circuits, domain math, or system concepts appropriate to "${role}").`;
    case "coding_theory":
      return `Coding Theory & Problem Solving suited for "${role}": data structures, time/space complexity, recursion/DP concepts, bit manipulation, edge-case code tracing, and clean algorithm selection.`;
    default:
      return `Role-specific technical assessment questions for ${role}.`;
  }
}

async function generateBatchFromAi(params: {
  apiKey: string;
  company: string;
  role: string;
  section: MockSectionBlueprint;
  batchSize: number;
  existingPrompts: string[];
}): Promise<unknown[]> {
  const { apiKey, company, role, section, batchSize, existingPrompts } = params;

  const recentPrompts = existingPrompts.slice(-25);
  const avoidNote =
    recentPrompts.length > 0
      ? `\nDo NOT repeat or paraphrase any of these already-created questions:\n${recentPrompts
          .map((p, idx) => `${idx + 1}. ${p}`)
          .join("\n")}`
      : "";

  const systemPrompt = `You are a placement assessment author creating original practice questions for IdeaHub+.
Generate a small batch of ${batchSize} original multiple-choice questions for the "${section.label}" section of a placement mock test targeting the role "${role}" (style benchmark: "${company}").
Strict Rules:
- Create 100% original company-style practice questions. NEVER copy, memorize, or reproduce real published company exam papers.
- Focus on: ${getSectionGuidance(section.key, company, role)}
- Every question MUST have:
  - A clear, self-contained "prompt" (no external images required).
  - Exactly 4 distinct non-empty "options" (no duplicate options).
  - "correct_option_index": integer 0, 1, 2, or 3 pointing to the single unambiguously correct option.
  - "explanation": concise, accurate step-by-step explanation of why that option is correct.
  - "topic_tag": short 2-4 word topic label (e.g. "Conditional Probability", "Interrupt Latency", "Binary Search").
- Return ONLY JSON matching the schema.`;

  const userPrompt = `Target company style: ${company}
Target role: ${role}
Section: ${section.label}
Questions needed in this batch: ${batchSize}${avoidNote}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 45_000);

  try {
    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "Lovable-API-Key": apiKey,
      },
      body: JSON.stringify({
        model: "openai/gpt-5.5",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "mock_test_batch",
            strict: true,
            schema: MOCK_BATCH_SCHEMA,
          },
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      if (res.status === 429) {
        throw new Error("AI service is busy right now. Wait a moment and click Resume.");
      }
      if (res.status === 402) {
        throw new Error("AI credits exhausted. Please try again later.");
      }
      throw new Error(`AI gateway ${res.status}: ${errText.slice(0, 220)}`);
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error("Empty AI response for this batch.");
    }

    const parsed = JSON.parse(content);
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.questions)) {
      throw new Error("AI returned invalid batch JSON structure.");
    }
    return parsed.questions as unknown[];
  } finally {
    clearTimeout(timeoutId);
  }
}

function validateBatchQuestions(
  rawList: unknown[],
  maxNeeded: number,
  seenPrompts: Set<string>,
  fallbackTopic: string,
): ValidatedBatchQuestion[] {
  const valid: ValidatedBatchQuestion[] = [];
  for (const item of rawList) {
    if (valid.length >= maxNeeded) break;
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

    const optKeys = new Set(options.map((o) => normalizeCompare(o)));
    if (optKeys.size !== 4) continue;

    const correctIdx = Number(q.correct_option_index);
    if (!Number.isInteger(correctIdx) || correctIdx < 0 || correctIdx > 3) continue;

    const explanation =
      typeof q.explanation === "string" ? q.explanation.trim().replace(/\s+/g, " ") : "";
    if (explanation.length < 5) continue;

    const rawTopic =
      typeof q.topic_tag === "string" ? q.topic_tag.trim().replace(/\s+/g, " ") : "";
    const topicTag = (rawTopic.length >= 2 ? rawTopic : fallbackTopic).slice(0, 100);

    seenPrompts.add(promptKey);
    valid.push({
      prompt,
      options,
      correctOptionIndex: correctIdx,
      explanation: explanation.slice(0, 1100),
      topicTag,
    });
  }
  return valid;
}

async function formatMockTestsForUser(supa: SupabaseClient, userId: string) {
  const { data: mocks, error: mErr } = await supa
    .from("placement_mock_tests")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(25);

  if (mErr) throw mErr;
  const mockList = mocks ?? [];
  if (mockList.length === 0) return [];

  const quizIds = mockList.map((m) => String(m.quiz_id));

  const [{ data: sessions }, { data: attempts }, { data: results }] = await Promise.all([
    supa
      .from("quiz_sessions")
      .select("id, quiz_id, status, started_at, ends_at, violation_count")
      .eq("user_id", userId)
      .eq("status", "in_progress")
      .in("quiz_id", quizIds),
    supa
      .from("quiz_attempts")
      .select(
        "id, quiz_id, correct_count, total_questions, score_percent, duration_seconds, submission_reason, violation_count, created_at",
      )
      .eq("user_id", userId)
      .in("quiz_id", quizIds)
      .order("created_at", { ascending: false }),
    supa
      .from("placement_mock_results")
      .select("id, mock_test_id, attempt_id, section_scores, weak_topics, study_next, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
  ]);

  const sessionByQuiz = new Map<string, Record<string, unknown>>();
  for (const s of sessions ?? []) {
    sessionByQuiz.set(String(s.quiz_id), s as Record<string, unknown>);
  }

  const attemptsByQuiz = new Map<string, Array<Record<string, unknown>>>();
  for (const a of attempts ?? []) {
    const qid = String(a.quiz_id);
    const list = attemptsByQuiz.get(qid) ?? [];
    list.push(a as Record<string, unknown>);
    attemptsByQuiz.set(qid, list);
  }

  const resultByAttempt = new Map<string, Record<string, unknown>>();
  for (const r of results ?? []) {
    resultByAttempt.set(String(r.attempt_id), r as Record<string, unknown>);
  }

  return mockList.map((m) => {
    const sections = Array.isArray(m.sections) ? (m.sections as MockSectionBlueprint[]) : [];
    const totalTarget = sections.reduce((acc, s) => acc + Number(s.targetCount || 0), 0);
    const totalGenerated = sections.reduce((acc, s) => acc + Number(s.generatedCount || 0), 0);
    const quizAttempts = attemptsByQuiz.get(String(m.quiz_id)) ?? [];
    const latestAttempt = quizAttempts[0] ?? null;
    const latestMockResult = latestAttempt
      ? resultByAttempt.get(String(latestAttempt.id)) ?? null
      : null;

    return {
      id: m.id,
      quizId: m.quiz_id,
      company: m.company,
      role: m.role,
      durationMinutes: m.duration_minutes,
      sections,
      totalTargetQuestions: totalTarget,
      generatedQuestions: totalGenerated,
      generationStatus: m.generation_status,
      generationAttempts: m.generation_attempts,
      lastError: m.last_error,
      createdAt: m.created_at,
      activeSession: sessionByQuiz.get(String(m.quiz_id)) ?? null,
      attemptCount: quizAttempts.length,
      latestAttempt: latestAttempt
        ? {
            ...latestAttempt,
            mockResult: latestMockResult,
          }
        : null,
    };
  });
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

  let body: Record<string, unknown> = {};
  try {
    const raw = await req.text();
    if (raw.length > 131_072) {
      return jsonResponse({ success: false, error: "Request body too large." }, 413, corsHeaders);
    }
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonResponse({ success: false, error: "Invalid JSON body." }, 400, corsHeaders);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ success: false, error: "Invalid JSON body." }, 400, corsHeaders);
  }

  const action = typeof body.action === "string" ? body.action : "";

  try {
    // 1. List caller's mock tests
    if (action === "list_my_mock_tests") {
      const mockTests = await formatMockTestsForUser(supa, callerUserId);
      return jsonResponse({ success: true, mockTests }, 200, corsHeaders);
    }

    // 2. Create a new mock test blueprint (consumes strict daily limit: 1 per day)
    if (action === "create_mock_test") {
      const LOVABLE_API_KEY = getAiKey();
      if (!LOVABLE_API_KEY) {
        return jsonResponse(
          { success: false, error: "AI service is not configured on the server." },
          500,
          corsHeaders,
        );
      }

      const { data: suspended } = await supa.rpc("is_user_suspended", { p_user_id: callerUserId });
      if (suspended) {
        return jsonResponse(
          { success: false, error: "Suspended accounts cannot generate placement mock tests." },
          403,
          corsHeaders,
        );
      }

      const company = typeof body.company === "string" ? body.company.trim().replace(/\s+/g, " ") : "";
      const role = typeof body.role === "string" ? body.role.trim().replace(/\s+/g, " ") : "";
      const durationRaw = Number(body.durationMinutes);

      if (company.length < 2 || company.length > 100) {
        return jsonResponse(
          { success: false, error: "Company name must be between 2 and 100 characters." },
          400,
          corsHeaders,
        );
      }
      if (role.length < 2 || role.length > 120) {
        return jsonResponse(
          { success: false, error: "Target role must be between 2 and 120 characters." },
          400,
          corsHeaders,
        );
      }
      if (!MOCK_TEST_DURATIONS.includes(durationRaw as MockTestDuration)) {
        return jsonResponse(
          { success: false, error: "Duration must be 60, 120, or 180 minutes." },
          400,
          corsHeaders,
        );
      }
      const durationMinutes = durationRaw as MockTestDuration;

      // Enforce strict daily limit: 1 mock test per user per day
      const quotaCheck = await consumeAiQuota(supa, callerUserId, "placement_mock");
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

      const sections = buildMockTestSectionBlueprint(durationMinutes);
      const quizTitle = `${company} · ${role} (${durationMinutes}m Mock)`.slice(0, 160);
      const quizDesc =
        `Company-style placement practice for ${role} (${durationMinutes} minutes, 5 sections).`.slice(
          0,
          600,
        );
      const sourceLabel = `${company} · ${role}`.slice(0, 200);

      const { data: createdQuiz, error: qzErr } = await supa
        .from("quizzes")
        .insert({
          title: quizTitle,
          description: quizDesc,
          category: "Career & Interviews",
          difficulty: "Intermediate",
          domain_tags: ["Placement Mock", company.slice(0, 48), role.slice(0, 48)],
          reward_coins: 0,
          time_limit_seconds: durationMinutes * 60,
          is_published: false,
          is_ai_generated: true,
          quiz_kind: "placement_mock",
          source_type: "topic",
          source_label: sourceLabel,
          created_by: callerUserId,
        })
        .select("id")
        .single();

      if (qzErr || !createdQuiz) {
        throw new Error(qzErr?.message || "Could not create placement mock test record.");
      }

      const { data: mockRow, error: mockErr } = await supa
        .from("placement_mock_tests")
        .insert({
          quiz_id: createdQuiz.id as string,
          user_id: callerUserId,
          company,
          role,
          duration_minutes: durationMinutes,
          sections,
          generation_status: "generating",
          generation_attempts: 0,
        })
        .select("*")
        .single();

      if (mockErr || !mockRow) {
        await supa.from("quizzes").delete().eq("id", createdQuiz.id as string);
        throw new Error(mockErr?.message || "Could not initialize placement mock test.");
      }

      const totalTarget = sections.reduce((sum, s) => sum + s.targetCount, 0);

      return jsonResponse(
        {
          success: true,
          mockTest: {
            id: mockRow.id,
            quizId: mockRow.quiz_id,
            company: mockRow.company,
            role: mockRow.role,
            durationMinutes: mockRow.duration_minutes,
            sections,
            totalTargetQuestions: totalTarget,
            generatedQuestions: 0,
            generationStatus: mockRow.generation_status,
            generationAttempts: 0,
            lastError: null,
            createdAt: mockRow.created_at,
          },
          quota: quotaCheck.quota,
        },
        201,
        corsHeaders,
      );
    }

    // 3. Generate Next Small Batch (resumable if generation paused or interrupted)
    if (action === "generate_next_batch") {
      const LOVABLE_API_KEY = getAiKey();
      if (!LOVABLE_API_KEY) {
        return jsonResponse(
          { success: false, error: "AI service is not configured on the server." },
          500,
          corsHeaders,
        );
      }

      const mockTestId = typeof body.mockTestId === "string" ? body.mockTestId.trim() : "";
      if (!UUID_REGEX.test(mockTestId)) {
        return jsonResponse(
          { success: false, error: "Valid mockTestId is required." },
          400,
          corsHeaders,
        );
      }

      const { data: mockRow, error: mErr } = await supa
        .from("placement_mock_tests")
        .select("*")
        .eq("id", mockTestId)
        .eq("user_id", callerUserId)
        .maybeSingle();

      if (mErr) throw mErr;
      if (!mockRow) {
        return jsonResponse(
          { success: false, error: "Placement mock test not found." },
          404,
          corsHeaders,
        );
      }

      const sections = (
        Array.isArray(mockRow.sections) ? mockRow.sections : []
      ) as MockSectionBlueprint[];

      if (mockRow.generation_status === "ready") {
        const totalTarget = sections.reduce((sum, s) => sum + Number(s.targetCount || 0), 0);
        const totalGenerated = sections.reduce((sum, s) => sum + Number(s.generatedCount || 0), 0);
        return jsonResponse(
          {
            success: true,
            done: true,
            mockTest: {
              id: mockRow.id,
              quizId: mockRow.quiz_id,
              company: mockRow.company,
              role: mockRow.role,
              durationMinutes: mockRow.duration_minutes,
              sections,
              totalTargetQuestions: totalTarget,
              generatedQuestions: totalGenerated,
              generationStatus: "ready",
              lastError: null,
            },
          },
          200,
          corsHeaders,
        );
      }

      const currentAttempts = Number(mockRow.generation_attempts ?? 0);
      if (currentAttempts >= MAX_GENERATION_ATTEMPTS_PER_TEST) {
        await supa
          .from("placement_mock_tests")
          .update({
            generation_status: "failed",
            last_error: "Maximum generation retry attempts reached for this mock test.",
          })
          .eq("id", mockTestId);

        return jsonResponse(
          {
            success: false,
            error: "Maximum generation retry attempts reached for this mock test.",
          },
          422,
          corsHeaders,
        );
      }

      const nextSectionIdx = sections.findIndex(
        (s) => Number(s.generatedCount || 0) < Number(s.targetCount || 0),
      );

      if (nextSectionIdx === -1) {
        await supa
          .from("placement_mock_tests")
          .update({ generation_status: "ready", last_error: null })
          .eq("id", mockTestId);

        const totalTarget = sections.reduce((sum, s) => sum + Number(s.targetCount || 0), 0);
        return jsonResponse(
          {
            success: true,
            done: true,
            mockTest: {
              id: mockRow.id,
              quizId: mockRow.quiz_id,
              company: mockRow.company,
              role: mockRow.role,
              durationMinutes: mockRow.duration_minutes,
              sections,
              totalTargetQuestions: totalTarget,
              generatedQuestions: totalTarget,
              generationStatus: "ready",
              lastError: null,
            },
          },
          200,
          corsHeaders,
        );
      }

      const targetSection = sections[nextSectionIdx];
      const remainingInSection =
        Number(targetSection.targetCount || 0) - Number(targetSection.generatedCount || 0);
      const batchSize = remainingInSection > 6 ? 5 : remainingInSection;

      // Increment attempt counter before calling AI
      await supa
        .from("placement_mock_tests")
        .update({
          generation_attempts: currentAttempts + 1,
          last_error: null,
        })
        .eq("id", mockTestId);

      // Load all existing questions for deduplication and safe sequential position
      const { data: existingQuestions, error: eqErr } = await supa
        .from("quiz_questions")
        .select("position, prompt")
        .eq("quiz_id", mockRow.quiz_id as string)
        .order("position", { ascending: true });

      if (eqErr) throw eqErr;

      const existingPromptsList = (existingQuestions ?? []).map((q) => String(q.prompt ?? ""));
      const seenPrompts = new Set<string>(existingPromptsList.map((p) => normalizeCompare(p)));
      let nextPosition =
        existingQuestions && existingQuestions.length > 0
          ? Number(existingQuestions[existingQuestions.length - 1].position) + 1
          : 0;

      let rawBatch: unknown[] = [];
      try {
        rawBatch = await generateBatchFromAi({
          apiKey: LOVABLE_API_KEY,
          company: String(mockRow.company),
          role: String(mockRow.role),
          section: targetSection,
          batchSize,
          existingPrompts: existingPromptsList,
        });
      } catch (aiErr) {
        const msg = (aiErr instanceof Error ? aiErr.message : "Batch generation failed.").slice(
          0,
          380,
        );
        await supa
          .from("placement_mock_tests")
          .update({ last_error: msg })
          .eq("id", mockTestId);
        return jsonResponse(
          { success: false, resumable: true, error: msg },
          502,
          corsHeaders,
        );
      }

      const validated = validateBatchQuestions(
        rawBatch,
        remainingInSection,
        seenPrompts,
        targetSection.label,
      );

      if (validated.length === 0) {
        const msg =
          "No valid unique questions returned for this batch. Click Resume to retry this batch.";
        await supa
          .from("placement_mock_tests")
          .update({ last_error: msg })
          .eq("id", mockTestId);
        return jsonResponse(
          { success: false, resumable: true, error: msg },
          422,
          corsHeaders,
        );
      }

      const questionRows = validated.map((v) => ({
        quiz_id: mockRow.quiz_id as string,
        position: nextPosition++,
        section_key: targetSection.key,
        topic_tag: v.topicTag,
        prompt: v.prompt,
        options: v.options,
      }));

      const { data: insertedQuestions, error: insQErr } = await supa
        .from("quiz_questions")
        .insert(questionRows)
        .select("id, position")
        .order("position", { ascending: true });

      if (insQErr || !insertedQuestions) {
        throw new Error(insQErr?.message || "Could not store generated mock questions.");
      }

      const keyRows = insertedQuestions.map((row, idx) => ({
        question_id: row.id as string,
        quiz_id: mockRow.quiz_id as string,
        correct_option_index: validated[idx].correctOptionIndex,
        explanation: validated[idx].explanation,
      }));

      const { error: insKeyErr } = await supa.from("quiz_question_keys").insert(keyRows);
      if (insKeyErr) {
        // Clean up orphan questions if key write failed
        await supa
          .from("quiz_questions")
          .delete()
          .in(
            "id",
            insertedQuestions.map((r) => String(r.id)),
          );
        throw new Error(insKeyErr.message);
      }

      const updatedSections = sections.map((sec, idx) =>
        idx === nextSectionIdx
          ? { ...sec, generatedCount: Number(sec.generatedCount || 0) + validated.length }
          : sec,
      );

      const allComplete = updatedSections.every(
        (sec) => Number(sec.generatedCount || 0) >= Number(sec.targetCount || 0),
      );
      const nextStatus = allComplete ? "ready" : "generating";

      const { error: updErr } = await supa
        .from("placement_mock_tests")
        .update({
          sections: updatedSections,
          generation_status: nextStatus,
          last_error: null,
        })
        .eq("id", mockTestId);

      if (updErr) throw updErr;

      const totalTarget = updatedSections.reduce((sum, s) => sum + Number(s.targetCount || 0), 0);
      const totalGenerated = updatedSections.reduce(
        (sum, s) => sum + Number(s.generatedCount || 0),
        0,
      );

      return jsonResponse(
        {
          success: true,
          done: allComplete,
          addedCount: validated.length,
          sectionKey: targetSection.key,
          mockTest: {
            id: mockRow.id,
            quizId: mockRow.quiz_id,
            company: mockRow.company,
            role: mockRow.role,
            durationMinutes: mockRow.duration_minutes,
            sections: updatedSections,
            totalTargetQuestions: totalTarget,
            generatedQuestions: totalGenerated,
            generationStatus: nextStatus,
            lastError: null,
          },
        },
        200,
        corsHeaders,
      );
    }

    // 4. Get Detailed Result for a Completed Mock Attempt
    if (action === "get_mock_test_result") {
      const attemptId = typeof body.attemptId === "string" ? body.attemptId.trim() : "";
      if (!UUID_REGEX.test(attemptId)) {
        return jsonResponse(
          { success: false, error: "Valid attemptId is required." },
          400,
          corsHeaders,
        );
      }

      const { data: attempt, error: aErr } = await supa
        .from("quiz_attempts")
        .select("*")
        .eq("id", attemptId)
        .eq("user_id", callerUserId)
        .maybeSingle();

      if (aErr) throw aErr;
      if (!attempt) {
        return jsonResponse({ success: false, error: "Attempt not found." }, 404, corsHeaders);
      }

      const [{ data: mockRow }, { data: mockResult }] = await Promise.all([
        supa
          .from("placement_mock_tests")
          .select("*")
          .eq("quiz_id", attempt.quiz_id as string)
          .eq("user_id", callerUserId)
          .maybeSingle(),
        supa
          .from("placement_mock_results")
          .select("*")
          .eq("attempt_id", attemptId)
          .eq("user_id", callerUserId)
          .maybeSingle(),
      ]);

      return jsonResponse(
        {
          success: true,
          attempt: {
            attemptId: attempt.id,
            quizId: attempt.quiz_id,
            sessionId: attempt.session_id,
            createdAt: attempt.created_at,
            correctCount: attempt.correct_count,
            totalQuestions: attempt.total_questions,
            scorePercent: attempt.score_percent,
            durationSeconds: attempt.duration_seconds,
            submissionReason: attempt.submission_reason,
            violationCount: attempt.violation_count,
            proctorEvents: attempt.proctor_events ?? [],
            results: attempt.answers ?? [],
            mockTest: mockRow,
            mockResult: mockResult
              ? {
                  sectionScores: mockResult.section_scores ?? [],
                  weakTopics: mockResult.weak_topics ?? [],
                  studyNext: mockResult.study_next ?? [],
                }
              : null,
          },
        },
        200,
        corsHeaders,
      );
    }

    // 5. Delete own mock test (never refunds daily limit)
    if (action === "delete_mock_test") {
      const mockTestId = typeof body.mockTestId === "string" ? body.mockTestId.trim() : "";
      if (!UUID_REGEX.test(mockTestId)) {
        return jsonResponse(
          { success: false, error: "Valid mockTestId is required." },
          400,
          corsHeaders,
        );
      }

      const { data: mockRow, error: mErr } = await supa
        .from("placement_mock_tests")
        .select("id, quiz_id, user_id")
        .eq("id", mockTestId)
        .eq("user_id", callerUserId)
        .maybeSingle();

      if (mErr) throw mErr;
      if (!mockRow) {
        return jsonResponse(
          { success: false, error: "Placement mock test not found." },
          404,
          corsHeaders,
        );
      }

      // Deleting the parent quiz cascades to placement_mock_tests, questions, keys, sessions, attempts
      const { error: delErr } = await supa
        .from("quizzes")
        .delete()
        .eq("id", mockRow.quiz_id as string)
        .eq("created_by", callerUserId);

      if (delErr) throw delErr;
      return jsonResponse({ success: true, deletedId: mockTestId }, 200, corsHeaders);
    }

    return jsonResponse({ success: false, error: "Unsupported action." }, 400, corsHeaders);
  } catch (err) {
    console.error(
      "[placement-mock-tests] Error:",
      err instanceof Error ? err.message : "Unknown error",
    );
    return jsonResponse(
      {
        success: false,
        error: err instanceof Error ? err.message : "Placement mock test request failed.",
      },
      500,
      corsHeaders,
    );
  }
});
