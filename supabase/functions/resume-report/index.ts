import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import JSZip from "https://esm.sh/jszip@3.10.1";
import { extractText, getDocumentProxy } from "https://esm.sh/unpdf@0.12.1";
import { verifyClerkToken } from "../_shared/auth.ts";
import { buildAppCorsHeaders } from "../_shared/cors.ts";
import { consumeAiQuota } from "../_shared/aiQuota.ts";
import { extractPdfLinks, linksFromRelationships } from "../_shared/documentLinks.ts";
import {
  computeDeterministicResumeReport,
  type ResumeAiComments,
  type ResumeReportResult,
  type ResumeRubricItemResult,
  type WritingOriginalityHint,
} from "../_shared/resumeRubric.ts";
import { getAiKey } from "../_shared/aiProvider.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const LOVABLE_API_KEY = getAiKey();
const MAX_BODY_BYTES = 15_000_000;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const latin1 = new TextDecoder("latin1");

const AI_COMMENTS_SCHEMA = {
  type: "object",
  properties: {
    overview: { type: "string" },
    priorities: {
      type: "array",
      items: { type: "string" },
    },
    role_fit_notes: { type: "string" },
  },
  required: ["overview", "priorities", "role_fit_notes"],
  additionalProperties: false,
};

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hasPdfMagic(bytes: Uint8Array): boolean {
  return bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
}

