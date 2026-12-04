// Free-tier AI provider switch.
// If the GEMINI_API_KEY secret is set, every call the functions make to the Lovable AI gateway
// is sent to Google Gemini instead (its OpenAI-compatible endpoint). Without it, nothing changes.
// Import this file (side effect) at the top of any function that calls the AI gateway.
import { extractText, getDocumentProxy } from "https://esm.sh/unpdf@0.12.1";

const LOVABLE_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-4-hydrogen",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash",
] as const;
const MAX_FILE_TEXT_CHARS = 60000;

/** The key a function should treat as "AI is configured". */
export function getAiKey(): string | undefined {
  return Deno.env.get("GEMINI_API_KEY") || Deno.env.get("LOVABLE_API_KEY") || undefined;
}

function stripSchemaKeywords(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripSchemaKeywords);
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (k === "additionalProperties" || k === "strict" || k === "$schema") continue;
      out[k] = stripSchemaKeywords(v);
    }
    return out;
  }
  return node;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

// Gemini's OpenAI endpoint has no "file" part, so uploaded PDFs are sent as extracted text.
async function fileDataUrlToText(filename: string, dataUrl: string): Promise<string> {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return `[Could not read ${filename}]`;
  const header = dataUrl.slice(0, comma).toLowerCase();
  const bytes = base64ToBytes(dataUrl.slice(comma + 1));
  if (header.includes("pdf") || filename.toLowerCase().endsWith(".pdf")) {
    try {
      const pdf = await getDocumentProxy(bytes);
      const { text } = await extractText(pdf, { mergePages: true });
      const t = (Array.isArray(text) ? text.join("\n") : String(text ?? "")).trim();
      if (t.length > 0) return `[Content of ${filename}]\n${t.slice(0, MAX_FILE_TEXT_CHARS)}`;
    } catch (err) {
      console.warn("[aiProvider] PDF text read failed:", err instanceof Error ? err.message : err);
    }
    return `[${filename} has no readable text (it may be a scanned image).]`;
  }
  return `[Content of ${filename} could not be read in this format.]`;
}

export async function convertBodyForGemini(
  raw: string,
  model: string = GEMINI_MODELS[0],
): Promise<string> {
  const body = JSON.parse(raw) as Record<string, unknown>;
  body.model = model;
  if (body.response_format && typeof body.response_format === "object") {
    body.response_format = stripSchemaKeywords(body.response_format);
  }
  if (Array.isArray(body.tools)) body.tools = stripSchemaKeywords(body.tools);
  if (Array.isArray(body.messages)) {
    for (const msg of body.messages as Array<Record<string, unknown>>) {
      if (!Array.isArray(msg.content)) continue;
      msg.content = await Promise.all(
        (msg.content as Array<Record<string, unknown>>).map(async (part) => {
          if (part && part.type === "file" && part.file && typeof part.file === "object") {
            const f = part.file as { filename?: string; file_data?: string };
            return {
              type: "text",
              text: await fileDataUrlToText(String(f.filename ?? "file"), String(f.file_data ?? "")),
            };
          }
          return part;
        }),
      );
    }
  }
  return JSON.stringify(body);
}

const geminiKey = Deno.env.get("GEMINI_API_KEY");

if (geminiKey && !(globalThis as { __ideahubAiShim?: boolean }).__ideahubAiShim) {
  (globalThis as { __ideahubAiShim?: boolean }).__ideahubAiShim = true;
  const realFetch = globalThis.fetch.bind(globalThis);

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url !== LOVABLE_URL || !init || typeof init.body !== "string") {
      return realFetch(input, init);
    }

    const headers = new Headers(init.headers);
    headers.delete("Lovable-API-Key");
    headers.set("Authorization", `Bearer ${geminiKey}`);
    headers.set("Content-Type", "application/json");

    let lastRes: Response | null = null;
    for (let i = 0; i < GEMINI_MODELS.length; i++) {
      const model = GEMINI_MODELS[i];
      const body = await convertBodyForGemini(init.body, model);
      let res = await realFetch(GEMINI_URL, { ...init, headers, body });

      if (res.status === 429 || res.status === 503) {
        await new Promise((r) => setTimeout(r, 2000));
        res = await realFetch(GEMINI_URL, { ...init, headers, body });
      }

      if (res.ok || i === GEMINI_MODELS.length - 1) {
        return res;
      }

      // Cascade to next model on model deprecation/404 or transient capacity failure
      if (res.status === 404 || res.status === 400 || res.status === 429 || res.status === 503) {
        lastRes = res;
        console.warn(`[aiProvider] Model ${model} returned ${res.status}; trying next fallback.`);
        continue;
      }

      return res;
    }

    return lastRes!;
  };
}
