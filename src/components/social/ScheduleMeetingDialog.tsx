import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth, useUser } from "@clerk/react";
import { getPublicAppOrigin } from "@/lib/appUrl";
import { SafetyWarningBanner } from "@/components/safety/SafetyWarningBanner";
import { useLiveContentModeration, verifyContentBeforeSend } from "@/lib/contentSafety";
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
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  Copy,
  Loader2,
  Phone,
  RefreshCw,
  ShieldCheck,
  Users,
  Video,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { isMissingRelationError } from "@/hooks/useSocialGraph";
import { usePolicyAcceptance } from "@/hooks/usePolicyAcceptance";
import { PolicyAcceptanceDialog } from "@/components/safety/PolicyAcceptanceDialog";
import type { MeetingInviteData } from "@/hooks/useDirectMessages";
import {
  buildDefaultMeetingUrl,
  extractInternalMeetPath,
  generateMeetRoomCode,
} from "./chatCalendarUtils";

interface SharedCommunityOption {
  id: string;
  name: string;
}

interface ScheduleMeetingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string;
  recipientUserId: string;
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

function extractMeetCodeFromUrl(roomUrl: string, fallbackConversationId: string): string {
  const match = roomUrl.trim().match(/\/meet\/([a-zA-Z0-9_-]{4,64})/);
  if (match?.[1]) return match[1];
  return generateMeetRoomCode(fallbackConversationId);
}

