/*
 * The local MAGI API speaks the OpenAI chat-completions dialect, so any tool that can talk to
 * OpenAI can ask the council. This file is the pure part: request parsing and response shapes.
 *
 *   model: "magi" (active council) or "magi:<council-id>"
 *   messages: system/developer -> extra context; user/assistant pairs -> history;
 *             the last user message is the question (text, plus data: URL images)
 *   magi: { protocol?, rule?, veto?, budget_usd?, length? } optional per-request overrides
 *   stream: true -> SSE; progress arrives as SSE comments, the answer as content deltas
 *
 * The reply carries the answer as the assistant message and the full deliberation under `magi`.
 */
import { LENGTHS, type AnswerLength, type DeliberationRecord, type ImagePart, type Rules, type Turn } from "./engine";
import type { Council } from "./councils.svelte";

export interface ChatJob {
  proposal: string;
  context: string;
  images: ImagePart[];
  history: Turn[];
  council: Council;
  rules: Rules;
  stream: boolean;
  model: string;
  includeRecord: boolean;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public kind = "invalid_request_error",
  ) {
    super(message);
  }
}

const PROTOCOLS = ["quick", "debate", "deep"] as const;
const RULES = ["majority", "unanimous", "weighted"] as const;

function textOf(content: unknown, images: ImagePart[] | null): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) throw new ApiError(400, "message content must be a string or an array of parts");
  const out: string[] = [];
  for (const p of content) {
    if (p?.type === "text" && typeof p.text === "string") out.push(p.text);
    else if (p?.type === "image_url") {
      if (!images) continue; // images only count on the question itself
      const url: string = typeof p.image_url === "string" ? p.image_url : p.image_url?.url;
      const m = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(url ?? "");
      if (!m) throw new ApiError(400, "images must be data: URLs (png, jpeg, gif or webp); MAGI does not fetch remote URLs");
      images.push({ mime: m[1], data: m[2].replace(/\s+/g, "") });
    }
  }
  return out.join("\n");
}

export function parseChat(body: unknown, councils: Council[], active: Council, defaultLength: AnswerLength = "brief"): ChatJob {
  const b = body as any;
  if (!b || typeof b !== "object") throw new ApiError(400, "body must be a JSON object");
  const model = typeof b.model === "string" && b.model ? b.model : "magi";
  let council = active;
  if (model.startsWith("magi:")) {
    const id = model.slice(5);
    const found = councils.find((c) => c.id === id);
    if (!found) throw new ApiError(404, `no council "${id}" (GET /v1/models lists them)`, "model_not_found");
    council = found;
  }
  const msgs = b.messages;
  if (!Array.isArray(msgs) || msgs.length === 0) throw new ApiError(400, "messages must be a non-empty array");
  const last = msgs[msgs.length - 1];
  if (last?.role !== "user") throw new ApiError(400, "the last message must be from the user");

  const context: string[] = [];
  const history: Turn[] = [];
  let pendingQ: string | null = null;
  for (const m of msgs.slice(0, -1)) {
    if (m?.role === "system" || m?.role === "developer") context.push(textOf(m.content, null));
    else if (m?.role === "user") pendingQ = textOf(m.content, null);
    else if (m?.role === "assistant" && pendingQ != null) {
      history.push({ proposal: pendingQ, answer: textOf(m.content ?? "", null) });
      pendingQ = null;
    }
  }
  const images: ImagePart[] = [];
  let proposal = textOf(last.content, images).trim();
  if (pendingQ) proposal = `${pendingQ}\n\n${proposal}`; // two user turns in a row: keep both
  if (!proposal) throw new ApiError(400, "the question is empty");
  if (proposal.length > 400_000) throw new ApiError(413, "the question is over 400,000 characters");

  const rules: Rules = { ...council.rules, length: defaultLength };
  const o = b.magi ?? {};
  if (o.protocol != null) {
    if (!PROTOCOLS.includes(o.protocol)) throw new ApiError(400, `magi.protocol must be one of ${PROTOCOLS.join(", ")}`);
    rules.protocol = o.protocol;
  }
  if (o.rule != null) {
    if (!RULES.includes(o.rule)) throw new ApiError(400, `magi.rule must be one of ${RULES.join(", ")}`);
    rules.rule = o.rule;
  }
  if (o.veto != null) rules.veto = !!o.veto;
  if (o.length != null) {
    if (!LENGTHS.includes(o.length)) throw new ApiError(400, `magi.length must be one of ${LENGTHS.join(", ")}`);
    rules.length = o.length;
  }
  if (o.budget_usd != null) {
    const n = Number(o.budget_usd);
    if (!(n > 0)) throw new ApiError(400, "magi.budget_usd must be a positive number");
    rules.budgetUsd = n;
  }
  return {
    proposal,
    context: context.filter(Boolean).join("\n\n"),
    images,
    history,
    council,
    rules,
    stream: b.stream === true,
    model: council === active && !model.startsWith("magi:") ? "magi" : `magi:${council.id}`,
    includeRecord: o.record !== false,
  };
}

