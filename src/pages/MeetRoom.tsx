import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth, useUser } from "@clerk/react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { buildAppShareUrl } from "@/lib/appUrl";
import { useClerkTokenReady } from "@/integrations/supabase/clerkToken";
import { useToast } from "@/components/ui/use-toast";
import { SafetyWarningBanner } from "@/components/safety/SafetyWarningBanner";
import { useLiveContentModeration, verifyContentBeforeSend } from "@/lib/contentSafety";
import Header from "@/components/Header";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Camera,
  Captions,
  Check,
  Copy,
  ExternalLink,
  Hand,
  Info,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Pin,
  PinOff,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smile,
  Users,
  Video,
  VideoOff,
  Volume2,
} from "lucide-react";
import { format } from "date-fns";
import { buildDefaultMeetingUrl, generateMeetRoomCode } from "@/components/social/chatCalendarUtils";
import { isMissingRelationError } from "@/hooks/useSocialGraph";
import { usePolicyAcceptance } from "@/hooks/usePolicyAcceptance";
import { PolicyAcceptanceDialog } from "@/components/safety/PolicyAcceptanceDialog";

interface CommunityOption {
  id: string;
  name: string;
}

interface MeetRoomMeta {
  id: string;
  community_id: string;
  title: string;
  call_type: "video" | "audio";
  created_by: string;
  community_name: string | null;
}

interface MeetParticipant {
  user_id: string;
  display_name: string;
  avatar_url: string;
  micOn: boolean;
  camOn: boolean;
  handRaised: boolean;
  screenSharing: boolean;
  joinedAt: string;
}

interface MeetChatItem {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
}

interface MeetReactionBurst {
  id: string;
  senderName: string;
  emoji: string;
}

interface MeetCaptionLine {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  updatedAt: number;
}

type PermissionChoiceState = "granted" | "prompt" | "denied" | "unknown";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface AudioSinkElement extends Omit<HTMLAudioElement, "setSinkId"> {
  setSinkId?: (sinkId: string) => Promise<void>;
}

interface DocumentWithPolicy extends Document {
  featurePolicy?: {
    allowsFeature?: (feature: string) => boolean;
  };
}

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun2.l.google.com:19302" },
  { urls: "stun:stun3.l.google.com:19302" },
];

