/*
 * Desktop glue for the local MAGI API (src-tauri/src/api.rs). Rust receives HTTP requests on
 * 127.0.0.1 and hands them here; this runs the deliberation with the linked units, headless
 * (the main screen is not touched), saves it to the archive tagged "API", writes audit lines,
 * and answers through api_head / api_chunk / api_end.
 */
import { isDesktop } from "./platform";
import { settings, persistSettings } from "./settings.svelte";
import { getDoc, setDoc } from "./store";
import { allCouncils, activeCouncil } from "./councils.svelte";
import { anyLinked, units as unitCfg } from "./units.svelte";
import { conns, refresh } from "./connections.svelte";
import { liveUnits } from "./deliberation.svelte";
import { deliberate, type DeliberationRecord } from "./engine";
import { newSessionId, saveTurn } from "./sessions.svelte";
import { audit } from "./audit";
import { pol } from "./policy.svelte";
import { applyRules } from "./policy";
import { ApiError, completion, modelsList, newToken, parseChat, sse, sseComment, chunk, streamTail, type ChatJob } from "./apiproto";

export const api = $state({
  running: false,
  port: null as number | null,
  token: "",
  error: "",
  /** Requests being answered right now. */
  active: 0,
  served: 0,
  last: "" as string,
});

interface Req {
  id: number;
  method: string;
  path: string;
  body: string;
}

const running = new Map<number, AbortController>();
let wired = false;

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const core = await import("@tauri-apps/api/core");
  return core.invoke<T>(cmd, args);
}

async function loadToken() {
  const doc = await getDoc<{ token: string }>("api-token").catch(() => null);
  if (doc?.token) return doc.token;
  const token = newToken();
  await setDoc("api-token", { token });
  return token;
}

export async function regenerateToken() {
  api.token = newToken();
  await setDoc("api-token", { token: api.token });
  if (api.running) await startApi();
}

/** Called once at boot: wire the listeners and start the server if the user turned it on. */
export async function initApi() {
  if (!isDesktop || wired) return;
  wired = true;
  api.token = await loadToken();
  // Dev builds only (stripped from releases): `?magi-e2e-api=<port>&mock=<connection id>` starts
  // the API with a fixed token and links all units to a mock, for the desktop end-to-end check.
  if (import.meta.env.DEV) {
    const q = new URLSearchParams(location.search);
    const port = Number(q.get("magi-e2e-api"));
    if (port) {
      api.token = "magi-e2e-token-0123456789abcdef";
      settings.apiPort = port;
      settings.apiEnabled = true;
      const mock = q.get("mock");
      if (mock) for (const u of Object.values(unitCfg)) Object.assign(u, { connectionId: mock, model: "mock-large" });
    }
  }
  const { listen } = await import("@tauri-apps/api/event");
  await listen<Req>("magi-api-request", (e) => void handle(e.payload));
  await listen<number>("magi-api-cancel", (e) => running.get(e.payload)?.abort());
  if (settings.apiEnabled && apiAllowed()) await startApi();
}

export const apiAllowed = () => pol.policy?.localApi !== false;

export async function startApi() {
  api.error = "";
  if (!apiAllowed()) {
    api.error = `THE LOCAL API IS TURNED OFF BY ${pol.policy?.name.toUpperCase()} POLICY`;
    settings.apiEnabled = false;
    persistSettings();
    return;
  }
  try {
    if (!api.token) api.token = await loadToken();
    const s = await invoke<{ running: boolean; port: number | null }>("api_start", { port: settings.apiPort, token: api.token });
    api.running = s.running;
    api.port = s.port;
    settings.apiEnabled = true;
  } catch (e) {
    api.running = false;
    api.error = String((e as Error)?.message ?? e).toUpperCase();
    settings.apiEnabled = false;
  }
  persistSettings();
}

export async function stopApi() {
  await invoke("api_stop").catch(() => {});
  api.running = false;
  api.port = null;
  settings.apiEnabled = false;
  persistSettings();
}

async function reply(id: number, status: number, type: string, body: string) {
  await invoke("api_head", { id, status, contentType: type });
  await invoke("api_chunk", { id, data: body });
  await invoke("api_end", { id });
}

const err = (e: ApiError) => JSON.stringify({ error: { message: e.message, type: e.kind } });

