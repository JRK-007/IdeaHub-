import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";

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

function validateQuizPayload(body: Record<string, unknown>): {
  error?: string;
  quiz?: {
    title: string;
    description: string | null;
    category: string;
    difficulty: string;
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
    return { error: "Please choose a valid quiz category." };
  }

  const difficulty = typeof body.difficulty === "string" ? body.difficulty.trim() : "";
  if (!ALLOWED_DIFFICULTIES.has(difficulty)) {
    return { error: "Please choose a valid difficulty level." };
  }

  const rewardRaw = Number(body.rewardCoins ?? 25);
  if (!Number.isInteger(rewardRaw) || rewardRaw < 0 || rewardRaw > 500) {
    return { error: "Reward coins must be an integer between 0 and 500." };
  }

  let timeLimitSeconds: number | null = null;
  if (body.timeLimitSeconds !== null && body.timeLimitSeconds !== undefined && body.timeLimitSeconds !== "") {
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
    if (explanation.length > 1000) {
      return { error: `Explanation in Question ${i + 1} must be 1000 characters or fewer.` };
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
      rewardCoins: rewardRaw,
      timeLimitSeconds,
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
    if (raw.length > 262_144) {
      return jsonResponse({ success: false, error: "Request body too large." }, 413, corsHeaders);
    }
    body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return jsonResponse({ success: false, error: "Invalid JSON body." }, 400, corsHeaders);
  }

  const action = typeof body.action === "string" ? body.action : "";

  try {
    // 1. User Submission — scored exclusively on the server, awards coins strictly once per quiz per user
    if (action === "submit") {
      const quizId = typeof body.quizId === "string" ? body.quizId.trim() : "";
      if (!UUID_REGEX.test(quizId)) {
        return jsonResponse({ success: false, error: "Valid quizId is required." }, 400, corsHeaders);
      }

      const { data: suspended } = await supa.rpc("is_user_suspended", { p_user_id: callerUserId });
      if (suspended) {
        return jsonResponse(
          { success: false, error: "Suspended accounts cannot submit quizzes." },
          403,
          corsHeaders,
        );
      }

      const { data: quiz, error: quizErr } = await supa
        .from("quizzes")
        .select("id, title, category, difficulty, reward_coins, is_published")
        .eq("id", quizId)
        .maybeSingle();

      if (quizErr) throw quizErr;
      if (!quiz) {
        return jsonResponse({ success: false, error: "Quiz not found." }, 404, corsHeaders);
      }

      if (!quiz.is_published) {
        const isAdmin = await requireAdmin(supa, callerUserId);
        if (!isAdmin) {
          return jsonResponse({ success: false, error: "This quiz is not published." }, 403, corsHeaders);
        }
      }

      const [{ data: questions, error: qErr }, { data: keys, error: kErr }] = await Promise.all([
        supa
          .from("quiz_questions")
          .select("id, position, prompt, options")
          .eq("quiz_id", quizId)
          .order("position", { ascending: true }),
        supa
          .from("quiz_question_keys")
          .select("question_id, correct_option_index, explanation")
          .eq("quiz_id", quizId),
      ]);

      if (qErr) throw qErr;
      if (kErr) throw kErr;

      if (!questions || questions.length === 0) {
        return jsonResponse({ success: false, error: "Quiz has no questions." }, 400, corsHeaders);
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

      const rawAnswers =
        body.answers && typeof body.answers === "object" && !Array.isArray(body.answers)
          ? (body.answers as Record<string, unknown>)
          : {};

      const results: GradedQuestionResult[] = [];
      let correctCount = 0;

      for (const q of questions) {
        const qId = q.id as string;
        const options = Array.isArray(q.options) ? (q.options as string[]) : [];
        const keyInfo = keyMap.get(qId);
        if (!keyInfo) {
          throw new Error("Quiz answer key is incomplete.");
        }

        const rawSelection = rawAnswers[qId];
        const selectedIndex =
          typeof rawSelection === "number" &&
          Number.isInteger(rawSelection) &&
          rawSelection >= 0 &&
          rawSelection < options.length
            ? rawSelection
            : -1;

        if (selectedIndex === -1) {
          return jsonResponse(
            {
              success: false,
              error: `Please select an answer for question ${(q.position as number) + 1}.`,
            },
            400,
            corsHeaders,
          );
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
        });
      }

      const totalQuestions = questions.length;
      const scorePercent = Math.round((correctCount / totalQuestions) * 100);

      let durationSeconds: number | null = null;
      if (body.durationSeconds !== null && body.durationSeconds !== undefined) {
        const parsed = Math.round(Number(body.durationSeconds));
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 86400) {
          durationSeconds = parsed;
        }
      }

      // 1a. Insert scored attempt first
      const { data: attemptRow, error: attemptErr } = await supa
        .from("quiz_attempts")
        .insert({
          quiz_id: quizId,
          user_id: callerUserId,
          answers: results,
          correct_count: correctCount,
          total_questions: totalQuestions,
          score_percent: scorePercent,
          coins_awarded: 0,
          duration_seconds: durationSeconds,
        })
        .select("id, created_at")
        .single();

      if (attemptErr || !attemptRow) {
        throw new Error(attemptErr?.message || "Failed to record quiz attempt.");
      }

      // 1b. Atomically claim one-time coin award per quiz per user
      let coinsAwarded = 0;
      let alreadyAwarded = false;
      let totalCoinsBalance: number | null = null;

      const rewardCoins = Number(quiz.reward_coins ?? 0);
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
            // Roll back claim marker if coin credit failed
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

      return jsonResponse(
        {
          success: true,
          attemptId: attemptRow.id,
          createdAt: attemptRow.created_at,
          quizId,
          correctCount,
          totalQuestions,
          scorePercent,
          durationSeconds,
          coinsAwarded,
          alreadyAwarded,
          totalCoins: totalCoinsBalance,
          results,
        },
        200,
        corsHeaders,
      );
    }

    // 2. Admin Actions — require admin role on the server via has_role()
    const isAdmin = await requireAdmin(supa, callerUserId);
    if (!isAdmin) {
      return jsonResponse(
        { success: false, error: "Forbidden: administrator access required." },
        403,
        corsHeaders,
      );
    }

    if (action === "admin_list") {
      const [{ data: quizzes, error: qzErr }, { data: questions, error: qqErr }, { data: keys, error: qkErr }] =
        await Promise.all([
          supa.from("quizzes").select("*").order("created_at", { ascending: false }),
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
          reward_coins: qz.rewardCoins,
          time_limit_seconds: qz.timeLimitSeconds,
          is_published: qz.isPublished,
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
          reward_coins: qz.rewardCoins,
          time_limit_seconds: qz.timeLimitSeconds,
          is_published: qz.isPublished,
        })
        .eq("id", quizId)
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
        .eq("id", quizId);
      if (updErr) throw updErr;
      return jsonResponse({ success: true, isPublished }, 200, corsHeaders);
    }

    if (action === "admin_delete") {
      const quizId = typeof body.quizId === "string" ? body.quizId.trim() : "";
      if (!UUID_REGEX.test(quizId)) {
        return jsonResponse({ success: false, error: "Valid quizId is required." }, 400, corsHeaders);
      }
      const { error: delErr } = await supa.from("quizzes").delete().eq("id", quizId);
      if (delErr) throw delErr;
      return jsonResponse({ success: true, deletedId: quizId }, 200, corsHeaders);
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
