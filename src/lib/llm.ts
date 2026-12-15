/*
 * One model call against any connection type: streamed, cancellable, with timeouts,
 * retries on transient failures (429 / 5xx / network) and token usage.
 */
import { cliRun, connHttp, connStream, type Connection } from "./connections.svelte";
import { SseParser, StreamDecoder, type Usage } from "./sse";
import { isDesktop } from "./platform";
import { CLI_MODELS } from "./providers";

export type { Usage } from "./sse";

export interface Msg {
  role: "user" | "assistant";
  content: string;
}

export interface CallOpts {
  system: string;
  messages: Msg[];
  /** Images attached to the last user message. */
  images?: { mime: string; data: string }[];
  /** Ask for a JSON object (natively where the API supports it). */
  json?: boolean;
  maxTokens?: number;
  signal?: AbortSignal;
  /** Called with the full text so far, every time more arrives. */
  onText?: (text: string) => void;
}

export interface CallResult {
  text: string;
  usage: Usage;
  stop: string;
}

export class LlmError extends Error {
  constructor(
    message: string,
    public status = 0,
    public retryable = false,
    public retryAfter: number | null = null,
  ) {
    super(message);
  }
}

export const isAbort = (e: unknown) => (e as Error)?.name === "AbortError" || (e as Error)?.message === "CANCELLED";

