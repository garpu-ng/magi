/*
 * Attachments: files the user adds to a proposal. Everything is read locally.
 *  - text and code files: passed as text to every unit
 *  - PDF: text extracted on this machine (pdf.js), passed as text
 *  - images: passed to vision-capable models (OpenAI-compatible, Anthropic, Gemini)
 */
export interface Attachment {
  id: string;
  name: string;
  kind: "text" | "image";
  mime: string;
  size: number;
  text?: string; // kind text
  data?: string; // kind image: base64, no prefix
  note?: string; // e.g. "TRUNCATED", "12 PAGES"
}

export const MAX_FILES = 8;
const MAX_TEXT_CHARS = 200_000; // per file
const MAX_TEXT_BYTES = 2_000_000;
const MAX_IMAGE_BYTES = 5_000_000;
const MAX_PDF_BYTES = 30_000_000;

const TEXT_EXT =
  /\.(txt|md|markdown|csv|tsv|json|jsonl|ya?ml|toml|ini|cfg|conf|xml|html?|css|scss|less|js|mjs|cjs|jsx|ts|tsx|svelte|vue|py|rb|go|rs|java|kt|kts|scala|swift|c|h|cc|cpp|hpp|cs|php|sh|bash|zsh|ps1|bat|sql|graphql|proto|r|m|lua|pl|dart|ex|exs|erl|hs|clj|tf|hcl|dockerfile|env\.example|log|diff|patch|tex|rst|adoc|srt|vtt)$/i;
const IMAGE_MIME = /^image\/(png|jpe?g|webp|gif)$/i;

const uid = () => Math.random().toString(36).slice(2, 10);

function toBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function clip(text: string) {
  return text.length > MAX_TEXT_CHARS ? { text: text.slice(0, MAX_TEXT_CHARS), note: `TRUNCATED TO ${MAX_TEXT_CHARS / 1000}K CHARS` } : { text };
}

async function pdfText(buf: ArrayBuffer): Promise<{ text: string; pages: number }> {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const out: string[] = [];
  let chars = 0;
  for (let i = 1; i <= doc.numPages && chars < MAX_TEXT_CHARS; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    const t = tc.items.map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : " ") : "")).join("");
    out.push(`[page ${i}]\n${t.trim()}`);
    chars += t.length;
  }
  const pages = doc.numPages;
  await doc.cleanup().catch(() => {});
  return { text: out.join("\n\n"), pages };
}

export async function readAttachment(f: File): Promise<Attachment> {
  const base = { id: uid(), name: f.name || "pasted", mime: f.type || "", size: f.size };
  if (IMAGE_MIME.test(f.type)) {
    if (f.size > MAX_IMAGE_BYTES) throw new Error(`${f.name}: IMAGES UP TO 5 MB`);
    return { ...base, kind: "image", data: toBase64(await f.arrayBuffer()) };
  }
  if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
    if (f.size > MAX_PDF_BYTES) throw new Error(`${f.name}: PDFS UP TO 30 MB`);
    const { text, pages } = await pdfText(await f.arrayBuffer());
    if (!text.replace(/\[page \d+\]/g, "").trim()) throw new Error(`${f.name}: NO TEXT FOUND (SCANNED PDF?)`);
    const c = clip(text);
    return { ...base, kind: "text", mime: "application/pdf", ...c, note: [`${pages} PAGES`, c.note].filter(Boolean).join(" · ") };
  }
  if (f.type.startsWith("text/") || TEXT_EXT.test(f.name) || /^application\/(json|xml|x-yaml|javascript|typescript|sql)/.test(f.type)) {
    if (f.size > MAX_TEXT_BYTES) throw new Error(`${f.name}: TEXT FILES UP TO 2 MB`);
    const text = await f.text();
    if (text.includes("\u0000")) throw new Error(`${f.name}: LOOKS BINARY`);
    return { ...base, kind: "text", ...clip(text) };
  }
  throw new Error(`${f.name}: UNSUPPORTED TYPE (TEXT, CODE, PDF OR IMAGES)`);
}

/** The text block added under the proposal in every prompt. */
export function attachmentContext(atts: Attachment[]): string {
  const texts = atts.filter((a) => a.kind === "text");
  const images = atts.filter((a) => a.kind === "image");
  if (!texts.length && !images.length) return "";
  const parts = ["ATTACHED FILES (provided by the person asking):"];
  for (const a of texts) {
    const fence = a.text!.includes("```") ? "~~~~" : "```";
    parts.push(`--- ${a.name}${a.note ? ` (${a.note.toLowerCase()})` : ""} ---\n${fence}\n${a.text}\n${fence}`);
  }
  if (images.length) parts.push(`IMAGES ATTACHED: ${images.map((i) => i.name).join(", ")} (shown to you as images if your model can see them).`);
  return parts.join("\n\n");
}

export const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
