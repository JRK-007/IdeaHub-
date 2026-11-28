import DOMPurify from "dompurify";

const SAFE_URL_RE = /^(?:https?|mailto):/i;

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeLinkUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  return SAFE_URL_RE.test(trimmed);
}

/**
 * Escapes raw HTML, formats a minimal safe markdown subset (bold, italic,
 * inline code, safe http/https/mailto links, line breaks), and runs DOMPurify
 * with a strict tag/attribute/URI allow-list to neutralize any XSS payload
 * in AI-generated or user-echoed messages.
 */
export function sanitizeAiHtml(text: string): string {
  if (!text) return "";

  const escaped = escapeHtml(text);

  const formatted = escaped
    // Markdown links: [label](url)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label: string, url: string) => {
      const decodedUrl = url.replace(/&amp;/g, "&").trim();
      if (!isSafeLinkUrl(decodedUrl)) {
        return label;
      }
      const safeHref = decodedUrl.replace(/"/g, "&quot;");
      return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-primary underline hover:text-primary/80 break-all">${label}</a>`;
    })
    // Inline code: `code`
    .replace(
      /`([^`\n]+)`/g,
      '<code class="rounded bg-background/60 px-1 py-0.5 text-[0.85em] font-mono">$1</code>',
    )
    // Bold: **text**
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    // Italic: *text*
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    // Newlines
    .replace(/\n/g, "<br/>");

  const clean = DOMPurify.sanitize(formatted, {
    ALLOWED_TAGS: ["a", "br", "b", "i", "em", "strong", "p", "span", "code"],
    ALLOWED_ATTR: ["href", "target", "rel", "class"],
    ALLOWED_URI_REGEXP: SAFE_URL_RE,
    ALLOW_DATA_ATTR: false,
  });

  return clean;
}
