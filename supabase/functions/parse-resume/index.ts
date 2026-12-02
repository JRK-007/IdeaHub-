// Parse a resume PDF or DOCX and return structured JSON.
// For PDFs we pass the file directly to the multimodal model (transparent OCR
// for image-based PDFs). For DOCX we extract the text first.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { verifyClerkToken } from '../_shared/auth.ts';
import { buildAppCorsHeaders } from '../_shared/cors.ts';
import { consumeAiQuota } from '../_shared/aiQuota.ts';
import JSZip from 'https://esm.sh/jszip@3.10.1';
import { toLinks } from '../_shared/profileShape.ts';
import { extractPdfLinks, linksFromRelationships } from '../_shared/documentLinks.ts';
import { getAiKey } from "../_shared/aiProvider.ts";

const LOVABLE_API_KEY = getAiKey();
const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const MAX_BODY_BYTES = 15_000_000;

const SYSTEM_PROMPT = `You are a resume parser. Extract structured data from the resume. Be thorough but only include information actually present. Classify each skill into one of these categories when possible: Programming Language, Framework, Library, Software Tool, Embedded Systems, Artificial Intelligence, Web Development, Mobile Development, Data Science, Cybersecurity, Cloud, DevOps, Design, Hardware, VLSI, Robotics, Finance, Business, Marketing, Product Management, Soft Skill, Other. Infer a single primary_domain (e.g. Embedded Systems, AI, Web Development, Finance). Suggest recommended_tools (list of tool names for the domain) and recommended_communities (list of community topic names). Put every web address and profile link in the links field (LinkedIn, GitHub, portfolio, social media, coding profiles), including ones written without https://. Never invent an address from a name or handle. Fill about_me from the summary, profile or objective section when there is one. Return ONLY JSON matching the schema.`;

const SCHEMA = {
  type: 'object',
  properties: {
    full_name: { type: 'string' },
    email: { type: 'string' },
    phone: { type: 'string' },
    location: { type: 'string' },
    about_me: { type: 'string' },
    career_objective: { type: 'string' },
    primary_domain: { type: 'string' },
    skills: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, category: { type: 'string' } },
        required: ['name'],
        additionalProperties: false,
      },
    },
    projects: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          link: { type: 'string' },
          technologies: { type: 'array', items: { type: 'string' } },
        },
        required: ['title'],
        additionalProperties: false,
      },
    },
    experience: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          company: { type: 'string' },
          start_date: { type: 'string' },
          end_date: { type: 'string' },
          description: { type: 'string' },
        },
        required: ['title'],
        additionalProperties: false,
      },
    },
    education: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          institution: { type: 'string' },
          degree: { type: 'string' },
          field: { type: 'string' },
          start_date: { type: 'string' },
          end_date: { type: 'string' },
        },
        required: ['institution'],
        additionalProperties: false,
      },
    },
    certifications: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          issuer: { type: 'string' },
          issue_date: { type: 'string' },
          credential_url: { type: 'string' },
        },
        required: ['name'],
        additionalProperties: false,
      },
    },
    languages: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          proficiency: { type: 'string' },
        },
        required: ['name'],
        additionalProperties: false,
      },
    },
    links: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          url: { type: 'string' },
          type: { type: 'string' },
        },
        required: ['url'],
        additionalProperties: false,
      },
    },
    interests: { type: 'array', items: { type: 'string' } },
    recommended_tools: { type: 'array', items: { type: 'string' } },
    recommended_communities: { type: 'array', items: { type: 'string' } },
  },
  required: ['skills', 'projects', 'experience', 'education'],
  additionalProperties: false,
};

// Strict structured output needs every property listed in `required`;
// fields that were optional are allowed to be null instead.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toStrict(node: any): any {
  if (node?.type === 'array') return { ...node, items: toStrict(node.items) };
  if (node?.type !== 'object' || !node.properties) return node;
  const wasRequired = new Set<string>(node.required ?? []);
  const properties = Object.fromEntries(
    Object.entries(node.properties).map(([key, value]) => {
      const child = toStrict(value);
      if (wasRequired.has(key)) return [key, child];
      return [key, { anyOf: [child, { type: 'null' }] }];
    }),
  );
  return { ...node, properties, required: Object.keys(properties), additionalProperties: false };
}

