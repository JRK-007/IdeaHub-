import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CalendarPlus, Check, Copy, Loader2, Phone, RefreshCw, Video } from "lucide-react";
import type { MeetingInviteData } from "@/hooks/useDirectMessages";
import { buildDefaultMeetingUrl, extractInternalMeetPath } from "./chatCalendarUtils";

interface ScheduleMeetingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string;
  recipientName: string;
  sending: boolean;
  initialCallType?: "video" | "audio";
  initialWhenMode?: "now" | "scheduled";
  onCreateMeeting: (meeting: Omit<MeetingInviteData, "rsvps">) => Promise<boolean>;
}

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ScheduleMeetingDialog({
  open,
  onOpenChange,
  conversationId,
  recipientName,
  sending,
  initialCallType = "video",
  initialWhenMode = "scheduled",
  onCreateMeeting,
}: ScheduleMeetingDialogProps) {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [callType, setCallType] = useState<"video" | "audio">(initialCallType);
  const [whenMode, setWhenMode] = useState<"now" | "scheduled">(initialWhenMode);
  const [dateTimeLocal, setDateTimeLocal] = useState("");
  const [durationMin, setDurationMin] = useState("30");
  const [roomUrl, setRoomUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const defaultStart = new Date(Date.now() + 30 * 60_000);
    defaultStart.setMinutes(Math.ceil(defaultStart.getMinutes() / 15) * 15, 0, 0);
    setTitle(
      initialCallType === "audio"
        ? `Voice Call with ${recipientName}`
        : `IdeaHub Meet with ${recipientName}`,
    );
    setCallType(initialCallType);
    setWhenMode(initialWhenMode);
    setDateTimeLocal(toLocalDateTimeInput(defaultStart));
    setDurationMin("30");
    setRoomUrl(buildDefaultMeetingUrl(conversationId));
    setNotes("");
    setCopiedLink(false);
    setErrorMsg(null);
  }, [open, conversationId, recipientName, initialCallType, initialWhenMode]);

  const handleCopyLink = async () => {
    if (!roomUrl.trim()) return;
    try {
      await navigator.clipboard.writeText(roomUrl.trim());
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      /* ignore */
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      setErrorMsg("Please enter a meeting title.");
      return;
    }

    const cleanUrl = roomUrl.trim() || buildDefaultMeetingUrl(conversationId);
    if (!/^(https:\/\/|\/meet\/)\S+$/i.test(cleanUrl)) {
      setErrorMsg("Meeting link must be an IdeaHub Meet URL or start with https://");
      return;
    }

    let startsIso: string;
    if (whenMode === "now") {
      startsIso = new Date().toISOString();
    } else {
      const parsed = new Date(dateTimeLocal);
      if (!dateTimeLocal || Number.isNaN(parsed.getTime())) {
        setErrorMsg("Please choose a valid date and time.");
        return;
      }
      startsIso = parsed.toISOString();
    }

    const ok = await onCreateMeeting({
      title: cleanTitle.slice(0, 120),
      starts_at: startsIso,
      duration_min: Number(durationMin) || 30,
      call_type: callType,
      room_url: cleanUrl.slice(0, 500),
      notes: notes.trim() ? notes.trim().slice(0, 500) : undefined,
    });

    if (ok) {
      onOpenChange(false);
      if (whenMode === "now") {
        const internalPath = extractInternalMeetPath(cleanUrl, callType);
        if (internalPath) {
          navigate(internalPath);
        }
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[490px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarPlus className="w-5 h-5 text-primary" />
            IdeaHub Meet · Call &amp; Calendar Invite
          </DialogTitle>
          <DialogDescription>
            Create an instant IdeaHub Meet call on this domain or schedule a meeting to Google Calendar / `.ics` with {recipientName}.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant={callType === "video" ? "default" : "outline"}
              size="sm"
              className="gap-1.5"
              onClick={() => setCallType("video")}
            >
              <Video className="w-4 h-4" /> Video Call
            </Button>
            <Button
              type="button"
              variant={callType === "audio" ? "default" : "outline"}
              size="sm"
              className="gap-1.5"
              onClick={() => setCallType("audio")}
            >
              <Phone className="w-4 h-4" /> Voice Call
            </Button>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="meeting-title">Meeting title</Label>
            <Input
              id="meeting-title"
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 120))}
              placeholder="e.g., Project sync or mock interview"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant={whenMode === "now" ? "secondary" : "outline"}
              size="sm"
              onClick={() => setWhenMode("now")}
            >
              Start Instant Meet
            </Button>
            <Button
              type="button"
              variant={whenMode === "scheduled" ? "secondary" : "outline"}
              size="sm"
              onClick={() => setWhenMode("scheduled")}
            >
              Schedule to Calendar
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {whenMode === "scheduled" && (
              <div className="space-y-1.5">
                <Label htmlFor="meeting-datetime">Date &amp; time</Label>
                <Input
                  id="meeting-datetime"
                  type="datetime-local"
                  value={dateTimeLocal}
                  onChange={(e) => setDateTimeLocal(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="meeting-duration">Duration</Label>
              <Select value={durationMin} onValueChange={setDurationMin}>
                <SelectTrigger id="meeting-duration">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="15">15 minutes</SelectItem>
                  <SelectItem value="30">30 minutes</SelectItem>
                  <SelectItem value="45">45 minutes</SelectItem>
                  <SelectItem value="60">60 minutes</SelectItem>
                  <SelectItem value="90">90 minutes</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="meeting-link">IdeaHub Meet room link</Label>
            <div className="flex items-center gap-1.5">
              <Input
                id="meeting-link"
                type="url"
                value={roomUrl}
                onChange={(e) => setRoomUrl(e.target.value)}
                placeholder={`${window.location.origin}/meet/ih-...`}
                className="flex-1 text-xs"
                required
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9 shrink-0"
                onClick={() => void handleCopyLink()}
                title="Copy IdeaHub Meet link"
                aria-label="Copy IdeaHub Meet link"
              >
                {copiedLink ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9 shrink-0"
                onClick={() => setRoomUrl(buildDefaultMeetingUrl(conversationId))}
                title="Generate new IdeaHub Meet room"
                aria-label="Generate new IdeaHub Meet room"
              >
                <RefreshCw className="w-4 h-4" />
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="meeting-notes">Agenda / notes (optional)</Label>
            <Textarea
              id="meeting-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value.slice(0, 500))}
              placeholder="Topics to cover during this call..."
              rows={2}
            />
          </div>

          {errorMsg && <p className="text-xs text-destructive">{errorMsg}</p>}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={sending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={sending} className="gap-1.5">
              {sending && <Loader2 className="w-4 h-4 animate-spin" />}
              {whenMode === "now" ? "Start IdeaHub Meet" : "Send Calendar Invite"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