export function ScheduleMeetingDialog({
  open,
  onOpenChange,
  conversationId,
  recipientUserId,
  recipientName,
  sending,
  initialCallType = "video",
  initialWhenMode = "scheduled",
  onCreateMeeting,
}: ScheduleMeetingDialogProps) {
  const navigate = useNavigate();
  const { user } = useUser();
  const {
    accepted: guidelinesAccepted,
    gateOpen,
    setGateOpen,
    pendingActionLabel,
    acceptPolicies,
    isAccepting,
    requirePolicyAcceptance,
    isSuspended,
  } = usePolicyAcceptance();

  const [title, setTitle] = useState("");
  const [callType, setCallType] = useState<"video" | "audio">(initialCallType);
  const [whenMode, setWhenMode] = useState<"now" | "scheduled">(initialWhenMode);
  const [dateTimeLocal, setDateTimeLocal] = useState("");
  const [durationMin, setDurationMin] = useState("30");
  const [roomUrl, setRoomUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [sharedCommunities, setSharedCommunities] = useState<SharedCommunityOption[]>([]);
  const [selectedCommunityId, setSelectedCommunityId] = useState("");
  const [loadingCommunities, setLoadingCommunities] = useState(false);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const { getToken: getMeetingToken } = useAuth();
  const meetingSafety = useLiveContentModeration({
    text: `${title}\n${notes}`,
    enabled: open,
  });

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

  useEffect(() => {
    if (!open || !recipientUserId) return;
    let active = true;
    setLoadingCommunities(true);
    setSchemaMissing(false);

    (async () => {
      const { data, error } = await supabase.rpc("get_shared_communities", {
        p_other_user_id: recipientUserId,
      });

      if (!active) return;

      if (!error) {
        const list: SharedCommunityOption[] = Array.isArray(data)
          ? data.map((row) => ({ id: row.id, name: row.name }))
          : [];
        setSharedCommunities(list);
        setSelectedCommunityId((prev) =>
          prev && list.some((c) => c.id === prev) ? prev : (list[0]?.id ?? ""),
        );
        setLoadingCommunities(false);
        return;
      }

      // Flat query fallback if RPC is unavailable
      if (user?.id) {
        const [myMemberRes, otherMemberRes, ownedRes] = await Promise.all([
          supabase.from("community_members").select("community_id").eq("user_id", user.id),
          supabase.from("community_members").select("community_id").eq("user_id", recipientUserId),
          supabase
            .from("communities")
            .select("id, name, admin_user_id")
            .in("admin_user_id", [user.id, recipientUserId]),
        ]);

        if (!active) return;

        const mySet = new Set((myMemberRes.data ?? []).map((r) => r.community_id));
        const otherSet = new Set((otherMemberRes.data ?? []).map((r) => r.community_id));
        for (const c of ownedRes.data ?? []) {
          if (c.admin_user_id === user.id) mySet.add(c.id);
          if (c.admin_user_id === recipientUserId) otherSet.add(c.id);
        }

        const sharedIds = Array.from(mySet).filter((cid) => otherSet.has(cid));
        if (sharedIds.length > 0) {
          const { data: comms } = await supabase
            .from("communities")
            .select("id, name")
            .in("id", sharedIds);
          if (!active) return;
          const list = (comms ?? [])
            .map((c) => ({ id: c.id, name: c.name }))
            .sort((a, b) => a.name.localeCompare(b.name));
          setSharedCommunities(list);
          setSelectedCommunityId((prev) =>
            prev && list.some((c) => c.id === prev) ? prev : (list[0]?.id ?? ""),
          );
          setLoadingCommunities(false);
          return;
        }

        if (!myMemberRes.error && !otherMemberRes.error) {
          setSharedCommunities([]);
          setSelectedCommunityId("");
          setLoadingCommunities(false);
          return;
        }
      }

      if (isMissingRelationError(error)) {
        setSchemaMissing(true);
        setSharedCommunities([]);
        setSelectedCommunityId("");
      } else {
        setErrorMsg(error.message || "Could not verify shared communities.");
        setSharedCommunities([]);
        setSelectedCommunityId("");
      }
      setLoadingCommunities(false);
    })();

    return () => {
      active = false;
    };
  }, [open, recipientUserId, user?.id]);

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

  const executeCreateMeeting = async (
    cleanTitle: string,
    cleanUrl: string,
    startsIso: string,
    selectedCommunity: SharedCommunityOption | null,
  ) => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      if (!schemaMissing && selectedCommunity) {
        const roomCode = extractMeetCodeFromUrl(cleanUrl, conversationId);
        let { error: roomError } = await supabase.rpc("create_community_meet_room", {
          p_room_id: roomCode,
          p_community_id: selectedCommunity.id,
          p_title: cleanTitle.slice(0, 140),
          p_call_type: callType,
        });
        if (roomError && (roomError.code === "PGRST202" || roomError.code === "42883") && user?.id) {
          const direct = await supabase.from("meet_rooms").upsert({
            id: roomCode,
            community_id: selectedCommunity.id,
            title: cleanTitle.slice(0, 140),
            call_type: callType,
            created_by: user.id,
          } as never);
          roomError = direct.error;
        }
        if (roomError && !isMissingRelationError(roomError)) {
          setErrorMsg(roomError.message || "Could not create community meeting room.");
          return;
        }
      }

      const ok = await onCreateMeeting({
        title: cleanTitle.slice(0, 120),
        starts_at: startsIso,
        duration_min: Number(durationMin) || 30,
        call_type: callType,
        room_url: cleanUrl.slice(0, 500),
        community_id: selectedCommunity?.id,
        community_name: selectedCommunity?.name,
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
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (isSuspended) {
      setErrorMsg("Your account is currently suspended from starting calls or meetings.");
      return;
    }

    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      setErrorMsg("Please enter a meeting title.");
      return;
    }

    const token = await getMeetingToken();
    const safety = await verifyContentBeforeSend({
      text: `${cleanTitle}\n${notes.trim()}`,
      authToken: token,
    });
    if (!safety.safe) {
      setErrorMsg(safety.reason || "Remove unwanted language from the meeting title or agenda.");
      return;
    }

    const cleanUrl = roomUrl.trim() || buildDefaultMeetingUrl(conversationId);
    if (!/^(https:\/\/|\/meet\/)\S+$/i.test(cleanUrl)) {
      setErrorMsg("Meeting link must be an IdeaHub Meet URL or start with https://");
      return;
    }

    const selectedCommunity =
      sharedCommunities.find((c) => c.id === selectedCommunityId) ?? null;

    if (!schemaMissing && !selectedCommunity) {
      setErrorMsg(
        `Calls and meetings are only allowed with members who share a community with you.`,
      );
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

    await requirePolicyAcceptance(
      callType === "audio"
        ? "start or schedule a community voice call"
        : "start or schedule a community IdeaHub Meet",
      async () => {
        await executeCreateMeeting(cleanTitle, cleanUrl, startsIso, selectedCommunity);
      },
    );
  };

  const noSharedCommunity = !loadingCommunities && !schemaMissing && sharedCommunities.length === 0;
  const busy = sending || submitting;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarPlus className="w-5 h-5 text-primary" />
              IdeaHub Meet · Community Call &amp; Calendar
            </DialogTitle>
            <DialogDescription>
              Voice calls and IdeaHub Meet rooms are restricted to shared communities and follow IdeaHub+ Community Guidelines.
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

            {/* Shared Community Selector */}
            <div className="space-y-1.5">
              <Label htmlFor="meeting-community" className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-primary" />
                Shared Community
              </Label>
              {loadingCommunities ? (
                <div className="h-9 px-3 rounded-md border border-border bg-muted/40 flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Checking shared communities with {recipientName}…
                </div>
              ) : noSharedCommunity ? (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-1.5">
                  <div className="flex items-start gap-2 font-medium text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      You and {recipientName} do not share an active community yet.
                    </span>
                  </div>
                  <p className="text-muted-foreground">
                    Voice calls and IdeaHub Meet rooms only work within a community both participants belong to (never across different communities).{" "}
                    <Link
                      to="/explore"
                      onClick={() => onOpenChange(false)}
                      className="text-primary underline font-medium"
                    >
                      Explore communities
                    </Link>
                  </p>
                </div>
              ) : schemaMissing ? (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200">
                  Apply the latest database migration in Messages to enforce community-scoped rooms.
                </div>
              ) : (
                <Select value={selectedCommunityId} onValueChange={setSelectedCommunityId}>
                  <SelectTrigger id="meeting-community">
                    <SelectValue placeholder="Choose a shared community" />
                  </SelectTrigger>
                  <SelectContent>
                    {sharedCommunities.map((comm) => (
                      <SelectItem key={comm.id} value={comm.id}>
                        {comm.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="meeting-title">Meeting title</Label>
              <Input
                id="meeting-title"
                value={title}
                onChange={(e) => setTitle(e.target.value.slice(0, 120))}
                placeholder="e.g., Project sync or study session"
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
                  placeholder={`${getPublicAppOrigin()}/meet/ih-...`}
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

            <div className="rounded-lg bg-muted/50 border border-border px-3 py-2 flex items-center gap-2 text-[11px] text-muted-foreground">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>
                {guidelinesAccepted
                  ? "Community Guidelines accepted — respectful conduct applies on all voice & video calls."
                  : "You will confirm Community Guidelines before starting or scheduling this call."}
              </span>
            </div>

            <SafetyWarningBanner
              blocked={meetingSafety.blocked}
              checking={meetingSafety.checking}
              reason={meetingSafety.reason}
              compact
            />

            {errorMsg && <p className="text-xs text-destructive">{errorMsg}</p>}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  busy ||
                  loadingCommunities ||
                  noSharedCommunity ||
                  isSuspended ||
                  meetingSafety.blocked ||
                  meetingSafety.checking
                }
                className="gap-1.5"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {whenMode === "now" ? "Start IdeaHub Meet" : "Send Calendar Invite"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <PolicyAcceptanceDialog
        open={gateOpen}
        onOpenChange={setGateOpen}
        actionLabel={pendingActionLabel}
        isSubmitting={isAccepting}
        onAccept={acceptPolicies}
      />
    </>
  );
}
