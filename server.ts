import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import JSZip from "jszip";
import { extractText, getDocumentProxy } from "unpdf";
import { GoogleGenAI, Type } from "@google/genai";
import { checkTextSafety } from "./src/lib/contentSafetyCore.ts";
import {
  canonicalEmailKey,
  normalizeEmailAddress,
  validateSignupEmail,
} from "./src/lib/emailValidation.ts";

function loadLocalEnv(): void {
  try {
    const envPath = path.resolve(process.cwd(), ".env");
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore .env read issues
  }
}

loadLocalEnv();

const PORT = Number(process.env.PORT) || 3000;
const PRIMARY_MODEL = "gemini-4-hydrogen";
const FALLBACK_MODEL = "gemini-3.1-flash-lite";
const MODELS = [PRIMARY_MODEL, FALLBACK_MODEL] as const;

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "www.youtu.be",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);
const YOUTUBE_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const JWT_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

function getGeminiKey(): string | undefined {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return undefined;
  if (
    /^MY_/i.test(key) ||
    /^YOUR_/i.test(key) ||
    key.includes("REPLACE_ME") ||
    key.startsWith("<") ||
    key.length < 20
  ) {
    return undefined;
  }
  return key;
}

function getGenAiClient(): GoogleGenAI | null {
  const apiKey = getGeminiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

const SUPABASE_URL = "https://zqfbkmabjhckeyjrnprh.supabase.co";
// Publishable (anon) key: public by design, identical to the one in the browser client.
const SUPABASE_PUBLISHABLE_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpxZmJrbWFiamhja2V5anJucHJoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQyMTU1MjYsImV4cCI6MjA5OTc5MTUyNn0.qUWZfgYxmumzZx0yVrh0RRjMdX3xoQ-A_kpxDkBTngQ";

const verifiedTokens = new Map<string, { userId: string; expires: number }>();
const rateWindow = new Map<string, number[]>();
const RATE_LIMIT_PER_MIN = 20;

/**
 * Verifies the caller's session with Supabase (which checks the Clerk token's signature),
 * then applies a small per-user rate limit so nobody can drain the free AI quota.
 * Returns the user id, or null after sending an error response.
 */
async function requireUser(req: Request, res: Response): Promise<string | null> {
  const authHeader = req.headers.authorization ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    res.status(401).json({ success: false, error: "Authentication required. Please sign in." });
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token || !JWT_RE.test(token)) {
    res.status(401).json({ success: false, error: "Invalid session token. Please sign in again." });
    return null;
  }

  const now = Date.now();
  let entry = verifiedTokens.get(token);
  if (!entry || entry.expires < now) {
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/clerk_user_id`, {
        method: "POST",
        headers: {
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: "{}",
        signal: AbortSignal.timeout(6000),
      });
      const userId = r.ok ? await r.json().catch(() => null) : null;
      if (typeof userId !== "string" || !userId) {
        res.status(401).json({ success: false, error: "Invalid session token. Please sign in again." });
        return null;
      }
      entry = { userId, expires: now + 60_000 };
      verifiedTokens.set(token, entry);
      if (verifiedTokens.size > 2000) verifiedTokens.clear();
    } catch {
      res.status(503).json({ success: false, error: "Could not verify your session. Please try again." });
      return null;
    }
  }

  const recent = (rateWindow.get(entry.userId) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= RATE_LIMIT_PER_MIN) {
    res.status(429).json({ success: false, error: "Too many AI requests. Please wait a minute." });
    return null;
  }
  recent.push(now);
  rateWindow.set(entry.userId, recent);
  if (rateWindow.size > 5000) rateWindow.clear();
  return entry.userId;
}

function decodeJwtSub(token: string): string {
  try {
    const parts = token.split(".");
    if (parts.length >= 2) {
      const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
      const payload = JSON.parse(Buffer.from(b64 + pad, "base64").toString("utf8")) as {
        sub?: unknown;
      };
      if (typeof payload.sub === "string" && payload.sub.trim()) {
        return payload.sub.trim();
      }
    }
  } catch {
    // Fallback below
  }
  return `tok_${crypto.createHash("sha256").update(token).digest("hex").slice(0, 24)}`;
}

function extractYouTubeId(rawUrl: string): { ok: true; videoId: string; canonicalUrl: string } | { ok: false; error: string } {
  const trimmed = String(rawUrl ?? "").trim();
  if (!trimmed) return { ok: false, error: "Paste a YouTube video URL." };
  let normalized = trimmed;
  if (!/^https?:\/\//i.test(normalized)) normalized = `https://${normalized}`;
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return { ok: false, error: "Invalid YouTube URL." };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "Only HTTP/HTTPS YouTube URLs are supported." };
  }
  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) {
    return { ok: false, error: "Only youtube.com and youtu.be links are supported." };
  }

  let candidate = "";
  const segments = parsed.pathname.split("/").filter(Boolean);
  if (host === "youtu.be" || host === "www.youtu.be") {
    candidate = segments[0] ?? "";
  } else if (parsed.searchParams.has("v")) {
    candidate = parsed.searchParams.get("v") ?? "";
  } else if (
    segments[0] &&
    ["embed", "shorts", "live", "v"].includes(segments[0].toLowerCase()) &&
    segments[1]
  ) {
    candidate = segments[1];
  }

  if (!YOUTUBE_VIDEO_ID_RE.test(candidate)) {
    return { ok: false, error: "Could not find a valid YouTube video ID in that link." };
  }
  return {
    ok: true,
    videoId: candidate,
    canonicalUrl: `https://www.youtube.com/watch?v=${candidate}`,
  };
}

function parseIsoDurationSeconds(iso: string): number {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(String(iso ?? "").trim());
  if (!m) return 0;
  const days = Number(m[1] ?? 0);
  const hours = Number(m[2] ?? 0);
  const minutes = Number(m[3] ?? 0);
  const seconds = Number(m[4] ?? 0);
  const total = days * 86400 + hours * 3600 + minutes * 60 + seconds;
  return Number.isFinite(total) && total > 0 ? Math.min(86400, total) : 0;
}

async function generateWithFallback(
  ai: GoogleGenAI,
  buildParams: (model: string) => Parameters<GoogleGenAI["models"]["generateContent"]>[0],
) {
  let lastError: unknown = null;
  for (let i = 0; i < MODELS.length; i++) {
    const model = MODELS[i];
    try {
      return await ai.models.generateContent(buildParams(model));
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const canFallback =
        msg.includes("400") ||
        msg.includes("404") ||
        msg.includes("429") ||
        msg.includes("503") ||
        msg.includes("NOT_FOUND") ||
        msg.includes("INVALID_ARGUMENT") ||
        msg.includes("UNAVAILABLE");
      if (!canFallback || i === MODELS.length - 1) throw err;
    }
  }
  throw lastError;
}

const app = express();
app.use(express.json({ limit: "32mb" }));

// Lightweight gzip compression for JSON, HTML, JS, CSS, and SVG payloads
app.use((req: Request, res: Response, next: NextFunction) => {
  const acceptEncoding = String(req.headers["accept-encoding"] ?? "");
  if (!acceptEncoding.includes("gzip") || req.method === "HEAD") {
    next();
    return;
  }

  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);
  const chunks: Buffer[] = [];
  let bypassed = false;

  const isCompressible = () => {
    if (res.getHeader("Content-Encoding")) return false;
    const ct = String(res.getHeader("Content-Type") ?? "").toLowerCase();
    return (
      ct.startsWith("text/") ||
      ct.includes("application/json") ||
      ct.includes("application/javascript") ||
      ct.includes("image/svg+xml") ||
      ct.includes("application/manifest+json")
    );
  };

  res.write = ((chunk: unknown, encoding?: BufferEncoding, cb?: (err?: Error | null) => void) => {
    if (bypassed) {
      return origWrite(chunk as string, encoding as BufferEncoding, cb);
    }
    if (!res.headersSent && !isCompressible()) {
      bypassed = true;
      return origWrite(chunk as string, encoding as BufferEncoding, cb);
    }
    if (chunk !== undefined && chunk !== null) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), encoding));
    }
    if (typeof cb === "function") cb();
    return true;
  }) as Response["write"];

  res.end = ((chunk?: unknown, encoding?: BufferEncoding, cb?: () => void) => {
    if (bypassed) {
      return origEnd(chunk as string, encoding as BufferEncoding, cb);
    }
    if (chunk !== undefined && chunk !== null && typeof chunk !== "function") {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), encoding));
    }
    const raw = Buffer.concat(chunks);
    if (!isCompressible() || raw.length < 1024 || res.headersSent) {
      return origEnd(raw, cb);
    }
    res.setHeader("Content-Encoding", "gzip");
    res.removeHeader("Content-Length");
    const vary = res.getHeader("Vary");
    res.setHeader("Vary", vary ? `${vary}, Accept-Encoding` : "Accept-Encoding");
    return origEnd(zlib.gzipSync(raw, { level: 6 }), cb);
  }) as Response["end"];

  next();
});

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ ok: true, aiConfigured: Boolean(getGeminiKey()) });
});

