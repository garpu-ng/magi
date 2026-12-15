/* Tolerant JSON helpers for model output. Pure, unit-tested. */

/** Pull the first JSON object out of a model reply (handles ``` fences and chatter). */
export function extractJson(text: string): any {
  // Walk from the first brace; fences around the object are skipped, fences inside strings kept.
  const t = text;
  const s = t.indexOf("{");
  if (s < 0) return null;
  // Walk to the matching brace so trailing chatter with braces doesn't break parsing.
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = s; i < t.length; i++) {
    const ch = t[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) {
      const raw = t.slice(s, i + 1);
      try {
        return JSON.parse(raw);
      } catch {
        try {
          return JSON.parse(escapeControls(raw));
        } catch {
          break;
        }
      }
    }
  }
  const e = t.lastIndexOf("}");
  if (e <= s) return null;
  try {
    return JSON.parse(t.slice(s, e + 1));
  } catch {
    return null;
  }
}

/**
 * Best-effort read of one string field from JSON that is still streaming in,
 * so a unit's answer can be shown while the model is still writing it.
 */
export function partialField(text: string, field: string): string | null {
  const m = new RegExp(`"${field}"\\s*:\\s*"`).exec(text);
  if (!m) return null;
  let out = "";
  for (let i = m.index + m[0].length; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') return out;
    if (ch === "\\") {
      const n = text[i + 1];
      if (n === undefined) break;
      i++;
      if (n === "n") out += "\n";
      else if (n === "t") out += "\t";
      else if (n === "u") {
        const hex = text.slice(i + 1, i + 5);
        if (hex.length < 4) break;
        out += String.fromCharCode(parseInt(hex, 16));
        i += 4;
      } else out += n;
      continue;
    }
    out += ch;
  }
  return out;
}

/** Models often put raw newlines or tabs inside JSON strings; escape them so JSON.parse accepts it. */
function escapeControls(json: string) {
  let out = "";
  let inStr = false;
  let esc = false;
  for (const ch of json) {
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      else if (ch === "\n") {
        out += "\\n";
        continue;
      } else if (ch === "\r") {
        out += "\\r";
        continue;
      } else if (ch === "\t") {
        out += "\\t";
        continue;
      }
    } else if (ch === '"') inStr = true;
    out += ch;
  }
  return out;
}