async function handle(r: Req) {
  try {
    if (r.method === "GET" && (r.path === "/v1/models" || r.path === "/models")) {
      return await reply(r.id, 200, "application/json", JSON.stringify(modelsList(allCouncils(), Math.floor(Date.now() / 1000))));
    }
    if (r.method !== "POST" || (r.path !== "/v1/chat/completions" && r.path !== "/chat/completions")) {
      throw new ApiError(404, `no route ${r.method} ${r.path} (try POST /v1/chat/completions or GET /v1/models)`, "not_found");
    }
    let body: unknown;
    try {
      body = JSON.parse(r.body);
    } catch {
      throw new ApiError(400, "body is not valid JSON");
    }
    const job = parseChat(body, allCouncils(), activeCouncil(), settings.answerLength);
    job.rules = applyRules(job.rules, pol.policy).rules; // per-request overrides can't escape the policy
    if (!conns.loaded) await refresh().catch(() => {});
    if (!anyLinked()) throw new ApiError(409, "no AI is linked to the MAGI units yet (open MAGI, CONNECTIONS)", "not_configured");
    await run(r.id, job);
  } catch (e) {
    const a = e instanceof ApiError ? e : new ApiError(500, String((e as Error)?.message ?? e), "server_error");
    await reply(r.id, a.status, "application/json", err(a)).catch(() => {});
  }
}

async function run(id: number, job: ChatJob) {
  const ctl = new AbortController();
  api.last = job.proposal.slice(0, 80);
  const reqId = `chatcmpl-magi-${id}-${Date.now().toString(36)}`;
  const created = Math.floor(Date.now() / 1000);
  const sessionId = newSessionId();
  const code = 100 + Math.floor(Math.random() * 900);
  const providerOf = (u: string) => conns.list.find((x) => x.id === unitCfg[u as keyof typeof unitCfg]?.connectionId)?.provider ?? "none";

  // Answer the head at once (runs take minutes) and keep idle-timeouts away: SSE comments when
  // streaming, leading whitespace (valid JSON) otherwise.
  const push = (s: string) => invoke("api_chunk", { id, data: s }).catch(() => ctl.abort());
  await invoke("api_head", {
    id,
    status: 200,
    contentType: job.stream ? "text/event-stream" : "application/json",
  });
  if (job.stream) await push(sse(chunk(reqId, created, job.model, { role: "assistant", content: "" })));
  running.set(id, ctl);
  api.active++;
  const keepAlive = setInterval(() => void push(job.stream ? sseComment("magi: still deliberating") : " "), 15_000);

  let rec: DeliberationRecord;
  try {
    try {
      rec = await deliberate({
        proposal: job.proposal,
        context: job.context,
        images: job.images,
        attachments: job.images.map((im, i) => ({
          name: `image-${i + 1}`,
          kind: "image",
          size: Math.round((im.data.length * 3) / 4),
        })),
        history: job.history,
        units: liveUnits(job.council),
        rules: job.rules,
        signal: ctl.signal,
        hooks: {
          stage: (kind, round, index, total) => {
            if (job.stream) void push(sseComment(`magi: stage ${index}/${total} ${kind}${kind === "critique" || kind === "revise" ? ` ${round}` : ""}`));
          },
          entry: (e) => {
            void audit({
              t: new Date().toISOString(),
              session: sessionId,
              code,
              council: `${job.council.name} (API)`,
              unit: e.unit,
              stage: e.kind,
              provider: providerOf(e.unit),
              model: unitCfg[e.unit].model,
              in: e.usage.input,
              out: e.usage.output,
              cost: e.cost,
              ms: Math.round(e.ms),
              ok: !e.error,
              ...(e.error ? { error: e.error.slice(0, 200) } : {}),
            });
          },
        },
      });
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      const body = { error: { message: msg, type: "server_error" } };
      await push(job.stream ? sse(body) + "data: [DONE]\n\n" : JSON.stringify(body));
      await invoke("api_end", { id }).catch(() => {});
      return;
    }
  } finally {
    clearInterval(keepAlive);
    running.delete(id);
    api.active--;
  }
  api.served++;
  void saveTurn(sessionId, {
    at: Date.now(),
    code,
    mode: "LIVE",
    council: { id: job.council.id, name: job.council.name },
    record: rec,
    source: "api",
  }).catch(() => {});
  if (ctl.signal.aborted) return; // the client left; nothing to send
  await push(job.stream ? streamTail(rec, job, reqId, created) : JSON.stringify(completion(rec, job, reqId, created)));
  await invoke("api_end", { id }).catch(() => {});
}
