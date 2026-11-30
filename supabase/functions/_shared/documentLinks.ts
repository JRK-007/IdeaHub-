// Reads the hyperlinks stored inside a PDF or DOCX. A word such as "LinkedIn"
// can carry an address that never appears in the visible text.

const latin1 = new TextDecoder('latin1');

const unescapePdf = (s: string) => s.replace(/\\([()\\])/g, '$1');

function urisIn(body: string, found: Set<string>) {
  for (const m of body.matchAll(/\/URI\s*\(((?:\\.|[^\\)])*)\)/g)) found.add(unescapePdf(m[1]));
  for (const m of body.matchAll(/\/URI\s*<([0-9a-fA-F\s]+)>/g)) {
    const hex = m[1].replace(/\s/g, '');
    let out = '';
    for (let i = 0; i + 1 < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
    found.add(out);
  }
}

// Collects whatever decompresses; trailing bytes after the data are ignored.
async function inflate(data: Uint8Array): Promise<string> {
  let out = '';
  try {
    const reader = new Blob([data as BlobPart]).stream()
      .pipeThrough(new DecompressionStream('deflate'))
      .getReader();
    while (out.length < 2_000_000) {
      const { value, done } = await reader.read();
      if (done) break;
      out += latin1.decode(value);
    }
  } catch {
    // not a compressed stream, or extra bytes at the end
  }
  return out;
}

export async function extractPdfLinks(bytes: Uint8Array): Promise<string[]> {
  const raw = latin1.decode(bytes);
  // latin1 in browsers/Deno is windows-1252, but offsets stay one per byte.
  const found = new Set<string>();
  urisIn(raw, found);
  // Newer PDFs keep link objects inside compressed streams.
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  let streams = 0;
  while ((m = re.exec(raw)) && streams < 600) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
    re.lastIndex = end + 9;
    if (bytes[start] !== 0x78) continue; // zlib header
    streams++;
    let stop = end;
    while (stop > start && (bytes[stop - 1] === 10 || bytes[stop - 1] === 13)) stop--;
    urisIn(await inflate(bytes.subarray(start, stop)), found);
  }
  return [...found];
}

export function linksFromRelationships(xml: string): string[] {
  const out: string[] = [];
  for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    if (!/TargetMode="External"/.test(m[0])) continue;
    const target = m[0].match(/Target="([^"]+)"/)?.[1];
    if (target) out.push(target.replace(/&amp;/g, '&'));
  }
  return out;
}