// Remove the nulls again so the app sees the same shape as before.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function dropNulls(value: any): any {
  if (Array.isArray(value)) return value.filter((v) => v !== null).map(dropNulls);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).filter(([, v]) => v !== null).map(([k, v]) => [k, dropNulls(v)]),
    );
  }
  return value;
}

async function extractDocxLinks(buf: Uint8Array): Promise<string[]> {
  const zip = await JSZip.loadAsync(buf);
  const out: string[] = [];
  for (const file of zip.file(/^word\/_rels\/.*\.rels$/)) {
    out.push(...linksFromRelationships(await file.async('string')));
  }
  return out;
}

async function extractDocxText(buf: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(buf);
  const doc = zip.file('word/document.xml');
  if (!doc) throw new Error('DOCX missing word/document.xml');
  const xml = await doc.async('string');
  // Strip XML tags, keep paragraph breaks
  const withBreaks = xml
    .replace(/<w:p[ >][^]*?<\/w:p>/g, (m) => m.replace(/<[^>]+>/g, '') + '\n')
    .replace(/<[^>]+>/g, '');
  const decoded = withBreaks
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
  return decoded.replace(/\n{3,}/g, '\n\n').trim();
}

type ChatMessageContentPart =
  | { type: 'text'; text: string }
  | { type: 'file'; file: { filename: string; file_data: string } };

type ChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string | ChatMessageContentPart[];
};

type ParsedResumeResult = {
  skills?: unknown[];
  experience?: unknown[];
  education?: unknown[];
  projects?: unknown[];
  [key: string]: unknown;
};

async function callModel(messages: ChatMessage[]): Promise<ParsedResumeResult> {
  const res = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Lovable-API-Key': LOVABLE_API_KEY!,
    },
    body: JSON.stringify({
      model: 'openai/gpt-5.5',
      messages,
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'resume', strict: true, schema: toStrict(SCHEMA) },
      },
    }),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`AI gateway ${res.status}: ${t.slice(0, 500)}`);
  }
  const j = await res.json();
  const content = j?.choices?.[0]?.message?.content;
  if (!content) throw new Error('Empty AI response');
  return dropNulls(JSON.parse(content)) as ParsedResumeResult;
}

