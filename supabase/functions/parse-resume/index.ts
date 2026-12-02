// Parse a resume PDF or DOCX and return structured JSON.
// For PDFs we pass the file directly to the multimodal model (transparent OCR
// for image-based PDFs) and fall back to deterministic PDF/DOCX text & link
// extraction if AI gateway credits are exhausted or temporarily unavailable.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import JSZip from 'https://esm.sh/jszip@3.10.1';
import { extractText, getDocumentProxy } from 'https://esm.sh/unpdf@0.12.1';
import { verifyClerkToken } from '../_shared/auth.ts';
import { buildAppCorsHeaders } from '../_shared/cors.ts';
import { consumeAiQuota } from '../_shared/aiQuota.ts';
import { toLinks } from '../_shared/profileShape.ts';
import { extractPdfLinks, linksFromRelationships } from '../_shared/documentLinks.ts';
import { getAiKey } from "../_shared/aiProvider.ts";

const LOVABLE_API_KEY = getAiKey();
const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const MAX_BODY_BYTES = 15_000_000;
const latin1 = new TextDecoder('latin1');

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

function unescapePdfLiteral(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    i++;
    if (i >= raw.length) break;
    const esc = raw[i];
    if (esc === 'n') out += '\n';
    else if (esc === 'r') out += '\r';
    else if (esc === 't') out += '\t';
    else if (esc === 'b') out += '\b';
    else if (esc === 'f') out += '\f';
    else if (esc === '(' || esc === ')' || esc === '\\') out += esc;
    else if (esc === '\r') {
      if (raw[i + 1] === '\n') i++;
    } else if (esc === '\n') {
      // line continuation
    } else if (esc >= '0' && esc <= '7') {
      let oct = esc;
      if (raw[i + 1] >= '0' && raw[i + 1] <= '7') oct += raw[++i];
      if (raw[i + 1] >= '0' && raw[i + 1] <= '7') oct += raw[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else {
      out += esc;
    }
  }
  return out;
}

function decodePdfHexString(hexRaw: string): string {
  const hex = hexRaw.replace(/\s+/g, '');
  if (hex.length < 2) return '';
  if (hex.toLowerCase().startsWith('feff')) {
    let out = '';
    for (let i = 4; i + 3 < hex.length; i += 4) {
      const code = parseInt(hex.slice(i, i + 4), 16);
      if (code >= 32 || code === 9 || code === 10) out += String.fromCharCode(code);
    }
    return out;
  }
  let out = '';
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
    let i = 0;
    let lineChunks: string[] = [];

    const flushLine = () => {
      const line = lineChunks.join('').replace(/[ \t]+/g, ' ').trim();
      if (line) chunks.push(line);
      lineChunks = [];
    };

    while (i < block.length) {
      const ch = block[i];
      if (ch === '(') {
        let depth = 1;
        i++;
        const start = i;
        while (i < block.length && depth > 0) {
          if (block[i] === '\\') {
            i += 2;
            continue;
          }
          if (block[i] === '(') depth++;
          else if (block[i] === ')') {
            depth--;
            if (depth === 0) break;
          }
          i++;
        }
        lineChunks.push(unescapePdfLiteral(block.slice(start, i)));
        i++;
        continue;
      }
      if (ch === '<' && block[i + 1] !== '<') {
        const end = block.indexOf('>', i + 1);
        if (end > i) {
          lineChunks.push(decodePdfHexString(block.slice(i + 1, end)));
          i = end + 1;
          continue;
        }
      }
      if (ch === 'T' && (block[i + 1] === 'd' || block[i + 1] === 'D' || block[i + 1] === '*')) {
        flushLine();
        i += 2;
        continue;
      }
      if (ch === "'" || ch === '"') {
        flushLine();
        i++;
        continue;
      }
      if ((ch === '-' || (ch >= '0' && ch <= '9')) && lineChunks.length > 0) {
        const numMatch = block.slice(i).match(/^-?\d+(?:\.\d+)?/);
        if (numMatch) {
          if (Number(numMatch[0]) <= -120) lineChunks.push(' ');
          i += numMatch[0].length;
          continue;
        }
      }
      i++;
    }
    flushLine();
  }

  return chunks.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function inflateZlibStream(data: Uint8Array): Promise<string> {
  let out = '';
  try {
    const reader = new Blob([data as BlobPart])
      .stream()
      .pipeThrough(new DecompressionStream('deflate'))
      .getReader();
    while (out.length < 2_500_000) {
      const { value, done } = await reader.read();
      if (done) break;
      out += latin1.decode(value);
    }
  } catch {
    // Ignore non-deflate streams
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
    const end = raw.indexOf('endstream', start);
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

  const combined = parts.join('\n');
  let sanitized = '';
  for (let i = 0; i < combined.length; i++) {
    const code = combined.charCodeAt(i);
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code <= 126) || (code >= 160 && code <= 591)) {
      sanitized += combined[i];
    } else {
      sanitized += ' ';
    }
  }
  return sanitized.replace(/[ \t]+/g, ' ').trim();
}