const ipWindow = new Map<string, number[]>();
app.post("/api/youtube/metadata", async (req: Request, res: Response) => {
  // Public lookup, but limited per address so the YouTube quota cannot be drained.
  const ip = String(req.ip ?? "unknown");
  const nowMs = Date.now();
  const hits = (ipWindow.get(ip) ?? []).filter((t) => nowMs - t < 60_000);
  if (hits.length >= 30) {
    res.status(429).json({ success: false, error: "Too many requests. Please wait a minute." });
    return;
  }
  hits.push(nowMs);
  ipWindow.set(ip, hits);
  if (ipWindow.size > 5000) ipWindow.clear();

  const rawUrl = typeof req.body?.youtubeUrl === "string" ? req.body.youtubeUrl : "";
  const parsed = extractYouTubeId(rawUrl);
  if (parsed.ok === false) {
    res.status(400).json({ success: false, error: parsed.error });
    return;
  }

  const { videoId, canonicalUrl } = parsed;
  let title = "";
  let channelTitle: string | null = null;
  let durationSeconds = 0;

  const youtubeApiKey = process.env.YOUTUBE_API_KEY?.trim();
  if (youtubeApiKey) {
    try {
      const apiUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
      apiUrl.searchParams.set("part", "snippet,contentDetails");
      apiUrl.searchParams.set("id", videoId);
      apiUrl.searchParams.set("key", youtubeApiKey);
      const ytRes = await fetch(apiUrl.toString(), { signal: AbortSignal.timeout(8000) });
      if (ytRes.ok) {
        const ytData = (await ytRes.json()) as {
          items?: Array<{
            snippet?: { title?: string; channelTitle?: string };
            contentDetails?: { duration?: string };
          }>;
        };
        const item = ytData.items?.[0];
        if (item?.snippet?.title) title = item.snippet.title.trim().slice(0, 200);
        if (item?.snippet?.channelTitle) channelTitle = item.snippet.channelTitle.trim().slice(0, 120);
        if (item?.contentDetails?.duration) {
          durationSeconds = parseIsoDurationSeconds(item.contentDetails.duration);
        }
      }
    } catch {
      // Fallback below
    }
  }

  if (!title) {
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
        { signal: AbortSignal.timeout(7000) },
      );
      if (oembedRes.ok) {
        const data = (await oembedRes.json()) as { title?: string; author_name?: string };
        if (typeof data?.title === "string" && data.title.trim()) {
          title = data.title.trim().slice(0, 200);
        }
        if (typeof data?.author_name === "string" && data.author_name.trim()) {
          channelTitle = channelTitle ?? data.author_name.trim().slice(0, 120);
        }
      }
    } catch {
      // Fallback below
    }
  }

  if (!title) {
    try {
      const noembedRes = await fetch(
        `https://noembed.com/embed?url=${encodeURIComponent(canonicalUrl)}`,
        { signal: AbortSignal.timeout(7000) },
      );
      if (noembedRes.ok) {
        const data = (await noembedRes.json()) as { title?: string; author_name?: string };
        if (typeof data?.title === "string" && data.title.trim()) {
          title = data.title.trim().slice(0, 200);
        }
        if (typeof data?.author_name === "string" && data.author_name.trim()) {
          channelTitle = channelTitle ?? data.author_name.trim().slice(0, 120);
        }
      }
    } catch {
      // Fallback below
    }
  }

  if (!title || durationSeconds === 0) {
    try {
      const watchRes = await fetch(canonicalUrl, {
        headers: {
          "Accept-Language": "en-US,en;q=0.9",
          "User-Agent": "Mozilla/5.0 (compatible; IdeaHubPlus/1.0)",
        },
        signal: AbortSignal.timeout(7000),
      });
      if (watchRes.ok) {
        const html = await watchRes.text();
        if (durationSeconds === 0) {
          const lenMatch = /"lengthSeconds"\s*:\s*"(\d+)"/.exec(html);
          if (lenMatch?.[1]) {
            const parsedLen = Number(lenMatch[1]);
            if (Number.isFinite(parsedLen) && parsedLen > 0) {
              durationSeconds = Math.min(86400, Math.round(parsedLen));
            }
          }
        }
        if (!title) {
          const ogMatch = /<meta\s+property="og:title"\s+content="([^"]+)"/i.exec(html);
          const titleMatch = /<title>([^<]+)<\/title>/i.exec(html);
          const candidate = ogMatch?.[1] || titleMatch?.[1] || "";
          const cleaned = candidate.replace(/\s*-\s*YouTube\s*$/i, "").trim();
          if (cleaned && cleaned.toLowerCase() !== "youtube") {
            title = cleaned.slice(0, 200);
          }
        }
      }
    } catch {
      // Ignore watch scrape issues
    }
  }

  if (!title) {
    res.status(404).json({
      success: false,
      error: "Could not auto-detect title for this YouTube video. You can type your study topic manually.",
    });
    return;
  }

  res.json({
    success: true,
    videoId,
    canonicalUrl,
    title,
    channelTitle,
    durationSeconds,
  });
});

interface ChatDocInput {
  name?: string;
  mimeType?: string;
  textContent?: string;
  base64Data?: string;
}

