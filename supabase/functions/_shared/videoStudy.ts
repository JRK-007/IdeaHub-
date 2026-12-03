// Pure TypeScript helpers for Study from Video (shared between Deno edge functions & React).

export const TARGET_FOCUS_BLOCK_SECONDS = 25 * 60; // 25 minutes
export const DEFAULT_BREAK_SECONDS = 5 * 60; // 5 minutes
const MAX_FOCUS_BLOCK_WITH_TOLERANCE_SECONDS = 30 * 60; // 30 minutes max to avoid splitting a chapter

const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const ALLOWED_YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "www.youtu.be",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

export interface StudyChapter {
  id: string;
  title: string;
  startSeconds: number;
  endSeconds: number;
}

export interface StudyFocusBlock {
  blockNumber: number;
  startSeconds: number;
  endSeconds: number;
  focusSeconds: number;
  breakAfterSeconds: number;
  chapters: StudyChapter[];
}

export interface StudyInterruptionEvent {
  id: string;
  type: "fullscreen_exit" | "tab_switch" | "window_blur";
  occurredAt: string;
  videoSeconds: number;
}

export function extractYouTubeVideoId(
  rawUrl: string,
): { ok: true; videoId: string; canonicalUrl: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: "Please paste a YouTube video link." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: "Please enter a valid https:// YouTube video link.",
    };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "Only http(s) YouTube links are allowed." };
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    return {
      ok: false,
      error: "Only official youtube.com or youtu.be links are supported.",
    };
  }

  let candidateId = "";
  const segments = parsed.pathname.split("/").filter(Boolean);

  if (host === "youtu.be" || host === "www.youtu.be") {
    candidateId = segments[0] ?? "";
  } else if (parsed.pathname === "/watch") {
    candidateId = parsed.searchParams.get("v") ?? "";
  } else if (parsed.pathname === "/playlist") {
    return {
      ok: false,
      error: "Please enter a single YouTube video link, not a playlist URL.",
    };
  } else if (
    segments.length >= 2 &&
    (segments[0] === "embed" ||
      segments[0] === "shorts" ||
      segments[0] === "live" ||
      segments[0] === "v")
  ) {
    candidateId = segments[1] ?? "";
  }

  if (!YOUTUBE_VIDEO_ID_RE.test(candidateId)) {
    return {
      ok: false,
      error: "Could not find a valid 11-character YouTube video ID in that link.",
    };
  }

  return {
    ok: true,
    videoId: candidateId,
    canonicalUrl: `https://www.youtube.com/watch?v=${candidateId}`,
  };
}

export function parseIso8601DurationSeconds(isoDuration: string): number {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(isoDuration.trim());
  if (!match) return 0;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  const total = hours * 3600 + minutes * 60 + seconds;
  return Number.isFinite(total) && total > 0 ? Math.min(86400, total) : 0;
}

function parseTimestampToken(raw: string): number | null {
  const parts = raw.split(":").map((p) => Number(p));
  if (parts.some((n) => !Number.isInteger(n) || n < 0)) return null;
  if (parts.length === 2) {
    const [m, s] = parts;
    if (s >= 60) return null;
    return m * 60 + s;
  }
  if (parts.length === 3) {
    const [h, m, s] = parts;
    if (m >= 60 || s >= 60) return null;
    return h * 3600 + m * 60 + s;
  }
  return null;
}

function cleanChapterHeading(raw: string): string {
  return raw
    .replace(/^[\s\-–—:|•.\])]+/, "")
    .replace(/[\s\-–—:|([]+$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
}

/**
 * Extracts explicit timestamped chapters from a YouTube video description or
 * student-pasted chapter list. Never invents headings.
 */
export function parseChaptersFromText(
  text: string,
  videoDurationSeconds: number,
): StudyChapter[] {
  if (!text || videoDurationSeconds <= 0) return [];

  const rawEntries: Array<{ startSeconds: number; title: string }> = [];
  const lines = text.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Match timestamp at the start (with optional brackets/parens)
    const startMatch =
      /^(?:[-*•\d.)\s]*[([]?)((?:\d{1,2}:)?\d{1,2}:\d{2})(?:[\])]?)\s*(.+)$/.exec(line);
    if (startMatch) {
      const secs = parseTimestampToken(startMatch[1]);
      const heading = cleanChapterHeading(startMatch[2]);
      if (secs !== null && secs < videoDurationSeconds && heading.length >= 2) {
        rawEntries.push({ startSeconds: secs, title: heading });
      }
      continue;
    }

    // Match timestamp at the end (e.g. "Fourier Series Intuition - 14:20")
    const endMatch =
      /^(.+?)\s*[([]?((?:\d{1,2}:)?\d{1,2}:\d{2})[\])]?$/.exec(line);
    if (endMatch) {
      const secs = parseTimestampToken(endMatch[2]);
      const heading = cleanChapterHeading(endMatch[1]);
      if (secs !== null && secs < videoDurationSeconds && heading.length >= 2) {
        rawEntries.push({ startSeconds: secs, title: heading });
      }
    }
  }

  if (rawEntries.length < 2) {
    return [];
  }

  rawEntries.sort((a, b) => a.startSeconds - b.startSeconds);

  // Deduplicate identical timestamps
  const deduped: Array<{ startSeconds: number; title: string }> = [];
  for (const entry of rawEntries) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.startSeconds === entry.startSeconds) continue;
    deduped.push(entry);
  }

  if (deduped.length < 2) {
    return [];
  }

  return deduped
    .map((entry, idx) => {
      const nextStart = deduped[idx + 1]?.startSeconds ?? videoDurationSeconds;
      const endSeconds = Math.max(entry.startSeconds + 1, Math.min(videoDurationSeconds, nextStart));
      return {
        id: `ch-${idx + 1}-${entry.startSeconds}`,
        title: entry.title,
        startSeconds: entry.startSeconds,
        endSeconds,
      };
    })
    .filter((ch) => ch.endSeconds > ch.startSeconds);
}