async function extractPdfTextWithLibrary(bytes: Uint8Array): Promise<string> {
  try {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await extractText(pdf, { mergePages: true });
    const clean = (Array.isArray(text) ? text.join('\n') : String(text ?? ''))
      .replace(/[ \t]+/g, ' ')
      .trim();
    if (clean.split(/\s+/).filter(Boolean).length >= 15) return clean;
  } catch (err) {
    console.warn('[parse-resume] PDF library extract failed:', err instanceof Error ? err.message : err);
  }
  return await extractPdfTextDeterministic(bytes);
}

const KNOWN_SKILLS: Array<{ label: string; category: string; domain: string }> = [
  { label: 'Python', category: 'Programming Language', domain: 'Artificial Intelligence' },
  { label: 'TypeScript', category: 'Programming Language', domain: 'Web Development' },
  { label: 'JavaScript', category: 'Programming Language', domain: 'Web Development' },
  { label: 'Java', category: 'Programming Language', domain: 'Software Engineering' },
  { label: 'C++', category: 'Programming Language', domain: 'Systems Engineering' },
  { label: 'C', category: 'Programming Language', domain: 'Embedded Systems' },
  { label: 'React', category: 'Framework', domain: 'Web Development' },
  { label: 'Next.js', category: 'Framework', domain: 'Web Development' },
  { label: 'Node.js', category: 'Framework', domain: 'Web Development' },
  { label: 'Tailwind CSS', category: 'Framework', domain: 'Web Development' },
  { label: 'PostgreSQL', category: 'Software Tool', domain: 'Web Development' },
  { label: 'SQL', category: 'Programming Language', domain: 'Data Science' },
  { label: 'Docker', category: 'DevOps', domain: 'Cloud & DevOps' },
  { label: 'Kubernetes', category: 'DevOps', domain: 'Cloud & DevOps' },
  { label: 'AWS', category: 'Cloud', domain: 'Cloud & DevOps' },
  { label: 'Git', category: 'Software Tool', domain: 'Software Engineering' },
  { label: 'Linux', category: 'Software Tool', domain: 'Systems Engineering' },
  { label: 'PyTorch', category: 'Library', domain: 'Artificial Intelligence' },
  { label: 'TensorFlow', category: 'Library', domain: 'Artificial Intelligence' },
  { label: 'Machine Learning', category: 'Artificial Intelligence', domain: 'Artificial Intelligence' },
  { label: 'Embedded C', category: 'Embedded Systems', domain: 'Embedded Systems' },
  { label: 'RTOS', category: 'Embedded Systems', domain: 'Embedded Systems' },
  { label: 'Verilog', category: 'VLSI', domain: 'Hardware & VLSI' },
  { label: 'Figma', category: 'Design', domain: 'Product Design' },
];

type SectionKey =
  | 'header'
  | 'about'
  | 'skills'
  | 'experience'
  | 'education'
  | 'projects'
  | 'certifications'
  | 'languages'
  | 'interests';

function detectSectionHeading(line: string): SectionKey | null {
  const clean = line.replace(/[:\-–—|_•*]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!clean || clean.length > 42 || clean.split(' ').length > 5) return null;
  if (/^(summary|profile|about|about me|career objective|objective)$/.test(clean)) return 'about';
  if (/^(skills|technical skills|core competencies|tech stack|technologies|tools)$/.test(clean)) return 'skills';
  if (/^(experience|work experience|employment|internships|work history|professional experience)$/.test(clean)) return 'experience';
  if (/^(education|academic background|qualifications|academics)$/.test(clean)) return 'education';
  if (/^(projects|personal projects|academic projects|key projects)$/.test(clean)) return 'projects';
  if (/^(certifications|certificates|licenses|awards|achievements)$/.test(clean)) return 'certifications';
  if (/^(languages|spoken languages)$/.test(clean)) return 'languages';
  if (/^(interests|hobbies)$/.test(clean)) return 'interests';
  return null;
}