app.post("/api/ai/chat", async (req: Request, res: Response) => {
  if (!(await requireUser(req, res))) return;

  const ai = getGenAiClient();
  if (!ai) {
    res.status(503).json({
      success: false,
      code: "NOT_CONFIGURED",
      error: "AI service is not configured on the local server.",
    });
    return;
  }

  try {
    const rawMessage = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    const context = typeof req.body?.context === "string" ? req.body.context.slice(0, 400) : "";
    const persona = typeof req.body?.persona === "string" ? req.body.persona.slice(0, 600) : "";
    const imageDataUrl =
      typeof req.body?.imageDataUrl === "string" ? req.body.imageDataUrl : null;
    const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-12) : [];
    const rawDocs = Array.isArray(req.body?.documents)
      ? (req.body.documents as ChatDocInput[]).slice(0, 4)
      : [];

    if (!rawMessage && !imageDataUrl && rawDocs.length === 0) {
      res.status(400).json({ success: false, error: "Enter a message or attach a file." });
      return;
    }

    const userParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

    if (imageDataUrl) {
      const m = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i.exec(
        imageDataUrl,
      );
      if (m) {
        userParts.push({
          inlineData: {
            mimeType: m[1].toLowerCase() === "image/jpg" ? "image/jpeg" : m[1].toLowerCase(),
            data: m[2],
          },
        });
      }
    }

    const docNotes: string[] = [];
    for (const doc of rawDocs) {
      const safeName = String(doc?.name ?? "document").slice(0, 120);
      const mimeType = String(doc?.mimeType ?? "").toLowerCase();
      if (mimeType === "application/pdf" && typeof doc?.base64Data === "string" && doc.base64Data.length > 0) {
        let extractedPdfText = typeof doc?.textContent === "string" ? doc.textContent.trim() : "";
        if (!extractedPdfText) {
          extractedPdfText = await extractPdfTextServer(doc.base64Data);
        }
        // Only send inline PDF bytes when under ~3.5MB encoded; otherwise send extracted text so books succeed reliably
        if (doc.base64Data.length <= 4_500_000) {
          userParts.push({
            inlineData: {
              mimeType: "application/pdf",
              data: doc.base64Data,
            },
          });
        }
        if (extractedPdfText) {
          docNotes.push(`[PDF Document: ${safeName}]\n${extractedPdfText.slice(0, 35000)}`);
        } else {
          docNotes.push(`Attached PDF document: ${safeName}`);
        }
      } else if (typeof doc?.textContent === "string" && doc.textContent.trim()) {
        docNotes.push(
          `[Document: ${safeName}]\n${doc.textContent.trim().slice(0, 35000)}`,
        );
      }
    }

    const combinedText = [
      rawMessage || (imageDataUrl || rawDocs.length > 0 ? "Please analyze the attached file(s)." : ""),
      ...docNotes,
    ]
      .filter(Boolean)
      .join("\n\n");

    userParts.push({ text: combinedText.slice(0, 60000) });

    const contents = [
      ...rawHistory
        .filter(
          (item: { role?: unknown; content?: unknown }) =>
            (item.role === "user" || item.role === "assistant") &&
            typeof item.content === "string" &&
            item.content.trim().length > 0,
        )
        .map((item: { role: string; content: string }) => ({
          role: item.role === "assistant" ? "model" : "user",
          parts: [{ text: item.content.slice(0, 4000) }],
        })),
      { role: "user", parts: userParts },
    ];

    const systemInstruction = [
      "You are IdeaHub+ Study Mentor, a helpful, clear, and accurate learning and career assistant.",
      persona ? `User profile mode: ${persona}` : "",
      context ? `Session context: ${context}` : "",
      "Use clean formatting (short paragraphs, bullet points, or code blocks where helpful). Never invent fake citations.",
    ]
      .filter(Boolean)
      .join("\n");

    const response = await generateWithFallback(ai, (model) => ({
      model,
      contents,
      config: {
        systemInstruction,
      },
    }));

    const text = response.text?.trim();
    if (!text) {
      res.status(502).json({ success: false, error: "AI returned an empty response." });
      return;
    }

    res.json({ success: true, message: text });
  } catch (err) {
    console.error("[/api/ai/chat] error:", err);
    const rawMsg = err instanceof Error ? err.message : "AI chat request failed.";
    const lower = rawMsg.toLowerCase();
    if (lower.includes("api_key_invalid") || lower.includes("api key not valid")) {
      res.status(503).json({
        success: false,
        code: "NOT_CONFIGURED",
        error: "Gemini API key is invalid or not configured. Please check GEMINI_API_KEY in Settings > Secrets.",
      });
      return;
    }
    const friendly =
      lower.includes("payload") || lower.includes("too large") || lower.includes("request entity")
        ? "That document is too large to analyze all at once. Try uploading a smaller section or PDF under 6 MB."
        : rawMsg;
    res.status(502).json({ success: false, error: friendly });
  }
});

app.post("/api/documents/extract-pdf", async (req: Request, res: Response) => {
  const userId = await requireUser(req, res);
  if (!userId) return;
  try {
    const fileBase64 = typeof req.body?.fileBase64 === "string" ? req.body.fileBase64.trim() : "";
    if (!fileBase64) {
      res.status(400).json({ success: false, error: "Missing PDF data." });
      return;
    }
    const text = await extractPdfTextServer(fileBase64);
    res.json({ success: true, text: text.slice(0, 45000) });
  } catch (err) {
    res.status(422).json({
      success: false,
      error: err instanceof Error ? err.message : "Could not extract PDF text.",
    });
  }
});

app.post("/api/safety/moderate", async (req: Request, res: Response) => {
  const userId = await requireUser(req, res);
  if (!userId) return;

  try {
    const text = typeof req.body?.text === "string" ? req.body.text.trim().slice(0, 8000) : "";
    const filename = typeof req.body?.filename === "string" ? req.body.filename.trim().slice(0, 200) : "";
    let documentText =
      typeof req.body?.documentText === "string" ? req.body.documentText.trim().slice(0, 35000) : "";
    const documentBase64 =
      typeof req.body?.documentBase64 === "string" ? req.body.documentBase64.trim() : "";
    const documentMimeType =
      typeof req.body?.documentMimeType === "string" ? req.body.documentMimeType.toLowerCase() : "";
    const imageBase64 =
      typeof req.body?.imageBase64 === "string" ? req.body.imageBase64.trim() : "";
    const rawImageMime =
      typeof req.body?.imageMimeType === "string" ? req.body.imageMimeType.toLowerCase() : "image/jpeg";
    const imageMimeType = ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(rawImageMime)
      ? rawImageMime
      : "image/jpeg";

    // Extract text from PDF or DOCX if documentText wasn't already supplied
    if (!documentText && documentBase64) {
      if (documentMimeType === "application/pdf" || filename.toLowerCase().endsWith(".pdf")) {
        documentText = (await extractPdfTextServer(documentBase64)).slice(0, 35000);
      } else if (
        documentMimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
        filename.toLowerCase().endsWith(".docx")
      ) {
        documentText = (await extractDocxTextServer(documentBase64)).slice(0, 35000);
      }
    }

    // 1. Deterministic multilingual + obfuscation rule check across text, filename, and document text
    for (const [label, sample] of [
      ["message", text],
      ["filename", filename],
      ["document", documentText],
    ] as const) {
      if (!sample) continue;
      const ruleHit = checkTextSafety(sample);
      if (!ruleHit.safe) {
        res.json({
          success: true,
          allowed: false,
          source: "rules",
          categories: ruleHit.categories,
          reason:
            label === "filename"
              ? `Attachment filename "${filename}" contains unwanted language (${ruleHit.categories.join(", ")}).`
              : label === "document"
                ? `Attached document contains unwanted or abusive language (${ruleHit.categories.join(", ")}).`
                : ruleHit.reason,
        });
        return;
      }
    }

    // 2. Multimodal AI moderation for arbitrary languages, nuanced abuse, images, and PDFs
    const ai = getGenAiClient();
    if (!ai) {
      res.json({
        success: true,
        allowed: true,
        source: "rules",
        categories: [],
        reason: null,
      });
      return;
    }

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (imageBase64 && imageBase64.length <= 4_500_000) {
      parts.push({ inlineData: { mimeType: imageMimeType, data: imageBase64 } });
    }
    if (
      documentBase64 &&
      documentBase64.length <= 4_500_000 &&
      (documentMimeType === "application/pdf" || filename.toLowerCase().endsWith(".pdf"))
    ) {
      parts.push({ inlineData: { mimeType: "application/pdf", data: documentBase64 } });
    }

    const textSections = [
      text ? `User text:\n${text}` : "",
      filename ? `Attachment name: ${filename}` : "",
      documentText ? `Document excerpt:\n${documentText.slice(0, 12000)}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    if (parts.length === 0 && !textSections) {
      res.json({ success: true, allowed: true, source: "rules", categories: [], reason: null });
      return;
    }

    parts.push({
      text: [
        "Evaluate the provided user submission (which may be in any world language, transliteration, slang, censored/masked words like fu** off, image, or document).",
        "Flag allowed=false ONLY if it contains unwanted/harmful content: profanity, swear words, personal insults, harassment, bullying, threats, hate speech, slurs, explicit/sexual/NSFW imagery or text, graphic violence, or phishing/scams.",
        "Normal friendly greetings, study discussions, technical questions, and safe documents/images must return allowed=true.",
        textSections || "Analyze the attached media.",
      ].join("\n\n"),
    });

    const response = await generateWithFallback(ai, (model) => ({
      model,
      contents: [{ role: "user", parts }],
      config: {
        systemInstruction:
          "You are a strict multilingual & multimodal community safety moderator. Detect abusive, profane, harassing, hateful, threatening, NSFW, or scam content in any language, masked spelling, image, or document.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            allowed: { type: Type.BOOLEAN },
            categories: { type: Type.ARRAY, items: { type: Type.STRING } },
            reason: { type: Type.STRING },
          },
          required: ["allowed", "categories", "reason"],
        },
      },
    }));

    const parsed = JSON.parse(response.text || "{}") as {
      allowed?: boolean;
      categories?: string[];
      reason?: string;
    };

    const allowed = parsed.allowed !== false;
    res.json({
      success: true,
      allowed,
      source: "ai",
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      reason: allowed
        ? null
        : parsed.reason ||
          "Unwanted, abusive, or unsafe content detected. Please edit or remove it before sending.",
    });
  } catch (err) {
    console.warn("[/api/safety/moderate] non-blocking error:", err);
    res.json({
      success: true,
      allowed: true,
      source: "rules",
      categories: [],
      reason: null,
    });
  }
});

app.post("/api/ai/transcribe", async (req: Request, res: Response) => {
  if (!(await requireUser(req, res))) return;

  const ai = getGenAiClient();
  if (!ai) {
    res.status(503).json({
      success: false,
      code: "NOT_CONFIGURED",
      error: "Voice transcription requires Gemini configuration on the server.",
    });
    return;
  }

  try {
    const audioBase64 = typeof req.body?.audioBase64 === "string" ? req.body.audioBase64.trim() : "";
    const rawMime = typeof req.body?.mimeType === "string" ? req.body.mimeType.toLowerCase() : "audio/webm";
    const allowedMimes = new Set([
      "audio/webm",
      "audio/mp4",
      "audio/mpeg",
      "audio/ogg",
      "audio/wav",
      "audio/x-m4a",
    ]);
    const cleanMime = rawMime.split(";")[0].trim();
    const mimeType = allowedMimes.has(cleanMime) ? cleanMime : "audio/webm";

    if (!audioBase64 || audioBase64.length > 12_000_000) {
      res.status(400).json({ success: false, error: "Invalid or oversized audio recording." });
      return;
    }

    const response = await generateWithFallback(ai, (model) => ({
      model,
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType, data: audioBase64 } },
            {
              text: "Transcribe the spoken speech in this audio verbatim into plain text with proper punctuation. Output ONLY the transcribed words, or an empty string if silent.",
            },
          ],
        },
      ],
    }));

    res.json({ success: true, transcript: (response.text ?? "").trim() });
  } catch (err) {
    console.error("[/api/ai/transcribe] error:", err);
    res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : "Could not transcribe audio.",
    });
  }
});

app.post("/api/ai/career-roadmap", async (req: Request, res: Response) => {
  if (!(await requireUser(req, res))) return;
  const ai = getGenAiClient();
  if (!ai) {
    res.status(503).json({ success: false, code: "NOT_CONFIGURED", error: "AI not configured." });
    return;
  }

  try {
    const targetRole = String(req.body?.targetRole ?? "").trim().slice(0, 140);
    const weeklyHours = Math.max(1, Math.min(60, Math.round(Number(req.body?.weeklyHours) || 10)));
    const skillRatings = Array.isArray(req.body?.skillRatings) ? req.body.skillRatings.slice(0, 20) : [];
    const profileSnapshot = req.body?.profileSnapshot ?? {};

    if (targetRole.length < 2) {
      res.status(400).json({ success: false, error: "Target role is required." });
      return;
    }

    const prompt = JSON.stringify({
      target_role: targetRole,
      weekly_hours: weeklyHours,
      skill_ratings: skillRatings,
      profile_context: profileSnapshot,
    });

    const response = await generateWithFallback(ai, (model) => ({
      model,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Create a practical, ordered 5 to 7 step learning & project roadmap for this learner:\n${prompt}\nSkip basics for skills rated 4-5. Ensure free_resource_label suggests high-quality open educational resources or documentation without inventing fake URLs.`,
            },
          ],
        },
      ],
      config: {
        systemInstruction:
          "You are a practical technical career coach creating structured learning roadmaps tailored to the learner's existing skills, education, and weekly hours.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            starting_level: { type: Type.STRING, enum: ["Beginner", "Intermediate", "Advanced"] },
            summary: { type: Type.STRING },
            known_skills: { type: Type.ARRAY, items: { type: Type.STRING } },
            skill_gaps: { type: Type.ARRAY, items: { type: Type.STRING } },
            estimated_total_hours: { type: Type.INTEGER },
            estimated_weeks: { type: Type.INTEGER },
            steps: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  description: { type: Type.STRING },
                  estimated_hours: { type: Type.INTEGER },
                  estimated_weeks: { type: Type.INTEGER },
                  project_title: { type: Type.STRING },
                  project_description: { type: Type.STRING },
                  free_resource_label: { type: Type.STRING },
                  free_resource_notes: { type: Type.STRING },
                },
                required: [
                  "title",
                  "description",
                  "estimated_hours",
                  "estimated_weeks",
                  "project_title",
                  "project_description",
                  "free_resource_label",
                ],
              },
            },
          },
          required: [
            "starting_level",
            "summary",
            "known_skills",
            "skill_gaps",
            "estimated_total_hours",
            "estimated_weeks",
            "steps",
          ],
        },
      },
    }));

    const parsed = JSON.parse(response.text || "{}") as Record<string, unknown>;
    res.json({ success: true, data: parsed });
  } catch (err) {
    console.error("[/api/ai/career-roadmap] error:", err);
    res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : "Could not generate personalized roadmap.",
    });
  }
});

