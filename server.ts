import fs from "node:fs";
import path from "node:path";
import express from "express";
import type { Request, Response } from "express";
import { GoogleGenAI, Type } from "@google/genai";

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
  return key || undefined;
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
        msg.includes("404") ||
        msg.includes("429") ||
        msg.includes("503") ||
        msg.includes("NOT_FOUND") ||
        msg.includes("UNAVAILABLE");
      if (!canFallback || i === MODELS.length - 1) throw err;
    }
  }
  throw lastError;
}

const app = express();
app.use(express.json({ limit: "18mb" }));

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
        userParts.push({
          inlineData: {
            mimeType: "application/pdf",
            data: doc.base64Data,
          },
        });
        docNotes.push(`Attached PDF document: ${safeName}`);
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
        temperature: 0.5,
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
    const msg = err instanceof Error ? err.message : "AI chat request failed.";
    res.status(502).json({ success: false, error: msg });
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
      config: { temperature: 0.1 },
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
        temperature: 0.4,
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
        temperature: 0.45,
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
        temperature: 0.3,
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
    app.use(express.static(distDir));
    app.get("*all", (req: Request, res: Response) => {
      if (req.path.startsWith("/api/")) {
        res.status(404).json({ success: false, error: "API route not found." });
        return;
      }
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`IdeaHub+ server running at http://0.0.0.0:${PORT}`);
  });
}

void startServer();
