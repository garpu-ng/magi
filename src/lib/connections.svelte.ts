/*
 * Connection store with two transports:
 *  - desktop: settings + keys live on the Rust side (keys in the OS keychain), calls go through Rust;
 *  - browser: settings + keys live in this browser's localStorage, calls go straight from the page.
 */
import { isDesktop } from "./platform";
import type { Api, Auth } from "./providers";

export interface Connection {
  id: string;
  name: string;
  provider: string;
  api: Api;
  baseUrl: string;
  auth: Auth;
  headers: Record<string, string>;
  hasKey: boolean;
  keyStore: string; // KEYCHAIN | FILE | BROWSER
}

export interface CliInfo {
  id: string;
  label: string;
  found: boolean;
  path?: string;
}

export const conns = $state({ list: [] as Connection[], clis: [] as CliInfo[], loaded: false });

const LS_CONN = "magi.connections";
const LS_KEYS = "magi.keys";

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const core = await import("@tauri-apps/api/core");
  return core.invoke<T>(cmd, args);
}

function lsGet<T>(k: string, d: T): T {
  try {
    return JSON.parse(localStorage.getItem(k) ?? "null") ?? d;
  } catch {
    return d;
  }
}

export async function refresh() {
  if (isDesktop) {
    conns.list = await invoke<Connection[]>("connections_list");
    conns.clis = await invoke<CliInfo[]>("cli_detect");
  } else {
    const keys = lsGet<Record<string, string>>(LS_KEYS, {});
    conns.list = lsGet<Connection[]>(LS_CONN, []).map((c) => ({ ...c, hasKey: !!keys[c.id], keyStore: keys[c.id] ? "BROWSER" : "" }));
    conns.clis = [];
  }
  conns.loaded = true;
}

/** apiKey: undefined keeps the stored key, "" removes it. */
export async function saveConnection(c: Connection, apiKey?: string) {
  if (isDesktop) {
    await invoke("connection_save", { connection: { ...c, hasKey: false, keyStore: "" }, apiKey: apiKey ?? null });
  } else {
    const list = lsGet<Connection[]>(LS_CONN, []).filter((x) => x.id !== c.id);
    list.push({ ...c, hasKey: false, keyStore: "" });
    localStorage.setItem(LS_CONN, JSON.stringify(list));
    if (apiKey !== undefined) {
      const keys = lsGet<Record<string, string>>(LS_KEYS, {});
      if (apiKey === "") delete keys[c.id];
      else keys[c.id] = apiKey.trim();
      localStorage.setItem(LS_KEYS, JSON.stringify(keys));
    }
  }
  await refresh();
}

export async function deleteConnection(id: string) {
  if (isDesktop) await invoke("connection_delete", { id });
  else {
    localStorage.setItem(LS_CONN, JSON.stringify(lsGet<Connection[]>(LS_CONN, []).filter((x) => x.id !== id)));
    const keys = lsGet<Record<string, string>>(LS_KEYS, {});
    delete keys[id];
    localStorage.setItem(LS_KEYS, JSON.stringify(keys));
  }
  await refresh();
}

export interface HttpResult {
  status: number;
  body: string;
}

/** HTTP to a connection's API. The key is attached by the transport, never by callers. */
export async function connHttp(
  c: Connection,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<HttpResult> {
  if (isDesktop) {
    return invoke<HttpResult>("llm_http", { connectionId: c.id, method, path, body: body ?? null, headers });
  }
  const key = lsGet<Record<string, string>>(LS_KEYS, {})[c.id];
  const h: Record<string, string> = { ...c.headers, ...headers };
  if (body !== undefined) h["content-type"] = "application/json";
  if (key) {
    if (c.auth === "bearer") h["authorization"] = `Bearer ${key}`;
    else if (c.auth === "x-api-key") h["x-api-key"] = key;
    else if (c.auth === "x-goog-api-key") h["x-goog-api-key"] = key;
  }
  if (c.api === "anthropic") h["anthropic-dangerous-direct-browser-access"] = "true";
  const r = await fetch(c.baseUrl.replace(/\/+$/, "") + path, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, body: await r.text() };
}

let reqSeq = 0;
const newRequestId = () => `r${Date.now().toString(36)}-${(++reqSeq).toString(36)}`;

export interface StreamHandlers {
  onStatus: (status: number, retryAfter: number | null) => void;
  onData: (text: string) => void;
}

/**
 * POST to a connection's API and stream the raw response body back piece by piece.
 * Desktop: through Rust over a channel (the key stays in Rust). Browser: fetch.
 * Aborting the signal stops the transfer on both.
 */
export async function connStream(
  c: Connection,
  path: string,
  body: unknown,
  headers: Record<string, string>,
  h: StreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) throw new DOMException("CANCELLED", "AbortError");
  if (isDesktop) {
    const core = await import("@tauri-apps/api/core");
    const requestId = newRequestId();
    const ch = new core.Channel<{ event: "status"; status: number; retryAfter: number | null } | { event: "data"; text: string }>();
    ch.onmessage = (m) => {
      if (m.event === "status") h.onStatus(m.status, m.retryAfter ?? null);
      else h.onData(m.text);
    };
    const onAbort = () => void core.invoke("llm_cancel", { requestId }).catch(() => {});
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      await core.invoke("llm_stream", { connectionId: c.id, requestId, path, body, headers, onEvent: ch });
    } catch (e) {
      if (signal?.aborted) throw new DOMException("CANCELLED", "AbortError");
      throw e instanceof Error ? e : new Error(String(e));
    } finally {
      signal?.removeEventListener("abort", onAbort);
    }
    return;
  }
  const key = lsGet<Record<string, string>>(LS_KEYS, {})[c.id];
  const hd: Record<string, string> = { ...c.headers, ...headers, "content-type": "application/json" };
  if (key) {
    if (c.auth === "bearer") hd["authorization"] = `Bearer ${key}`;
    else if (c.auth === "x-api-key") hd["x-api-key"] = key;
    else if (c.auth === "x-goog-api-key") hd["x-goog-api-key"] = key;
  }
  if (c.api === "anthropic") hd["anthropic-dangerous-direct-browser-access"] = "true";
  let r: Response;
  try {
    r = await fetch(c.baseUrl.replace(/\/+$/, "") + path, { method: "POST", headers: hd, body: JSON.stringify(body), signal });
  } catch (e) {
    if (signal?.aborted) throw new DOMException("CANCELLED", "AbortError");
    throw new Error(`network error: ${(e as Error).message}`);
  }
  const ra = Number(r.headers.get("retry-after"));
  h.onStatus(r.status, Number.isFinite(ra) && ra > 0 ? ra : null);
  if (!r.body) {
    h.onData(await r.text());
    return;
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    h.onData(dec.decode(value, { stream: true }));
  }
  const tail = dec.decode();
  if (tail) h.onData(tail);
}

export async function cliRun(id: string, prompt: string, model?: string, signal?: AbortSignal) {
  if (!isDesktop) throw new Error("SUBSCRIPTION CLIs ONLY WORK IN THE DESKTOP APP");
  const requestId = newRequestId();
  const onAbort = () => void invoke("llm_cancel", { requestId }).catch(() => {});
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    return await invoke<{ text: string; stderr: string; code: number }>("cli_run", { id, prompt, model: model || null, requestId });
  } catch (e) {
    if (signal?.aborted) throw new DOMException("CANCELLED", "AbortError");
    throw e instanceof Error ? e : new Error(String(e));
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }
}
