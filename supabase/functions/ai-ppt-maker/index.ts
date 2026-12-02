import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import JSZip from "https://esm.sh/jszip@3.10.1";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";
import { consumeAiQuota } from "../_shared/aiQuota.ts";
import {
  DECK_BOUNDS,
  normalizeAndSanitizeDeck,
} from "../_shared/pptDeck.ts";
import { getAiKey } from "../_shared/aiProvider.ts";

const MAX_BODY_BYTES = 15_000_000;
const MAX_DOCX_TEXT_CHARS = 120_000;
const MAX_PERSONA_CHARS = 400;

const PPT_DECK_SCHEMA = {
  type: "object",
  properties: {
    insufficient_content: { type: "boolean" },
    insufficient_reason: { type: "string" },
    title: { type: "string" },
    subtitle: { type: "string" },
    missing_info_notes: {
      type: "array",
      items: { type: "string" },
    },
    slides: {
      type: "array",
      items: {
        type: "object",
        properties: {
          kind: {
            type: "string",
            enum: ["title", "agenda", "content", "table", "conclusion"],
          },
          title: { type: "string" },
          subtitle: { anyOf: [{ type: "string" }, { type: "null" }] },
          bullets: {
            type: "array",
            items: { type: "string" },
          },
          table: {
            anyOf: [
              {
                type: "object",
                properties: {
                  headers: { type: "array", items: { type: "string" } },
                  rows: {
                    type: "array",
                    items: { type: "array", items: { type: "string" } },
                  },
                },
                required: ["headers", "rows"],
                additionalProperties: false,
              },
              { type: "null" },
            ],
          },
          notes: { type: "string" },
        },
        required: ["kind", "title", "subtitle", "bullets", "table", "notes"],
        additionalProperties: false,
      },
    },
  },
  required: [
    "insufficient_content",
    "insufficient_reason",
    "title",
    "subtitle",
    "missing_info_notes",
    "slides",
  ],
  additionalProperties: false,
};

const json = (
  body: Record<string, unknown>,
  status: number,
  cors: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

function decodeBase64Bytes(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, "");
  const binStr = atob(cleaned);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i += 1) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

// Reuses JSZip word/document.xml extraction from supabase/functions/parse-resume
// while preserving table rows (<w:tr> / <w:tc>) so structured tables stay intact.
async function extractDocxText(buf: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(buf);
  const doc = zip.file("word/document.xml");
  if (!doc) throw new Error("DOCX is missing word/document.xml.");
  const xml = await doc.async("string");

  const decodeEntities = (s: string) =>
    s
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");

  const withTables = xml.replace(/<w:tbl[ >][^]*?<\/w:tbl>/g, (tblXml) => {
    const rows: string[] = [];
    const rowMatches = tblXml.match(/<w:tr[ >][^]*?<\/w:tr>/g) ?? [];
    for (const rowXml of rowMatches) {
      const cells = (rowXml.match(/<w:tc[ >][^]*?<\/w:tc>/g) ?? []).map((cellXml) =>
        decodeEntities(cellXml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()),
      );
      if (cells.some(Boolean)) {
        rows.push(`| ${cells.join(" | ")} |`);
      }
    }
    return rows.length ? `\n[TABLE]\n${rows.join("\n")}\n[/TABLE]\n` : "\n";
  });

  const withBreaks = withTables
    .replace(/<w:p[ >][^]*?<\/w:p>/g, (m) => m.replace(/<[^>]+>/g, "") + "\n")
    .replace(/<[^>]+>/g, "");

  return decodeEntities(withBreaks).replace(/\n{3,}/g, "\n\n").trim();
}

type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "file"; file: { filename: string; file_data: string } };

interface ChatMessage {
  role: "system" | "user";
  content: string | ChatContentPart[];
}

