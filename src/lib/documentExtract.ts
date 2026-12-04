import JSZip from "jszip";

export interface ExtractedChatDocument {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  textContent?: string;
  base64Data?: string;
}

const TEXT_EXTENSIONS = new Set(["txt", "md", "markdown", "csv", "json", "log", "py", "js", "ts", "html", "css"]);

export async function extractDocumentForChat(
  file: File,
  authToken?: string | null,
): Promise<ExtractedChatDocument> {
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("Please upload documents smaller than 10 MB.");
  }

  const name = file.name || "document";
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const mime = (file.type || "").toLowerCase();

  if (mime === "application/pdf" || ext === "pdf") {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Could not read PDF file."));
      reader.readAsDataURL(file);
    });
    const commaIdx = dataUrl.indexOf(",");
    const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : "";
    if (!base64Data) {
      throw new Error("Could not encode PDF file.");
    }

    let textContent: string | undefined;
    if (authToken) {
      try {
        const res = await fetch("/api/documents/extract-pdf", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ fileBase64: base64Data }),
        });
        if (res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { text?: string };
          if (typeof payload.text === "string" && payload.text.trim()) {
            textContent = payload.text.trim().slice(0, 35000);
          }
        }
      } catch {
        // Keep base64Data for direct multimodal processing when available
      }
    }

    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      mimeType: "application/pdf",
      sizeBytes: file.size,
      textContent,
      base64Data,
    };
  }

  if (
    ext === "docx" ||
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    const buffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(buffer);
    const docXml = await zip.file("word/document.xml")?.async("text");
    if (!docXml) {
      throw new Error("Could not find readable text inside that Word document.");
    }
    const plain = docXml
      .replace(/<w:p\b[^>]*>/gi, "\n")
      .replace(/<w:tab\b[^>]*\/>/gi, "\t")
      .replace(/<w:br\b[^>]*\/>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    if (!plain) {
      throw new Error("That Word document appears to have no extractable text.");
    }

    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      mimeType: "text/plain",
      sizeBytes: file.size,
      textContent: plain.slice(0, 35000),
    };
  }

  if (mime.startsWith("text/") || TEXT_EXTENSIONS.has(ext)) {
    const text = (await file.text()).trim();
    if (!text) {
      throw new Error("That text document is empty.");
    }
    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      mimeType: "text/plain",
      sizeBytes: file.size,
      textContent: text.slice(0, 35000),
    };
  }

  throw new Error("Supported documents: PDF, DOCX, TXT, MD, CSV, JSON (and PNG/JPG/WEBP images).");
}
