import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { AlertTriangle, Loader2 } from "lucide-react";

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    el: HTMLElement,
    options: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
        onError?: (event: { data: number }) => void;
      };
    },
  ) => YTPlayerInstance;
  PlayerState: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("YouTube player requires a browser environment."));
  }
  if (window.YT && typeof window.YT.Player === "function") {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      ytApiPromise = null;
      reject(new Error("Timed out loading the official YouTube IFrame Player API."));
    }, 15_000);

    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      if (typeof prevCallback === "function") prevCallback();
      if (window.YT && typeof window.YT.Player === "function") {
        resolve(window.YT);
      } else {
        ytApiPromise = null;
        reject(new Error("YouTube IFrame API initialized without Player."));
      }
    };

    const existingScript = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (!existingScript) {
      const tag = document.createElement("script");
      tag.src = "https://www.youtube.com/iframe_api";
      tag.async = true;
      tag.onerror = () => {
        window.clearTimeout(timeout);
        ytApiPromise = null;
        reject(new Error("Failed to load the official YouTube IFrame API script."));
      };
      document.head.appendChild(tag);
    }
  });

  return ytApiPromise;
}

export interface YouTubePlayerHandle {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number, autoPlay?: boolean) => void;
  getCurrentTime: () => number;
}

interface YouTubePlayerFrameProps {
  videoId: string;
  initialStartSeconds?: number;
  onReady?: () => void;
  onPlay?: () => void;
  onPause?: () => void;
  onEnded?: () => void;
}

const VALID_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export const YouTubePlayerFrame = forwardRef<
  YouTubePlayerHandle,
  YouTubePlayerFrameProps
>(function YouTubePlayerFrame(
  { videoId, initialStartSeconds = 0, onReady, onPlay, onPause, onEnded },
  ref,
) {
  const hostContainerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const callbacksRef = useRef({ onReady, onPlay, onPause, onEnded });
  callbacksRef.current = { onReady, onPlay, onPause, onEnded };
  const initialStartRef = useRef(initialStartSeconds);
  initialStartRef.current = initialStartSeconds;

  useImperativeHandle(
    ref,
    () => ({
      play: () => {
        try {
          playerRef.current?.playVideo();
        } catch {
          // Player not ready yet
        }
      },
      pause: () => {
        try {
          playerRef.current?.pauseVideo();
        } catch {
          // Player not ready yet
        }
      },
      seekTo: (seconds: number, autoPlay = true) => {
        try {
          const safe = Math.max(0, Math.floor(seconds));
          playerRef.current?.seekTo(safe, true);
          if (autoPlay) {
            playerRef.current?.playVideo();
          }
        } catch {
          // Player not ready yet
        }
      },
      getCurrentTime: () => {
        try {
          const t = playerRef.current?.getCurrentTime();
          return typeof t === "number" && Number.isFinite(t) ? Math.floor(t) : 0;
        } catch {
          return 0;
        }
      },
    }),
    [],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    if (!VALID_ID_RE.test(videoId)) {
      setLoading(false);
      setLoadError("Invalid YouTube video ID.");
      return;
    }

    const mountPlayer = async () => {
      try {
        const YT = await loadYouTubeIframeApi();
        if (cancelled || !hostContainerRef.current) return;

        // Mount into a child div because YT.Player replaces its target node with an iframe
        hostContainerRef.current.replaceChildren();
        const targetNode = document.createElement("div");
        targetNode.className = "w-full h-full";
        hostContainerRef.current.appendChild(targetNode);

        playerRef.current = new YT.Player(targetNode, {
          videoId,
          width: "100%",
          height: "100%",
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            enablejsapi: 1,
            start: Math.max(0, Math.floor(initialStartRef.current)),
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (cancelled) return;
              setLoading(false);
              callbacksRef.current.onReady?.();
            },
            onStateChange: (event) => {
              if (cancelled) return;
              if (event.data === YT.PlayerState.PLAYING) {
                callbacksRef.current.onPlay?.();
              } else if (event.data === YT.PlayerState.PAUSED) {
                callbacksRef.current.onPause?.();
              } else if (event.data === YT.PlayerState.ENDED) {
                callbacksRef.current.onEnded?.();
              }
            },
            onError: (event) => {
              if (cancelled) return;
              setLoading(false);
              if (event.data === 101 || event.data === 150) {
                setLoadError(
                  "The video owner has disabled playback inside embedded players.",
                );
              } else if (event.data === 100) {
                setLoadError("This YouTube video could not be found or is private.");
              } else {
                setLoadError("Could not play this YouTube video.");
              }
            },
          },
        });
      } catch (err) {
        if (cancelled) return;
        setLoading(false);
        setLoadError(
          err instanceof Error
            ? err.message
            : "Could not initialize YouTube IFrame Player.",
        );
      }
    };

    void mountPlayer();

    return () => {
      cancelled = true;
      try {
        playerRef.current?.destroy();
      } catch {
        // Ignore cleanup errors
      }
      playerRef.current = null;
    };
  }, [videoId]); // Intentionally mount once per videoId; initialStartSeconds is read on mount

  return (
    <div className="relative aspect-video w-full rounded-lg overflow-hidden border border-border bg-black">
      <div ref={hostContainerRef} className="w-full h-full" />

      {loading && !loadError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/80 text-white text-xs">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Loading official YouTube player…</span>
        </div>
      )}

      {loadError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/95 text-foreground p-6 text-center">
          <AlertTriangle className="h-6 w-6 text-destructive" />
          <p className="text-sm font-medium">{loadError}</p>
        </div>
      )}
    </div>
  );
});