/** The text a client sees as the assistant's reply, for every verdict. */
export function answerText(rec: DeliberationRecord): string {
  const o = rec.outcome;
  if (o.verdict === "approve") return o.final ?? "";
  if (o.verdict === "vetoed") {
    const why = o.veto.map((v) => `- ${v.unit.toUpperCase()}: ${v.reason}`).join("\n");
    return `MAGI VETO: the council refused to answer.\n${why}`.trim();
  }
  if (o.verdict === "cancelled") return "MAGI: the deliberation was cancelled.";
  return `MAGI DEADLOCK: the council could not agree.${o.note ? ` ${o.note}` : ""}`;
}

export function summary(rec: DeliberationRecord, includeRecord: boolean) {
  const o = rec.outcome;
  return {
    verdict: o.verdict,
    tally: o.tally,
    winner: o.winner,
    backers: o.backers,
    minority: o.minority,
    veto: o.veto,
    note: o.note,
    rules: rec.rules,
    units: rec.units.map((u) => ({ id: u.id, model: u.model })),
    cost_usd: rec.costKnown ? rec.cost : null,
    ms: Math.round(rec.ms),
    ...(includeRecord ? { record: rec } : {}),
  };
}

const usageOf = (rec: DeliberationRecord) => ({
  prompt_tokens: rec.usage.input,
  completion_tokens: rec.usage.output,
  total_tokens: rec.usage.input + rec.usage.output,
});

export function completion(rec: DeliberationRecord, job: ChatJob, id: string, created: number) {
  return {
    id,
    object: "chat.completion",
    created,
    model: job.model,
    choices: [{ index: 0, message: { role: "assistant", content: answerText(rec) }, finish_reason: "stop" }],
    usage: usageOf(rec),
    magi: summary(rec, job.includeRecord),
  };
}

export const sse = (obj: unknown) => `data: ${JSON.stringify(obj)}\n\n`;
export const sseComment = (text: string) => `: ${text.replace(/[\r\n]+/g, " ")}\n\n`;

export function chunk(id: string, created: number, model: string, delta: Record<string, unknown>, finish: string | null = null, extra: Record<string, unknown> = {}) {
  return { id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta, finish_reason: finish }], ...extra };
}

/** The SSE tail after the council is done: content, finish (with usage + magi), [DONE]. */
export function streamTail(rec: DeliberationRecord, job: ChatJob, id: string, created: number) {
  return (
    sse(chunk(id, created, job.model, { content: answerText(rec) })) +
    sse(chunk(id, created, job.model, {}, "stop", { usage: usageOf(rec), magi: summary(rec, job.includeRecord) })) +
    "data: [DONE]\n\n"
  );
}

export function modelsList(councils: Council[], created: number) {
  return {
    object: "list",
    data: [
      { id: "magi", object: "model", created, owned_by: "magi", description: "The active council" },
      ...councils.map((c) => ({ id: `magi:${c.id}`, object: "model", created, owned_by: "magi", description: c.name })),
    ],
  };
}

export function newToken(): string {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return "magi-" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