const QUICK_REACTIONS = ["👍", "👏", "❤️", "😂", "🎉", "😮"] as const;

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function useAudioLevel(stream: MediaStream | null, active: boolean): number {
  const [level, setLevel] = useState(0);

  useEffect(() => {
    if (!stream || !active) {
      setLevel(0);
      return;
    }
    const audioTracks = stream.getAudioTracks().filter((t) => t.readyState === "live" && t.enabled);
    if (audioTracks.length === 0) {
      setLevel(0);
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    let ctx: AudioContext | null = null;
    let rafId = 0;
    let cancelled = false;

    try {
      ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(new MediaStream([audioTracks[0]]));
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const buffer = new Uint8Array(analyser.frequencyBinCount);

      let lastTick = 0;
      const sample = (now: number) => {
        if (cancelled) return;
        if (now - lastTick >= 90) {
          lastTick = now;
          analyser.getByteTimeDomainData(buffer);
          let sum = 0;
          for (let i = 0; i < buffer.length; i += 1) {
            const v = (buffer[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / buffer.length);
          const normalized = Math.min(1, rms * 4.5);
          setLevel(normalized > 0.04 ? normalized : 0);
        }
        rafId = window.requestAnimationFrame(sample);
      };
      rafId = window.requestAnimationFrame(sample);
    } catch {
      setLevel(0);
    }

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (ctx) {
        void ctx.close().catch(() => {
          /* ignore */
        });
      }
    };
  }, [stream, active]);

  return level;
}

function VoiceBars({ level, muted }: { level: number; muted: boolean }) {
  if (muted) {
    return <MicOff className="w-3.5 h-3.5 text-white" />;
  }
  const bars = [0.22, 0.45, 0.72];
  return (
    <span className="inline-flex items-end gap-[2px] h-3.5" aria-hidden="true">
      {bars.map((threshold, idx) => {
        const active = level >= threshold;
        const heightClass =
          idx === 0 ? "h-1.5" : idx === 1 ? (active ? "h-3" : "h-2") : active ? "h-3.5" : "h-1.5";
        return (
          <span
            key={threshold}
            className={`w-[3px] rounded-full transition-all duration-100 ${heightClass} ${
              active ? "bg-[#25D366]" : "bg-white/70"
            }`}
          />
        );
      })}
    </span>
  );
}

function VideoStreamTile({
  stream,
  mirrored,
  name,
  avatarUrl,
  micOn,
  camOn,
  handRaised,
  screenSharing,
  isSelf,
  pinned,
  onTogglePin,
  speakerId,
  onAudioAutoplayBlocked,
}: {
  stream: MediaStream | null;
  mirrored?: boolean;
  name: string;
  avatarUrl?: string;
  micOn: boolean;
  camOn: boolean;
  handRaised?: boolean;
  screenSharing?: boolean;
  isSelf?: boolean;
  pinned?: boolean;
  onTogglePin?: () => void;
  speakerId?: string;
  onAudioAutoplayBlocked?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const voiceLevel = useAudioLevel(stream, micOn);
  const isSpeaking = micOn && voiceLevel > 0.14;

  // Bind video stream (always muted on <video>; remote voice plays reliably on dedicated <audio>)
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    if (stream) {
      void el.play().catch(() => {
        /* ignore muted video play race */
      });
    }
  }, [stream]);

  // Bind dedicated remote audio element so voice works even when camera is off
  useEffect(() => {
    if (isSelf) return;
    const audioEl = audioRef.current as AudioSinkElement | null;
    if (!audioEl) return;

    if (audioEl.srcObject !== stream) {
      audioEl.srcObject = stream;
    }

    if (speakerId && speakerId !== "default" && typeof audioEl.setSinkId === "function") {
      void audioEl.setSinkId(speakerId).catch(() => {
        /* ignore unsupported sinkId */
      });
    }

    if (stream && stream.getAudioTracks().length > 0) {
      void audioEl.play().catch((err: unknown) => {
        const nameErr = err instanceof DOMException ? err.name : "";
        if (nameErr === "NotAllowedError") {
          onAudioAutoplayBlocked?.();
        }
      });
    }
  }, [stream, isSelf, speakerId, onAudioAutoplayBlocked]);

  const hasLiveVideo =
    Boolean(stream) &&
    (camOn || screenSharing) &&
    (stream?.getVideoTracks().some((t) => t.readyState === "live" && t.enabled) ?? false);

  return (
    <div
      className={`group relative w-full h-full min-h-[210px] rounded-2xl overflow-hidden bg-[#2b2e33] flex items-center justify-center shadow-lg transition-shadow ${
        isSpeaking
          ? "ring-2 ring-[#25D366] border border-[#25D366]/60"
          : "border border-white/10"
      }`}
    >
      {/* Video stays muted so remote audio comes cleanly from <audio> without echo or hidden-video suppression */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`w-full h-full ${screenSharing ? "object-contain bg-black" : "object-cover"} ${
          mirrored && !screenSharing ? "-scale-x-100" : ""
        } ${hasLiveVideo ? "opacity-100" : "opacity-0 absolute inset-0 pointer-events-none"}`}
      />

      {!isSelf && <audio ref={audioRef} autoPlay playsInline className="hidden" />}

      {!hasLiveVideo && (
        <div className="flex flex-col items-center justify-center gap-3 p-6 text-center">
          <Avatar
            className={`h-24 w-24 border-2 shadow-md transition-all ${
              isSpeaking ? "border-[#25D366] ring-4 ring-[#25D366]/25" : "border-white/15"
            }`}
          >
            <AvatarImage src={avatarUrl || ""} />
            <AvatarFallback className="bg-emerald-600 text-white text-2xl font-semibold">
              {name[0]?.toUpperCase() || "U"}
            </AvatarFallback>
          </Avatar>
          <p className="text-sm font-medium text-white/90">
            {camOn ? "Connecting video…" : "Camera is off"}
          </p>
        </div>
      )}

      {/* Top badges & Pin action */}
      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-1.5">
          {screenSharing && (
            <div className="px-2.5 py-1 rounded-full bg-sky-500/90 text-white text-xs font-medium flex items-center gap-1 shadow">
              <MonitorUp className="w-3.5 h-3.5" /> Presenting screen
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 pointer-events-auto">
          {handRaised && (
            <div className="px-2.5 py-1 rounded-full bg-amber-400 text-[#202124] text-xs font-semibold flex items-center gap-1 shadow">
              <Hand className="w-3.5 h-3.5" /> Hand raised
            </div>
          )}
          {onTogglePin && (
            <Button
              type="button"
              size="icon"
              variant="secondary"
              onClick={onTogglePin}
              className="h-8 w-8 rounded-full bg-black/55 hover:bg-black/80 text-white border-0 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity"
              title={pinned ? "Unpin tile" : "Pin tile"}
              aria-label={pinned ? "Unpin tile" : "Pin tile"}
            >
              {pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
            </Button>
          )}
        </div>
      </div>

      {/* Participant nameplate + live voice bars */}
      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
        <span className="px-2.5 py-1 rounded-md bg-black/60 backdrop-blur-xs text-white text-xs font-medium truncate max-w-[80%]">
          {name}
          {isSelf ? " (You)" : ""}
        </span>
        <span
          className={`w-7 h-7 rounded-full flex items-center justify-center ${
            micOn ? "bg-black/60 text-white" : "bg-red-500/90 text-white"
          }`}
          title={micOn ? "Mic on" : "Muted"}
        >
          <VoiceBars level={voiceLevel} muted={!micOn} />
        </span>
      </div>
    </div>
  );
}

const MeetRoom = () => {
  const { roomId } = useParams<{ roomId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, isLoaded, isSignedIn } = useUser();
  const tokenReady = useClerkTokenReady();
  const { toast } = useToast();
  const {
    accepted: guidelinesAccepted,
    gateOpen,
    setGateOpen,
    pendingActionLabel,
    acceptPolicies,
    isAccepting,
    requirePolicyAcceptance,
    isSuspended,
    suspensionReason,
  } = usePolicyAcceptance();

  // Lobby state (when visiting /meet without :roomId)
  const [joinInput, setJoinInput] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);
  const [joinedCommunities, setJoinedCommunities] = useState<CommunityOption[]>([]);
  const [loadingCommunities, setLoadingCommunities] = useState(false);
  const preselectCommunityId = searchParams.get("community") || "";
  const [selectedCommunityId, setSelectedCommunityId] = useState(preselectCommunityId);
  const [creatingLobbyRoom, setCreatingLobbyRoom] = useState(false);

  // Community-scoped room access check
  const [roomMeta, setRoomMeta] = useState<MeetRoomMeta | null>(null);
  const [roomAccessState, setRoomAccessState] = useState<
    "idle" | "loading" | "allowed" | "denied" | "schema_missing"
  >("idle");

  // Room state
  const isAudioDefault = searchParams.get("mode") === "audio";
  const [stage, setStage] = useState<"lobby" | "joined">("lobby");
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(!isAudioDefault);
  const [handRaised, setHandRaised] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [requestingMedia, setRequestingMedia] = useState(false);
  const [audioAutoplayBlocked, setAudioAutoplayBlocked] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Hardware devices & browser permission states
  const [micPermission, setMicPermission] = useState<PermissionChoiceState>("unknown");
  const [camPermission, setCamPermission] = useState<PermissionChoiceState>("unknown");
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [videoInputs, setVideoInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>("default");
  const [selectedCamId, setSelectedCamId] = useState<string>("default");
  const [selectedSpeakerId, setSelectedSpeakerId] = useState<string>("default");
  const [noiseSuppression, setNoiseSuppression] = useState(true);
  const [echoCancellation, setEchoCancellation] = useState(true);
  const [autoGainControl, setAutoGainControl] = useState(true);

  const [participants, setParticipants] = useState<Record<string, MeetParticipant>>({});
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [pinnedUserId, setPinnedUserId] = useState<string | null>(null);

  const [sideDrawer, setSideDrawer] = useState<"chat" | "people" | "settings" | "info" | null>(
    null,
  );
  const [chatMessages, setChatMessages] = useState<MeetChatItem[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [reactionBursts, setReactionBursts] = useState<MeetReactionBurst[]>([]);
  const [captionsOn, setCaptionsOn] = useState(false);
  const [captionLines, setCaptionLines] = useState<MeetCaptionLine[]>([]);

  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const pcsRef = useRef<Record<string, RTCPeerConnection>>({});
  const pendingIceRef = useRef<Record<string, RTCIceCandidateInit[]>>({});
  const makingOfferRef = useRef<Record<string, boolean>>({});
  const ignoreOfferRef = useRef<Record<string, boolean>>({});
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const captionsOnRef = useRef(captionsOn);
  captionsOnRef.current = captionsOn;

  const userId = user?.id ?? "";
  const displayName =
    user?.fullName || user?.username || user?.primaryEmailAddress?.emailAddress || "Member";
  const avatarUrl = user?.imageUrl || "";

  // Latest presence metadata stored in a ref so toggling mic/cam/hand/screen NEVER tears down the WebRTC channel!
  const presenceMetaRef = useRef<MeetParticipant>({
    user_id: userId,
    display_name: displayName,
    avatar_url: avatarUrl,
    micOn,
    camOn,
    handRaised,
    screenSharing,
    joinedAt: new Date().toISOString(),
  });
  presenceMetaRef.current = {
    user_id: userId,
    display_name: displayName,
    avatar_url: avatarUrl,
    micOn,
    camOn,
    handRaised,
    screenSharing,
    joinedAt: presenceMetaRef.current.joinedAt || new Date().toISOString(),
  };

  const cleanRoomCode = useMemo(
    () => (roomId ? roomId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) : ""),
    [roomId],
  );

  const shareUrl = useMemo(
    () =>
      cleanRoomCode ? buildAppShareUrl(`/meet/${cleanRoomCode}`) : buildDefaultMeetingUrl(),
    [cleanRoomCode],
  );

  const isInIframe = useMemo(() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  }, []);

  const frameBlocksCameraOrMic = useMemo(() => {
    try {
      const docWithPolicy = document as DocumentWithPolicy;
      if (typeof docWithPolicy.featurePolicy?.allowsFeature === "function") {
        const camAllowed = docWithPolicy.featurePolicy.allowsFeature("camera");
        const micAllowed = docWithPolicy.featurePolicy.allowsFeature("microphone");
        return !camAllowed || !micAllowed;
      }
    } catch {
      /* ignore */
    }
    return false;
  }, []);

  const localPreviewLevel = useAudioLevel(localStream, micOn);

  const refreshDeviceInventory = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mics = devices.filter((d) => d.kind === "audioinput");
      const cams = devices.filter((d) => d.kind === "videoinput");
      const speakers = devices.filter((d) => d.kind === "audiooutput");
      setAudioInputs(mics);
      setVideoInputs(cams);
      setAudioOutputs(speakers);

      if (mics.length > 0 && selectedMicId === "default" && mics[0].deviceId) {
        setSelectedMicId(mics[0].deviceId);
      }
      if (cams.length > 0 && selectedCamId === "default" && cams[0].deviceId) {
        setSelectedCamId(cams[0].deviceId);
      }
      if (speakers.length > 0 && selectedSpeakerId === "default" && speakers[0].deviceId) {
        setSelectedSpeakerId(speakers[0].deviceId);
      }
    } catch {
      /* ignore */
    }
  }, [selectedMicId, selectedCamId, selectedSpeakerId]);

  const queryBrowserPermissions = useCallback(async () => {
    if (!navigator.permissions?.query) return;
    try {
      const micStatus = await navigator.permissions.query({
        name: "microphone" as PermissionName,
      });
      setMicPermission(micStatus.state);
      micStatus.onchange = () => setMicPermission(micStatus.state);
    } catch {
      /* Safari/Firefox may not support microphone permission query */
    }
    try {
      const camStatus = await navigator.permissions.query({
        name: "camera" as PermissionName,
      });
      setCamPermission(camStatus.state);
      camStatus.onchange = () => setCamPermission(camStatus.state);
    } catch {
      /* Safari/Firefox may not support camera permission query */
    }
  }, []);

  useEffect(() => {
    void queryBrowserPermissions();
    void refreshDeviceInventory();
    if (!navigator.mediaDevices?.addEventListener) return;
    const onDeviceChange = () => {
      void refreshDeviceInventory();
    };
    navigator.mediaDevices.addEventListener("devicechange", onDeviceChange);
    return () => {
      navigator.mediaDevices.removeEventListener("devicechange", onDeviceChange);
    };
  }, [queryBrowserPermissions, refreshDeviceInventory]);

  const stopAllMedia = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        /* ignore */
      }
      recognitionRef.current = null;
    }
    setLocalStream(null);
    setScreenSharing(false);
    setCaptionsOn(false);
  }, []);

  const closeAllPeers = useCallback(() => {
    for (const pc of Object.values(pcsRef.current)) {
      try {
        pc.close();
      } catch {
        /* ignore */
      }
    }
    pcsRef.current = {};
    pendingIceRef.current = {};
    makingOfferRef.current = {};
    ignoreOfferRef.current = {};
    setRemoteStreams({});
  }, []);

  // Helper to sync presence metadata without recreating the channel
  const broadcastPresence = useCallback((overrides?: Partial<MeetParticipant>) => {
    const ch = channelRef.current;
    if (!ch || !presenceMetaRef.current.user_id) return;
    const nextMeta = { ...presenceMetaRef.current, ...overrides };
    presenceMetaRef.current = nextMeta;
    void ch.track(nextMeta);
  }, []);

  // Renegotiate with a peer whenever a track is newly added/replaced mid-call
  const sendOfferToPeer = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const ch = channelRef.current;
    const myId = presenceMetaRef.current.user_id;
    if (!ch || !myId) return;
    try {
      makingOfferRef.current[peerId] = true;
      const offer = await pc.createOffer();
      if (pc.signalingState !== "stable") return;
      await pc.setLocalDescription(offer);
      await ch.send({
        type: "broadcast",
        event: "webrtc:offer",
        payload: { from: myId, to: peerId, sdp: pc.localDescription },
      });
    } catch (err) {
      console.warn("[MeetRoom] renegotiate offer failed", err);
    } finally {
      makingOfferRef.current[peerId] = false;
    }
  }, []);

  const findSenderByKind = (pc: RTCPeerConnection, kind: "audio" | "video") =>
    pc
      .getTransceivers()
      .find((t) => t.receiver.track?.kind === kind || t.sender.track?.kind === kind)?.sender ??
    pc.getSenders().find((s) => s.track?.kind === kind);

  // Sync localStreamRef tracks onto every active RTCPeerConnection and trigger renegotiation if a sender was newly added
  const syncTracksToPeers = useCallback(async () => {
    const activeVideoTrack =
      screenStreamRef.current?.getVideoTracks()[0] ??
      localStreamRef.current?.getVideoTracks()[0] ??
      null;
    const activeAudioTrack = localStreamRef.current?.getAudioTracks()[0] ?? null;
    const combinedStream = localStreamRef.current ?? screenStreamRef.current ?? new MediaStream();

    for (const [peerId, pc] of Object.entries(pcsRef.current)) {
      let needsNegotiation = false;

      if (activeAudioTrack) {
        const audioSender = findSenderByKind(pc, "audio");
        if (audioSender) {
          if (audioSender.track !== activeAudioTrack) {
            await audioSender.replaceTrack(activeAudioTrack);
          }
        } else {
          pc.addTrack(activeAudioTrack, combinedStream);
          needsNegotiation = true;
        }
      }

      const videoSender = findSenderByKind(pc, "video");
      if (activeVideoTrack) {
        if (videoSender) {
          if (videoSender.track !== activeVideoTrack) {
            await videoSender.replaceTrack(activeVideoTrack);
          }
        } else {
          pc.addTrack(
            activeVideoTrack,
            screenStreamRef.current ?? localStreamRef.current ?? combinedStream,
          );
          needsNegotiation = true;
        }
      } else if (videoSender && videoSender.track) {
        await videoSender.replaceTrack(null);
      }

      if (needsNegotiation && stage === "joined") {
        await sendOfferToPeer(peerId, pc);
      }
    }
  }, [sendOfferToPeer, stage]);

  // Build constraints honoring selected devices & audio processing toggles
  const buildAudioConstraint = useCallback(
    (
      micDeviceId?: string,
      audioOverrides?: {
        echoCancellation?: boolean;
        noiseSuppression?: boolean;
        autoGainControl?: boolean;
      },
    ): MediaTrackConstraints => {
      const id = micDeviceId ?? selectedMicId;
      return {
        ...(id && id !== "default" ? { deviceId: { exact: id } } : {}),
        echoCancellation: audioOverrides?.echoCancellation ?? echoCancellation,
        noiseSuppression: audioOverrides?.noiseSuppression ?? noiseSuppression,
        autoGainControl: audioOverrides?.autoGainControl ?? autoGainControl,
      };
    },
    [selectedMicId, echoCancellation, noiseSuppression, autoGainControl],
  );

  const buildVideoConstraint = useCallback(
    (camDeviceId?: string): MediaTrackConstraints => {
      const id = camDeviceId ?? selectedCamId;
      return {
        ...(id && id !== "default" ? { deviceId: { exact: id } } : {}),
        width: { ideal: 1280 },
        height: { ideal: 720 },
        facingMode: id && id !== "default" ? undefined : "user",
      };
    },
    [selectedCamId],
  );

  // Request camera and/or microphone with resilient fallback so partial hardware still works
  const acquireMediaPermissions = useCallback(
    async ({
      wantAudio = true,
      wantVideo = true,
      micDeviceId,
      camDeviceId,
      audioOverrides,
      silent = false,
    }: {
      wantAudio?: boolean;
      wantVideo?: boolean;
      micDeviceId?: string;
      camDeviceId?: string;
      audioOverrides?: {
        echoCancellation?: boolean;
        noiseSuppression?: boolean;
        autoGainControl?: boolean;
      };
      silent?: boolean;
    } = {}) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaNotice(
          "Camera and microphone access requires a modern HTTPS browser. You can still use in-call chat.",
        );
        return null;
      }

      setRequestingMedia(true);
      try {
        const audioConstraint = wantAudio
          ? buildAudioConstraint(micDeviceId, audioOverrides)
          : false;
        const videoConstraint = wantVideo ? buildVideoConstraint(camDeviceId) : false;

        let acquiredAudioTrack: MediaStreamTrack | null = null;
        let acquiredVideoTrack: MediaStreamTrack | null = null;
        let lastErrorName = "";

        if (audioConstraint && videoConstraint) {
          try {
            const combined = await navigator.mediaDevices.getUserMedia({
              audio: audioConstraint,
              video: videoConstraint,
            });
            acquiredAudioTrack = combined.getAudioTracks()[0] ?? null;
            acquiredVideoTrack = combined.getVideoTracks()[0] ?? null;
          } catch (err) {
            lastErrorName = err instanceof DOMException ? err.name : "";
          }
        }

        // Independent fallbacks so missing camera doesn't block mic (and vice versa!)
        if (wantAudio && !acquiredAudioTrack) {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({
              audio: buildAudioConstraint(micDeviceId, audioOverrides),
              video: false,
            });
            acquiredAudioTrack = audioOnly.getAudioTracks()[0] ?? null;
          } catch (err) {
            lastErrorName = err instanceof DOMException ? err.name : lastErrorName;
          }
        }

        if (wantVideo && !acquiredVideoTrack) {
          try {
            const videoOnly = await navigator.mediaDevices.getUserMedia({
              audio: false,
              video: buildVideoConstraint(camDeviceId),
            });
            acquiredVideoTrack = videoOnly.getVideoTracks()[0] ?? null;
          } catch (err) {
            lastErrorName = err instanceof DOMException ? err.name : lastErrorName;
          }
        }

        // Preserve any previous working tracks for whichever kind wasn't re-requested
        const prevStream = localStreamRef.current;
        const finalTracks: MediaStreamTrack[] = [];

        if (acquiredAudioTrack) {
          prevStream?.getAudioTracks().forEach((t) => t.stop());
          acquiredAudioTrack.enabled = micOn;
          finalTracks.push(acquiredAudioTrack);
        } else if (!wantAudio && prevStream?.getAudioTracks()[0]) {
          finalTracks.push(prevStream.getAudioTracks()[0]);
        }

        if (acquiredVideoTrack) {
          prevStream?.getVideoTracks().forEach((t) => t.stop());
          acquiredVideoTrack.enabled = camOn;
          finalTracks.push(acquiredVideoTrack);
        } else if (!wantVideo && prevStream?.getVideoTracks()[0]) {
          finalTracks.push(prevStream.getVideoTracks()[0]);
        }

        const nextStream = finalTracks.length > 0 ? new MediaStream(finalTracks) : null;
        localStreamRef.current = nextStream;
        setLocalStream(
          screenStreamRef.current ? new MediaStream(screenStreamRef.current.getTracks()) : nextStream,
        );

        const hasAudio = Boolean(nextStream?.getAudioTracks().length);
        const hasVideo = Boolean(nextStream?.getVideoTracks().length);

        if (hasAudio && wantAudio) {
          setMicOn((prev) => prev || true);
          if (acquiredAudioTrack) acquiredAudioTrack.enabled = true;
        } else if (wantAudio && !hasAudio) {
          setMicOn(false);
        }

        if (hasVideo && wantVideo) {
          setCamOn(true);
          if (acquiredVideoTrack) acquiredVideoTrack.enabled = true;
        } else if (wantVideo && !hasVideo) {
          setCamOn(false);
        }

        if ((wantAudio && !hasAudio) || (wantVideo && !hasVideo)) {
          if (lastErrorName === "NotAllowedError" || lastErrorName === "PermissionDeniedError") {
            setMediaNotice(
              frameBlocksCameraOrMic
                ? "The embedded preview window restricts camera/mic access. Click 'Open in New Tab' to allow all permissions."
                : !hasAudio && !hasVideo
                  ? "Camera and microphone permissions are blocked. Allow them in your browser address bar, then click 'Allow Camera & Mic'."
                  : !hasVideo
                    ? "Camera permission was denied or blocked — joined with microphone audio."
                    : "Microphone permission was denied or blocked — camera is active without audio.",
            );
          } else if (lastErrorName === "NotReadableError") {
            setMediaNotice(
              "Your camera or microphone is currently in use by another app or browser tab.",
            );
          } else if (!hasAudio && !hasVideo) {
            setMediaNotice(
              "No working microphone or camera was detected. Check device connection and click Retry.",
            );
          } else if (wantVideo && !hasVideo) {
            setMediaNotice("Camera unavailable — joined with microphone voice audio.");
          } else if (wantAudio && !hasAudio) {
            setMediaNotice("Microphone unavailable — camera preview is active.");
          }
        } else {
          setMediaNotice(null);
          if (!silent) {
            toast({
              title: "Permissions enabled",
              description: "Camera and microphone are connected and ready.",
            });
          }
        }

        await Promise.all([queryBrowserPermissions(), refreshDeviceInventory()]);
        await syncTracksToPeers();
        if (stage === "joined") {
          broadcastPresence({
            micOn: hasAudio,
            camOn: hasVideo,
          });
        }
        return nextStream;
      } finally {
        setRequestingMedia(false);
      }
    },
    [
      buildAudioConstraint,
      buildVideoConstraint,
      camOn,
      micOn,
      frameBlocksCameraOrMic,
      queryBrowserPermissions,
      refreshDeviceInventory,
      syncTracksToPeers,
      stage,
      broadcastPresence,
      toast,
    ],
  );

  // Load user's active communities/groups using flat queries (matches MyCommunities)
  useEffect(() => {
    if (!isLoaded || !isSignedIn || !userId || !tokenReady) return;
    let active = true;
    setLoadingCommunities(true);

    (async () => {
      try {
        const [ownedRes, memberRes] = await Promise.all([
          supabase.from("communities").select("id, name, is_hidden").eq("admin_user_id", userId),
          supabase.from("community_members").select("community_id").eq("user_id", userId),
        ]);

        let ownedRows = ownedRes.data as Array<{ id: string; name: string; is_hidden?: boolean | null }> | null;
        if (ownedRes.error) {
          const retryOwned = await supabase
            .from("communities")
            .select("id, name")
            .eq("admin_user_id", userId);
          ownedRows = (retryOwned.data ?? []).map((r) => ({ ...r, is_hidden: false }));
        }
        const memberRows = memberRes.data;

        const map = new Map<string, CommunityOption>();
        for (const c of ownedRows ?? []) {
          if (c && !c.is_hidden) {
            map.set(c.id, { id: c.id, name: c.name });
          }
        }

        const memberIds = Array.from(
          new Set(
            (memberRows ?? [])
              .map((m) => m.community_id)
              .filter((cid): cid is string => Boolean(cid) && !map.has(cid)),
          ),
        );

        if (memberIds.length > 0) {
          const { data: initialMemberComms, error: commsErr } = await supabase
            .from("communities")
            .select("id, name, is_hidden")
            .in("id", memberIds);

          let memberComms = initialMemberComms;
          if (commsErr) {
            const retry = await supabase
              .from("communities")
              .select("id, name")
              .in("id", memberIds);
            memberComms = (retry.data ?? []).map((r) => ({ ...r, is_hidden: false }));
          }

          for (const c of memberComms ?? []) {
            if (c?.id && c.name && !c.is_hidden) {
              map.set(c.id, { id: c.id, name: c.name });
            }
          }
        }

        if (!active) return;

        const list = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
        setJoinedCommunities(list);
        setSelectedCommunityId((prev) => {
          if (preselectCommunityId && list.some((c) => c.id === preselectCommunityId)) {
            return preselectCommunityId;
          }
          if (prev && list.some((c) => c.id === prev)) return prev;
          return list[0]?.id ?? "";
        });
      } finally {
        if (active) setLoadingCommunities(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [isLoaded, isSignedIn, userId, tokenReady, preselectCommunityId]);

  // Verify room belongs to an active community the user is a member of
  useEffect(() => {
    if (!cleanRoomCode) {
      setRoomMeta(null);
      setRoomAccessState("idle");
      return;
    }
    if (!isLoaded || !isSignedIn || !userId || !tokenReady) {
      setRoomAccessState("loading");
      return;
    }

    let active = true;
    setRoomAccessState("loading");

    (async () => {
      const { data, error } = await supabase
        .from("meet_rooms")
        .select("id, community_id, title, call_type, created_by")
        .eq("id", cleanRoomCode)
        .maybeSingle();

      if (!active) return;

      if (error) {
        if (isMissingRelationError(error)) {
          setRoomMeta(null);
          setRoomAccessState("schema_missing");
        } else {
          setRoomMeta(null);
          setRoomAccessState("denied");
        }
        return;
      }

      if (!data) {
        setRoomMeta(null);
        setRoomAccessState("denied");
        return;
      }

      let commName: string | null = null;
      if (data.community_id) {
        const { data: commRow } = await supabase
          .from("communities")
          .select("name")
          .eq("id", data.community_id)
          .maybeSingle();
        commName = commRow?.name ?? null;
      }

      if (!active) return;

      const callTypeValue = data.call_type === "audio" ? "audio" : "video";
      setRoomMeta({
        id: data.id,
        community_id: data.community_id,
        title: data.title,
        call_type: callTypeValue,
        created_by: data.created_by,
        community_name: commName,
      });
      if (callTypeValue === "audio") {
        setCamOn(false);
      }
      setRoomAccessState("allowed");
    })();

    return () => {
      active = false;
    };
  }, [cleanRoomCode, isLoaded, isSignedIn, userId, tokenReady]);

  // Initialize local camera/mic preview only after community room access is verified
  useEffect(() => {
    if (
      !cleanRoomCode ||
      !isLoaded ||
      !isSignedIn ||
      isSuspended ||
      (roomAccessState !== "allowed" && roomAccessState !== "schema_missing")
    ) {
      return;
    }
    let cancelled = false;

    (async () => {
      await acquireMediaPermissions({
        wantAudio: true,
        wantVideo: !isAudioDefault && roomMeta?.call_type !== "audio",
        silent: true,
      });
      if (cancelled) {
        stopAllMedia();
      }
    })();

    return () => {
      cancelled = true;
      stopAllMedia();
      closeAllPeers();
    };
    // Run when verified access is granted or room changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanRoomCode, isLoaded, isSignedIn, isAudioDefault, roomAccessState, isSuspended]);

  // Call duration clock when joined
  useEffect(() => {
    if (stage !== "joined") {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [stage]);

  // Create or get RTCPeerConnection for a peer with polite-peer renegotiation
  const getOrCreatePeerConnection = useCallback(
    (peerId: string) => {
      if (pcsRef.current[peerId]) return pcsRef.current[peerId];

      const pc = new RTCPeerConnection({
        iceServers: ICE_SERVERS,
        iceCandidatePoolSize: 4,
      });
      pcsRef.current[peerId] = pc;

      const stream = localStreamRef.current;
      if (stream) {
        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream);
        }
      }
      if (screenStreamRef.current) {
        const screenTrack = screenStreamRef.current.getVideoTracks()[0];
        const sender = findSenderByKind(pc, "video");
        if (screenTrack) {
          if (sender) void sender.replaceTrack(screenTrack);
          else pc.addTrack(screenTrack, screenStreamRef.current);
        }
      }

      pc.onnegotiationneeded = async () => {
        if (stage !== "joined") return;
        await sendOfferToPeer(peerId, pc);
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && channelRef.current) {
          void channelRef.current.send({
            type: "broadcast",
            event: "webrtc:ice",
            payload: {
              from: presenceMetaRef.current.user_id,
              to: peerId,
              candidate: event.candidate.toJSON(),
            },
          });
        }
      };

      pc.ontrack = (event) => {
        const [incomingStream] = event.streams;
        if (incomingStream) {
          setRemoteStreams((prev) => ({
            ...prev,
            [peerId]: new MediaStream(incomingStream.getTracks()),
          }));
        } else {
          setRemoteStreams((prev) => {
            const existing = prev[peerId] ?? new MediaStream();
            if (!existing.getTracks().some((t) => t.id === event.track.id)) {
              existing.addTrack(event.track);
            }
            return { ...prev, [peerId]: new MediaStream(existing.getTracks()) };
          });
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === "failed") {
          try {
            pc.restartIce();
          } catch {
            /* ignore */
          }
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "closed") {
          setRemoteStreams((prev) => {
            const copy = { ...prev };
            delete copy[peerId];
            return copy;
          });
        }
      };

      return pc;
    },
    [sendOfferToPeer, stage],
  );

  // Realtime WebRTC Signaling + Presence when joined in a room (NO dependency on micOn/camOn/handRaised!)
  useEffect(() => {
    if (stage !== "joined" || !cleanRoomCode || !userId || !tokenReady) return;

    const channel = supabase.channel(`ideahub-meet:${cleanRoomCode}`, {
      config: { presence: { key: userId } },
    });
    channelRef.current = channel;

    const handleSync = async () => {
      const state = channel.presenceState<MeetParticipant>();
      const nextMap: Record<string, MeetParticipant> = {};
      for (const [key, list] of Object.entries(state)) {
        const latest = list[list.length - 1];
        if (latest?.user_id && latest.user_id !== userId) {
          nextMap[latest.user_id] = latest;
        } else if (key && key !== userId && latest) {
          nextMap[key] = latest;
        }
      }
      setParticipants(nextMap);

      // Clean up peers who left
      for (const existingId of Object.keys(pcsRef.current)) {
        if (!nextMap[existingId]) {
          try {
            pcsRef.current[existingId].close();
          } catch {
            /* ignore */
          }
          delete pcsRef.current[existingId];
          delete pendingIceRef.current[existingId];
          delete makingOfferRef.current[existingId];
          delete ignoreOfferRef.current[existingId];
          setRemoteStreams((prev) => {
            const copy = { ...prev };
            delete copy[existingId];
            return copy;
          });
          setPinnedUserId((curr) => (curr === existingId ? null : curr));
        }
      }

      // Deterministic initiator rule prevents initial offer collision
      for (const peerId of Object.keys(nextMap)) {
        if (!pcsRef.current[peerId] && userId < peerId) {
          const pc = getOrCreatePeerConnection(peerId);
          // Ensure audio/video transceivers exist even if initiating without local cam/mic!
          if (pc.getTransceivers().length === 0) {
            pc.addTransceiver("audio", { direction: "sendrecv" });
            pc.addTransceiver("video", { direction: "sendrecv" });
          }
          await sendOfferToPeer(peerId, pc);
        }
      }
    };

    channel
      .on("presence", { event: "sync" }, () => void handleSync())
      .on("presence", { event: "join" }, () => void handleSync())
      .on("presence", { event: "leave" }, () => void handleSync())
      .on("broadcast", { event: "webrtc:offer" }, async ({ payload }) => {
        const msg = payload as { from?: string; to?: string; sdp?: RTCSessionDescriptionInit };
        if (!msg?.from || msg.to !== userId || !msg.sdp) return;
        const peerId = msg.from;
        const pc = getOrCreatePeerConnection(peerId);
        const isPolite = userId > peerId;

        try {
          const offerCollision =
            Boolean(makingOfferRef.current[peerId]) || pc.signalingState !== "stable";
          const ignoreOffer = !isPolite && offerCollision;
          ignoreOfferRef.current[peerId] = ignoreOffer;
          if (ignoreOffer) return;

          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          const queued = pendingIceRef.current[peerId] ?? [];
          for (const ice of queued) {
            await pc.addIceCandidate(new RTCIceCandidate(ice));
          }
          pendingIceRef.current[peerId] = [];

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await channel.send({
            type: "broadcast",
            event: "webrtc:answer",
            payload: { from: userId, to: peerId, sdp: pc.localDescription },
          });
        } catch (err) {
          console.warn("[MeetRoom] handle offer failed", err);
        }
      })
      .on("broadcast", { event: "webrtc:answer" }, async ({ payload }) => {
        const msg = payload as { from?: string; to?: string; sdp?: RTCSessionDescriptionInit };
        if (!msg?.from || msg.to !== userId || !msg.sdp) return;
        const pc = pcsRef.current[msg.from];
        if (!pc) return;
        try {
          if (pc.signalingState === "have-local-offer") {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            const queued = pendingIceRef.current[msg.from] ?? [];
            for (const ice of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(ice));
            }
            pendingIceRef.current[msg.from] = [];
          }
        } catch (err) {
          console.warn("[MeetRoom] handle answer failed", err);
        }
      })
      .on("broadcast", { event: "webrtc:ice" }, async ({ payload }) => {
        const msg = payload as { from?: string; to?: string; candidate?: RTCIceCandidateInit };
        if (!msg?.from || msg.to !== userId || !msg.candidate) return;
        const pc = getOrCreatePeerConnection(msg.from);
        if (pc.remoteDescription) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
          } catch {
            if (!ignoreOfferRef.current[msg.from]) {
              /* ignore stale candidate */
            }
          }
        } else {
          pendingIceRef.current[msg.from] = [
            ...(pendingIceRef.current[msg.from] ?? []),
            msg.candidate,
          ];
        }
      })
      .on("broadcast", { event: "meet:chat" }, ({ payload }) => {
        const item = payload as MeetChatItem;
        if (!item?.id || !item.text) return;
        setChatMessages((prev) => (prev.some((m) => m.id === item.id) ? prev : [...prev, item]));
      })
      .on("broadcast", { event: "meet:reaction" }, ({ payload }) => {
        const item = payload as MeetReactionBurst;
        if (!item?.id || !item.emoji) return;
        setReactionBursts((prev) => [...prev.slice(-10), item]);
        window.setTimeout(() => {
          setReactionBursts((prev) => prev.filter((r) => r.id !== item.id));
        }, 2400);
      })
      .on("broadcast", { event: "meet:caption" }, ({ payload }) => {
        const line = payload as MeetCaptionLine;
        if (!line?.senderId || !line.text) return;
        setCaptionLines((prev) => {
          const filtered = prev.filter((c) => c.senderId !== line.senderId);
          return [...filtered.slice(-2), line];
        });
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          presenceMetaRef.current.joinedAt = new Date().toISOString();
          await channel.track(presenceMetaRef.current);
        }
      });

    return () => {
      channelRef.current = null;
      void supabase.removeChannel(channel);
      closeAllPeers();
      setParticipants({});
    };
  }, [
    stage,
    cleanRoomCode,
    userId,
    tokenReady,
    getOrCreatePeerConnection,
    sendOfferToPeer,
    closeAllPeers,
  ]);

  // Clear stale caption lines after 5 seconds
  useEffect(() => {
    if (captionLines.length === 0) return;
    const timer = window.setInterval(() => {
      const cutoff = Date.now() - 5000;
      setCaptionLines((prev) => prev.filter((c) => c.updatedAt > cutoff));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [captionLines.length]);

  const toggleMic = useCallback(async () => {
    const next = !micOn;
    const existingAudio = localStreamRef.current?.getAudioTracks() ?? [];
    if (next && existingAudio.length === 0) {
      await acquireMediaPermissions({ wantAudio: true, wantVideo: false, silent: false });
      return;
    }

    setMicOn(next);
    existingAudio.forEach((t) => {
      t.enabled = next;
    });
    if (stage === "joined") broadcastPresence({ micOn: next });
  }, [micOn, acquireMediaPermissions, stage, broadcastPresence]);

  const toggleCam = useCallback(async () => {
    const next = !camOn;

    if (!next) {
      // Stop webcam track so hardware LED turns off cleanly like Google Meet
      if (localStreamRef.current) {
        const vTracks = localStreamRef.current.getVideoTracks();
        vTracks.forEach((t) => {
          t.stop();
          localStreamRef.current?.removeTrack(t);
        });
        setLocalStream(
          screenStreamRef.current
            ? new MediaStream(screenStreamRef.current.getTracks())
            : localStreamRef.current.getTracks().length > 0
              ? new MediaStream(localStreamRef.current.getTracks())
              : null,
        );
      }
      if (!screenSharing) {
        for (const pc of Object.values(pcsRef.current)) {
          const sender = findSenderByKind(pc, "video");
          if (sender) await sender.replaceTrack(null);
        }
      }
      setCamOn(false);
      if (stage === "joined") broadcastPresence({ camOn: false });
      return;
    }

    // Turning camera back ON: acquire fresh video track & renegotiate if needed
    await acquireMediaPermissions({ wantAudio: false, wantVideo: true, silent: true });
  }, [camOn, screenSharing, stage, broadcastPresence, acquireMediaPermissions]);

  const toggleScreenShare = async () => {
    if (screenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      await syncTracksToPeers();
      setLocalStream(
        localStreamRef.current ? new MediaStream(localStreamRef.current.getTracks()) : null,
      );
      setScreenSharing(false);
      broadcastPresence({ screenSharing: false });
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast({
        title: "Screen share unavailable",
        description:
          frameBlocksCameraOrMic
            ? "Screen sharing is blocked inside the embedded frame. Open the call in a new tab to share your screen."
            : "Your current browser does not support screen sharing.",
        variant: "destructive",
      });
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30 } },
        audio: true,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;
      screenStreamRef.current = displayStream;
      setLocalStream(displayStream);
      setScreenSharing(true);
      await syncTracksToPeers();
      broadcastPresence({ screenSharing: true });

      screenTrack.onended = () => {
        screenStreamRef.current = null;
        void syncTracksToPeers();
        setLocalStream(
          localStreamRef.current ? new MediaStream(localStreamRef.current.getTracks()) : null,
        );
        setScreenSharing(false);
        broadcastPresence({ screenSharing: false });
      };
    } catch (err) {
      const nameErr = err instanceof DOMException ? err.name : "";
      if (nameErr === "NotAllowedError") {
        toast({
          title: "Screen share cancelled or blocked",
          description: isInIframe
            ? "If your browser blocked screen capture inside the preview frame, open the call in a new tab."
            : "Allow screen recording permission when prompted to present.",
        });
      }
    }
  };

  const toggleHandRaise = () => {
    const next = !handRaised;
    setHandRaised(next);
    if (stage === "joined") broadcastPresence({ handRaised: next });
  };

  const sendQuickReaction = async (emoji: string) => {
    const burst: MeetReactionBurst = {
      id: crypto.randomUUID(),
      senderName: displayName,
      emoji,
    };
    setReactionBursts((prev) => [...prev.slice(-10), burst]);
    window.setTimeout(() => {
      setReactionBursts((prev) => prev.filter((r) => r.id !== burst.id));
    }, 2400);
    if (channelRef.current) {
      await channelRef.current.send({
        type: "broadcast",
        event: "meet:reaction",
        payload: burst,
      });
    }
  };

  const toggleCaptions = () => {
    if (captionsOn) {
      try {
        recognitionRef.current?.stop();
      } catch {
        /* ignore */
      }
      recognitionRef.current = null;
      setCaptionsOn(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      toast({
        title: "Live captions unavailable",
        description: "Your current browser does not support Speech Recognition for live captions.",
      });
      return;
    }

    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";
      rec.onresult = (ev) => {
        const result = ev.results[ev.resultIndex];
        const transcript = result?.[0]?.transcript?.trim();
        if (!transcript) return;
        const line: MeetCaptionLine = {
          id: crypto.randomUUID(),
          senderId: userId,
          senderName: displayName,
          text: transcript.slice(0, 220),
          updatedAt: Date.now(),
        };
        setCaptionLines((prev) => [...prev.filter((c) => c.senderId !== userId).slice(-2), line]);
        if (channelRef.current) {
          void channelRef.current.send({
            type: "broadcast",
            event: "meet:caption",
            payload: line,
          });
        }
      };
      rec.onerror = () => {
        setCaptionsOn(false);
      };
      rec.onend = () => {
        if (captionsOnRef.current) {
          try {
            rec.start();
          } catch {
            setCaptionsOn(false);
          }
        }
      };
      recognitionRef.current = rec;
      rec.start();
      setCaptionsOn(true);
    } catch {
      toast({
        title: "Could not start captions",
        description: "Make sure microphone permission is enabled first.",
      });
    }
  };

  const playTestTone = () => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
      window.setTimeout(() => {
        void ctx.close().catch(() => {
          /* ignore */
        });
      }, 450);
    } catch {
      /* ignore */
    }
  };

  const handleUnlockAutoplayAudio = () => {
    setAudioAutoplayBlocked(false);
    document.querySelectorAll("audio").forEach((el) => {
      void el.play().catch(() => {
        /* ignore */
      });
    });
  };

  // Keyboard shortcuts (M for mic, V for camera) inside a room when not typing
  useEffect(() => {
    if (!cleanRoomCode || !isSignedIn) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (ev.key === "m" || ev.key === "M") {
        ev.preventDefault();
        void toggleMic();
      } else if (ev.key === "v" || ev.key === "V") {
        ev.preventDefault();
        void toggleCam();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cleanRoomCode, isSignedIn, toggleMic, toggleCam]);

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedCode(true);
      toast({
        title: "IdeaHub Meet link copied",
        description: "Share this link inside a chat or calendar invite.",
      });
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      /* ignore */
    }
  };

  const { getToken: getMeetToken } = useAuth();
  const meetChatSafety = useLiveContentModeration({
    text: chatDraft,
    enabled: sideDrawer === "chat",
  });

  const handleSendInCallChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatDraft.trim();
    if (!text || !channelRef.current || !userId) return;
    const token = await getMeetToken();
    const safety = await verifyContentBeforeSend({ text, authToken: token });
    if (!safety.safe) {
      toast({
        title: "Message blocked",
        description: safety.reason || "Remove unwanted or disrespectful language before sending.",
        variant: "destructive",
      });
      return;
    }
    const item: MeetChatItem = {
      id: crypto.randomUUID(),
      senderId: userId,
      senderName: displayName,
      text: text.slice(0, 500),
      createdAt: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, item]);
    setChatDraft("");
    await channelRef.current.send({
      type: "broadcast",
      event: "meet:chat",
      payload: item,
    });
  };

  const handleLeaveCall = () => {
    stopAllMedia();
    closeAllPeers();
    setStage("lobby");
    navigate("/messages");
  };

  const handleJoinFromLobby = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = joinInput.trim();
    if (!raw) return;
    let code = raw;
    try {
      if (raw.includes("/meet/")) {
        const parsed = new URL(raw.startsWith("http") ? raw : `https://x.local${raw}`);
        const match = parsed.pathname.match(/\/meet\/([a-zA-Z0-9_-]+)/);
        if (match?.[1]) code = match[1];
      }
    } catch {
      /* treat raw as code */
    }
    const sanitized = code.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
    if (sanitized) navigate(`/meet/${sanitized}`);
  };

  if (!isLoaded) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="w-5 h-5 animate-spin text-primary" /> Loading IdeaHub Meet…
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <Header />
        <main className="flex-1 container mx-auto max-w-lg px-4 py-16">
          <Card>
            <CardContent className="py-10 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <Video className="w-6 h-6" />
              </div>
              <h1 className="text-xl font-bold">Sign in to join IdeaHub Meet</h1>
              <p className="text-sm text-muted-foreground">
                IdeaHub Meet rooms are private to signed-in IdeaHub+ members.
              </p>
              <Link to="/sign-in">
                <Button>Sign in to continue</Button>
              </Link>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  const handleCreateLobbyMeet = async () => {
    if (isSuspended) {
      toast({
        title: "Account suspended",
        description: suspensionReason || "Suspended accounts cannot start community calls.",
        variant: "destructive",
      });
      return;
    }

    const chosenCommunity = joinedCommunities.find((c) => c.id === selectedCommunityId) ?? null;
    if (!chosenCommunity) {
      toast({
        title: "Join a community first",
        description: "Meetings and voice calls can only be created inside a community you belong to.",
        variant: "destructive",
      });
      return;
    }

    await requirePolicyAcceptance("start a community IdeaHub Meet", async () => {
      setCreatingLobbyRoom(true);
      try {
        const code = generateMeetRoomCode(chosenCommunity.id);
        const roomTitle = `${chosenCommunity.name} Meet`.slice(0, 140);
        let { error } = await supabase.rpc("create_community_meet_room", {
          p_room_id: code,
          p_community_id: chosenCommunity.id,
          p_title: roomTitle,
          p_call_type: "video",
        });

        if (error && (error.code === "PGRST202" || error.code === "42883") && userId) {
          const direct = await supabase.from("meet_rooms").upsert({
            id: code,
            community_id: chosenCommunity.id,
            title: roomTitle,
            call_type: "video",
            created_by: userId,
          } as never);
          error = direct.error;
        }

        if (error && !isMissingRelationError(error)) {
          throw error;
        }
        navigate(`/meet/${code}`);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : typeof (err as { message?: unknown })?.message === "string"
              ? String((err as { message: string }).message)
              : "Please try again.";
        toast({
          title: "Could not start IdeaHub Meet",
          description: msg,
          variant: "destructive",
        });
      } finally {
        setCreatingLobbyRoom(false);
      }
    });
  };

  // Case A: Standalone /meet launcher lobby (no :roomId yet)
  if (!cleanRoomCode) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <Header />
        <main className="flex-1 container mx-auto max-w-5xl px-4 py-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-full">
                <Video className="w-3.5 h-3.5" /> IdeaHub Meet · Community-Scoped
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground leading-tight">
                Video calls and study meetings inside your communities.
              </h1>
              <p className="text-base text-muted-foreground max-w-xl">
                Start an HD video or voice room strictly for members of your chosen community, protected by IdeaHub+ Community Guidelines.
              </p>

              {/* Community Selector */}
              <div className="max-w-md space-y-2">
                <Label htmlFor="lobby-community-select" className="text-xs font-medium text-muted-foreground">
                  Select community for this meeting
                </Label>
                {loadingCommunities ? (
                  <div className="h-10 px-3 rounded-md border border-border bg-muted/40 flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="w-4 h-4 animate-spin" /> Loading your communities…
                  </div>
                ) : joinedCommunities.length === 0 ? (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-1.5">
                    <p className="font-semibold text-amber-700 dark:text-amber-300">
                      Join a community to host or join calls
                    </p>
                    <p className="text-muted-foreground">
                      IdeaHub Meet rooms and voice calls only work inside communities you belong to.{" "}
                      <Link to="/explore" className="text-primary underline font-medium">
                        Explore communities
                      </Link>
                    </p>
                  </div>
                ) : (
                  <Select value={selectedCommunityId} onValueChange={setSelectedCommunityId}>
                    <SelectTrigger id="lobby-community-select" className="h-11">
                      <SelectValue placeholder="Choose a community" />
                    </SelectTrigger>
                    <SelectContent>
                      {joinedCommunities.map((comm) => (
                        <SelectItem key={comm.id} value={comm.id}>
                          {comm.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <Button
                  size="lg"
                  disabled={
                    creatingLobbyRoom ||
                    loadingCommunities ||
                    joinedCommunities.length === 0 ||
                    isSuspended
                  }
                  className="gap-2 bg-[#00a884] hover:bg-[#008f6f] text-white"
                  onClick={() => void handleCreateLobbyMeet()}
                >
                  {creatingLobbyRoom ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Video className="w-4 h-4" />
                  )}
                  New IdeaHub Meet
                </Button>

                <form onSubmit={handleJoinFromLobby} className="flex items-center gap-2 flex-1 max-w-md">
                  <div className="relative flex-1">
                    <Link2 className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={joinInput}
                      onChange={(e) => setJoinInput(e.target.value)}
                      placeholder="Enter community room code or link..."
                      className="pl-9 h-11"
                    />
                  </div>
                  <Button type="submit" variant="outline" className="h-11" disabled={!joinInput.trim()}>
                    Join
                  </Button>
                </form>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" /> Same-community &amp; Guidelines enforced
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MonitorUp className="w-4 h-4 text-primary" /> Screen sharing &amp; live captions
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-primary" /> Google Calendar &amp; .ics ready
                </span>
              </div>
            </div>

            <div className="lg:col-span-5">
              <Card className="overflow-hidden border-border/80 shadow-md">
                <CardContent className="p-6 space-y-4 bg-gradient-to-br from-emerald-500/10 via-background to-primary/5">
                  <div className="aspect-video rounded-xl bg-[#202124] text-white flex flex-col items-center justify-center p-6 text-center space-y-3 border border-white/10">
                    <div className="w-14 h-14 rounded-2xl bg-[#00a884]/20 text-[#25D366] flex items-center justify-center">
                      <Video className="w-7 h-7" />
                    </div>
                    <p className="font-semibold text-sm">IdeaHub Meet Studio</p>
                    <p className="text-xs text-white/70 max-w-xs">
                      Calls only connect members who belong to the same community and accept Community Guidelines.
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Need to check Community Guidelines?</span>
                    <Link to="/messages?channel=guidelines" className="text-primary font-medium hover:underline">
                      Open Guidelines Group →
                    </Link>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </main>

        <PolicyAcceptanceDialog
          open={gateOpen}
          onOpenChange={setGateOpen}
          actionLabel={pendingActionLabel}
          isSubmitting={isAccepting}
          onAccept={acceptPolicies}
        />
      </div>
    );
  }

  // Room access verification gates
  if (roomAccessState === "loading" || roomAccessState === "idle") {
    return (
      <div className="min-h-screen bg-[#202124] text-white flex flex-col items-center justify-center gap-3 px-4 text-center">
        <Loader2 className="w-7 h-7 animate-spin text-[#25D366]" />
        <p className="text-sm font-medium">Verifying community membership &amp; room access…</p>
      </div>
    );
  }

  if (roomAccessState === "denied" || isSuspended) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <Header />
        <main className="flex-1 container mx-auto max-w-lg px-4 py-16">
          <Card className="border-destructive/40">
            <CardContent className="py-10 px-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-destructive/15 text-destructive flex items-center justify-center mx-auto">
                {isSuspended ? <ShieldAlert className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
              </div>
              <h1 className="text-xl font-bold">
                {isSuspended ? "Account Suspended" : "Community-Only Access Restricted"}
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {isSuspended
                  ? suspensionReason ||
                    "Your account is currently suspended from joining IdeaHub Meet calls."
                  : "Voice calls and IdeaHub Meet rooms are restricted strictly to members of the same community, in compliance with Community Guidelines. You do not belong to this room's community or the room no longer exists."}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <Button asChild variant="default">
                  <Link to="/meet">IdeaHub Meet Lobby</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/explore">Explore Communities</Link>
                </Button>
                <Button asChild variant="ghost">
                  <Link to="/messages">Back to Messages</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  const peerList = Object.values(participants);
  const needsPermissionGrant =
    !localStream ||
    localStream.getAudioTracks().length === 0 ||
    (!isAudioDefault && localStream.getVideoTracks().length === 0) ||
    micPermission === "denied" ||
    camPermission === "denied";

  const renderDeviceSettingsControls = () => (
    <div className="space-y-4 text-left">
      <div className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-white">Device &amp; Browser Permissions</span>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={requestingMedia}
            onClick={() => void acquireMediaPermissions({ wantAudio: true, wantVideo: true })}
            className="h-7 text-xs gap-1.5 bg-[#00a884] hover:bg-[#008f6f] text-white border-0"
          >
            {requestingMedia ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3" />
            )}
            Enable All
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-lg bg-black/25 px-2.5 py-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-white/80">
              <Mic className="w-3 h-3" /> Mic
            </span>
            <span
              className={`font-medium capitalize ${
                localStream?.getAudioTracks().length || micPermission === "granted"
                  ? "text-[#25D366]"
                  : micPermission === "denied"
                    ? "text-red-400"
                    : "text-amber-300"
              }`}
            >
              {localStream?.getAudioTracks().length ? "Ready" : micPermission}
            </span>
          </div>
          <div className="rounded-lg bg-black/25 px-2.5 py-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-white/80">
              <Camera className="w-3 h-3" /> Camera
            </span>
            <span
              className={`font-medium capitalize ${
                localStream?.getVideoTracks().length || camPermission === "granted"
                  ? "text-[#25D366]"
                  : camPermission === "denied"
                    ? "text-red-400"
                    : "text-amber-300"
              }`}
            >
              {localStream?.getVideoTracks().length ? "Ready" : camPermission}
            </span>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label className="text-xs text-white/75 flex items-center gap-1.5">
            <Mic className="w-3.5 h-3.5" /> Microphone
          </Label>
          <Select
            value={selectedMicId}
            onValueChange={(val) => {
              setSelectedMicId(val);
              void acquireMediaPermissions({
                wantAudio: true,
                wantVideo: false,
                micDeviceId: val,
                silent: true,
              });
            }}
          >
            <SelectTrigger className="h-9 bg-black/30 border-white/15 text-white text-xs">
              <SelectValue placeholder="Default microphone" />
            </SelectTrigger>
            <SelectContent>
              {audioInputs.length === 0 ? (
                <SelectItem value="default">Default microphone</SelectItem>
              ) : (
                audioInputs.map((d, idx) => (
                  <SelectItem key={d.deviceId || `mic-${idx}`} value={d.deviceId || "default"}>
                    {d.label || `Microphone ${idx + 1}`}
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs text-white/75 flex items-center gap-1.5">
            <Video className="w-3.5 h-3.5" /> Camera
          </Label>
          <Select
            value={selectedCamId}
            onValueChange={(val) => {
              setSelectedCamId(val);
              void acquireMediaPermissions({
                wantAudio: false,
                wantVideo: true,
                camDeviceId: val,
                silent: true,
              });
            }}
          >
            <SelectTrigger className="h-9 bg-black/30 border-white/15 text-white text-xs">
              <SelectValue placeholder="Default camera" />
            </SelectTrigger>
            <SelectContent>
              {videoInputs.length === 0 ? (
                <SelectItem value="default">Default camera</SelectItem>
              ) : (
                videoInputs.map((d, idx) => (
                  <SelectItem key={d.deviceId || `cam-${idx}`} value={d.deviceId || "default"}>
                    {d.label || `Camera ${idx + 1}`}
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label className="text-xs text-white/75 flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5" /> Speakers
            </Label>
            <button
              type="button"
              onClick={playTestTone}
              className="text-[11px] text-[#25D366] hover:underline"
            >
              Test sound
            </button>
          </div>
          <Select value={selectedSpeakerId} onValueChange={setSelectedSpeakerId}>
            <SelectTrigger className="h-9 bg-black/30 border-white/15 text-white text-xs">
              <SelectValue placeholder="Default speaker" />
            </SelectTrigger>
            <SelectContent>
              {audioOutputs.length === 0 ? (
                <SelectItem value="default">System default speakers</SelectItem>
              ) : (
                audioOutputs.map((d, idx) => (
                  <SelectItem key={d.deviceId || `spk-${idx}`} value={d.deviceId || "default"}>
                    {d.label || `Speaker ${idx + 1}`}
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2.5 pt-2 border-t border-white/10">
        <div className="flex items-center justify-between text-xs">
          <span className="text-white/85">Noise suppression</span>
          <Switch
            checked={noiseSuppression}
            onCheckedChange={(v) => {
              setNoiseSuppression(v);
              if (localStreamRef.current?.getAudioTracks().length) {
                void acquireMediaPermissions({
                  wantAudio: true,
                  wantVideo: false,
                  audioOverrides: { noiseSuppression: v },
                  silent: true,
                });
              }
            }}
          />
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-white/85">Echo cancellation</span>
          <Switch
            checked={echoCancellation}
            onCheckedChange={(v) => {
              setEchoCancellation(v);
              if (localStreamRef.current?.getAudioTracks().length) {
                void acquireMediaPermissions({
                  wantAudio: true,
                  wantVideo: false,
                  audioOverrides: { echoCancellation: v },
                  silent: true,
                });
              }
            }}
          />
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-white/85">Auto gain control</span>
          <Switch
            checked={autoGainControl}
            onCheckedChange={(v) => {
              setAutoGainControl(v);
              if (localStreamRef.current?.getAudioTracks().length) {
                void acquireMediaPermissions({
                  wantAudio: true,
                  wantVideo: false,
                  audioOverrides: { autoGainControl: v },
                  silent: true,
                });
              }
            }}
          />
        </div>
      </div>
    </div>
  );

  // Case B: Google Meet-style Pre-Join Green Room
  if (stage === "lobby") {
    return (
      <div className="min-h-screen bg-[#202124] text-white flex flex-col">
        <header className="px-4 sm:px-6 h-16 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/messages"
              className="p-2 rounded-full hover:bg-white/10 transition-colors"
              aria-label="Back to Messages"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#00a884] flex items-center justify-center shrink-0">
                <Video className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-sm leading-tight truncate">IdeaHub Meet</p>
                <p className="text-[11px] text-white/65 truncate">{cleanRoomCode}</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline text-xs text-white/65 tabular-nums">
              {format(new Date(), "p")}
            </span>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 bg-white/5 border-white/15 text-white hover:bg-white/15"
              onClick={() => void handleCopyInvite()}
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-[#25D366]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCode ? "Copied" : "Copy link"}
            </Button>
          </div>
        </header>

        <main className="flex-1 container mx-auto max-w-5xl px-4 py-8 flex items-center">
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-3">
              <div className="relative aspect-video w-full">
                <VideoStreamTile
                  stream={localStream}
                  mirrored
                  name={displayName}
                  avatarUrl={avatarUrl}
                  micOn={micOn}
                  camOn={camOn}
                  isSelf
                />

                {/* Google Meet overlaid bottom control pills in preview */}
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-3 z-10">
                  <Button
                    type="button"
                    size="icon"
                    onClick={() => void toggleMic()}
                    className={`h-12 w-12 rounded-full shadow-lg ${
                      micOn
                        ? "bg-[#3c4043]/90 hover:bg-[#4b5054] text-white border border-white/20"
                        : "bg-red-500 hover:bg-red-600 text-white"
                    }`}
                    title={micOn ? "Mute microphone (M)" : "Unmute microphone (M)"}
                    aria-label={micOn ? "Mute microphone" : "Unmute microphone"}
                  >
                    {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    onClick={() => void toggleCam()}
                    className={`h-12 w-12 rounded-full shadow-lg ${
                      camOn
                        ? "bg-[#3c4043]/90 hover:bg-[#4b5054] text-white border border-white/20"
                        : "bg-red-500 hover:bg-red-600 text-white"
                    }`}
                    title={camOn ? "Turn off camera (V)" : "Turn on camera (V)"}
                    aria-label={camOn ? "Turn off camera" : "Turn on camera"}
                  >
                    {camOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
                  </Button>
                </div>
              </div>

              {/* Live mic sound check + quick device pills */}
              <div className="rounded-xl bg-[#2b2e33] border border-white/10 p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-white/85">
                  <VoiceBars level={localPreviewLevel} muted={!micOn} />
                  <span>
                    {micOn
                      ? localPreviewLevel > 0.1
                        ? "Voice detected"
                        : "Speak to test microphone"
                      : "Microphone muted"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={playTestTone}
                    className="h-8 text-xs text-white/85 hover:text-white hover:bg-white/10 gap-1.5"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> Test speaker
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={requestingMedia}
                    onClick={() => void acquireMediaPermissions({ wantAudio: true, wantVideo: true })}
                    className="h-8 text-xs bg-white/10 hover:bg-white/20 text-white border-0 gap-1.5"
                  >
                    {requestingMedia ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Allow Camera &amp; Mic
                  </Button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-5 text-center lg:text-left">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2">
                  {roomMeta?.community_name && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#00a884]/20 border border-[#00a884]/40 text-[#25D366] text-[11px] font-semibold">
                      <Users className="w-3 h-3" /> {roomMeta.community_name}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 text-white/80 text-[11px]">
                    <ShieldCheck className="w-3 h-3 text-[#25D366]" /> Guidelines Enforced
                  </span>
                </div>
                <h1 className="text-2xl font-bold">{roomMeta?.title || "Ready to join?"}</h1>
                <p className="text-sm text-white/75">
                  Room <span className="font-mono text-white">{cleanRoomCode}</span> on IdeaHub Meet
                </p>
              </div>

              {(mediaNotice || needsPermissionGrant) && (
                <div className="rounded-xl bg-amber-500/15 border border-amber-400/30 p-3.5 text-xs text-amber-100 text-left space-y-2.5">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                    <span>
                      {mediaNotice ||
                        "Grant camera and microphone permissions so other participants can see and hear you."}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={requestingMedia}
                      onClick={() =>
                        void acquireMediaPermissions({ wantAudio: true, wantVideo: true })
                      }
                      className="h-8 text-xs bg-amber-400 hover:bg-amber-300 text-[#202124] font-semibold gap-1.5"
                    >
                      {requestingMedia && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Request Permissions
                    </Button>
                    {isInIframe && (
                      <a
                        href={window.location.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-white/10 hover:bg-white/20 text-white font-medium"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Open in New Tab
                      </a>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row lg:flex-col gap-3">
                <Button
                  size="lg"
                  className="h-12 rounded-full bg-[#00a884] hover:bg-[#008f6f] text-white font-semibold gap-2 px-8"
                  onClick={() => {
                    void requirePolicyAcceptance("join this community IdeaHub Meet call", () => {
                      if (isAudioDefault || roomMeta?.call_type === "audio") setCamOn(false);
                      setStage("joined");
                    });
                  }}
                >
                  <Video className="w-4 h-4" />
                  Join now
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  className="h-11 rounded-full bg-white/5 border-white/15 text-white hover:bg-white/15 gap-2"
                  onClick={() => void handleCopyInvite()}
                >
                  <Copy className="w-4 h-4" />
                  {copiedCode ? "Invite link copied" : "Copy invite link"}
                </Button>
              </div>

              {renderDeviceSettingsControls()}

              <p className="text-[11px] text-white/55">
                {guidelinesAccepted
                  ? `Signed in as ${displayName}. Encrypted WebRTC · Same-community members only.`
                  : `Signed in as ${displayName}. You will confirm Community Guidelines before joining.`}
              </p>
            </div>
          </div>
        </main>

        <PolicyAcceptanceDialog
          open={gateOpen}
          onOpenChange={setGateOpen}
          actionLabel={pendingActionLabel}
          isSubmitting={isAccepting}
          onAccept={acceptPolicies}
        />
      </div>
    );
  }

  // Case C: Active Google Meet-style Call Interface
  const allTiles = [
    ...peerList.map((peer) => ({
      id: peer.user_id,
      stream: remoteStreams[peer.user_id] ?? null,
      mirrored: false,
      name: peer.display_name,
      avatarUrl: peer.avatar_url,
      micOn: peer.micOn,
      camOn: peer.camOn,
      handRaised: peer.handRaised,
      screenSharing: peer.screenSharing,
      isSelf: false,
    })),
    {
      id: userId,
      stream: localStream,
      mirrored: true,
      name: displayName,
      avatarUrl,
      micOn,
      camOn,
      handRaised,
      screenSharing,
      isSelf: true,
    },
  ];

  // Auto-spotlight any presenting peer unless manually pinned otherwise
  const effectivePinnedId =
    pinnedUserId && allTiles.some((t) => t.id === pinnedUserId)
      ? pinnedUserId
      : (peerList.find((p) => p.screenSharing)?.user_id ?? null);

  const spotlightTile = effectivePinnedId
    ? allTiles.find((t) => t.id === effectivePinnedId) ?? null
    : null;
  const filmstripTiles = spotlightTile
    ? allTiles.filter((t) => t.id !== spotlightTile.id)
    : allTiles;

  return (
    <div className="h-screen bg-[#202124] text-white flex flex-col overflow-hidden relative">
      {/* Main Stage + Optional Side Drawer */}
      <div className="flex-1 min-h-0 flex gap-3 p-3 sm:p-4 overflow-hidden relative">
        <div className="flex-1 min-w-0 h-full flex flex-col gap-3">
          {/* Actionable banners (waiting, permission blocked, or browser autoplay unlock) */}
          {audioAutoplayBlocked && (
            <div className="rounded-xl bg-emerald-500/20 border border-emerald-400/40 px-4 py-2 flex items-center justify-between gap-2 text-xs">
              <span>Your browser paused incoming voice audio. Tap to hear participants.</span>
              <Button
                type="button"
                size="sm"
                onClick={handleUnlockAutoplayAudio}
                className="h-7 bg-[#00a884] hover:bg-[#008f6f] text-white text-xs"
              >
                Enable Call Audio
              </Button>
            </div>
          )}

          {mediaNotice && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-400/30 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
              <span>{mediaNotice}</span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    void acquireMediaPermissions({ wantAudio: true, wantVideo: true })
                  }
                  className="h-7 bg-amber-400 hover:bg-amber-300 text-[#202124] font-semibold text-xs"
                >
                  Allow Camera &amp; Mic
                </Button>
                {isInIframe && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-white/10 hover:bg-white/20 text-white"
                  >
                    <ExternalLink className="w-3 h-3" /> New Tab
                  </a>
                )}
              </div>
            </div>
          )}

          {peerList.length === 0 && (
            <div className="rounded-xl bg-[#2b2e33] border border-white/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-white/85">
                You&apos;re in the room. Share the IdeaHub Meet link with your contact so they can join.
              </span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="h-7 text-xs gap-1.5 bg-white/10 text-white hover:bg-white/20 border-0"
                onClick={() => void handleCopyInvite()}
              >
                {copiedCode ? (
                  <Check className="w-3.5 h-3.5 text-[#25D366]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedCode ? "Copied link" : "Copy link"}
              </Button>
            </div>
          )}

          {/* Video Grid / Spotlight Stage */}
          {spotlightTile ? (
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3">
              <div className="flex-1 min-h-0">
                <VideoStreamTile
                  stream={spotlightTile.stream}
                  mirrored={spotlightTile.mirrored}
                  name={spotlightTile.name}
                  avatarUrl={spotlightTile.avatarUrl}
                  micOn={spotlightTile.micOn}
                  camOn={spotlightTile.camOn}
                  handRaised={spotlightTile.handRaised}
                  screenSharing={spotlightTile.screenSharing}
                  isSelf={spotlightTile.isSelf}
                  pinned={pinnedUserId === spotlightTile.id}
                  onTogglePin={() =>
                    setPinnedUserId((curr) => (curr === spotlightTile.id ? null : spotlightTile.id))
                  }
                  speakerId={selectedSpeakerId}
                  onAudioAutoplayBlocked={() => setAudioAutoplayBlocked(true)}
                />
              </div>
              {filmstripTiles.length > 0 && (
                <div className="lg:w-64 shrink-0 flex lg:flex-col gap-2.5 overflow-auto">
                  {filmstripTiles.map((tile) => (
                    <div key={tile.id} className="w-48 lg:w-full h-36 lg:h-44 shrink-0">
                      <VideoStreamTile
                        stream={tile.stream}
                        mirrored={tile.mirrored}
                        name={tile.name}
                        avatarUrl={tile.avatarUrl}
                        micOn={tile.micOn}
                        camOn={tile.camOn}
                        handRaised={tile.handRaised}
                        screenSharing={tile.screenSharing}
                        isSelf={tile.isSelf}
                        pinned={pinnedUserId === tile.id}
                        onTogglePin={() =>
                          setPinnedUserId((curr) => (curr === tile.id ? null : tile.id))
                        }
                        speakerId={selectedSpeakerId}
                        onAudioAutoplayBlocked={() => setAudioAutoplayBlocked(true)}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div
              className={`flex-1 min-h-0 grid gap-3 ${
                peerList.length === 0
                  ? "grid-cols-1"
                  : peerList.length === 1
                    ? "grid-cols-1 md:grid-cols-2"
                    : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
              }`}
            >
              {allTiles.map((tile) => (
                <VideoStreamTile
                  key={tile.id}
                  stream={tile.stream}
                  mirrored={tile.mirrored}
                  name={tile.name}
                  avatarUrl={tile.avatarUrl}
                  micOn={tile.micOn}
                  camOn={tile.camOn}
                  handRaised={tile.handRaised}
                  screenSharing={tile.screenSharing}
                  isSelf={tile.isSelf}
                  pinned={pinnedUserId === tile.id}
                  onTogglePin={() =>
                    setPinnedUserId((curr) => (curr === tile.id ? null : tile.id))
                  }
                  speakerId={selectedSpeakerId}
                  onAudioAutoplayBlocked={() => setAudioAutoplayBlocked(true)}
                />
              ))}
            </div>
          )}

          {/* Floating quick reactions */}
          {reactionBursts.length > 0 && (
            <div className="pointer-events-none absolute bottom-6 left-6 flex flex-col gap-1.5 z-20">
              {reactionBursts.map((r) => (
                <div
                  key={r.id}
                  className="px-3 py-1.5 rounded-full bg-black/70 backdrop-blur-xs text-sm flex items-center gap-2 shadow-lg"
                >
                  <span className="text-lg leading-none">{r.emoji}</span>
                  <span className="text-xs text-white/85">{r.senderName}</span>
                </div>
              ))}
            </div>
          )}

          {/* Live Captions Strip */}
          {captionsOn && captionLines.length > 0 && (
            <div className="rounded-xl bg-black/75 border border-white/10 px-4 py-2.5 space-y-1 max-w-3xl mx-auto w-full">
              {captionLines.map((line) => (
                <p key={line.id} className="text-xs sm:text-sm text-white">
                  <span className="font-semibold text-emerald-300 mr-2">{line.senderName}:</span>
                  <span>{line.text}</span>
                </p>
              ))}
            </div>
          )}
        </div>

        {/* Google Meet-style Right Panel (Chat / Participants / Settings / Meeting Info) */}
        {sideDrawer && (
          <aside className="fixed inset-y-3 right-3 left-3 sm:left-auto sm:static sm:w-80 shrink-0 rounded-2xl bg-[#2b2e33] border border-white/10 flex flex-col overflow-hidden z-30 shadow-2xl">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <span className="text-sm font-semibold">
                {sideDrawer === "chat"
                  ? "In-call messages"
                  : sideDrawer === "people"
                    ? `Participants (${peerList.length + 1})`
                    : sideDrawer === "settings"
                      ? "Audio & video settings"
                      : "Meeting details"}
              </span>
              <button
                type="button"
                onClick={() => setSideDrawer(null)}
                className="text-xs text-white/70 hover:text-white"
              >
                Close
              </button>
            </div>

            {sideDrawer === "chat" ? (
              <>
                <ScrollArea className="flex-1 p-3">
                  {chatMessages.length === 0 ? (
                    <p className="text-xs text-white/60 text-center py-8">
                      Messages sent here are visible to everyone currently in this IdeaHub Meet call.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {chatMessages.map((m) => (
                        <div key={m.id} className="space-y-0.5 text-xs">
                          <div className="flex items-center justify-between text-[11px] text-white/60">
                            <span className="font-semibold text-white/90">
                              {m.senderId === userId ? "You" : m.senderName}
                            </span>
                            <span className="tabular-nums">{format(new Date(m.createdAt), "p")}</span>
                          </div>
                          <p className="text-white/90 whitespace-pre-wrap break-words">{m.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </ScrollArea>
                <div className="border-t border-white/10">
                  {(meetChatSafety.blocked || meetChatSafety.checking) && (
                    <div className="px-2.5 pt-2">
                      <SafetyWarningBanner
                        blocked={meetChatSafety.blocked}
                        checking={meetChatSafety.checking}
                        reason={meetChatSafety.reason}
                        compact
                      />
                    </div>
                  )}
                  <form
                    onSubmit={(e) => void handleSendInCallChat(e)}
                    className="p-2.5 flex items-center gap-2"
                  >
                    <Input
                      value={chatDraft}
                      onChange={(e) => setChatDraft(e.target.value)}
                      placeholder="Send a message…"
                      className="h-9 bg-black/25 border-white/15 text-white placeholder:text-white/50 text-xs"
                    />
                    <Button
                      type="submit"
                      size="icon"
                      className="h-9 w-9 shrink-0 bg-[#00a884] hover:bg-[#008f6f] text-white"
                      disabled={!chatDraft.trim() || meetChatSafety.blocked || meetChatSafety.checking}
                      aria-label="Send message"
                    >
                      <Send className="w-4 h-4" />
                    </Button>
                  </form>
                </div>
              </>
            ) : sideDrawer === "people" ? (
              <ScrollArea className="flex-1 p-3">
                <div className="space-y-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleCopyInvite()}
                    className="w-full justify-center gap-1.5 bg-white/10 hover:bg-white/20 text-white border-0 mb-2"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-[#25D366]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedCode ? "Copied invite link" : "Copy invite link"}
                  </Button>
                  {[
                    {
                      user_id: userId,
                      display_name: `${displayName} (You)`,
                      avatar_url: avatarUrl,
                      micOn,
                      camOn,
                      handRaised,
                    },
                    ...peerList,
                  ].map((p) => (
                    <div
                      key={p.user_id}
                      className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white/5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar className="h-8 w-8 shrink-0">
                          <AvatarImage src={p.avatar_url || ""} />
                          <AvatarFallback className="bg-emerald-600 text-white text-xs">
                            {p.display_name[0] || "M"}
                          </AvatarFallback>
                        </Avatar>
                        <span className="text-xs font-medium truncate">{p.display_name}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {p.handRaised && <Hand className="w-3.5 h-3.5 text-amber-400" />}
                        {p.camOn ? (
                          <Video className="w-3.5 h-3.5 text-white/70" />
                        ) : (
                          <VideoOff className="w-3.5 h-3.5 text-white/40" />
                        )}
                        {p.micOn ? (
                          <Mic className="w-3.5 h-3.5 text-white/70" />
                        ) : (
                          <MicOff className="w-3.5 h-3.5 text-red-400" />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            ) : sideDrawer === "settings" ? (
              <ScrollArea className="flex-1 p-3.5">{renderDeviceSettingsControls()}</ScrollArea>
            ) : (
              <ScrollArea className="flex-1 p-4 space-y-4">
                <div className="space-y-3 text-xs">
                  {roomMeta?.community_name && (
                    <div className="rounded-lg bg-[#00a884]/15 border border-[#00a884]/35 p-2.5 space-y-1">
                      <p className="font-semibold text-[#25D366] flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5" /> Community-Scoped Room
                      </p>
                      <p className="text-white/90">{roomMeta.community_name}</p>
                    </div>
                  )}
                  <div className="rounded-lg bg-white/5 border border-white/10 p-2.5 space-y-1">
                    <p className="font-semibold text-white flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#25D366]" /> Community Guidelines
                    </p>
                    <p className="text-white/70">
                      Only members of this community may join. Be respectful and report unsafe behavior via{" "}
                      <Link to="/messages?channel=guidelines" className="text-[#25D366] underline">
                        Guidelines &amp; Safety
                      </Link>
                      .
                    </p>
                  </div>
                  <p className="font-semibold text-white">Joining info</p>
                  <p className="font-mono text-[11px] text-white/75 break-all bg-black/25 p-2.5 rounded-lg border border-white/10">
                    {shareUrl}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void handleCopyInvite()}
                    className="w-full gap-1.5 bg-[#00a884] hover:bg-[#008f6f] text-white"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedCode ? "Copied joining info" : "Copy joining info"}
                  </Button>
                </div>
              </ScrollArea>
            )}
          </aside>
        )}
      </div>

      {/* Google Meet-style Bottom Control Dock */}
      <footer className="min-h-20 py-2 px-3 sm:px-6 border-t border-white/10 bg-[#202124] flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="hidden md:flex items-center gap-3 min-w-0">
          <span className="text-sm font-medium tabular-nums text-white/90">
            {formatElapsed(elapsedSec)}
          </span>
          <span className="text-white/30">|</span>
          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="text-xs text-white/75 hover:text-white flex items-center gap-1.5 truncate"
            title="Copy room invite link"
          >
            <span className="font-mono truncate">{cleanRoomCode}</span>
            {copiedCode ? (
              <Check className="w-3.5 h-3.5 text-[#25D366]" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 mx-auto md:mx-0">
          <Button
            type="button"
            size="icon"
            onClick={() => void toggleMic()}
            className={`h-11 w-11 rounded-full ${
              micOn ? "bg-[#3c4043] hover:bg-[#4b5054]" : "bg-red-500 hover:bg-red-600"
            } text-white`}
            title={micOn ? "Mute microphone (M)" : "Unmute microphone (M)"}
            aria-label={micOn ? "Mute microphone" : "Unmute microphone"}
          >
            {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
          </Button>

          <Button
            type="button"
            size="icon"
            onClick={() => void toggleCam()}
            className={`h-11 w-11 rounded-full ${
              camOn ? "bg-[#3c4043] hover:bg-[#4b5054]" : "bg-red-500 hover:bg-red-600"
            } text-white`}
            title={camOn ? "Turn off camera (V)" : "Turn on camera (V)"}
            aria-label={camOn ? "Turn off camera" : "Turn on camera"}
          >
            {camOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
          </Button>

          <Button
            type="button"
            size="icon"
            onClick={toggleCaptions}
            className={`h-11 w-11 rounded-full ${
              captionsOn ? "bg-[#8ab4f8] text-[#202124] hover:bg-[#a6c8ff]" : "bg-[#3c4043] hover:bg-[#4b5054] text-white"
            }`}
            title={captionsOn ? "Turn off live captions" : "Turn on live captions"}
            aria-label={captionsOn ? "Turn off live captions" : "Turn on live captions"}
          >
            <Captions className="w-5 h-5" />
          </Button>

          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                size="icon"
                className="h-11 w-11 rounded-full bg-[#3c4043] hover:bg-[#4b5054] text-white"
                title="Send a reaction"
                aria-label="Send a reaction"
              >
                <Smile className="w-5 h-5" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              className="w-auto p-1.5 bg-[#2b2e33] border-white/15 rounded-full flex items-center gap-1"
            >
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => void sendQuickReaction(emoji)}
                  className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-lg transition-transform hover:scale-110"
                >
                  {emoji}
                </button>
              ))}
            </PopoverContent>
          </Popover>

          <Button
            type="button"
            size="icon"
            onClick={() => void toggleScreenShare()}
            className={`h-11 w-11 rounded-full ${
              screenSharing ? "bg-sky-500 hover:bg-sky-600" : "bg-[#3c4043] hover:bg-[#4b5054]"
            } text-white`}
            title={screenSharing ? "Stop sharing" : "Present screen"}
            aria-label={screenSharing ? "Stop sharing" : "Present screen"}
          >
            <MonitorUp className="w-5 h-5" />
          </Button>

          <Button
            type="button"
            size="icon"
            onClick={toggleHandRaise}
            className={`h-11 w-11 rounded-full ${
              handRaised
                ? "bg-amber-400 text-[#202124] hover:bg-amber-300"
                : "bg-[#3c4043] hover:bg-[#4b5054] text-white"
            }`}
            title={handRaised ? "Lower hand" : "Raise hand"}
            aria-label={handRaised ? "Lower hand" : "Raise hand"}
          >
            <Hand className="w-5 h-5" />
          </Button>

          <Button
            type="button"
            size="icon"
            onClick={() => setSideDrawer((d) => (d === "settings" ? null : "settings"))}
            className={`h-11 w-11 rounded-full ${
              sideDrawer === "settings"
                ? "bg-[#00a884] text-white"
                : "bg-[#3c4043] hover:bg-[#4b5054] text-white"
            }`}
            title="Audio, video & permissions settings"
            aria-label="Audio, video & permissions settings"
          >
            <SlidersHorizontal className="w-5 h-5" />
          </Button>

          <Button
            type="button"
            onClick={handleLeaveCall}
            className="h-11 px-4 sm:px-5 rounded-full bg-red-600 hover:bg-red-700 text-white gap-2"
            title="Leave call"
            aria-label="Leave call"
          >
            <PhoneOff className="w-5 h-5" />
            <span className="hidden lg:inline text-sm font-medium">Leave</span>
          </Button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <Button
            type="button"
            size="icon"
            onClick={() => setSideDrawer((d) => (d === "info" ? null : "info"))}
            className={`hidden sm:inline-flex h-10 w-10 rounded-full ${
              sideDrawer === "info"
                ? "bg-[#00a884] text-white"
                : "bg-[#3c4043] text-white hover:bg-[#4b5054]"
            }`}
            title="Meeting details"
            aria-label="Meeting details"
          >
            <Info className="w-4 h-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            onClick={() => setSideDrawer((d) => (d === "people" ? null : "people"))}
            className={`h-10 w-10 rounded-full ${
              sideDrawer === "people"
                ? "bg-[#00a884] text-white"
                : "bg-[#3c4043] text-white hover:bg-[#4b5054]"
            }`}
            title="Participants"
            aria-label="Participants"
          >
            <Users className="w-4 h-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            onClick={() => setSideDrawer((d) => (d === "chat" ? null : "chat"))}
            className={`h-10 w-10 rounded-full ${
              sideDrawer === "chat"
                ? "bg-[#00a884] text-white"
                : "bg-[#3c4043] text-white hover:bg-[#4b5054]"
            }`}
            title="In-call messages"
            aria-label="In-call messages"
          >
            <MessageSquare className="w-4 h-4" />
          </Button>
        </div>
      </footer>
    </div>
  );
};

export default MeetRoom;
