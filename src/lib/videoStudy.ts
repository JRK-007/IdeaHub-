import {
  DEFAULT_BREAK_SECONDS,
  TARGET_FOCUS_BLOCK_SECONDS,
  buildEqualStudyBlocks,
  buildStudyNotesDownloadText,
  extractYouTubeVideoId,
  formatTimestamp,
  groupChaptersIntoFocusBlocks,
  parseChaptersFromText,
  type StudyChapter,
  type StudyFocusBlock,
  type StudyInterruptionEvent,
} from "../../supabase/functions/_shared/videoStudy.ts";

export {
  DEFAULT_BREAK_SECONDS,
  TARGET_FOCUS_BLOCK_SECONDS,
  buildEqualStudyBlocks,
  buildStudyNotesDownloadText,
  extractYouTubeVideoId,
  formatTimestamp,
  groupChaptersIntoFocusBlocks,
  parseChaptersFromText,
  type StudyChapter,
  type StudyFocusBlock,
  type StudyInterruptionEvent,
};

export interface VideoStudySession {
  id: string;
  goalId: string | null;
  topic: string;
  youtubeUrl: string;
  youtubeVideoId: string;
  videoTitle: string;
  channelTitle: string | null;
  videoDurationSeconds: number;
  chapters: StudyChapter[];
  chapterSource: "youtube_description" | "manual_pasted" | "equal_blocks" | "none" | string;
  completedChapterIds: string[];
  focusBlocks: StudyFocusBlock[];
  currentBlockIndex: number;
  timerMode: "focus" | "break";
  timerRemainingSeconds: number;
  sessionsCompleted: number;
  videoPositionSeconds: number;
  notesText: string;
  doubtsText: string;
  interruptionEvents: StudyInterruptionEvent[];
  interruptionCount: number;
  status: "active" | "completed";
  lastStudiedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface YouTubeMetadataResult {
  ok: true;
  videoId: string;
  canonicalUrl: string;
  title: string;
  channelTitle: string | null;
  durationSeconds: number;
}

export async function lookupYouTubeMetadataClient(
  rawUrl: string,
  invokeEdge?: <T>(fn: string, opts?: { body?: Record<string, unknown> }) => Promise<{ data: T | null; error: Error | null }>,
): Promise<YouTubeMetadataResult | { ok: false; error: string }> {
  const parsed = extractYouTubeVideoId(rawUrl);
  if ("error" in parsed) {
    return { ok: false, error: parsed.error };
  }

  // 1. Try local Express YouTube metadata proxy (supports YouTube Data API + oEmbed + watch HTML)
  try {
    const res = await fetch("/api/youtube/metadata", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ youtubeUrl: parsed.canonicalUrl }),
    });
    if (res.ok) {
      const payload = (await res.json().catch(() => null)) as {
        success?: boolean;
        title?: string;
        channelTitle?: string | null;
        durationSeconds?: number;
      } | null;
      if (payload?.success && payload.title?.trim()) {
        return {
          ok: true,
          videoId: parsed.videoId,
          canonicalUrl: parsed.canonicalUrl,
          title: payload.title.trim().slice(0, 160),
          channelTitle: payload.channelTitle ?? null,
          durationSeconds: Number(payload.durationSeconds ?? 0),
        };
      }
    }
  } catch {
    // Try next source
  }

  // 2. Try noembed.com direct client fallback (CORS-friendly JSON oEmbed)
  try {
    const res = await fetch(
      `https://noembed.com/embed?url=${encodeURIComponent(parsed.canonicalUrl)}`,
    );
    if (res.ok) {
      const payload = (await res.json().catch(() => null)) as {
        title?: string;
        author_name?: string;
        error?: string;
      } | null;
      if (payload?.title && !payload.error) {
        return {
          ok: true,
          videoId: parsed.videoId,
          canonicalUrl: parsed.canonicalUrl,
          title: payload.title.trim().slice(0, 160),
          channelTitle: payload.author_name?.trim() ?? null,
          durationSeconds: 0,
        };
      }
    }
  } catch {
    // Try next source
  }

  // 3. Try Supabase youtube-study edge function if signed in
  if (invokeEdge) {
    try {
      const { data } = await invokeEdge<{
        success?: boolean;
        title?: string;
        metadata?: { title?: string; channelTitle?: string | null; durationSeconds?: number };
        channelTitle?: string | null;
        durationSeconds?: number;
      }>("youtube-study", {
        body: { action: "lookup_metadata", youtubeUrl: parsed.canonicalUrl },
      });
      const resolvedTitle = (data?.title ?? data?.metadata?.title ?? "").trim();
      if (data?.success && resolvedTitle) {
        return {
          ok: true,
          videoId: parsed.videoId,
          canonicalUrl: parsed.canonicalUrl,
          title: resolvedTitle.slice(0, 160),
          channelTitle: data?.channelTitle ?? data?.metadata?.channelTitle ?? null,
          durationSeconds: Number(data?.durationSeconds ?? data?.metadata?.durationSeconds ?? 0),
        };
      }
    } catch {
      // Ignore
    }
  }

  return { ok: false, error: "Could not auto-detect YouTube title." };
}
