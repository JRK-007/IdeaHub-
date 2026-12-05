import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { MeetingInviteData } from "@/hooks/useDirectMessages";
import { getPublicAppOrigin } from "@/lib/appUrl";

export function generateMeetRoomCode(conversationId?: string): string {
  const randomPart = Math.random().toString(36).slice(2, 6);
  const tailPart = Math.random().toString(36).slice(2, 6);
  const convPart = (conversationId ?? "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toLowerCase()
    .slice(0, 6);
  return convPart ? `ih-${convPart}-${randomPart}` : `ih-${randomPart}-${tailPart}`;
}

export function buildDefaultMeetingUrl(conversationId?: string): string {
  const code = generateMeetRoomCode(conversationId);
  return `${getPublicAppOrigin()}/meet/${code}`;
}

export function extractInternalMeetPath(
  roomUrl: string,
  callType?: "video" | "audio",
): string | null {
  const trimmed = (roomUrl || "").trim();
  if (!trimmed) return null;

  let pathname: string | null = null;
  if (trimmed.startsWith("/meet/")) {
    pathname = trimmed;
  } else {
    try {
      const parsed = new URL(trimmed);
      if (
        (typeof window !== "undefined" &&
          parsed.origin === window.location.origin &&
          /^\/meet\/[a-zA-Z0-9_-]+/.test(parsed.pathname)) ||
        (parsed.origin === getPublicAppOrigin() &&
          /^\/meet\/[a-zA-Z0-9_-]+/.test(parsed.pathname))
      ) {
        pathname = parsed.pathname;
      } else if (/^\/meet\/ih-[a-zA-Z0-9_-]+$/.test(parsed.pathname)) {
        // Also handle shared/dev preview origin differences for our own IdeaHub Meet room codes
        pathname = parsed.pathname;
      }
    } catch {
      return null;
    }
  }

  if (!pathname) return null;
  const cleanPath = pathname.split("?")[0];
  return callType ? `${cleanPath}?mode=${callType}` : cleanPath;
}

function toUtcCompact(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

export function buildGoogleCalendarUrl(
  meeting: MeetingInviteData,
  peerName: string,
): string {
  const startDate = new Date(meeting.starts_at);
  const safeStart = Number.isNaN(startDate.getTime()) ? new Date() : startDate;
  const endDate = new Date(safeStart.getTime() + Math.max(5, meeting.duration_min) * 60_000);

  const dates = `${toUtcCompact(safeStart.toISOString())}/${toUtcCompact(endDate.toISOString())}`;
  const detailsParts = [
    `${meeting.call_type === "video" ? "Video" : "Voice"} call with ${peerName} via IdeaHub Meet`,
    meeting.notes ? `\nAgenda: ${meeting.notes}` : "",
    `\nJoin IdeaHub Meet: ${meeting.room_url}`,
  ].filter(Boolean);

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: meeting.title,
    dates,
    details: detailsParts.join("\n"),
    location: meeting.room_url,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function downloadMeetingIcs(meeting: MeetingInviteData, peerName: string) {
  const startDate = new Date(meeting.starts_at);
  const safeStart = Number.isNaN(startDate.getTime()) ? new Date() : startDate;
  const endDate = new Date(safeStart.getTime() + Math.max(5, meeting.duration_min) * 60_000);

  const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}@ideahubplus`;
  const stamp = toUtcCompact(new Date().toISOString());
  const dtStart = toUtcCompact(safeStart.toISOString());
  const dtEnd = toUtcCompact(endDate.toISOString());

  const description = [
    `${meeting.call_type === "video" ? "Video" : "Voice"} call with ${peerName} via IdeaHub Meet`,
    meeting.notes ? `Agenda: ${meeting.notes}` : "",
    `Join IdeaHub Meet: ${meeting.room_url}`,
  ]
    .filter(Boolean)
    .join("\n");

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//IdeaHubPlus//IdeaHubMeet//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcsText(meeting.title)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    `LOCATION:${escapeIcsText(meeting.room_url)}`,
    `URL:${meeting.room_url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const slug =
    meeting.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "ideahub-meet";
  link.download = `${slug}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function useSignedDmMediaUrl(mediaPath: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(mediaPath));

  useEffect(() => {
    if (!mediaPath) {
      setUrl(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    (async () => {
      const { data, error } = await supabase.storage
        .from("dm-media")
        .createSignedUrl(mediaPath, 3600);
      if (!active) return;
      if (!error && data?.signedUrl) {
        setUrl(data.signedUrl);
      } else {
        setUrl(null);
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [mediaPath]);

  return { url, loading };
}
