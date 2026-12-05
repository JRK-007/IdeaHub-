import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@clerk/react";
import { useToast } from "@/components/ui/use-toast";
import { extractDocumentForChat } from "@/lib/documentExtract";
import { checkTextSafety, type ContentSafetyResult } from "@/lib/contentSafetyCore";

export { checkTextSafety, type ContentSafetyResult };

export interface ModerateResponsePayload {
  success?: boolean;
  allowed?: boolean;
  reason?: string | null;
  categories?: string[];
  source?: "rules" | "ai";
  error?: string;
}

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const TEXT_LIKE_EXTS = new Set(["txt", "csv", "rtf", "md", "markdown", "json", "log"]);
const DOC_EXTS = new Set(["pdf", "docx", ...TEXT_LIKE_EXTS]);

async function resizeImageForModeration(
  file: File,
): Promise<{ base64: string; mimeType: string } | null> {
  if (!IMAGE_TYPES.has(file.type)) return null;
  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Image read failed"));
      reader.readAsDataURL(file);
    });

    // Resize large images down to <= 640px wide JPEG for rapid server moderation
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = dataUrl;
    });

    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || maxDim) * scale));
    const height = Math.max(1, Math.round((img.height || maxDim) * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      const idx = dataUrl.indexOf(",");
      return idx >= 0 ? { base64: dataUrl.slice(idx + 1), mimeType: file.type } : null;
    }
    ctx.drawImage(img, 0, 0, width, height);
    const outUrl = canvas.toDataURL("image/jpeg", 0.78);
    const commaIdx = outUrl.indexOf(",");
    return commaIdx >= 0 ? { base64: outUrl.slice(commaIdx + 1), mimeType: "image/jpeg" } : null;
  } catch {
    return null;
  }
}

async function readFileSnippetForModeration(
  file: File,
  authToken?: string | null,
): Promise<{
  documentText?: string;
  documentBase64?: string;
  documentMimeType?: string;
  imageBase64?: string;
  imageMimeType?: string;
}> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (file.type.startsWith("image/")) {
    const img = await resizeImageForModeration(file);
    return img ? { imageBase64: img.base64, imageMimeType: img.mimeType } : {};
  }

  if (DOC_EXTS.has(ext) || file.type.startsWith("text/") || file.type === "application/pdf") {
    try {
      if (file.size <= 10 * 1024 * 1024) {
        const extracted = await extractDocumentForChat(file, authToken);
        return {
          documentText: extracted.textContent,
          documentBase64:
            !extracted.textContent && extracted.base64Data && extracted.base64Data.length <= 4_500_000
              ? extracted.base64Data
              : undefined,
          documentMimeType: extracted.mimeType,
        };
      }
    } catch {
      // Fallback for plain text-like extensions (e.g., .rtf or >10MB txt snippet)
      if (TEXT_LIKE_EXTS.has(ext) || file.type.startsWith("text/")) {
        const sliceText = await file.slice(0, 64_000).text().catch(() => "");
        if (sliceText.trim()) return { documentText: sliceText.slice(0, 35000) };
      }
    }
  }
  return {};
}

export async function verifyContentBeforeSend(params: {
  text?: string | null;
  file?: File | null;
  files?: File[] | null;
  authToken?: string | null;
  skipServerWhenLocalSafe?: boolean;
}): Promise<ContentSafetyResult> {
  const combinedText = String(params.text ?? "").trim();
  const fileList = [
    ...(params.file ? [params.file] : []),
    ...(params.files ?? []),
  ];

  // 1. Instant local multilingual & obfuscation rule check on typed text
  if (combinedText) {
    const localRes = checkTextSafety(combinedText);
    if (!localRes.safe) return localRes;
  }

  // 2. Instant filename + extractable text scan on attached files
  const filePayloads: Array<Awaited<ReturnType<typeof readFileSnippetForModeration>> & { filename: string }> = [];
  for (const f of fileList) {
    const nameRes = checkTextSafety(f.name);
    if (!nameRes.safe) {
      return {
        safe: false,
        categories: nameRes.categories,
        matchedSnippet: nameRes.matchedSnippet,
        reason: `Attachment filename "${f.name}" contains unwanted language. Rename or remove it before sending.`,
      };
    }

    const snippet = await readFileSnippetForModeration(f, params.authToken);
    if (snippet.documentText) {
      const docRes = checkTextSafety(snippet.documentText);
      if (!docRes.safe) {
        return {
          safe: false,
          categories: docRes.categories,
          matchedSnippet: docRes.matchedSnippet,
          reason: `Document "${f.name}" contains unwanted or abusive text (${docRes.categories.join(", ")}). Remove or replace the document before sending.`,
        };
      }
    }
    filePayloads.push({ filename: f.name, ...snippet });
  }

  // 3. Server-side multimodal / multilingual moderation (if signed in and worth checking)
  const hasFiles = filePayloads.length > 0;
  if (!params.authToken || (!combinedText && !hasFiles)) {
    return { safe: true, reason: null, categories: [], matchedSnippet: null };
  }
  if (params.skipServerWhenLocalSafe && !hasFiles && combinedText.length < 3) {
    return { safe: true, reason: null, categories: [], matchedSnippet: null };
  }

  try {
    const firstFile = filePayloads[0];
    const res = await fetch("/api/safety/moderate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.authToken}`,
      },
      body: JSON.stringify({
        text: combinedText.slice(0, 8000),
        filename: firstFile?.filename,
        documentText: firstFile?.documentText?.slice(0, 20000),
        documentBase64: firstFile?.documentBase64,
        documentMimeType: firstFile?.documentMimeType,
        imageBase64: firstFile?.imageBase64,
        imageMimeType: firstFile?.imageMimeType,
      }),
    });

    if (!res.ok) {
      return { safe: true, reason: null, categories: [], matchedSnippet: null };
    }
    const data = (await res.json().catch(() => ({}))) as ModerateResponsePayload;
    if (data.allowed === false) {
      return {
        safe: false,
        categories: Array.isArray(data.categories) ? data.categories : ["policy_violation"],
        matchedSnippet: null,
        reason:
          data.reason ||
          "Unwanted, abusive, or unsafe content detected. Change or remove it before sending.",
      };
    }
  } catch {
    // Keep client rule decision if network fails
  }

  return { safe: true, reason: null, categories: [], matchedSnippet: null };
}