export function formatTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/**
 * Splits video duration into equal N-minute study sections (default 25 min,
 * or user's chosen Pomodoro duration such as 45 min).
 */
export function buildEqualStudyBlocks(
  videoDurationSeconds: number,
  blockSeconds: number = TARGET_FOCUS_BLOCK_SECONDS,
): StudyChapter[] {
  const safeDuration = Math.max(60, Math.round(videoDurationSeconds));
  const safeBlockSeconds = Math.max(
    5 * 60,
    Math.min(180 * 60, Math.round(blockSeconds || TARGET_FOCUS_BLOCK_SECONDS)),
  );
  const count = Math.max(1, Math.ceil(safeDuration / safeBlockSeconds));
  const blocks: StudyChapter[] = [];
  for (let i = 0; i < count; i++) {
    const startSeconds = i * safeBlockSeconds;
    const endSeconds = Math.min(safeDuration, (i + 1) * safeBlockSeconds);
    if (endSeconds <= startSeconds) break;
    blocks.push({
      id: `eq-${i + 1}-${startSeconds}`,
      title: `Section ${i + 1} (${formatTimestamp(startSeconds)} – ${formatTimestamp(endSeconds)})`,
      startSeconds,
      endSeconds,
    });
  }
  return blocks;
}

/**
 * Groups whole chapters into ~N-minute focus blocks with breaks,
 * keeping every chapter intact rather than cutting a chapter in half.
 */
export function groupChaptersIntoFocusBlocks(
  chapters: StudyChapter[],
  targetBlockSeconds: number = TARGET_FOCUS_BLOCK_SECONDS,
  breakSeconds: number = DEFAULT_BREAK_SECONDS,
): StudyFocusBlock[] {
  if (chapters.length === 0) return [];

  const safeTarget = Math.max(
    5 * 60,
    Math.min(180 * 60, Math.round(targetBlockSeconds || TARGET_FOCUS_BLOCK_SECONDS)),
  );
  const maxWithTolerance = Math.max(safeTarget + 5 * 60, Math.round(safeTarget * 1.2));
  const minCombineThreshold = Math.round(safeTarget * 0.8);
  const safeBreak = Math.max(60, Math.min(60 * 60, Math.round(breakSeconds || DEFAULT_BREAK_SECONDS)));

  const groups: StudyChapter[][] = [];
  let currentGroup: StudyChapter[] = [];
  let currentDuration = 0;

  for (const ch of chapters) {
    const chDuration = Math.max(1, ch.endSeconds - ch.startSeconds);
    if (currentGroup.length === 0) {
      currentGroup.push(ch);
      currentDuration = chDuration;
      continue;
    }

    const combined = currentDuration + chDuration;
    const shouldInclude =
      combined <= maxWithTolerance &&
      (currentDuration < minCombineThreshold ||
        Math.abs(combined - safeTarget) <= Math.abs(currentDuration - safeTarget));

    if (shouldInclude) {
      currentGroup.push(ch);
      currentDuration = combined;
    } else {
      groups.push(currentGroup);
      currentGroup = [ch];
      currentDuration = chDuration;
    }
  }

  if (currentGroup.length > 0) {
    groups.push(currentGroup);
  }

  return groups.map((group, idx) => {
    const startSeconds = group[0].startSeconds;
    const endSeconds = group[group.length - 1].endSeconds;
    const blockSpanSeconds = Math.max(60, endSeconds - startSeconds);
    return {
      blockNumber: idx + 1,
      startSeconds,
      endSeconds,
      focusSeconds: blockSpanSeconds,
      breakAfterSeconds: idx < groups.length - 1 ? safeBreak : 0,
      chapters: group,
    };
  });
}

export function buildStudyNotesDownloadText(params: {
  topic: string;
  videoTitle: string;
  youtubeUrl: string;
  chapters: StudyChapter[];
  completedChapterIds: string[];
  notesText: string;
  doubtsText: string;
}): string {
  const completedSet = new Set(params.completedChapterIds);
  const checklistLines =
    params.chapters.length > 0
      ? params.chapters
          .map(
            (ch) =>
              `[${completedSet.has(ch.id) ? "x" : " "}] ${formatTimestamp(ch.startSeconds)} - ${ch.title}`,
          )
          .join("\n")
      : "(No chapter checklist set)";

  return [
    `Topic: ${params.topic}`,
    `Video: ${params.videoTitle}`,
    `Link: ${params.youtubeUrl}`,
    `Exported: ${new Date().toLocaleString()}`,
    "",
    "=== CHAPTER CHECKLIST ===",
    checklistLines,
    "",
    "=== NOTES ===",
    params.notesText.trim() || "(No notes recorded)",
    "",
    "=== DOUBTS ===",
    params.doubtsText.trim() || "(No doubts recorded)",
    "",
  ].join("\n");
}
