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