function parseResumeDeterministic(text: string, embeddedLinks: string[]): ParsedResumeResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const sections: Record<SectionKey, string[]> = {
    header: [],
    about: [],
    skills: [],
    experience: [],
    education: [],
    projects: [],
    certifications: [],
    languages: [],
    interests: [],
  };

  let current: SectionKey = 'header';
  for (const line of lines) {
    const heading = detectSectionHeading(line);
    if (heading) {
      current = heading;
      continue;
    }
    sections[current].push(line);
  }

  const email = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0];
  const phone = text.match(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/)?.[0];

  // Collect URLs visible in plain text plus embedded document links
  const textUrls = Array.from(
    text.matchAll(/(?:https?:\/\/|www\.|(?:github\.com|linkedin\.com|leetcode\.com|kaggle\.com)\/)[^\s),;]+/gi),
  ).map((m) => m[0]);

  const links = toLinks([
    ...embeddedLinks.map((url) => ({ url })),
    ...textUrls.map((url) => ({ url })),
  ]);

  const firstHeaderLine = sections.header[0];
  const fullName =
    firstHeaderLine &&
    firstHeaderLine.length <= 60 &&
    !firstHeaderLine.includes('@') &&
    !/https?:\/\//i.test(firstHeaderLine) &&
    !/^\+?\d/.test(firstHeaderLine)
      ? firstHeaderLine
      : undefined;

  const aboutMe = sections.about.slice(0, 4).join(' ').slice(0, 800) || undefined;

  // Skills from Skills section + keyword match
  const skillNames = new Set<string>();
  const skills: Array<{ name: string; category?: string }> = [];

  for (const rawLine of sections.skills) {
    const stripped = rawLine.replace(/^[^:]{2,24}:\s*/, '');
    for (const part of stripped.split(/[,|•·/]+/)) {
      const cleaned = part.replace(/^[-*\s]+/, '').trim();
      if (cleaned.length >= 2 && cleaned.length <= 36 && !/\d{4}/.test(cleaned)) {
        const key = cleaned.toLowerCase();
        if (!skillNames.has(key) && skills.length < 30) {
          skillNames.add(key);
          const known = KNOWN_SKILLS.find((s) => s.label.toLowerCase() === key);
          skills.push({ name: cleaned, category: known?.category ?? 'Other' });
        }
      }
    }
  }

  const domainCounts = new Map<string, number>();
  for (const k of KNOWN_SKILLS) {
    const re = new RegExp(`\\b${k.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (re.test(text)) {
      domainCounts.set(k.domain, (domainCounts.get(k.domain) ?? 0) + 1);
      if (!skillNames.has(k.label.toLowerCase()) && skills.length < 30) {
        skillNames.add(k.label.toLowerCase());
        skills.push({ name: k.label, category: k.category });
      }
    }
  }

  const primaryDomain =
    [...domainCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? undefined;

  const experience = sections.experience
    .filter((l) => !/^[-•*]/.test(l) && l.length >= 4 && l.length <= 120)
    .slice(0, 6)
    .map((line) => {
      const parts = line.split(/\s+[|\-@–—]\s+|\s+at\s+/i);
      return {
        title: parts[0]?.trim() || line,
        company: parts[1]?.trim() || undefined,
      };
    });

  const education = sections.education
    .filter((l) => l.length >= 4 && l.length <= 140)
    .slice(0, 4)
    .map((line) => {
      const parts = line.split(/\s+[|,\-–—]\s+/);
      return {
        institution: parts[0]?.trim() || line,
        degree: parts[1]?.trim() || undefined,
      };
    });

  const projects = sections.projects
    .filter((l) => !/^[-•*]/.test(l) && l.length >= 4 && l.length <= 120)
    .slice(0, 6)
    .map((line) => {
      const [title, ...rest] = line.split(/\s+[:\-–—]\s+/);
      return {
        title: title.trim(),
        description: rest.join(' - ').trim() || undefined,
      };
    });

  const certifications = sections.certifications
    .slice(0, 6)
    .map((line) => ({ name: line.replace(/^[-•*\s]+/, '').slice(0, 120) }));

  const languages = sections.languages
    .flatMap((l) => l.split(/[,|•·]+/))
    .map((l) => l.replace(/^[-•*\s]+/, '').trim())
    .filter((l) => l.length >= 2 && l.length <= 32)
    .slice(0, 6)
    .map((name) => ({ name }));

  const interests = sections.interests
    .flatMap((l) => l.split(/[,|•·]+/))
    .map((l) => l.replace(/^[-•*\s]+/, '').trim())
    .filter((l) => l.length >= 2 && l.length <= 40)
    .slice(0, 8);

  return {
    ...(fullName ? { full_name: fullName } : {}),
    ...(email ? { email } : {}),
    ...(phone ? { phone } : {}),
    ...(aboutMe ? { about_me: aboutMe } : {}),
    ...(primaryDomain ? { primary_domain: primaryDomain } : {}),
    skills,
    projects,
    experience,
    education,
    ...(certifications.length ? { certifications } : {}),
    ...(languages.length ? { languages } : {}),
    ...(interests.length ? { interests } : {}),
    links,
  };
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

class GatewayHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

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
    const t = await res.text().catch(() => '');
    throw new GatewayHttpError(res.status, `AI gateway ${res.status}: ${t.slice(0, 500)}`);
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
    if (!SUPABASE_URL || !SERVICE_ROLE) {
      return respond(500, { success: false, error: 'Server configuration missing.' });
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

    const fileBytes = Uint8Array.from(atob(fileBase64), (c) => c.charCodeAt(0));
    let extractedText = '';
    let embedded: string[] = [];

    if (isDocx) {
      extractedText = await extractDocxText(fileBytes);
      embedded = await extractDocxLinks(fileBytes).catch(() => []);
      if (!extractedText || extractedText.length < 40) {
        return respond(422, { success: false, error: 'Document is empty or unreadable.' });
      }
    } else {
      const [text, pdfLinks] = await Promise.all([
        extractPdfTextWithLibrary(fileBytes).catch(() => ''),
        extractPdfLinks(fileBytes).catch(() => []),
      ]);
      extractedText = text;
      embedded = pdfLinks;
    }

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
        model: LOVABLE_API_KEY ? 'openai/gpt-5.5' : 'deterministic-fallback',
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
    let usedFallback = false;

    const tryFallbackOrFail = async (upstreamError: unknown): Promise<Response | null> => {
      const status = upstreamError instanceof GatewayHttpError ? upstreamError.status : 502;
      const isCreditOrServiceError = status === 402 || status === 429 || status >= 500 || !LOVABLE_API_KEY;
      const canUseDeterministic = extractedText.trim().length >= 40 || embedded.length > 0;

      if (isCreditOrServiceError && canUseDeterministic) {
        usedFallback = true;
        parsed = parseResumeDeterministic(extractedText, embedded);
        return null;
      }

      const friendlyMsg =
        status === 402
          ? 'AI parsing credits are currently exhausted, so image-PDF OCR is unavailable. Please upload a text-based PDF or DOCX, or edit profile sections manually.'
          : status === 429
            ? 'AI parsing service is busy right now. Please try again in a minute or fill sections manually.'
            : upstreamError instanceof Error
              ? upstreamError.message
              : 'Could not parse resume.';

      await updateLog({ status: 'failed', error: friendlyMsg, used_ocr: usedOcr });
      return respond(status === 402 || status === 429 ? status : 422, {
        success: false,
        error: friendlyMsg,
        code: status === 402 ? 'ai_credits_exhausted' : undefined,
        quota: quotaCheck.quota,
      });
    };

    if (!LOVABLE_API_KEY) {
      const failureResp = await tryFallbackOrFail(new GatewayHttpError(503, 'AI service is not configured.'));
      if (failureResp) return failureResp;
    } else {
      try {
        if (isDocx) {
          parsed = await callModel([
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: `Resume text:\n\n${extractedText}` },
          ]);
        } else {
          const dataUrl = `data:application/pdf;base64,${fileBase64}`;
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
        const failureResp = await tryFallbackOrFail(e);
        if (failureResp) return failureResp;
      }
    }

    parsed!.links = toLinks([
      ...embedded.map((url) => ({ url })),
      ...(Array.isArray(parsed!.links) ? parsed!.links : []),
    ]);
    if (!parsed!.about_me && parsed!.career_objective) {
      parsed!.about_me = parsed!.career_objective;
    }

    await updateLog({
      status: 'success',
      extracted: parsed!,
      used_ocr: usedOcr,
      ...(usedFallback ? { model: 'deterministic-fallback' } : {}),
    });

    return respond(200, {
      success: true,
      data: parsed!,
      log_id: logId,
      used_ocr: usedOcr,
      used_fallback: usedFallback,
      quota: quotaCheck.quota,
    });
  } catch (err) {
    console.error('parse-resume error', err instanceof Error ? err.message : err);
    return respond(500, { success: false, error: 'Failed to parse resume. Please try again.' });
  }
});