function hasZipMagic(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

async function extractDocxLinks(bytes: Uint8Array): Promise<string[]> {
  const zip = await JSZip.loadAsync(bytes);
  const out: string[] = [];
  for (const file of zip.file(/^word\/_rels\/.*\.rels$/)) {
    out.push(...linksFromRelationships(await file.async("string")));
  }
  return out;
}

async function extractDocxText(bytes: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  const doc = zip.file("word/document.xml");
  if (!doc) throw new Error("DOCX missing word/document.xml");
  const xml = await doc.async("string");
  const withBreaks = xml
    .replace(/<w:p[ >][^]*?<\/w:p>/g, (m) => m.replace(/<[^>]+>/g, "") + "\n")
    .replace(/<[^>]+>/g, "");
  const decoded = withBreaks
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
  return decoded.replace(/\n{3,}/g, "\n\n").trim();
}

function unescapePdfLiteral(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    i++;
    if (i >= raw.length) break;
    const esc = raw[i];
    if (esc === "n") out += "\n";
    else if (esc === "r") out += "\r";
    else if (esc === "t") out += "\t";
    else if (esc === "b") out += "\b";
    else if (esc === "f") out += "\f";
    else if (esc === "(" || esc === ")" || esc === "\\") out += esc;
    else if (esc === "\r") {
      if (raw[i + 1] === "\n") i++;
    } else if (esc === "\n") {
      // line continuation
    } else if (esc >= "0" && esc <= "7") {
      let oct = esc;
      if (raw[i + 1] >= "0" && raw[i + 1] <= "7") oct += raw[++i];
      if (raw[i + 1] >= "0" && raw[i + 1] <= "7") oct += raw[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else {
      out += esc;
    }
  }
  return out;
}

function decodePdfHexString(hexRaw: string): string {
  const hex = hexRaw.replace(/\s+/g, "");
  if (hex.length < 2) return "";
  // UTF-16BE BOM FEFF
  if (hex.toLowerCase().startsWith("feff")) {
    let out = "";
    for (let i = 4; i + 3 < hex.length; i += 4) {
      const code = parseInt(hex.slice(i, i + 4), 16);
      if (code >= 32 || code === 9 || code === 10) out += String.fromCharCode(code);
    }
    return out;
  }
  let out = "";
  for (let i = 0; i + 1 < hex.length; i += 2) {
    const code = parseInt(hex.slice(i, i + 2), 16);
    if (code >= 32 || code === 9 || code === 10) out += String.fromCharCode(code);
  }
  return out;
}

function extractTextFromPdfOperatorStream(streamStr: string): string {
  const chunks: string[] = [];
  const btRe = /\bBT\b([\s\S]*?)\bET\b/g;
  let btMatch: RegExpExecArray | null;

  while ((btMatch = btRe.exec(streamStr)) !== null) {
    const block = btMatch[1];
    // Scan literal strings, hex strings, kerning numbers inside TJ, and newline operators
    let i = 0;
    let lineChunks: string[] = [];

    const flushLine = () => {
      const line = lineChunks.join("").replace(/[ \t]+/g, " ").trim();
      if (line) chunks.push(line);
      lineChunks = [];
    };

    while (i < block.length) {
      const ch = block[i];
      if (ch === "(") {
        let depth = 1;
        i++;
        const start = i;
        while (i < block.length && depth > 0) {
          if (block[i] === "\\") {
            i += 2;
            continue;
          }
          if (block[i] === "(") depth++;
          else if (block[i] === ")") {
            depth--;
            if (depth === 0) break;
          }
          i++;
        }
        const literal = unescapePdfLiteral(block.slice(start, i));
        lineChunks.push(literal);
        i++;
        continue;
      }

      if (ch === "<" && block[i + 1] !== "<") {
        const end = block.indexOf(">", i + 1);
        if (end > i) {
          lineChunks.push(decodePdfHexString(block.slice(i + 1, end)));
          i = end + 1;
          continue;
        }
      }

      // Line movement / positioning operators create readable spacing/newlines
      if (ch === "T" && (block[i + 1] === "d" || block[i + 1] === "D" || block[i + 1] === "*")) {
        flushLine();
        i += 2;
        continue;
      }

      if (ch === "'" || ch === '"') {
        flushLine();
        i++;
        continue;
      }

      // Large negative kern offsets inside TJ arrays represent word spaces
      if ((ch === "-" || (ch >= "0" && ch <= "9")) && lineChunks.length > 0) {
        const numMatch = block.slice(i).match(/^-?\d+(?:\.\d+)?/);
        if (numMatch) {
          const val = Number(numMatch[0]);
          if (val <= -120) {
            lineChunks.push(" ");
          }
          i += numMatch[0].length;
          continue;
        }
      }

      i++;
    }
    flushLine();
  }

  return chunks.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

async function inflateZlibStream(data: Uint8Array): Promise<string> {
  let out = "";
  try {
    const reader = new Blob([data as BlobPart])
      .stream()
      .pipeThrough(new DecompressionStream("deflate"))
      .getReader();
    while (out.length < 2_500_000) {
      const { value, done } = await reader.read();
      if (done) break;
      out += latin1.decode(value);
    }
  } catch {
    // Ignore malformed or non-deflate streams
  }
  return out;
}

async function extractPdfTextDeterministic(bytes: Uint8Array): Promise<string> {
  const raw = latin1.decode(bytes);
  const parts: string[] = [];

  const direct = extractTextFromPdfOperatorStream(raw);
  if (direct) parts.push(direct);

  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  let streams = 0;
  while ((m = re.exec(raw)) && streams < 600) {
    const start = m.index + m[0].length;
    const end = raw.indexOf("endstream", start);
    if (end < 0) break;
    re.lastIndex = end + 9;
    if (bytes[start] !== 0x78) continue;
    streams++;
    let stop = end;
    while (stop > start && (bytes[stop - 1] === 10 || bytes[stop - 1] === 13)) stop--;
    const inflated = await inflateZlibStream(bytes.subarray(start, stop));
    if (inflated) {
      const text = extractTextFromPdfOperatorStream(inflated);
      if (text) parts.push(text);
    }
  }

  const combined = parts.join("\n");
  let sanitized = "";
  for (let i = 0; i < combined.length; i++) {
    const code = combined.charCodeAt(i);
    if (
      code === 9 ||
      code === 10 ||
      code === 13 ||
      (code >= 32 && code <= 126) ||
      (code >= 160 && code <= 591)
    ) {
      sanitized += combined[i];
    } else {
      sanitized += " ";
    }
  }
  return sanitized.replace(/[ \t]+/g, " ").trim();
}

// Reads PDF text with a real PDF engine; falls back to the basic reader only if that fails.
async function extractPdfTextWithLibrary(bytes: Uint8Array): Promise<string> {
  try {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await extractText(pdf, { mergePages: true });
    const clean = (Array.isArray(text) ? text.join("\n") : String(text ?? ""))
      .replace(/[ \t]+/g, " ")
      .trim();
    if (clean.split(/\s+/).filter(Boolean).length >= 20) return clean;
  } catch (err) {
    console.warn("[resume-report] PDF library read failed:", err instanceof Error ? err.message : err);
  }
  return await extractPdfTextDeterministic(bytes);
}

async function extractResumeTextAndLinks(bytes: Uint8Array, lowerName: string, mimeType: string): Promise<{
  text: string;
  embeddedLinks: string[];
}> {
  const isPdf = lowerName.endsWith(".pdf") || mimeType === "application/pdf" || hasPdfMagic(bytes);
  const isDocx =
    lowerName.endsWith(".docx") ||
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    hasZipMagic(bytes);

  if (isDocx && hasZipMagic(bytes)) {
    const [text, embeddedLinks] = await Promise.all([
      extractDocxText(bytes),
      extractDocxLinks(bytes).catch(() => []),
    ]);
    return { text, embeddedLinks };
  }

  if (isPdf && hasPdfMagic(bytes)) {
    const [text, embeddedLinks] = await Promise.all([
      extractPdfTextWithLibrary(bytes),
      extractPdfLinks(bytes).catch(() => []),
    ]);
    return { text, embeddedLinks };
  }

  throw new Error("Unsupported file format. Please upload a valid PDF or DOCX resume (not legacy .doc).");
}

function mapDbRowToReport(row: Record<string, unknown>): ResumeReportResult {
  const ai = row.ai_comments as Record<string, unknown> | null;
  const aiComments: ResumeAiComments | null =
    ai && typeof ai === "object"
      ? {
          overview: String(ai.overview ?? ""),
          priorities: Array.isArray(ai.priorities) ? ai.priorities.map(String) : [],
          roleFitNotes: String(ai.roleFitNotes ?? ai.role_fit_notes ?? ""),
          generatedAt: String(ai.generatedAt ?? ai.generated_at ?? row.updated_at ?? ""),
        }
      : null;

  return {
    id: String(row.id ?? ""),
    resumeUrl: (row.resume_url as string | null) ?? null,
    fileName: (row.file_name as string | null) ?? null,
    fileSha256: String(row.file_sha256 ?? ""),
    jobDescription: String(row.job_description ?? ""),
    totalScore: Number(row.total_score ?? 0),
    rubricVersion: String(row.rubric_version ?? "v1.0"),
    wordCount: Number(row.word_count ?? 0),
    rubricBreakdown: (Array.isArray(row.rubric_breakdown) ? row.rubric_breakdown : []) as ResumeRubricItemResult[],
    originalityHints: (Array.isArray(row.originality_hints) ? row.originality_hints : []) as WritingOriginalityHint[],
    aiComments,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

Deno.serve(async (req) => {
  const { allowed: originAllowed, headers: corsHeaders } = buildAppCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response(null, { status: originAllowed ? 204 : 403, headers: corsHeaders });
  }

  const respond = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (!originAllowed) {
    return respond(403, { success: false, error: "Origin not allowed." });
  }
  if (req.method !== "POST") {
    return respond(405, { success: false, error: "Method not allowed." });
  }

  try {
    if (!SUPABASE_URL || !SERVICE_ROLE) {
      return respond(500, { success: false, error: "Server configuration missing." });
    }

    let callerUserId: string;
    try {
      callerUserId = await verifyClerkToken(req.headers.get("Authorization"));
    } catch {
      return respond(401, { success: false, error: "Authentication required." });
    }

    const contentLength = Number(req.headers.get("content-length") || "0");
    if (contentLength > MAX_BODY_BYTES) {
      return respond(413, { success: false, error: "Payload too large (max 10 MB file)." });
    }

    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
      return respond(413, { success: false, error: "Payload too large (max 10 MB file)." });
    }

    let body: Record<string, unknown> = {};
    try {
      const parsed = rawBody ? JSON.parse(rawBody) : {};
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      return respond(400, { success: false, error: "Invalid JSON body." });
    }

    const action = typeof body.action === "string" ? body.action : "get_latest";
    const supa = createClient(SUPABASE_URL, SERVICE_ROLE, {
      auth: { persistSession: false },
    });

    if (action === "get_latest") {
      const [{ data: reportRow, error: reportErr }, { data: profileRow }] = await Promise.all([
        supa.from("resume_reports").select("*").eq("user_id", callerUserId).maybeSingle(),
        supa.from("profiles").select("resume_url").eq("user_id", callerUserId).maybeSingle(),
      ]);

      if (reportErr) {
        return respond(500, { success: false, error: "Failed to load saved resume report." });
      }

      return respond(200, {
        success: true,
        resumeUrl: profileRow?.resume_url ?? null,
        report: reportRow ? mapDbRowToReport(reportRow as Record<string, unknown>) : null,
      });
    }

    if (action === "analyze") {
      const { data: profileRow, error: profileErr } = await supa
        .from("profiles")
        .select("resume_url")
        .eq("user_id", callerUserId)
        .maybeSingle();

      if (profileErr) {
        return respond(500, { success: false, error: "Could not read profile resume state." });
      }

      const jobDescription =
        typeof body.jobDescription === "string" ? body.jobDescription.trim().slice(0, 8000) : "";

      let bytes: Uint8Array;
      let resolvedPath: string | null = profileRow?.resume_url ?? null;
      let resolvedFileName: string | null = null;
      let mimeType = typeof body.mimeType === "string" ? body.mimeType : "";

      if (typeof body.fileBase64 === "string" && body.fileBase64.length > 0) {
        const fileName = typeof body.fileName === "string" ? body.fileName.trim() : "resume.pdf";
        if (fileName.toLowerCase().endsWith(".doc") && !fileName.toLowerCase().endsWith(".docx")) {
          return respond(400, {
            success: false,
            error: "Legacy .doc files are not supported. Upload a PDF or DOCX resume.",
          });
        }
        const rawBin = atob(body.fileBase64);
        if (rawBin.length > MAX_FILE_BYTES) {
          return respond(413, { success: false, error: "Resume file must be 10 MB or smaller." });
        }
        bytes = Uint8Array.from(rawBin, (c) => c.charCodeAt(0));
        resolvedFileName = fileName;
        if (typeof body.resumePath === "string" && body.resumePath.startsWith(`${callerUserId}/`)) {
          resolvedPath = body.resumePath;
        }
      } else {
        const requestedPath =
          typeof body.resumePath === "string" && body.resumePath.trim()
            ? body.resumePath.trim()
            : profileRow?.resume_url;

        if (!requestedPath) {
          return respond(400, {
            success: false,
            error: "Upload a PDF or DOCX resume first before generating a resume report.",
          });
        }

        if (
          requestedPath.includes("..") ||
          !requestedPath.startsWith(`${callerUserId}/`)
        ) {
          return respond(403, { success: false, error: "Access denied for requested resume file." });
        }

        const { data: blob, error: dlError } = await supa.storage.from("resumes").download(requestedPath);
        if (dlError || !blob) {
          return respond(404, {
            success: false,
            error: "Could not download your stored resume file. Please re-upload your PDF or DOCX.",
          });
        }

        const arrBuf = await blob.arrayBuffer();
        if (arrBuf.byteLength > MAX_FILE_BYTES) {
          return respond(413, { success: false, error: "Stored resume exceeds 10 MB limit." });
        }
        bytes = new Uint8Array(arrBuf);
        resolvedPath = requestedPath;
        resolvedFileName = requestedPath.split("/").pop() ?? "resume";
        mimeType = blob.type || "";
      }

      const lowerName = (resolvedFileName ?? "").toLowerCase();
      if (lowerName.endsWith(".doc") && !lowerName.endsWith(".docx")) {
        return respond(400, {
          success: false,
          error: "Legacy .doc files are not supported. Upload a PDF or DOCX resume.",
        });
      }

      const [fileSha256, extracted] = await Promise.all([
        sha256Hex(bytes),
        extractResumeTextAndLinks(bytes, lowerName, mimeType),
      ]);

      const report = computeDeterministicResumeReport({
        text: extracted.text,
        embeddedLinks: extracted.embeddedLinks,
        jobDescription,
        fileSha256,
        fileName: resolvedFileName,
        resumeUrl: resolvedPath,
      });

      const { data: existingRow } = await supa
        .from("resume_reports")
        .select("file_sha256, job_description, ai_comments")
        .eq("user_id", callerUserId)
        .maybeSingle();

      const preserveAiComments =
        existingRow &&
        existingRow.file_sha256 === fileSha256 &&
        existingRow.job_description === jobDescription &&
        existingRow.ai_comments
          ? existingRow.ai_comments
          : null;

      const { data: savedRow, error: upsertErr } = await supa
        .from("resume_reports")
        .upsert(
          {
            user_id: callerUserId,
            resume_url: resolvedPath,
            file_name: resolvedFileName,
            file_sha256: fileSha256,
            job_description: report.jobDescription,
            total_score: report.totalScore,
            rubric_version: report.rubricVersion,
            rubric_breakdown: report.rubricBreakdown,
            originality_hints: report.originalityHints,
            word_count: report.wordCount,
            ai_comments: preserveAiComments,
          },
          { onConflict: "user_id" },
        )
        .select("*")
        .single();

      if (upsertErr || !savedRow) {
        console.error("[resume-report] upsert error:", upsertErr?.message);
        return respond(500, { success: false, error: "Could not save resume report." });
      }

      return respond(200, {
        success: true,
        report: mapDbRowToReport(savedRow as Record<string, unknown>),
      });
    }

    if (action === "ai_comments") {
      if (!LOVABLE_API_KEY) {
        return respond(500, { success: false, error: "AI service is not configured." });
      }

      const { data: suspended } = await supa.rpc("is_user_suspended", {
        _user_id: callerUserId,
      });
      if (suspended) {
        return respond(403, { success: false, error: "Account is currently suspended." });
      }

      const { data: existingRow, error: existingErr } = await supa
        .from("resume_reports")
        .select("*")
        .eq("user_id", callerUserId)
        .maybeSingle();

      if (existingErr || !existingRow) {
        return respond(400, {
          success: false,
          error: "Run the Resume Report first before requesting extra AI comments.",
        });
      }

      const targetPath = existingRow.resume_url as string | null;
      let resumeSnippet = "";
      if (targetPath && targetPath.startsWith(`${callerUserId}/`)) {
        const { data: blob } = await supa.storage.from("resumes").download(targetPath);
        if (blob) {
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const extracted = await extractResumeTextAndLinks(
            bytes,
            (existingRow.file_name ?? targetPath).toLowerCase(),
            blob.type || "",
          ).catch(() => ({ text: "", embeddedLinks: [] }));
          resumeSnippet = extracted.text.slice(0, 7000);
        }
      }

      const quotaCheck = await consumeAiQuota(supa, callerUserId, "resume_report_ai");
      if (!quotaCheck.ok) {
        return respond(quotaCheck.status, {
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
        });
      }

      const rubricItems = Array.isArray(existingRow.rubric_breakdown)
        ? (existingRow.rubric_breakdown as ResumeRubricItemResult[])
        : [];
      const rubricSummaryText = rubricItems
        .map((r) => `- ${r.label}: ${r.earnedPoints}/${r.maxPoints} (${r.finding})`)
        .join("\n");

      const jdText = String(existingRow.job_description ?? "").slice(0, 3000);

      const aiRes = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Lovable-API-Key": LOVABLE_API_KEY,
        },
        body: JSON.stringify({
          model: "openai/gpt-5.5",
          messages: [
            {
              role: "system",
              content:
                "You give concise, honest qualitative comments on a student resume alongside an already-computed code rubric. Rules: (1) Never invent facts, jobs, skills, or numbers not present in the resume. (2) Do NOT compute or mention any numeric score, ATS percentage, AI-detection percentage, or plagiarism percentage. (3) Keep advice concrete, constructive, and specific to the provided text. Return ONLY strict JSON matching the schema.",
            },
            {
              role: "user",
              content: [
                `Code Rubric Breakdown (already finalized; do not alter or re-score):\n${rubricSummaryText}`,
                jdText
                  ? `\nPasted Job Description:\n${jdText}`
                  : "\nNo job description was pasted.",
                resumeSnippet
                  ? `\nExtracted Resume Text:\n${resumeSnippet}`
                  : "\n(Resume file had minimal selectable text; focus commentary on readability and structure.)",
              ].join("\n"),
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "resume_ai_comments",
              strict: true,
              schema: AI_COMMENTS_SCHEMA,
            },
          },
        }),
      });

      if (!aiRes.ok) {
        const errText = await aiRes.text();
        console.error("[resume-report:ai_comments] AI gateway error:", aiRes.status, errText.slice(0, 300));
        return respond(502, {
          success: false,
          error: "Could not generate extra AI comments right now. Please try again.",
          quota: quotaCheck.quota,
        });
      }

      const aiJson = await aiRes.json();
      const rawContent = aiJson?.choices?.[0]?.message?.content;
      if (!rawContent) {
        return respond(502, { success: false, error: "Empty AI response.", quota: quotaCheck.quota });
      }

      const parsedAi = JSON.parse(rawContent) as {
        overview?: string;
        priorities?: string[];
        role_fit_notes?: string;
      };

      const aiComments: ResumeAiComments = {
        overview: String(parsedAi.overview ?? "").trim().slice(0, 1200),
        priorities: Array.isArray(parsedAi.priorities)
          ? parsedAi.priorities.map((p) => String(p).trim().slice(0, 350)).filter(Boolean).slice(0, 5)
          : [],
        roleFitNotes: String(parsedAi.role_fit_notes ?? "").trim().slice(0, 1000),
        generatedAt: new Date().toISOString(),
      };

      const { data: updatedRow, error: saveAiErr } = await supa
        .from("resume_reports")
        .update({ ai_comments: aiComments })
        .eq("user_id", callerUserId)
        .select("*")
        .single();

      if (saveAiErr || !updatedRow) {
        return respond(500, {
          success: false,
          error: "Generated AI comments but failed to save them.",
          quota: quotaCheck.quota,
        });
      }

      return respond(200, {
        success: true,
        report: mapDbRowToReport(updatedRow as Record<string, unknown>),
        quota: quotaCheck.quota,
      });
    }

    return respond(400, { success: false, error: `Unsupported action: ${action}` });
  } catch (err) {
    console.error("[resume-report] error:", err instanceof Error ? err.message : err);
    return respond(500, {
      success: false,
      error: err instanceof Error ? err.message : "Failed to analyze resume.",
    });
  }
});