serve(async (req) => {
  const fn = "ai-ppt-maker";
  const { allowed: originAllowed, headers: cors } = buildAppCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response(null, { status: originAllowed ? 204 : 403, headers: cors });
  }
  if (!originAllowed) {
    return json({ success: false, error: "Origin not allowed." }, 403, cors);
  }
  if (req.method !== "POST") {
    return json({ success: false, error: "Method not allowed." }, 405, cors);
  }

  // Verify Clerk JWT server-side; ignore any client-supplied user ID
  let userId: string;
  try {
    userId = await verifyClerkToken(req.headers.get("Authorization"));
  } catch {
    return json(
      {
        success: false,
        error: "Authentication required. Please sign in to generate slide decks.",
      },
      401,
      cors,
    );
  }

  const contentLength = Number(req.headers.get("content-length") || "0");
  if (contentLength > MAX_BODY_BYTES) {
    return json(
      { success: false, error: "Request payload is too large (max 10 MB file)." },
      413,
      cors,
    );
  }

  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return json({ success: false, error: "Failed to read request body." }, 400, cors);
  }

  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return json(
      { success: false, error: "Request payload is too large (max 10 MB file)." },
      413,
      cors,
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsed = rawBody ? JSON.parse(rawBody) : null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return json({ success: false, error: "Invalid JSON body." }, 400, cors);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ success: false, error: "Invalid JSON body." }, 400, cors);
  }

  const rawInstructions =
    typeof body.instructions === "string"
      ? body.instructions.trim()
      : typeof body.topic === "string"
        ? body.topic.trim()
        : "";

  if (rawInstructions.length > DECK_BOUNDS.MAX_INSTRUCTIONS_CHARS) {
    return json(
      {
        success: false,
        error: `Instructions are too long (max ${DECK_BOUNDS.MAX_INSTRUCTIONS_CHARS} characters).`,
      },
      400,
      cors,
    );
  }

  const hasFile =
    typeof body.fileBase64 === "string" &&
    body.fileBase64.trim().length > 0 &&
    typeof body.fileName === "string" &&
    body.fileName.trim().length > 0;

  if (!hasFile && rawInstructions.length < 2) {
    return json(
      {
        success: false,
        error: "Upload a PDF/DOCX document (max 10 MB) or enter presentation instructions.",
      },
      400,
      cors,
    );
  }

  const rawSlideCount = Number(body.slideCount ?? 8);
  const slideCount = Math.min(
    Math.max(
      Number.isFinite(rawSlideCount) ? Math.round(rawSlideCount) : 8,
      DECK_BOUNDS.MIN_SLIDES,
    ),
    DECK_BOUNDS.MAX_SLIDES,
  );

  const audience =
    typeof body.audience === "string" && body.audience.trim()
      ? body.audience.trim().slice(0, DECK_BOUNDS.MAX_AUDIENCE_CHARS)
      : "students";
  const persona =
    typeof body.persona === "string" ? body.persona.trim().slice(0, MAX_PERSONA_CHARS) : "";

  let safeFileName = "";
  let isPdf = false;
  let pdfDataUrl = "";
  let docxText = "";

  if (hasFile) {
    safeFileName = String(body.fileName).trim().replace(/[\r\n/\\]/g, "_").slice(0, 160);
    const rawMime = typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
    const fileBase64 = String(body.fileBase64).trim();

    const lowerName = safeFileName.toLowerCase();
    isPdf = lowerName.endsWith(".pdf") || rawMime === "application/pdf";
    const isDocx =
      lowerName.endsWith(".docx") ||
      rawMime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    const isDoc = lowerName.endsWith(".doc") && !isDocx;

    if (isDoc) {
      return json(
        {
          success: false,
          error: "Legacy .doc format is not supported. Please upload a .docx or PDF file.",
        },
        400,
        cors,
      );
    }
    if (!isPdf && !isDocx) {
      return json(
        { success: false, error: "Only PDF and DOCX files are supported (max 10 MB)." },
        400,
        cors,
      );
    }

    let fileBytes: Uint8Array;
    try {
      fileBytes = decodeBase64Bytes(fileBase64);
    } catch {
      return json(
        { success: false, error: "Uploaded file encoding is invalid." },
        400,
        cors,
      );
    }

    if (fileBytes.length === 0 || fileBytes.length > DECK_BOUNDS.MAX_FILE_BYTES) {
      return json(
        { success: false, error: "File must be non-empty and 10 MB or smaller." },
        413,
        cors,
      );
    }

    if (isPdf) {
      const headerText = new TextDecoder("latin1").decode(fileBytes.slice(0, 16));
      if (!headerText.includes("%PDF-")) {
        return json(
          { success: false, error: "Uploaded file is not a valid PDF document." },
          400,
          cors,
        );
      }
      pdfDataUrl = `data:application/pdf;base64,${fileBase64.replace(/\s+/g, "")}`;
    } else {
      if (fileBytes[0] !== 0x50 || fileBytes[1] !== 0x4b) {
        return json(
          { success: false, error: "Uploaded file is not a valid DOCX archive." },
          400,
          cors,
        );
      }
      try {
        docxText = await extractDocxText(fileBytes);
      } catch {
        return json(
          { success: false, error: "Could not read text from the uploaded DOCX file." },
          422,
          cors,
        );
      }
      if (docxText.length < 40) {
        return json(
          {
            success: false,
            error: "The uploaded DOCX file has too little text to build a presentation.",
          },
          422,
          cors,
        );
      }
      if (docxText.length > MAX_DOCX_TEXT_CHARS) {
        docxText = `${docxText.slice(0, MAX_DOCX_TEXT_CHARS)}\n\n[Document truncated at 120,000 characters]`;
      }
    }
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const LOVABLE_API_KEY = getAiKey();
  if (!supabaseUrl || !serviceRoleKey || !LOVABLE_API_KEY) {
    return json({ success: false, error: "AI service is not configured." }, 500, cors);
  }

  // Enforce per-user daily slide deck limit in database AFTER validation succeeds
  const supa = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });
  const quotaCheck = await consumeAiQuota(supa, userId, "slides");
  if (!quotaCheck.ok) {
    return json(
      {
        success: false,
        error: quotaCheck.error,
        ...(quotaCheck.quota
          ? {
              quota: quotaCheck.quota,
              limit: quotaCheck.quota.limit,
              remaining: quotaCheck.quota.remaining,
              resetAt: quotaCheck.quota.resetAt,
            }
          : {}),
      },
      quotaCheck.status,
      cors,
    );
  }

  const systemPrompt = hasFile
    ? `You are a factual presentation architect for IdeaHub+.
Create a structured ${slideCount}-slide presentation strictly grounded in the uploaded document.

STRICT GROUNDING RULES:
1. Use ONLY facts, entities, dates, terminology, and numbers explicitly present in the uploaded document.
2. NEVER invent numbers, statistics, percentages, dates, authors, citations, benchmarks, or table cells.
3. If an important section, metric, or detail requested in the user's instructions is absent from the document, explicitly write "Not specified in document" in the relevant slide bullet/cell AND add a concise entry in "missing_info_notes".
4. If the file is unreadable or has insufficient text/content for a presentation, set "insufficient_content": true, explain why in "insufficient_reason", and return an empty "slides" array. Otherwise set "insufficient_content": false and "insufficient_reason": "".

REQUIRED SLIDE STRUCTURE (${slideCount} slides target):
- Slide 1 ("kind": "title"): Title slide with deck title, subtitle, and optional 1-3 short metadata bullets (only if present in document, e.g., author/date/department). "table": null.
- Slide 2 ("kind": "agenda"): Agenda listing the main sections covered. "table": null.
- Middle slides ("kind": "content" or "kind": "table"):
  - Whenever the document contains tables, numerical datasets, schedules, or structured comparisons, create "kind": "table" slides with clean "table": {"headers": [...], "rows": [[...]]} using exact numbers from the document (max 5 columns, max 6 rows per table slide; split larger tables across consecutive table slides).
  - Use "kind": "content" with "table": null for prose sections.
- Final slide ("kind": "conclusion"): Key conclusions, findings, or takeaways explicitly supported by the document (and any documented gaps). "table": null.
- Every slide MUST have concise "notes" (1-3 sentences of speaker notes grounded in the document).

OVERFLOW PREVENTION LIMITS (MANDATORY):
- Slide "title": max 80 characters.
- Content/Agenda/Conclusion slides: 3 to 5 bullets max, each bullet max 130 characters, plain text (no markdown bold/headers).
- Table slides: max 5 columns, max 6 data rows per slide, concise cell text (<75 chars), and at most 1 short intro bullet.
- Audience: ${audience}.${persona ? ` Context: ${persona}` : ""}`
    : `You are a factual presentation architect for IdeaHub+.
Create a structured ${slideCount}-slide presentation based ONLY on the user's instructions/topic.

RULES:
1. Do NOT fabricate specific research studies, proprietary revenue numbers, survey percentages, or citations that were not provided by the user. When quantitative examples or real-world metrics are absent from the prompt, focus on clear conceptual explanations and mark unprovided specifics as "Not specified in source prompt" in "missing_info_notes" where relevant.
2. Set "insufficient_content": false and "insufficient_reason": "".
3. Produce ${slideCount} slides following the exact structure:
   - Slide 1 ("kind": "title"): Title, subtitle, optional metadata bullets, "table": null.
   - Slide 2 ("kind": "agenda"): Agenda slide, "table": null.
   - Middle slides ("kind": "content" and "kind": "table" ONLY if structured comparisons/matrices are natural or requested in the prompt).
   - Final slide ("kind": "conclusion"): Key takeaways and summary, "table": null.
   - Every slide MUST include 1-2 sentence speaker "notes".
4. Overflow limits (MANDATORY):
   - Slide "title": max 80 characters.
   - Bullets: 3 to 5 bullets per slide, each max 130 characters, plain text without markdown syntax.
   - Tables: max 5 columns, max 6 data rows per slide.
- Audience: ${audience}.${persona ? ` Context: ${persona}` : ""}`;

  const userMessage: ChatMessage = hasFile
    ? isPdf
      ? {
          role: "user",
          content: [
            {
              type: "text",
              text: `Uploaded PDF file: ${safeFileName}
Target slide count: ${slideCount}
Audience: ${audience}
Optional instructions: ${rawInstructions || "Summarize the full document accurately, preserving key tables and numbers."}

Build the strict JSON presentation now.`,
            },
            {
              type: "file",
              file: { filename: safeFileName, file_data: pdfDataUrl },
            },
          ],
        }
      : {
          role: "user",
          content: `Uploaded DOCX file: ${safeFileName}
Target slide count: ${slideCount}
Audience: ${audience}
Optional instructions: ${rawInstructions || "Summarize the full document accurately, preserving key tables and numbers."}

--- DOCUMENT CONTENT ---
${docxText}`,
        }
    : {
        role: "user",
        content: `Topic / Instructions: ${rawInstructions}
Target slide count: ${slideCount}
Audience: ${audience}

Build the strict JSON presentation now.`,
      };

  try {
    const upstream = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Lovable-API-Key": LOVABLE_API_KEY,
      },
      body: JSON.stringify({
        model: "openai/gpt-5.5",
        messages: [
          { role: "system", content: systemPrompt },
          userMessage,
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "ppt_deck",
            strict: true,
            schema: PPT_DECK_SCHEMA,
          },
        },
      }),
    });

    if (!upstream.ok) {
      const text = await upstream.text().catch(() => "");
      console.error(`[${fn}] gateway error ${upstream.status} ${text.slice(0, 300)}`);
      if (upstream.status === 429) {
        return json(
          { success: false, error: "AI service is busy right now. Try again shortly." },
          429,
          cors,
        );
      }
      if (upstream.status === 402) {
        return json(
          { success: false, error: "AI credits exhausted. Try again later." },
          402,
          cors,
        );
      }
      return json(
        { success: false, error: "The slide generator is temporarily unavailable." },
        502,
        cors,
      );
    }

    const data = await upstream.json();
    const rawContent = data?.choices?.[0]?.message?.content;
    if (typeof rawContent !== "string" || !rawContent.trim()) {
      return json(
        { success: false, error: "The AI returned an empty deck. Please try again." },
        502,
        cors,
      );
    }

    const cleaned = rawContent
      .replace(/^```(?:json)?/i, "")
      .replace(/```$/i, "")
      .trim();

    let parsedRaw: Record<string, unknown>;
    try {
      const parsed = JSON.parse(cleaned);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Invalid root");
      }
      parsedRaw = parsed as Record<string, unknown>;
    } catch {
      const start = cleaned.indexOf("{");
      const end = cleaned.lastIndexOf("}");
      if (start === -1 || end === -1) {
        return json(
          { success: false, error: "The AI returned an unreadable deck. Try again." },
          502,
          cors,
        );
      }
      try {
        parsedRaw = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return json(
          { success: false, error: "The AI returned an unreadable deck. Try again." },
          502,
          cors,
        );
      }
    }

    if (parsedRaw.insufficient_content === true) {
      return json(
        {
          success: false,
          error:
            (typeof parsedRaw.insufficient_reason === "string" &&
              parsedRaw.insufficient_reason.trim()) ||
            "The uploaded document does not contain enough readable content to generate slides.",
          quota: quotaCheck.quota,
        },
        422,
        cors,
      );
    }

    const fallbackTitle = hasFile
      ? safeFileName.replace(/\.(pdf|docx)$/i, "")
      : rawInstructions.slice(0, 80);
    const deck = normalizeAndSanitizeDeck(
      parsedRaw,
      fallbackTitle,
      hasFile ? safeFileName : undefined,
    );

    if (deck.slides.length === 0) {
      return json(
        {
          success: false,
          error: "No slides could be extracted. Try a richer document or clearer instructions.",
          quota: quotaCheck.quota,
        },
        422,
        cors,
      );
    }

    return json(
      {
        success: true,
        deck,
        quota: quotaCheck.quota,
      },
      200,
      cors,
    );
  } catch (err) {
    console.error(`[${fn}] unexpected`, err instanceof Error ? err.message : err);
    return json(
      { success: false, error: "The slide generator failed. Please try again." },
      500,
      cors,
    );
  }
});
