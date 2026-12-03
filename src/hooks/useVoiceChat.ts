import { useCallback, useEffect, useRef, useState } from "react";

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

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
};

type SpeechRecognitionWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

function getRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as SpeechRecognitionWindow;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface UseVoiceChatOptions {
  getToken?: () => Promise<string | null>;
  onError?: (message: string) => void;
}

/**
 * Speech-to-text dictation (Web Speech API with automatic MediaRecorder + Gemini transcription fallback)
 * and browser text-to-speech playback.
 */
export function useVoiceChat(
  onTranscript: (text: string) => void,
  options?: UseVoiceChatOptions,
) {
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceReplies, setVoiceReplies] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const callbackRef = useRef(onTranscript);
  callbackRef.current = onTranscript;
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const hasWebSpeech = typeof window !== "undefined" && !!getRecognitionCtor();
  const hasMediaRecorder =
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof MediaRecorder !== "undefined";

  const sttSupported = hasWebSpeech || hasMediaRecorder;
  const ttsSupported = typeof window !== "undefined" && "speechSynthesis" in window;

  const cleanupMediaStream = useCallback(() => {
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
    mediaRecorderRef.current = null;
  }, []);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop race
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop race
      }
    }
    setListening(false);
  }, []);

  const startMediaRecorderFallback = useCallback(async () => {
    if (!hasMediaRecorder) {
      optionsRef.current?.onError?.("Microphone recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const recordedMime = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: recordedMime });
        chunksRef.current = [];
        cleanupMediaStream();
        setListening(false);

        if (blob.size < 400) return;

        setTranscribing(true);
        try {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error("Could not read recorded audio."));
            reader.readAsDataURL(blob);
          });
          const commaIdx = dataUrl.indexOf(",");
          const audioBase64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : "";
          const token = await optionsRef.current?.getToken?.();
          if (!token) {
            optionsRef.current?.onError?.("Please sign in to transcribe voice notes.");
            return;
          }

          const res = await fetch("/api/ai/transcribe", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ audioBase64, mimeType: recordedMime }),
          });
          const payload = (await res.json().catch(() => ({}))) as {
            success?: boolean;
            transcript?: string;
            error?: string;
          };
          if (!res.ok || payload.success === false) {
            optionsRef.current?.onError?.(
              payload.error || "Could not transcribe audio. Please check mic permissions.",
            );
            return;
          }
          if (payload.transcript?.trim()) {
            callbackRef.current(payload.transcript.trim());
          } else {
            optionsRef.current?.onError?.("No speech detected in that recording.");
          }
        } catch (err) {
          optionsRef.current?.onError?.(
            err instanceof Error ? err.message : "Voice transcription failed.",
          );
        } finally {
          setTranscribing(false);
        }
      };

      recorder.start();
      setListening(true);
    } catch (err) {
      cleanupMediaStream();
      setListening(false);
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        optionsRef.current?.onError?.(
          "Microphone access was blocked. Allow microphone permission in your browser settings.",
        );
      } else if (name === "NotFoundError") {
        optionsRef.current?.onError?.("No microphone device found.");
      } else {
        optionsRef.current?.onError?.("Could not access the microphone.");
      }
    }
  }, [cleanupMediaStream, hasMediaRecorder]);

  const startListening = useCallback(() => {
    if (transcribing) return;
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      void startMediaRecorderFallback();
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
    }

    try {
      const recognition = new Ctor();
      recognition.lang = navigator.language || "en-US";
      recognition.continuous = false;
      recognition.interimResults = true;

      let finalText = "";
      let switchedToFallback = false;

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const chunk = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalText += chunk;
          else interim += chunk;
        }
        callbackRef.current((finalText + interim).trim());
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        const code = event?.error || "";
        recognitionRef.current = null;
        setListening(false);

        if (code === "not-allowed" || code === "service-not-allowed") {
          if (code === "service-not-allowed" && hasMediaRecorder) {
            switchedToFallback = true;
            void startMediaRecorderFallback();
            return;
          }
          optionsRef.current?.onError?.(
            "Microphone permission denied. Please enable microphone access in browser settings.",
          );
          return;
        }

        if (code === "audio-capture") {
          optionsRef.current?.onError?.("No working microphone found on this device.");
          return;
        }

        if (code === "network" && hasMediaRecorder) {
          switchedToFallback = true;
          void startMediaRecorderFallback();
          return;
        }

        if (code && code !== "aborted" && code !== "no-speech") {
          optionsRef.current?.onError?.(`Voice input error (${code}).`);
        }
      };

      recognition.onend = () => {
        if (!switchedToFallback) {
          recognitionRef.current = null;
          setListening(false);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
    } catch {
      void startMediaRecorderFallback();
    }
  }, [hasMediaRecorder, startMediaRecorderFallback, transcribing]);

  const toggleListening = useCallback(() => {
    if (listening) stopListening();
    else startListening();
  }, [listening, startListening, stopListening]);

  const stopSpeaking = useCallback(() => {
    if (!ttsSupported) return;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }, [ttsSupported]);

  const speak = useCallback(
    (text: string) => {
      if (!ttsSupported || !text.trim()) return;
      window.speechSynthesis.cancel();
      const clean = text
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*_`#>]/g, "")
        .slice(0, 1200);
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.lang = navigator.language || "en-US";
      utterance.rate = 1;
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(utterance);
    },
    [ttsSupported],
  );

  useEffect(
    () => () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      cleanupMediaStream();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    },
    [cleanupMediaStream],
  );

  return {
    sttSupported,
    ttsSupported,
    listening,
    transcribing,
    speaking,
    voiceReplies,
    setVoiceReplies,
    toggleListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
