/* One chat call against any connection type, plus model listing. Non-streaming. */
import { cliRun, connHttp, type Connection } from "./connections.svelte";

export class LlmError extends Error {}

function parse(body: string): any {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

function errorText(status: number, body: string) {
  const j = parse(body);
  const msg = j?.error?.message ?? j?.error ?? j?.message ?? body.slice(0, 200);
  return `HTTP ${status}: ${typeof msg === "string" ? msg : JSON.stringify(msg)}`;
}

export async function chat(c: Connection, model: string, system: string, user: string, json = true): Promise<string> {
  switch (c.api) {
    case "openai": {
      const r = await connHttp(c, "POST", "/chat/completions", {
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      });
      if (r.status >= 300) throw new LlmError(errorText(r.status, r.body));
      const t = parse(r.body)?.choices?.[0]?.message?.content;
      if (typeof t !== "string") throw new LlmError("EMPTY RESPONSE");
      return t;
    }
    case "anthropic": {
      const r = await connHttp(
        c,
        "POST",
        "/messages",
        { model, max_tokens: 2048, system, messages: [{ role: "user", content: user }] },
        { "anthropic-version": "2023-06-01" },
      );
      if (r.status >= 300) throw new LlmError(errorText(r.status, r.body));
      const blocks = parse(r.body)?.content ?? [];
      return blocks.filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
    }
    case "gemini": {
      const m = model.replace(/^models\//, "");
      const r = await connHttp(c, "POST", `/models/${encodeURIComponent(m)}:generateContent`, {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        ...(json ? { generationConfig: { responseMimeType: "application/json" } } : {}),
      });
      if (r.status >= 300) throw new LlmError(errorText(r.status, r.body));
      const parts = parse(r.body)?.candidates?.[0]?.content?.parts ?? [];
      return parts.map((p: any) => p.text ?? "").join("");
    }
    case "cli": {
      const r = await cliRun(c.baseUrl, `${system}\n\n---\n\n${user}`, model);
      if (r.code !== 0 && !r.text.trim()) throw new LlmError(`${c.baseUrl.toUpperCase()} EXIT ${r.code}: ${r.stderr.slice(-300)}`);
      return r.text;
    }
  }
}

export async function listModels(c: Connection): Promise<string[]> {
  if (c.api === "cli") return [];
  const headers: Record<string, string> = c.api === "anthropic" ? { "anthropic-version": "2023-06-01" } : {};
  const path = c.api === "anthropic" ? "/models?limit=100" : c.api === "gemini" ? "/models?pageSize=200" : "/models";
  const r = await connHttp(c, "GET", path, undefined, headers);
  if (r.status >= 300) throw new LlmError(errorText(r.status, r.body));
  const j = parse(r.body);
  if (c.api === "gemini") {
    return (j?.models ?? [])
      .filter((m: any) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
      .map((m: any) => String(m.name).replace(/^models\//, ""));
  }
  return (j?.data ?? []).map((m: any) => String(m.id)).sort();
}

/** Pull the first JSON object out of a model reply (handles ``` fences and chatter). */
export function extractJson(text: string): any {
  const t = text.replace(/```(?:json)?/gi, "");
  const s = t.indexOf("{");
  const e = t.lastIndexOf("}");
  if (s < 0 || e <= s) return null;
  try {
    return JSON.parse(t.slice(s, e + 1));
  } catch {
    return null;
  }
}