export interface LiveContentModerationState {
  safe: boolean;
  blocked: boolean;
  checking: boolean;
  reason: string | null;
  categories: string[];
}

/**
 * Live hook for composers (chat, chat request intro notes, posts, comments,
 * Q&A, study material forms, meetings). Synchronously checks typed text in any
 * language + debounces server multimodal checks on text, images, and documents,
 * notifies the user once when unsafe content appears, and disables Send until fixed.
 */
export function useLiveContentModeration(options: {
  text?: string | null;
  file?: File | null;
  files?: File[] | null;
  enabled?: boolean;
  toastOnFlag?: boolean;
}): LiveContentModerationState {
  const { text = "", file = null, files = null, enabled = true, toastOnFlag = true } = options;
  const { isSignedIn, getToken } = useAuth();
  const { toast } = useToast();

  const localTextResult = useMemo(
    () => (enabled ? checkTextSafety(text) : { safe: true, reason: null, categories: [], matchedSnippet: null }),
    [text, enabled],
  );

  const fileListKey = useMemo(() => {
    const list = [...(file ? [file] : []), ...(files ?? [])];
    return list.map((f) => `${f.name}:${f.size}:${f.lastModified}`).join("|");
  }, [file, files]);

  const localFileNameResult = useMemo<ContentSafetyResult>(() => {
    if (!enabled) return { safe: true, reason: null, categories: [], matchedSnippet: null };
    const list = [...(file ? [file] : []), ...(files ?? [])];
    for (const f of list) {
      const check = checkTextSafety(f.name);
      if (!check.safe) {
        return {
          safe: false,
          categories: check.categories,
          matchedSnippet: check.matchedSnippet,
          reason: `File "${f.name}" has an inappropriate name. Rename or remove it before sending.`,
        };
      }
    }
    return { safe: true, reason: null, categories: [], matchedSnippet: null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, fileListKey]);

  const [asyncResult, setAsyncResult] = useState<ContentSafetyResult>({
    safe: true,
    reason: null,
    categories: [],
    matchedSnippet: null,
  });
  const [checking, setChecking] = useState(false);

  // Run debounced document/image/AI multilingual moderation when text or files change
  useEffect(() => {
    if (!enabled) {
      setAsyncResult({ safe: true, reason: null, categories: [], matchedSnippet: null });
      setChecking(false);
      return;
    }

    const trimmed = String(text ?? "").trim();
    const list = [...(file ? [file] : []), ...(files ?? [])];

    if (!localTextResult.safe || !localFileNameResult.safe) {
      setAsyncResult({ safe: true, reason: null, categories: [], matchedSnippet: null });
      setChecking(false);
      return;
    }

    if (!trimmed && list.length === 0) {
      setAsyncResult({ safe: true, reason: null, categories: [], matchedSnippet: null });
      setChecking(false);
      return;
    }

    // Immediate reset while re-evaluating changed text/files
    setAsyncResult({ safe: true, reason: null, categories: [], matchedSnippet: null });

    let cancelled = false;
    const delayMs = list.length > 0 ? 120 : 480;
    const timer = window.setTimeout(() => {
      void (async () => {
        setChecking(true);
        try {
          const token = isSignedIn ? await getToken() : null;
          const res = await verifyContentBeforeSend({
            text: trimmed,
            files: list,
            authToken: token,
            skipServerWhenLocalSafe: trimmed.length < 3 && list.length === 0,
          });
          if (!cancelled) {
            setAsyncResult(res);
          }
        } finally {
          if (!cancelled) {
            setChecking(false);
          }
        }
      })();
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, text, fileListKey, localTextResult.safe, localFileNameResult.safe, isSignedIn]);

  const effective = !localTextResult.safe
    ? localTextResult
    : !localFileNameResult.safe
      ? localFileNameResult
      : asyncResult;

  const blocked = !effective.safe;
  const prevReasonRef = useRef<string | null>(null);

  useEffect(() => {
    if (!toastOnFlag) return;
    if (blocked && effective.reason && prevReasonRef.current !== effective.reason) {
      toast({
        title: "Sending disabled — unwanted content detected",
        description: effective.reason,
        variant: "destructive",
      });
    }
    prevReasonRef.current = blocked ? effective.reason : null;
  }, [blocked, effective.reason, toastOnFlag, toast]);

  return {
    safe: effective.safe,
    blocked,
    checking,
    reason: effective.reason,
    categories: effective.categories,
  };
}
