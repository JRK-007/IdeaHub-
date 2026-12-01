import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";
import {
  buildEqualStudyBlocks,
  extractYouTubeVideoId,
  groupChaptersIntoFocusBlocks,
  parseChaptersFromText,
  parseIso8601DurationSeconds,
  type StudyChapter,
  type StudyInterruptionEvent,
} from "../_shared/videoStudy.ts";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_INTERRUPTION_TYPES = new Set([
  "fullscreen_exit",
  "tab_switch",
  "window_blur",
]);

const jsonResponse = (
  body: Record<string, unknown>,
  status: number,
  headers: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });

function formatSessionRow(row: Record<string, unknown>) {
  return {
    id: row.id,
    goalId: row.goal_id ?? null,
    topic: row.topic,
    youtubeUrl: row.youtube_url,
    youtubeVideoId: row.youtube_video_id,
    videoTitle: row.video_title,
    channelTitle: row.channel_title ?? null,
    videoDurationSeconds: Number(row.video_duration_seconds ?? 0),
    chapters: Array.isArray(row.chapters) ? row.chapters : [],
    chapterSource: row.chapter_source ?? "none",
    completedChapterIds: Array.isArray(row.completed_chapter_ids)
      ? row.completed_chapter_ids
      : [],
    focusBlocks: Array.isArray(row.focus_blocks) ? row.focus_blocks : [],
    currentBlockIndex: Number(row.current_block_index ?? 0),
    timerMode: row.timer_mode === "break" ? "break" : "focus",
    timerRemainingSeconds: Number(row.timer_remaining_seconds ?? 1500),
    sessionsCompleted: Number(row.sessions_completed ?? 0),
    videoPositionSeconds: Number(row.video_position_seconds ?? 0),
    notesText: typeof row.notes_text === "string" ? row.notes_text : "",
    doubtsText: typeof row.doubts_text === "string" ? row.doubts_text : "",
    interruptionEvents: Array.isArray(row.interruption_events)
      ? row.interruption_events
      : [],
    interruptionCount: Number(row.interruption_count ?? 0),
    status: row.status === "completed" ? "completed" : "active",
    lastStudiedAt: row.last_studied_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function fetchYouTubeVideoMetadata(videoId: string, apiKey: string) {
  const apiUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
  apiUrl.searchParams.set("part", "snippet,contentDetails");
  apiUrl.searchParams.set("id", videoId);
  apiUrl.searchParams.set("key", apiKey);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(apiUrl.toString(), {
      method: "GET",
      signal: controller.signal,
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      const apiMessage =
        typeof errBody?.error?.message === "string"
          ? errBody.error.message
          : `YouTube API returned status ${res.status}.`;
      if (res.status === 403 || res.status === 400) {
        throw new Error(`YouTube Data API rejected the request: ${apiMessage}`);
      }
      throw new Error("Could not fetch video metadata from YouTube Data API.");
    }

    const payload = await res.json();
    const item = Array.isArray(payload?.items) ? payload.items[0] : null;
    if (!item) {
      return { found: false as const };
    }

    const snippet = (item.snippet ?? {}) as Record<string, unknown>;
    const contentDetails = (item.contentDetails ?? {}) as Record<string, unknown>;

    const title =
      typeof snippet.title === "string" ? snippet.title.trim().slice(0, 300) : "YouTube Video";
    const channelTitle =
      typeof snippet.channelTitle === "string" ? snippet.channelTitle.trim().slice(0, 160) : null;
    const description =
      typeof snippet.description === "string" ? snippet.description : "";
    const durationIso =
      typeof contentDetails.duration === "string" ? contentDetails.duration : "";
    const durationSeconds = parseIso8601DurationSeconds(durationIso);

    return {
      found: true as const,
      title,
      channelTitle,
      description,
      durationSeconds,
    };
  } finally {
    clearTimeout(timer);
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
    // 1. List user's saved Study from Video sessions
    if (action === "list_sessions") {
      const { data, error } = await supa
        .from("video_study_sessions")
        .select("*")
        .eq("user_id", callerUserId)
        .order("last_studied_at", { ascending: false })
        .limit(20);

      if (error) throw error;
      return jsonResponse(
        {
          success: true,
          sessions: (data ?? []).map((row) =>
            formatSessionRow(row as Record<string, unknown>),
          ),
        },
        200,
        corsHeaders,
      );
    }

    // 2. Fetch YouTube Data API metadata & chapters, create or resume session
    if (action === "fetch_and_create") {
      const YOUTUBE_API_KEY = Deno.env.get("YOUTUBE_API_KEY");
      if (!YOUTUBE_API_KEY) {
        return jsonResponse(
          {
            success: false,
            error:
              "YOUTUBE_API_KEY is not configured on the server. Add the secret to fetch YouTube video details.",
          },
          503,
          corsHeaders,
        );
      }

      const topic =
        typeof body.topic === "string" ? body.topic.trim().replace(/\s+/g, " ") : "";
      if (topic.length < 2 || topic.length > 160) {
        return jsonResponse(
          { success: false, error: "Study topic must be between 2 and 160 characters." },
          400,
          corsHeaders,
        );
      }

      const rawUrl = typeof body.youtubeUrl === "string" ? body.youtubeUrl : "";
      const parsedUrl = extractYouTubeVideoId(rawUrl);
      if (!parsedUrl.ok) {
        return jsonResponse({ success: false, error: parsedUrl.error }, 400, corsHeaders);
      }

      let validGoalId: string | null = null;
      if (typeof body.goalId === "string" && UUID_REGEX.test(body.goalId.trim())) {
        const candidateGoalId = body.goalId.trim();
        const { data: ownGoal } = await supa
          .from("goals")
          .select("id")
          .eq("id", candidateGoalId)
          .eq("user_id", callerUserId)
          .maybeSingle();
        if (ownGoal?.id) {
          validGoalId = String(ownGoal.id);
        }
      }

      const meta = await fetchYouTubeVideoMetadata(parsedUrl.videoId, YOUTUBE_API_KEY);
      if (!meta.found) {
        return jsonResponse(
          {
            success: false,
            error: "Video not found or unavailable on YouTube. Check the link and try again.",
          },
          404,
          corsHeaders,
        );
      }

      if (meta.durationSeconds <= 0) {
        return jsonResponse(
          {
            success: false,
            error:
              "This video does not have a finite duration (for example, an active livestream). Please use a recorded video.",
          },
          400,
          corsHeaders,
        );
      }

      const descriptionChapters = parseChaptersFromText(
        meta.description,
        meta.durationSeconds,
      );
      const hasDescriptionChapters = descriptionChapters.length >= 2;
      const focusBlocks = hasDescriptionChapters
        ? groupChaptersIntoFocusBlocks(descriptionChapters)
        : [];

      // Check if user already has saved study progress for this exact YouTube video
      const { data: existing, error: exErr } = await supa
        .from("video_study_sessions")
        .select("*")
        .eq("user_id", callerUserId)
        .eq("youtube_video_id", parsedUrl.videoId)
        .maybeSingle();

      if (exErr) throw exErr;

      if (existing) {
        const existingChapters = Array.isArray(existing.chapters)
          ? (existing.chapters as StudyChapter[])
          : [];
        const shouldAdoptDescriptionChapters =
          existingChapters.length === 0 && hasDescriptionChapters;

        const nextChapters = shouldAdoptDescriptionChapters
          ? descriptionChapters
          : existingChapters;
        const nextFocusBlocks = shouldAdoptDescriptionChapters
          ? focusBlocks
          : Array.isArray(existing.focus_blocks)
            ? existing.focus_blocks
            : [];
        const nextChapterSource = shouldAdoptDescriptionChapters
          ? "youtube_description"
          : existing.chapter_source;

        const nextTimerRemaining =
          shouldAdoptDescriptionChapters && focusBlocks[0]
            ? focusBlocks[0].focusSeconds
            : Number(existing.timer_remaining_seconds ?? 1500);

        const { data: updatedRow, error: updErr } = await supa
          .from("video_study_sessions")
          .update({
            topic,
            goal_id: validGoalId ?? existing.goal_id,
            youtube_url: parsedUrl.canonicalUrl,
            video_title: meta.title,
            channel_title: meta.channelTitle,
            video_duration_seconds: meta.durationSeconds,
            chapters: nextChapters,
            focus_blocks: nextFocusBlocks,
            chapter_source: nextChapterSource,
            timer_remaining_seconds: nextTimerRemaining,
            last_studied_at: new Date().toISOString(),
          })
          .eq("id", existing.id as string)
          .eq("user_id", callerUserId)
          .select("*")
          .single();

        if (updErr || !updatedRow) {
          throw new Error(updErr?.message || "Failed to resume saved video session.");
        }

        return jsonResponse(
          {
            success: true,
            resumedExisting: true,
            hasChapters: nextChapters.length > 0,
            session: formatSessionRow(updatedRow as Record<string, unknown>),
          },
          200,
          corsHeaders,
        );
      }

      const initialTimerRemaining = focusBlocks[0]?.focusSeconds ?? 1500;
      const { data: insertedRow, error: insErr } = await supa
        .from("video_study_sessions")
        .insert({
          user_id: callerUserId,
          goal_id: validGoalId,
          topic,
          youtube_url: parsedUrl.canonicalUrl,
          youtube_video_id: parsedUrl.videoId,
          video_title: meta.title,
          channel_title: meta.channelTitle,
          video_duration_seconds: meta.durationSeconds,
          chapters: descriptionChapters,
          chapter_source: hasDescriptionChapters ? "youtube_description" : "none",
          completed_chapter_ids: [],
          focus_blocks: focusBlocks,
          current_block_index: 0,
          timer_mode: "focus",
          timer_remaining_seconds: initialTimerRemaining,
          sessions_completed: 0,
          video_position_seconds: 0,
          notes_text: "",
          doubts_text: "",
          interruption_events: [],
          interruption_count: 0,
          status: "active",
          last_studied_at: new Date().toISOString(),
        })
        .select("*")
        .single();

      if (insErr || !insertedRow) {
        throw new Error(insErr?.message || "Failed to create study session.");
      }

      return jsonResponse(
        {
          success: true,
          resumedExisting: false,
          hasChapters: hasDescriptionChapters,
          session: formatSessionRow(insertedRow as Record<string, unknown>),
        },
        201,
        corsHeaders,
      );
    }

    // 3. Apply student-pasted headings+timestamps OR equal blocks when video has no chapters
    if (action === "apply_chapters") {
      const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      const mode =
        body.mode === "manual_pasted" || body.mode === "equal_blocks" ? body.mode : "";

      if (!UUID_REGEX.test(sessionId) || !mode) {
        return jsonResponse(
          { success: false, error: "Valid sessionId and chapter mode are required." },
          400,
          corsHeaders,
        );
      }

      const { data: sessionRow, error: sErr } = await supa
        .from("video_study_sessions")
        .select("*")
        .eq("id", sessionId)
        .eq("user_id", callerUserId)
        .maybeSingle();

      if (sErr) throw sErr;
      if (!sessionRow) {
        return jsonResponse({ success: false, error: "Study session not found." }, 404, corsHeaders);
      }

      const durationSeconds = Number(sessionRow.video_duration_seconds ?? 0);
      let nextChapters: StudyChapter[] = [];

      if (mode === "manual_pasted") {
        const pastedText =
          typeof body.pastedText === "string" ? body.pastedText.slice(0, 20_000) : "";
        nextChapters = parseChaptersFromText(pastedText, durationSeconds);
        if (nextChapters.length < 2) {
          return jsonResponse(
            {
              success: false,
              error:
                "Could not find at least 2 valid timestamps within the video duration. Example: 0:00 Intro",
            },
            400,
            corsHeaders,
          );
        }
      } else {
        nextChapters = buildEqualStudyBlocks(durationSeconds);
      }

      const focusBlocks = groupChaptersIntoFocusBlocks(nextChapters);
      const firstBlockFocusSeconds = focusBlocks[0]?.focusSeconds ?? 1500;

      const { data: updated, error: updErr } = await supa
        .from("video_study_sessions")
        .update({
          chapters: nextChapters,
          chapter_source: mode,
          completed_chapter_ids: [],
          focus_blocks: focusBlocks,
          current_block_index: 0,
          timer_mode: "focus",
          timer_remaining_seconds: firstBlockFocusSeconds,
          last_studied_at: new Date().toISOString(),
        })
        .eq("id", sessionId)
        .eq("user_id", callerUserId)
        .select("*")
        .single();

      if (updErr || !updated) {
        throw new Error(updErr?.message || "Could not update chapters.");
      }

      return jsonResponse(
        {
          success: true,
          session: formatSessionRow(updated as Record<string, unknown>),
        },
        200,
        corsHeaders,
      );
    }

    // 4. Autosave notes, doubts, checklist, timer state, video position & interruptions
    if (action === "save_progress") {
      const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      if (!UUID_REGEX.test(sessionId)) {
        return jsonResponse(
          { success: false, error: "Valid sessionId is required." },
          400,
          corsHeaders,
        );
      }

      const { data: existing, error: sErr } = await supa
        .from("video_study_sessions")
        .select("*")
        .eq("id", sessionId)
        .eq("user_id", callerUserId)
        .maybeSingle();

      if (sErr) throw sErr;
      if (!existing) {
        return jsonResponse({ success: false, error: "Study session not found." }, 404, corsHeaders);
      }

      const validChapterIds = new Set(
        (Array.isArray(existing.chapters) ? existing.chapters : []).map((c) =>
          String((c as Record<string, unknown>).id ?? ""),
        ),
      );
      const maxBlocks = Math.max(
        0,
        (Array.isArray(existing.focus_blocks) ? existing.focus_blocks.length : 1) - 1,
      );
      const videoDuration = Number(existing.video_duration_seconds ?? 86400);

      const patch: Record<string, unknown> = {
        last_studied_at: new Date().toISOString(),
      };

      if (Array.isArray(body.completedChapterIds)) {
        const cleanedIds = Array.from(
          new Set(
            body.completedChapterIds.filter(
              (id): id is string => typeof id === "string" && validChapterIds.has(id),
            ),
          ),
        );
        patch.completed_chapter_ids = cleanedIds;
      }

      if (typeof body.currentBlockIndex === "number" && Number.isInteger(body.currentBlockIndex)) {
        patch.current_block_index = Math.max(0, Math.min(maxBlocks, body.currentBlockIndex));
      }

      if (body.timerMode === "focus" || body.timerMode === "break") {
        patch.timer_mode = body.timerMode;
      }

      if (
        typeof body.timerRemainingSeconds === "number" &&
        Number.isFinite(body.timerRemainingSeconds)
      ) {
        patch.timer_remaining_seconds = Math.max(
          0,
          Math.min(10800, Math.round(body.timerRemainingSeconds)),
        );
      }

      if (
        typeof body.sessionsCompleted === "number" &&
        Number.isInteger(body.sessionsCompleted) &&
        body.sessionsCompleted >= 0
      ) {
        patch.sessions_completed = Math.min(500, body.sessionsCompleted);
      }

      if (
        typeof body.videoPositionSeconds === "number" &&
        Number.isFinite(body.videoPositionSeconds)
      ) {
        patch.video_position_seconds = Math.max(
          0,
          Math.min(videoDuration, Math.round(body.videoPositionSeconds)),
        );
      }

      if (typeof body.notesText === "string") {
        patch.notes_text = body.notesText.slice(0, 50_000);
      }

      if (typeof body.doubtsText === "string") {
        patch.doubts_text = body.doubtsText.slice(0, 50_000);
      }

      if (Array.isArray(body.interruptionEvents)) {
        const cleanedEvents: StudyInterruptionEvent[] = [];
        for (const ev of body.interruptionEvents.slice(-100)) {
          if (!ev || typeof ev !== "object" || Array.isArray(ev)) continue;
          const item = ev as Record<string, unknown>;
          const evType = typeof item.type === "string" ? item.type : "";
          if (!ALLOWED_INTERRUPTION_TYPES.has(evType)) continue;
          cleanedEvents.push({
            id: typeof item.id === "string" ? item.id.slice(0, 64) : crypto.randomUUID(),
            type: evType as StudyInterruptionEvent["type"],
            occurredAt:
              typeof item.occurredAt === "string"
                ? item.occurredAt.slice(0, 64)
                : new Date().toISOString(),
            videoSeconds: Math.max(
              0,
              Math.min(videoDuration, Math.round(Number(item.videoSeconds ?? 0) || 0)),
            ),
          });
        }
        patch.interruption_events = cleanedEvents;
        patch.interruption_count = cleanedEvents.length;
      }

      if (body.status === "active" || body.status === "completed") {
        patch.status = body.status;
      }

      const { error: updErr } = await supa
        .from("video_study_sessions")
        .update(patch)
        .eq("id", sessionId)
        .eq("user_id", callerUserId);

      if (updErr) throw updErr;

      return jsonResponse(
        { success: true, savedAt: new Date().toISOString() },
        200,
        corsHeaders,
      );
    }

    // 5. Delete a saved video study session
    if (action === "delete_session") {
      const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      if (!UUID_REGEX.test(sessionId)) {
        return jsonResponse(
          { success: false, error: "Valid sessionId is required." },
          400,
          corsHeaders,
        );
      }

      const { error: delErr } = await supa
        .from("video_study_sessions")
        .delete()
        .eq("id", sessionId)
        .eq("user_id", callerUserId);

      if (delErr) throw delErr;
      return jsonResponse({ success: true, deletedId: sessionId }, 200, corsHeaders);
    }

    return jsonResponse({ success: false, error: "Unsupported action." }, 400, corsHeaders);
  } catch (err) {
    console.error(
      "[youtube-study] Error:",
      err instanceof Error ? err.message : "Unknown error",
    );
    return jsonResponse(
      {
        success: false,
        error: err instanceof Error ? err.message : "Study from video request failed.",
      },
      500,
      corsHeaders,
    );
  }
});