Deno.serve(async (req) => {
  const { allowed: originAllowed, headers: corsHeaders } = buildAppCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: originAllowed ? 204 : 403, headers: corsHeaders });
  }

  const respond = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  if (!originAllowed) {
    return respond(403, { success: false, error: 'Origin not allowed.' });
  }
  if (req.method !== 'POST') {
    return respond(405, { success: false, error: 'Method not allowed.' });
  }

  try {
    if (!LOVABLE_API_KEY || !SUPABASE_URL || !SERVICE_ROLE) {
      return respond(500, { success: false, error: 'AI service is not configured.' });
    }

    let userId: string;
    try {
      userId = await verifyClerkToken(req.headers.get('Authorization'));
    } catch {
      return respond(401, {
        success: false,
        error: 'Authentication required. Please sign in to parse your resume.',
      });
    }

    const contentLength = Number(req.headers.get('content-length') || '0');
    if (contentLength > MAX_BODY_BYTES) {
      return respond(413, { success: false, error: 'Resume payload is too large (max 10 MB file).' });
    }

    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
      return respond(413, { success: false, error: 'Resume payload is too large (max 10 MB file).' });
    }

    let body: Record<string, unknown> | null = null;
    try {
      const parsedJson = rawBody ? JSON.parse(rawBody) : null;
      if (parsedJson && typeof parsedJson === 'object' && !Array.isArray(parsedJson)) {
        body = parsedJson as Record<string, unknown>;
      }
    } catch {
      return respond(400, { success: false, error: 'Invalid JSON in request body.' });
    }

    const { fileBase64, fileName, mimeType, resumePath } = body ?? {};
    if (typeof fileBase64 !== 'string' || !fileBase64 || typeof fileName !== 'string' || !fileName) {
      return respond(400, { success: false, error: 'fileBase64 and fileName required' });
    }

    const lowerName = String(fileName).toLowerCase();
    const isPdf = lowerName.endsWith('.pdf') || mimeType === 'application/pdf';
    const isDocx =
      lowerName.endsWith('.docx') ||
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const isDoc = lowerName.endsWith('.doc');

    if (!isPdf && !isDocx && !isDoc) {
      return respond(400, { success: false, error: 'Only PDF, DOC, and DOCX are supported' });
    }
    if (isDoc && !isDocx) {
      return respond(400, {
        success: false,
        error: 'Legacy .doc format is not supported. Please upload a .docx or PDF.',
      });
    }

    // Enforce per-user daily resume parse limit in database
    const supa = createClient(SUPABASE_URL, SERVICE_ROLE, {
      auth: { persistSession: false },
    });
    const quotaCheck = await consumeAiQuota(supa, userId, 'resume_parse');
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

    // Log start
    const logRes = await fetch(`${SUPABASE_URL}/rest/v1/resume_parsing_logs`, {
      method: 'POST',
      headers: {
        apikey: SERVICE_ROLE,
        Authorization: `Bearer ${SERVICE_ROLE}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        user_id: userId,
        resume_url: resumePath ?? null,
        status: 'processing',
        model: 'openai/gpt-5.5',
      }),
    });
    const logRow = (await logRes.json())?.[0];
    const logId = logRow?.id;

    const updateLog = async (patch: Record<string, unknown>) => {
      if (!logId) return;
      await fetch(`${SUPABASE_URL}/rest/v1/resume_parsing_logs?id=eq.${logId}`, {
        method: 'PATCH',
        headers: {
          apikey: SERVICE_ROLE,
          Authorization: `Bearer ${SERVICE_ROLE}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(patch),
      });
    };

    let parsed: ParsedResumeResult;
    let usedOcr = false;
    let embedded: string[] = [];

    try {
      if (isDocx) {
        const bin = Uint8Array.from(atob(fileBase64), (c) => c.charCodeAt(0));
        const text = await extractDocxText(bin);
        embedded = await extractDocxLinks(bin).catch(() => []);
        if (!text || text.length < 40) throw new Error('Document is empty or unreadable');
        parsed = await callModel([
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: `Resume text:\n\n${text}` },
        ]);
      } else {
        // PDF: pass the file directly; the multimodal model handles both text and scanned PDFs.
        const dataUrl = `data:application/pdf;base64,${fileBase64}`;
        embedded = await extractPdfLinks(
          Uint8Array.from(atob(fileBase64), (c) => c.charCodeAt(0)),
        ).catch(() => []);
        parsed = await callModel([
          { role: 'system', content: SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Parse this resume into JSON.' },
              { type: 'file', file: { filename: fileName, file_data: dataUrl } },
            ],
          },
        ]);
        // Rough heuristic: if the extraction yielded almost nothing, retry once
        // explicitly asking the model to OCR the images.
        const totalItems =
          (parsed?.skills?.length || 0) +
          (parsed?.experience?.length || 0) +
          (parsed?.education?.length || 0) +
          (parsed?.projects?.length || 0);
        if (totalItems === 0) {
          usedOcr = true;
          parsed = await callModel([
            { role: 'system', content: SYSTEM_PROMPT },
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text:
                    'This PDF appears to be scanned. Perform OCR on each page image and extract the resume information into JSON.',
                },
                { type: 'file', file: { filename: fileName, file_data: dataUrl } },
              ],
            },
          ]);
        }
      }
    } catch (e) {
      const msg = (e as Error).message || String(e);
      await updateLog({ status: 'failed', error: msg, used_ocr: usedOcr });
      return respond(422, { success: false, error: msg });
    }

    // Addresses stored in the file come first; the model may add visible ones.
    parsed.links = toLinks([
      ...embedded.map((url) => ({ url })),
      ...(Array.isArray(parsed.links) ? parsed.links : []),
    ]);
    if (!parsed.about_me && parsed.career_objective) parsed.about_me = parsed.career_objective;

    await updateLog({ status: 'success', extracted: parsed, used_ocr: usedOcr });

    return respond(200, {
      success: true,
      data: parsed,
      log_id: logId,
      used_ocr: usedOcr,
      quota: quotaCheck.quota,
    });
  } catch (err) {
    console.error('parse-resume error', err instanceof Error ? err.message : err);
    return respond(500, { success: false, error: 'Failed to parse resume. Please try again.' });
  }
});