app.post("/api/ai/career-interview", async (req: Request, res: Response) => {
  if (!(await requireUser(req, res))) return;
  const ai = getGenAiClient();
  if (!ai) {
    res.status(503).json({ success: false, code: "NOT_CONFIGURED", error: "AI not configured." });
    return;
  }

  try {
    const targetRole = String(req.body?.targetRole ?? "").trim().slice(0, 140);
    const level = String(req.body?.level ?? "Intermediate");
    const skills = Array.isArray(req.body?.skills) ? req.body.skills.slice(0, 20) : [];
    const resumeProjects = Array.isArray(req.body?.resumeProjects) ? req.body.resumeProjects.slice(0, 8) : [];

    if (targetRole.length < 2) {
      res.status(400).json({ success: false, error: "Target role is required." });
      return;
    }

    const response = await generateWithFallback(ai, (model) => ({
      model,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Generate 8 tailored interview practice questions across Technical, Project, and HR categories for:\n${JSON.stringify({ targetRole, level, skills, resumeProjects })}`,
            },
          ],
        },
      ],
      config: {
        systemInstruction:
          "You are an experienced technical interviewer generating realistic, high-signal practice questions with concrete guidance and strong sample answers.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: { type: Type.STRING, enum: ["Technical", "Project", "HR"] },
                  difficulty: { type: Type.STRING, enum: ["Beginner", "Intermediate", "Advanced"] },
                  prompt: { type: Type.STRING },
                  what_good_answer_covers: { type: Type.ARRAY, items: { type: Type.STRING } },
                  sample_answer: { type: Type.STRING },
                },
                required: [
                  "category",
                  "difficulty",
                  "prompt",
                  "what_good_answer_covers",
                  "sample_answer",
                ],
              },
            },
          },
          required: ["questions"],
        },
      },
    }));

    const parsed = JSON.parse(response.text || "{}") as { questions?: unknown[] };
    res.json({ success: true, questions: parsed.questions ?? [] });
  } catch (err) {
    console.error("[/api/ai/career-interview] error:", err);
    res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : "Could not generate interview questions.",
    });
  }
});

app.post("/api/ai/career-feedback", async (req: Request, res: Response) => {
  if (!(await requireUser(req, res))) return;
  const ai = getGenAiClient();
  if (!ai) {
    res.status(503).json({ success: false, code: "NOT_CONFIGURED", error: "AI not configured." });
    return;
  }

  try {
    const questionPrompt = String(req.body?.questionPrompt ?? "").trim();
    const expectedGuidance = String(req.body?.expectedGuidance ?? "");
    const referenceAnswer = String(req.body?.referenceAnswer ?? "");
    const answerText = String(req.body?.answerText ?? "").trim();

    if (answerText.length < 10) {
      res.status(400).json({ success: false, error: "Answer must be at least 10 characters." });
      return;
    }

    const response = await generateWithFallback(ai, (model) => ({
      model,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: JSON.stringify({
                question: questionPrompt,
                expected_guidance: expectedGuidance,
                reference_outline: referenceAnswer,
                candidate_answer: answerText,
              }),
            },
          ],
        },
      ],
      config: {
        systemInstruction:
          "Evaluate the candidate's interview answer honestly and constructively. Provide a brief summary, 2-4 specific strengths, and 2-4 actionable gaps.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
            gaps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["summary", "strengths", "gaps"],
        },
      },
    }));

    const parsed = JSON.parse(response.text || "{}") as Record<string, unknown>;
    res.json({ success: true, data: parsed });
  } catch (err) {
    console.error("[/api/ai/career-feedback] error:", err);
    res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : "Could not evaluate answer.",
    });
  }
});

// =============================================================================
// Local Private AI Quiz Store & Generation (@google/genai)
// =============================================================================

interface LocalAiQuestionRecord {
  id: string;
  position: number;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string | null;
}

interface LocalAiQuizRecord {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  category: string;
  difficulty: string;
  domainTags: string[];
  timeLimitSeconds: number;
  sourceType: "topic" | "file";
  sourceLabel: string | null;
  createdAt: string;
  questions: LocalAiQuestionRecord[];
}

interface LocalProctorEvent {
  id: string;
  eventType: string;
  warningNumber: number;
  actionTaken: string;
  details: string | null;
  occurredAt: string;
}

interface LocalQuizSessionRecord {
  id: string;
  quizId: string;
  userId: string;
  status: "in_progress" | "submitted";
  startedAt: string;
  endsAt: string;
  answers: Record<string, number>;
  markedQuestions: string[];
  sectionElapsed: Record<string, number>;
  violationCount: number;
  events: LocalProctorEvent[];
}

interface LocalGradedAnswer {
  questionId: string;
  position: number;
  prompt: string;
  options: string[];
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string | null;
}

interface LocalQuizAttemptRecord {
  id: string;
  quiz_id: string;
  quiz_title: string;
  quiz_category: string;
  quiz_difficulty: string;
  is_ai_generated: true;
  user_id: string;
  correct_count: number;
  total_questions: number;
  score_percent: number;
  coins_awarded: number;
  duration_seconds: number | null;
  created_at: string;
  submission_reason: string;
  violation_count: number;
  proctor_events: LocalProctorEvent[];
  answers: LocalGradedAnswer[];
}

interface LocalQuestionReport {
  id: string;
  quizId: string;
  questionId: string;
  userId: string;
  reason: string;
  createdAt: string;
}

interface LocalQuizStore {
  quizzes: LocalAiQuizRecord[];
  sessions: LocalQuizSessionRecord[];
  attempts: LocalQuizAttemptRecord[];
  reports: LocalQuestionReport[];
}

const QUIZ_STORE_DIR = path.resolve(process.cwd(), ".data");
const QUIZ_STORE_FILE = path.join(QUIZ_STORE_DIR, "ai-quizzes-store.json");

function loadQuizStore(): LocalQuizStore {
  try {
    if (fs.existsSync(QUIZ_STORE_FILE)) {
      const raw = fs.readFileSync(QUIZ_STORE_FILE, "utf8");
      const parsed = JSON.parse(raw) as Partial<LocalQuizStore>;
      return {
        quizzes: Array.isArray(parsed.quizzes) ? parsed.quizzes : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
        reports: Array.isArray(parsed.reports) ? parsed.reports : [],
      };
    }
  } catch (err) {
    console.warn("[ai-quizzes-store] Could not read store, using fresh:", err);
  }
  return { quizzes: [], sessions: [], attempts: [], reports: [] };
}

function saveQuizStore(store: LocalQuizStore): void {
  try {
    fs.mkdirSync(QUIZ_STORE_DIR, { recursive: true });
    fs.writeFileSync(QUIZ_STORE_FILE, JSON.stringify(store, null, 2), "utf8");
  } catch (err) {
    console.error("[ai-quizzes-store] Could not persist store:", err);
  }
}

async function extractDocxTextServer(base64: string): Promise<string> {
  const buf = Buffer.from(base64, "base64");
  const zip = await JSZip.loadAsync(buf);
  const doc = zip.file("word/document.xml");
  if (!doc) {
    throw new Error("Could not find word/document.xml inside that DOCX file.");
  }
  const xml = await doc.async("text");
  return xml
    .replace(/<w:p\b[^>]*>/gi, "\n")
    .replace(/<w:tab\b[^>]*\/>/gi, "\t")
    .replace(/<w:br\b[^>]*\/>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function extractPdfTextServer(base64: string): Promise<string> {
  try {
    const cleaned = base64.replace(/\s+/g, "");
    const buf = Buffer.from(cleaned, "base64");
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { text } = await extractText(pdf, { mergePages: true });
    return (Array.isArray(text) ? text.join("\n") : String(text ?? "")).trim();
  } catch (err) {
    console.warn("[extractPdfTextServer] failed:", err instanceof Error ? err.message : err);
    return "";
  }
}

function gradeLocalQuizSession(
  store: LocalQuizStore,
  quiz: LocalAiQuizRecord,
  session: LocalQuizSessionRecord,
  submittedAnswers: Record<string, number>,
  submissionReason: string,
) {
  const nowIso = new Date().toISOString();
  const startedMs = new Date(session.startedAt).getTime();
  const durationSeconds = Number.isFinite(startedMs)
    ? Math.max(1, Math.round((Date.now() - startedMs) / 1000))
    : null;

  let correctCount = 0;
  const graded: LocalGradedAnswer[] = quiz.questions.map((q) => {
    const rawSel = submittedAnswers[q.id];
    const selectedIndex =
      typeof rawSel === "number" && Number.isInteger(rawSel) && rawSel >= 0 && rawSel < q.options.length
        ? rawSel
        : -1;
    const isCorrect = selectedIndex === q.correctOptionIndex;
    if (isCorrect) correctCount += 1;
    return {
      questionId: q.id,
      position: q.position,
      prompt: q.prompt,
      options: q.options,
      selectedIndex,
      correctIndex: q.correctOptionIndex,
      isCorrect,
      explanation: q.explanation,
    };
  });

  const totalQuestions = Math.max(1, quiz.questions.length);
  const scorePercent = Math.round((correctCount / totalQuestions) * 100);
  const attemptId = `local-att-${crypto.randomUUID()}`;

  const attemptRow: LocalQuizAttemptRecord = {
    id: attemptId,
    quiz_id: quiz.id,
    quiz_title: quiz.title,
    quiz_category: quiz.category,
    quiz_difficulty: quiz.difficulty,
    is_ai_generated: true,
    user_id: quiz.userId,
    correct_count: correctCount,
    total_questions: totalQuestions,
    score_percent: scorePercent,
    coins_awarded: 0,
    duration_seconds: durationSeconds,
    created_at: nowIso,
    submission_reason: submissionReason,
    violation_count: session.violationCount,
    proctor_events: [...session.events],
    answers: graded,
  };

  session.status = "submitted";
  session.answers = { ...submittedAnswers };
  store.attempts.unshift(attemptRow);
  saveQuizStore(store);

  return {
    success: true,
    attemptId,
    sessionId: session.id,
    createdAt: nowIso,
    startedAt: session.startedAt,
    endsAt: session.endsAt,
    submittedAt: nowIso,
    submissionReason,
    violationCount: session.violationCount,
    proctorEvents: session.events,
    quizId: quiz.id,
    isAiGenerated: true,
    sourceType: quiz.sourceType,
    sourceLabel: quiz.sourceLabel,
    correctCount,
    totalQuestions,
    scorePercent,
    durationSeconds,
    coinsAwarded: 0,
    alreadyAwarded: true,
    totalCoins: 0,
    results: graded,
  };
}

function summarizeLocalQuiz(quiz: LocalAiQuizRecord, attempts: LocalQuizAttemptRecord[]) {
  const quizAttempts = attempts.filter((a) => a.quiz_id === quiz.id && a.user_id === quiz.userId);
  const best = quizAttempts.reduce<number | null>(
    (acc, cur) => (acc === null || cur.score_percent > acc ? cur.score_percent : acc),
    null,
  );
  return {
    id: quiz.id,
    title: quiz.title,
    description: quiz.description,
    category: quiz.category,
    difficulty: quiz.difficulty,
    domain_tags: quiz.domainTags,
    reward_coins: 0,
    time_limit_seconds: quiz.timeLimitSeconds,
    is_ai_generated: true,
    source_type: quiz.sourceType,
    source_label: quiz.sourceLabel,
    question_count: quiz.questions.length,
    already_claimed_coins: true,
    best_score_percent: best,
  };
}

app.post("/api/ai/generate-quiz", async (req: Request, res: Response) => {
  const userId = await requireUser(req, res);
  if (!userId) return;

  const ai = getGenAiClient();
  if (!ai) {
    res.status(503).json({
      success: false,
      code: "NOT_CONFIGURED",
      error: "AI quiz generation requires GEMINI_API_KEY configured on the server.",
    });
    return;
  }

  try {
    const mode = req.body?.mode === "file" ? "file" : "topic";
    const domain = String(req.body?.domain ?? "General Knowledge").trim().slice(0, 60) || "General Knowledge";
    const difficulty = ["Beginner", "Intermediate", "Advanced"].includes(String(req.body?.difficulty))
      ? String(req.body.difficulty)
      : "Intermediate";
    const requestedCount = Math.max(5, Math.min(30, Math.round(Number(req.body?.questionCount) || 10)));

    const userParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    let sourceLabel: string;

    if (mode === "topic") {
      const topic = String(req.body?.topic ?? "").trim().slice(0, 160);
      if (topic.length < 2) {
        res.status(400).json({ success: false, error: "Please enter a topic between 2 and 160 characters." });
        return;
      }
      sourceLabel = topic;
      userParts.push({
        text: [
          `Generate a high-quality ${difficulty} multiple-choice quiz with exactly ${requestedCount} questions on the topic: "${topic}".`,
          `Domain/subject area: ${domain}.`,
          "For every question: provide 4 distinct options, exact integer correct_option_index (0-3), a concise educational explanation, and a short concept source_line.",
          "Return valid JSON matching the schema with insufficient_content = false.",
        ].join("\n"),
      });
    } else {
      const fileName = String(req.body?.fileName ?? "notes").trim().slice(0, 120);
      const mimeType = String(req.body?.mimeType ?? "").toLowerCase();
      const fileBase64 = typeof req.body?.fileBase64 === "string" ? req.body.fileBase64.trim() : "";
      if (!fileBase64) {
        res.status(400).json({ success: false, error: "Please upload a PDF or DOCX file." });
        return;
      }
      sourceLabel = fileName;
      const isDocx =
        fileName.toLowerCase().endsWith(".docx") ||
        mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

      if (isDocx) {
        const extracted = await extractDocxTextServer(fileBase64);
        if (extracted.length < 40) {
          res.status(400).json({
            success: false,
            error: "Not enough readable text found inside that DOCX file.",
          });
          return;
        }
        userParts.push({
          text: [
            `Generate a ${difficulty} multiple-choice quiz with up to ${requestedCount} questions grounded strictly in this uploaded DOCX ("${fileName}"):`,
            `Domain: ${domain}`,
            "",
            extracted.slice(0, 55000),
          ].join("\n"),
        });
      } else {
        const extractedPdf = await extractPdfTextServer(fileBase64);
        if (fileBase64.length <= 4_500_000 || !extractedPdf) {
          userParts.push({
            inlineData: {
              mimeType: "application/pdf",
              data: fileBase64,
            },
          });
        }
        userParts.push({
          text: extractedPdf
            ? `Generate a ${difficulty} multiple-choice quiz with ${requestedCount} questions grounded strictly in the PDF "${fileName}" (domain: ${domain}). Include exact source_line references from the document for each explanation.\n\nDocument excerpt:\n${extractedPdf.slice(0, 50000)}`
            : `Generate a ${difficulty} multiple-choice quiz with ${requestedCount} questions grounded strictly in the attached PDF "${fileName}" (domain: ${domain}). Include exact source_line references from the document for each explanation.`,
        });
      }
    }

    const response = await generateWithFallback(ai, (model) => ({
      model,
      contents: [{ role: "user", parts: userParts }],
      config: {
        systemInstruction:
          "You are an expert educator writing clear, accurate, non-ambiguous multiple-choice practice questions with 4 distinct answer choices per question and concise explanations.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            insufficient_content: { type: Type.BOOLEAN },
            insufficient_reason: { type: Type.STRING },
            title: { type: Type.STRING },
            description: { type: Type.STRING },
            domain_tags: { type: Type.ARRAY, items: { type: Type.STRING } },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  prompt: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correct_option_index: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                  source_line: { type: Type.STRING },
                },
                required: [
                  "prompt",
                  "options",
                  "correct_option_index",
                  "explanation",
                  "source_line",
                ],
              },
            },
          },
          required: [
            "insufficient_content",
            "insufficient_reason",
            "title",
            "description",
            "domain_tags",
            "questions",
          ],
        },
      },
    }));

    const parsed = JSON.parse(response.text || "{}") as {
      insufficient_content?: boolean;
      insufficient_reason?: string;
      title?: string;
      description?: string;
      domain_tags?: string[];
      questions?: Array<{
        prompt?: string;
        options?: string[];
        correct_option_index?: number;
        explanation?: string;
        source_line?: string;
      }>;
    };

    if (parsed.insufficient_content) {
      res.status(400).json({
        success: false,
        error: parsed.insufficient_reason || "Not enough material to generate a quiz from that source.",
      });
      return;
    }

    const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
    const normalizedQuestions: LocalAiQuestionRecord[] = [];
    for (let i = 0; i < rawQuestions.length && normalizedQuestions.length < 30; i++) {
      const q = rawQuestions[i];
      const prompt = String(q?.prompt ?? "").trim();
      const opts = Array.isArray(q?.options)
        ? q.options.map((o) => String(o ?? "").trim()).filter(Boolean)
        : [];
      if (!prompt || opts.length < 2) continue;
      while (opts.length < 4) opts.push(`Option ${opts.length + 1}`);
      const fourOpts = opts.slice(0, 4);
      const rawIdx = Number(q?.correct_option_index ?? 0);
      const correctIdx =
        Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < fourOpts.length ? rawIdx : 0;
      const baseExp = String(q?.explanation ?? "").trim();
      const srcLine = String(q?.source_line ?? "").trim();
      const explanation =
        srcLine && !baseExp.toLowerCase().includes("source:")
          ? `${baseExp}\n\nSource: ${srcLine}`.trim()
          : baseExp || null;

      normalizedQuestions.push({
        id: `lq-${crypto.randomUUID()}`,
        position: normalizedQuestions.length + 1,
        prompt,
        options: fourOpts,
        correctOptionIndex: correctIdx,
        explanation,
      });
    }

    if (normalizedQuestions.length === 0) {
      res.status(502).json({
        success: false,
        error: "AI could not construct valid questions. Try refining your topic.",
      });
      return;
    }

    const quizRecord: LocalAiQuizRecord = {
      id: `local-ai-${crypto.randomUUID()}`,
      userId,
      title: String(parsed.title || `${sourceLabel} Practice Quiz`).trim().slice(0, 140),
      description: String(
        parsed.description || `Private AI practice quiz on ${sourceLabel}.`,
      )
        .trim()
        .slice(0, 400),
      category: domain,
      difficulty,
      domainTags: Array.isArray(parsed.domain_tags)
        ? parsed.domain_tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
        : [domain],
      timeLimitSeconds: Math.min(10800, Math.max(300, normalizedQuestions.length * 90)),
      sourceType: mode,
      sourceLabel,
      createdAt: new Date().toISOString(),
      questions: normalizedQuestions,
    };

    const store = loadQuizStore();
    store.quizzes.unshift(quizRecord);
    saveQuizStore(store);

    res.json({
      success: true,
      quiz: summarizeLocalQuiz(quizRecord, store.attempts),
    });
  } catch (err) {
    console.error("[/api/ai/generate-quiz] error:", err);
    const rawMsg = err instanceof Error ? err.message : "Could not generate AI quiz right now.";
    const lower = rawMsg.toLowerCase();
    if (lower.includes("api_key_invalid") || lower.includes("api key not valid")) {
      res.status(503).json({
        success: false,
        code: "NOT_CONFIGURED",
        error: "Gemini API key is invalid or not configured. Please check GEMINI_API_KEY in Settings > Secrets.",
      });
      return;
    }
    res.status(502).json({
      success: false,
      error: rawMsg,
    });
  }
});

app.get("/api/quizzes/local", async (req: Request, res: Response) => {
  const userId = await requireUser(req, res);
  if (!userId) return;
  const store = loadQuizStore();
  const userQuizzes = store.quizzes
    .filter((q) => q.userId === userId)
    .map((q) => summarizeLocalQuiz(q, store.attempts));
  const userAttempts = store.attempts.filter((a) => a.user_id === userId);
  const nowMs = Date.now();
  const activeSession = store.sessions.find(
    (s) =>
      s.userId === userId &&
      s.status === "in_progress" &&
      new Date(s.endsAt).getTime() > nowMs,
  );
  res.json({
    success: true,
    quizzes: userQuizzes,
    attempts: userAttempts,
    activeQuizId: activeSession?.quizId ?? null,
  });
});

app.get("/api/quizzes/local/:quizId/questions", async (req: Request, res: Response) => {
  const userId = await requireUser(req, res);
  if (!userId) return;
  const quizId = String(req.params.quizId ?? "");
  const store = loadQuizStore();
  const quiz = store.quizzes.find((q) => q.id === quizId && q.userId === userId);
  if (!quiz) {
    res.status(404).json({ success: false, error: "Private AI quiz not found." });
    return;
  }
  res.json({
    success: true,
    questions: quiz.questions.map((q) => ({
      id: q.id,
      position: q.position,
      prompt: q.prompt,
      options: q.options,
    })),
  });
});

app.delete("/api/quizzes/local/:quizId", async (req: Request, res: Response) => {
  const userId = await requireUser(req, res);
  if (!userId) return;
  const quizId = String(req.params.quizId ?? "");
  const store = loadQuizStore();
  const before = store.quizzes.length;
  store.quizzes = store.quizzes.filter((q) => !(q.id === quizId && q.userId === userId));
  if (store.quizzes.length === before) {
    res.status(404).json({ success: false, error: "Private AI quiz not found." });
    return;
  }
  store.sessions = store.sessions.filter((s) => !(s.quizId === quizId && s.userId === userId));
  store.attempts = store.attempts.filter((a) => !(a.quiz_id === quizId && a.user_id === userId));
  saveQuizStore(store);
  res.json({ success: true });
});

app.post("/api/quizzes/local/session", async (req: Request, res: Response) => {
  const userId = await requireUser(req, res);
  if (!userId) return;
  const action = String(req.body?.action ?? "");
  const quizId = String(req.body?.quizId ?? "");
  const store = loadQuizStore();
  const quiz = store.quizzes.find((q) => q.id === quizId && q.userId === userId);
  const serverNow = new Date().toISOString();

  if (action === "report_question") {
    const questionId = String(req.body?.questionId ?? "");
    const reason = String(req.body?.reason ?? "").trim().slice(0, 400);
    if (!reason) {
      res.status(400).json({ success: false, error: "Please include a reason." });
      return;
    }
    store.reports.push({
      id: `rep-${crypto.randomUUID()}`,
      quizId,
      questionId,
      userId,
      reason,
      createdAt: serverNow,
    });
    saveQuizStore(store);
    res.json({ success: true });
    return;
  }

  if (!quiz) {
    res.status(404).json({ success: false, error: "Private AI quiz not found." });
    return;
  }

  const formatSession = (s: LocalQuizSessionRecord) => ({
    id: s.id,
    quizId: s.quizId,
    status: s.status,
    startedAt: s.startedAt,
    endsAt: s.endsAt,
    answers: s.answers,
    markedQuestions: s.markedQuestions,
    sectionElapsed: s.sectionElapsed,
    violationCount: s.violationCount,
    fullscreenSupported: true,
    events: s.events,
  });

  if (action === "get_active_session") {
    const active = store.sessions.find(
      (s) => s.quizId === quizId && s.userId === userId && s.status === "in_progress",
    );
    if (active && new Date(active.endsAt).getTime() <= Date.now()) {
      gradeLocalQuizSession(store, quiz, active, active.answers, "time_up");
      res.json({
        success: true,
        serverNow,
        session: null,
        expiredSession: { message: "Your previous timed session expired and was auto-submitted." },
      });
      return;
    }
    res.json({ success: true, serverNow, session: active ? formatSession(active) : null });
    return;
  }

  if (action === "start_session") {
    const existing = store.sessions.find(
      (s) =>
        s.quizId === quizId &&
        s.userId === userId &&
        s.status === "in_progress" &&
        new Date(s.endsAt).getTime() > Date.now(),
    );
    if (existing) {
      res.json({ success: true, serverNow, session: formatSession(existing) });
      return;
    }
    const startMs = Date.now();
    const limitSec = Math.max(300, quiz.timeLimitSeconds || quiz.questions.length * 90);
    const created: LocalQuizSessionRecord = {
      id: `lses-${crypto.randomUUID()}`,
      quizId,
      userId,
      status: "in_progress",
      startedAt: new Date(startMs).toISOString(),
      endsAt: new Date(startMs + limitSec * 1000).toISOString(),
      answers: {},
      markedQuestions: [],
      sectionElapsed: {},
      violationCount: 0,
      events: [],
    };
    store.sessions.unshift(created);
    saveQuizStore(store);
    res.json({ success: true, serverNow, session: formatSession(created) });
    return;
  }

  const sessionId = String(req.body?.sessionId ?? "");
  const session = store.sessions.find(
    (s) => s.id === sessionId && s.quizId === quizId && s.userId === userId,
  );
  if (!session) {
    res.status(404).json({ success: false, error: "Exam session not found." });
    return;
  }

  if (action === "save_answers") {
    if (req.body?.answers && typeof req.body.answers === "object") {
      session.answers = req.body.answers as Record<string, number>;
    }
    if (Array.isArray(req.body?.markedQuestions)) {
      session.markedQuestions = req.body.markedQuestions.map(String);
    }
    if (req.body?.sectionElapsed && typeof req.body.sectionElapsed === "object") {
      session.sectionElapsed = req.body.sectionElapsed as Record<string, number>;
    }
    saveQuizStore(store);
    res.json({ success: true, serverNow });
    return;
  }

  if (action === "record_proctor_event") {
    const eventType = String(req.body?.eventType ?? "tab_switch");
    const details = req.body?.details ? String(req.body.details).slice(0, 200) : null;
    if (req.body?.answers && typeof req.body.answers === "object") {
      session.answers = req.body.answers as Record<string, number>;
    }
    session.violationCount += 1;
    const autoSubmitted = session.violationCount >= 3;
    const eventRec: LocalProctorEvent = {
      id: `ev-${crypto.randomUUID()}`,
      eventType,
      warningNumber: session.violationCount,
      actionTaken: autoSubmitted ? "auto_submitted" : "warned",
      details,
      occurredAt: serverNow,
    };
    session.events.push(eventRec);

    if (autoSubmitted) {
      const submissionPayload = gradeLocalQuizSession(
        store,
        quiz,
        session,
        session.answers,
        "auto_violation",
      );
      res.json({
        success: true,
        warningNumber: session.violationCount,
        violationCount: session.violationCount,
        autoSubmitted: true,
        event: eventRec,
        events: session.events,
        submission: submissionPayload,
        submissionPayload,
      });
      return;
    }
    saveQuizStore(store);
    res.json({
      success: true,
      warningNumber: session.violationCount,
      violationCount: session.violationCount,
      autoSubmitted: false,
      event: eventRec,
      events: session.events,
    });
    return;
  }

  if (action === "submit") {
    const submittedAnswers =
      req.body?.answers && typeof req.body.answers === "object"
        ? (req.body.answers as Record<string, number>)
        : session.answers;
    const submissionReason = String(req.body?.submissionReason ?? "manual");
    const submissionPayload = gradeLocalQuizSession(
      store,
      quiz,
      session,
      submittedAnswers,
      submissionReason,
    );
    res.json(submissionPayload);
    return;
  }

  res.status(400).json({ success: false, error: "Unsupported session action." });
});

const authEmailCheckWindow = new Map<string, number[]>();

function checkIpEmailRateLimit(ip: string): boolean {
  const now = Date.now();
  const recent = (authEmailCheckWindow.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 30) return false;
  recent.push(now);
  authEmailCheckWindow.set(ip, recent);
  if (authEmailCheckWindow.size > 5000) authEmailCheckWindow.clear();
  return true;
}

async function fetchClerkUsersByEmail(
  email: string,
  clerkSecretKey: string,
): Promise<Array<{ id: string; emails: string[]; createdAt: number }>> {
  const queries = Array.from(new Set([email, canonicalEmailKey(email)])).filter(Boolean);
  const found = new Map<string, { id: string; emails: string[]; createdAt: number }>();

  for (const q of queries) {
    try {
      const url = `https://api.clerk.com/v1/users?email_address=${encodeURIComponent(q)}&limit=25`;
      const resp = await fetch(url, {
        headers: {
          Authorization: `Bearer ${clerkSecretKey}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(5000),
      });
      if (!resp.ok) continue;
      const list = (await resp.json().catch(() => [])) as Array<{
        id?: string;
        created_at?: number;
        email_addresses?: Array<{ email_address?: string }>;
      }>;
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!item?.id) continue;
        const emails = (item.email_addresses ?? [])
          .map((e) => normalizeEmailAddress(e.email_address ?? ""))
          .filter(Boolean);
        found.set(item.id, {
          id: item.id,
          emails,
          createdAt: typeof item.created_at === "number" ? item.created_at : 0,
        });
      }
    } catch {
      // Ignore Clerk network timeout and continue best-effort checks
    }
  }

  return Array.from(found.values());
}

async function findSupabaseProfilesByCanonicalEmail(
  canonicalEmail: string,
  serviceRoleKey: string,
): Promise<Array<{ user_id: string; email: string | null }>> {
  const domain = canonicalEmail.split("@")[1] ?? "";
  if (!domain) return [];
  try {
    const resp = await fetch(
      `${SUPABASE_URL}/rest/v1/profiles?select=user_id,email&email=ilike.*@${encodeURIComponent(domain)}&limit=500`,
      {
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!resp.ok) return [];
    const rows = (await resp.json().catch(() => [])) as Array<{
      user_id?: string;
      email?: string | null;
    }>;
    if (!Array.isArray(rows)) return [];
    return rows.filter(
      (r): r is { user_id: string; email: string | null } =>
        typeof r.user_id === "string" &&
        typeof r.email === "string" &&
        canonicalEmailKey(r.email) === canonicalEmail,
    );
  } catch {
    return [];
  }
}

app.post("/api/auth/check-signup-email", async (req: Request, res: Response) => {
  const clientIp = req.ip || req.socket.remoteAddress || "unknown";
  if (!checkIpEmailRateLimit(clientIp)) {
    res.status(429).json({
      ok: false,
      valid: false,
      disposable: false,
      exists: false,
      message: "Too many checks. Please wait a moment and try again.",
    });
    return;
  }

  const rawEmail = String(req.body?.email ?? "");
  const validation = validateSignupEmail(rawEmail);
  if (!validation.valid) {
    res.json({
      ok: false,
      valid: false,
      disposable: validation.disposable,
      exists: false,
      message: validation.message,
    });
    return;
  }

  let exists = false;
  const clerkSecret = process.env.CLERK_SECRET_KEY?.trim();
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (clerkSecret) {
    const clerkUsers = await fetchClerkUsersByEmail(validation.normalized, clerkSecret);
    if (
      clerkUsers.some((u) =>
        u.emails.some((em) => canonicalEmailKey(em) === validation.canonicalKey),
      )
    ) {
      exists = true;
    }
  }

  if (!exists && serviceRole) {
    const matches = await findSupabaseProfilesByCanonicalEmail(
      validation.canonicalKey,
      serviceRole,
    );
    if (matches.length > 0) {
      exists = true;
    }
  }

  if (exists) {
    res.json({
      ok: false,
      valid: true,
      disposable: false,
      exists: true,
      message:
        "An account already exists with this email ID. Please sign in instead of creating another account.",
    });
    return;
  }

  res.json({
    ok: true,
    valid: true,
    disposable: false,
    exists: false,
  });
});

app.post("/api/auth/deduplicate", async (req: Request, res: Response) => {
  const userId = await requireUser(req, res);
  if (!userId) return;

  const rawEmail = String(req.body?.email ?? "").trim();
  const clerkSecret = process.env.CLERK_SECRET_KEY?.trim();
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  let targetEmail = rawEmail ? normalizeEmailAddress(rawEmail) : "";
  if (!targetEmail && clerkSecret) {
    try {
      const resp = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(userId)}`, {
        headers: {
          Authorization: `Bearer ${clerkSecret}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(5000),
      });
      if (resp.ok) {
        const u = (await resp.json().catch(() => null)) as {
          primary_email_address_id?: string;
          email_addresses?: Array<{ id?: string; email_address?: string; verification?: { status?: string } }>;
        } | null;
        const primary = u?.email_addresses?.find((e) => e.id === u.primary_email_address_id);
        if (primary?.verification?.status === "verified" && primary.email_address) {
          targetEmail = normalizeEmailAddress(primary.email_address);
        }
      }
    } catch {
      // Ignore network lookup failure
    }
  }

  if (!targetEmail) {
    res.json({ ok: true, deletedCount: 0, fallbackToRpc: true });
    return;
  }

  const canonical = canonicalEmailKey(targetEmail);
  let deletedCount = 0;

  if (serviceRole) {
    const dupProfiles = await findSupabaseProfilesByCanonicalEmail(canonical, serviceRole);
    const idsToDelete = dupProfiles.map((p) => p.user_id).filter((id) => id !== userId);
    for (const dupId of idsToDelete) {
      try {
        const delResp = await fetch(
          `${SUPABASE_URL}/rest/v1/profiles?user_id=eq.${encodeURIComponent(dupId)}`,
          {
            method: "DELETE",
            headers: {
              apikey: serviceRole,
              Authorization: `Bearer ${serviceRole}`,
              "Content-Type": "application/json",
            },
            signal: AbortSignal.timeout(5000),
          },
        );
        if (delResp.ok) deletedCount += 1;
      } catch {
        // Ignore single delete failure
      }
    }
  }

  if (clerkSecret) {
    const clerkUsers = await fetchClerkUsersByEmail(targetEmail, clerkSecret);
    const duplicateClerkUsers = clerkUsers.filter(
      (u) =>
        u.id !== userId &&
        u.emails.some((em) => canonicalEmailKey(em) === canonical),
    );
    for (const dupUser of duplicateClerkUsers) {
      try {
        const delClerk = await fetch(
          `https://api.clerk.com/v1/users/${encodeURIComponent(dupUser.id)}`,
          {
            method: "DELETE",
            headers: {
              Authorization: `Bearer ${clerkSecret}`,
              "Content-Type": "application/json",
            },
            signal: AbortSignal.timeout(5000),
          },
        );
        if (delClerk.ok) deletedCount += 1;
      } catch {
        // Ignore single delete failure
      }
    }
  }

  res.json({
    ok: true,
    deletedCount,
    fallbackToRpc: !serviceRole,
  });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === "production";

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    const indexHtmlPath = path.join(distDir, "index.html");
    const cachedIndexHtml = fs.existsSync(indexHtmlPath)
      ? fs.readFileSync(indexHtmlPath, "utf8")
      : null;

    app.use(
      "/assets",
      express.static(path.join(distDir, "assets"), {
        maxAge: "1y",
        immutable: true,
      }),
    );
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: "1d",
      }),
    );

    app.get("*all", (req: Request, res: Response) => {
      if (req.path.startsWith("/api/")) {
        res.status(404).json({ success: false, error: "API route not found." });
        return;
      }
      res.setHeader("Cache-Control", "no-cache");
      if (!cachedIndexHtml) {
        res.sendFile(indexHtmlPath);
        return;
      }
      const reqHost = req.get("host") || "";
      const reqProto = req.get("x-forwarded-proto") || req.protocol || "https";
      const baseOrigin = reqHost ? `${reqProto}://${reqHost}` : "";
      const pageUrl = baseOrigin
        ? `${baseOrigin}${req.originalUrl === "/" ? "" : req.originalUrl}`
        : req.originalUrl;
      const ogImageUrl = baseOrigin ? `${baseOrigin}/pwa-512x512.png` : "/pwa-512x512.png";

      const htmlWithMeta = cachedIndexHtml
        .replace(
          "</head>",
          `    <link rel="canonical" href="${pageUrl}" />\n    <meta property="og:url" content="${pageUrl}" />\n  </head>`,
        )
        .replace('content="/pwa-512x512.png"', `content="${ogImageUrl}"`)
        .replace('content="/pwa-512x512.png"', `content="${ogImageUrl}"`);

      res.type("html").send(htmlWithMeta);
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`IdeaHub+ server running at http://0.0.0.0:${PORT}`);
  });
}

void startServer();