function parse(body: string): any {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

function errorText(status: number, body: string) {
  const j = parse(body);
  const msg = j?.error?.message ?? j?.error ?? j?.message ?? body.slice(0, 240);
  return `HTTP ${status}: ${typeof msg === "string" ? msg : JSON.stringify(msg)}`;
}

const retryableStatus = (s: number) => s === 408 || s === 409 || s === 425 || s === 429 || s >= 500;

/** The messages with images put on the last user message, in each API's own format. */
function withImages(api: "openai" | "anthropic", o: CallOpts): unknown[] {
  const imgs = o.images ?? [];
  if (!imgs.length) return o.messages;
  const last = o.messages.length - 1;
  return o.messages.map((m, i) => {
    if (i !== last || m.role !== "user") return m;
    const pics =
      api === "openai"
        ? imgs.map((im) => ({ type: "image_url", image_url: { url: `data:${im.mime};base64,${im.data}` } }))
        : imgs.map((im) => ({ type: "image", source: { type: "base64", media_type: im.mime, data: im.data } }));
    return { role: "user", content: [...pics, { type: "text", text: m.content }] };
  });
}

function request(c: Connection, model: string, o: CallOpts, opt: { usageOption: boolean }): { path: string; headers: Record<string, string>; body: unknown } {
  const max = o.maxTokens ?? 16000;
  switch (c.api) {
    case "openai":
      return {
        path: "/chat/completions",
        headers: {},
        body: {
          model,
          stream: true,
          ...(opt.usageOption ? { stream_options: { include_usage: true } } : {}),
          messages: [{ role: "system", content: o.system }, ...withImages("openai", o)],
        },
      };
    case "anthropic":
      return {
        path: "/messages",
        headers: { "anthropic-version": "2023-06-01" },
        body: { model, max_tokens: max, stream: true, system: o.system, messages: withImages("anthropic", o) },
      };
    case "gemini": {
      const m = model.replace(/^models\//, "");
      const last = o.messages.length - 1;
      return {
        path: `/models/${encodeURIComponent(m)}:streamGenerateContent?alt=sse`,
        headers: {},
        body: {
          systemInstruction: { parts: [{ text: o.system }] },
          contents: o.messages.map((x, i) => ({
            role: x.role === "assistant" ? "model" : "user",
            parts: [
              ...(i === last ? (o.images ?? []).map((im) => ({ inline_data: { mime_type: im.mime, data: im.data } })) : []),
              { text: x.content },
            ],
          })),
          ...(o.json ? { generationConfig: { responseMimeType: "application/json" } } : {}),
        },
      };
    }
    default:
      throw new LlmError("NOT AN HTTP CONNECTION");
  }
}

async function streamOnce(c: Connection, model: string, o: CallOpts, usageOption: boolean): Promise<CallResult> {
  const api = c.api as "openai" | "anthropic" | "gemini";
  const { path, headers, body } = request(c, model, o, { usageOption });
  const sse = new SseParser();
  const dec = new StreamDecoder(api);
  let status = 0;
  let retryAfter: number | null = null;
  let errBody = "";
  let raw = "";
  await connStream(
    c,
    path,
    body,
    headers,
    {
      onStatus: (s, ra) => {
        status = s;
        retryAfter = ra;
      },
      onData: (t) => {
        if (status >= 300) {
          errBody += t;
          return;
        }
        raw += t.length < 4096 && raw.length < 65536 ? t : "";
        const before = dec.text;
        for (const ev of sse.push(t)) dec.feed(ev);
        if (dec.text !== before) o.onText?.(dec.text);
      },
    },
    o.signal,
  );
  if (status >= 300) throw new LlmError(errorText(status, errBody), status, retryableStatus(status), retryAfter);
  for (const ev of sse.flush()) dec.feed(ev);
  if (!dec.events && raw.trim().startsWith("{")) {
    dec.feedWholeBody(raw);
    if (dec.text) o.onText?.(dec.text);
  }
  if (dec.error) throw new LlmError(`PROVIDER ERROR: ${dec.error}`, status, /overload|rate|timeout|unavailable/i.test(dec.error));
  if (dec.stop === "refusal" || dec.stop === "SAFETY") throw new LlmError("THE MODEL DECLINED THIS REQUEST (SAFETY STOP)", status);
  if (!dec.text.trim()) throw new LlmError("EMPTY RESPONSE", status, true);
  return { text: dec.text, usage: dec.usage, stop: dec.stop };
}

/** One attempt, no retries. */
export async function callOnce(c: Connection, model: string, o: CallOpts): Promise<CallResult> {
  if (c.api === "cli") {
    const transcript = o.messages.map((m) => `${m.role === "user" ? "USER" : "ASSISTANT"}:\n${m.content}`).join("\n\n");
    // CLIs take text on stdin only; images are named in the prompt but not seen.
    const r = await cliRun(c.baseUrl, `${o.system}\n\n---\n\n${transcript}`, model, o.signal);
    if (r.code !== 0 && !r.text.trim()) throw new LlmError(`${c.baseUrl.toUpperCase()} EXIT ${r.code}: ${r.stderr.slice(-300)}`);
    o.onText?.(r.text);
    return { text: r.text, usage: { input: 0, output: 0 }, stop: "" };
  }
  try {
    return await streamOnce(c, model, o, true);
  } catch (e) {
    // Some OpenAI-compatible servers reject stream_options; try once more without it.
    if (c.api === "openai" && e instanceof LlmError && e.status === 400 && /stream_options|include_usage/i.test(e.message)) {
      return streamOnce(c, model, o, false);
    }
    throw e;
  }
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((res, rej) => {
    if (signal?.aborted) return rej(new DOMException("CANCELLED", "AbortError"));
    const t = setTimeout(done, ms);
    function done() {
      signal?.removeEventListener("abort", stop);
      res();
    }
    function stop() {
      clearTimeout(t);
      rej(new DOMException("CANCELLED", "AbortError"));
    }
    signal?.addEventListener("abort", stop, { once: true });
  });
}

/** An AbortSignal that fires when the parent fires or after `ms`. Works without AbortSignal.any. */
export function withTimeout(parent: AbortSignal | undefined, ms: number) {
  const ctl = new AbortController();
  let timedOut = false;
  const onParent = () => ctl.abort();
  parent?.addEventListener("abort", onParent, { once: true });
  if (parent?.aborted) ctl.abort();
  const t =
    ms > 0
      ? setTimeout(() => {
          timedOut = true;
          ctl.abort();
        }, ms)
      : 0;
  return {
    signal: ctl.signal,
    timedOut: () => timedOut,
    dispose: () => {
      clearTimeout(t);
      parent?.removeEventListener("abort", onParent);
    },
  };
}

export interface RetryPolicy {
  retries: number;
  timeoutMs: number;
  onRetry?: (attempt: number, waitMs: number, err: LlmError) => void;
}

/** Retries transient failures with exponential backoff (honours retry-after). Timeouts count as transient. */
export async function call(c: Connection, model: string, o: CallOpts, p: RetryPolicy = { retries: 2, timeoutMs: 180_000 }) {
  for (let attempt = 0; ; attempt++) {
    const t = withTimeout(o.signal, p.timeoutMs);
    try {
      return await callOnce(c, model, { ...o, signal: t.signal });
    } catch (e) {
      if (o.signal?.aborted) throw new DOMException("CANCELLED", "AbortError");
      const err =
        t.timedOut()
          ? new LlmError(`NO ANSWER WITHIN ${Math.round(p.timeoutMs / 1000)} S`, 0, true)
          : e instanceof LlmError
            ? e
            : new LlmError(String((e as Error)?.message ?? e), 0, /network|stream error|connection|timed out/i.test(String(e)));
      if (!err.retryable || attempt >= p.retries) throw err;
      const wait = Math.min(20_000, err.retryAfter ? err.retryAfter * 1000 : 1200 * 2 ** attempt + Math.random() * 400);
      p.onRetry?.(attempt + 1, wait, err);
      await sleep(wait, o.signal);
    } finally {
      t.dispose();
    }
  }
}

/** Short non-streaming check used by the connections screen. */
export async function ping(c: Connection, model: string, signal?: AbortSignal) {
  const r = await call(
    c,
    model,
    { system: "Reply with the single word OK.", messages: [{ role: "user", content: "Status check. Reply OK." }], maxTokens: 1024, signal },
    { retries: 0, timeoutMs: 90_000 },
  );
  return r.text;
}

/** The CLI's own list where it reports one (merged first), then the built-in list. */
export async function cliModelList(cli: string): Promise<string[]> {
  let live: string[] = [];
  if (isDesktop) {
    const { invoke } = await import("@tauri-apps/api/core");
    live = await invoke<string[]>("cli_models", { id: cli }).catch(() => []);
  }
  const known = (CLI_MODELS[cli] ?? []).map((m) => m.id);
  return [...new Set([...known, ...live])];
}

export async function listModels(c: Connection): Promise<string[]> {
  if (c.api === "cli") return cliModelList(c.baseUrl);
  const headers: Record<string, string> = c.api === "anthropic" ? { "anthropic-version": "2023-06-01" } : {};
  const path = c.api === "anthropic" ? "/models?limit=100" : c.api === "gemini" ? "/models?pageSize=200" : "/models";
  const r = await connHttp(c, "GET", path, undefined, headers);
  if (r.status >= 300) throw new LlmError(errorText(r.status, r.body), r.status);
  const j = parse(r.body);
  if (c.api === "gemini") {
    return (j?.models ?? [])
      .filter((m: any) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
      .map((m: any) => String(m.name).replace(/^models\//, ""));
  }
  return (j?.data ?? []).map((m: any) => String(m.id)).sort();
}

export { extractJson, partialField } from "./json";
