/*
 * The app's view of a deliberation: runs the engine (live models or the scripted demo),
 * mirrors its progress into reactive state for the screens, and saves every finished
 * turn to the session archive. A follow-up question continues the current session.
 */
import { deliberate, type DeliberationRecord, type Entry, type EngineUnit, type RoundKind, type Turn, type Verdict } from "./engine";
import { UNITS, UNIT_ORDER, type UnitId, type Vote } from "./script";
import { settings } from "./settings.svelte";
import { units as unitCfg, anyLinked } from "./units.svelte";
import { conns, refresh } from "./connections.svelte";
import { call, isAbort, partialField } from "./llm";
import { priceFor } from "./pricing";
import { activeCouncil, type Council } from "./councils.svelte";
import { demoUnits, DEMO_RULES } from "./demo";
import { newSessionId, saveTurn, getSession, type Session } from "./sessions.svelte";
import { audit } from "./audit";
import { attachmentContext, type Attachment } from "./attachments";
import { pol, policyBlock } from "./policy.svelte";
import { applyRules, connectionBlocked } from "./policy";

/** waiting = done with the current stage (blue); done = finished everything (green). */
export type UnitState = "idle" | "thinking" | "voting" | "waiting" | "done" | Vote;

export interface Resolution {
  headlineJp: string;
  headline: string;
  body: string;
}

export interface LiveUnit {
  kind: RoundKind | null;
  text: string; // streaming text of the current call
  preview: string; // readable part of it (the answer while JSON streams in)
  retry: string;
  error: string;
  calls: number;
  /** A short machine-log line of what this facet is thinking right now. */
  fragment: string;
  /** Set for a moment when this brain's vote locks in. */
  locked: boolean;
}

/** The last complete step of the "reasoning" list while a position streams in. */
export function lastReasoning(text: string): string {
  const i = text.indexOf('"reasoning"');
  if (i < 0) return "";
  const steps = [...text.slice(i + 11).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
  // the list ends at the first "]" after it; ignore strings that belong to later fields
  const end = text.indexOf("]", i);
  const within = end < 0 ? steps : [...text.slice(i + 11, end).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
  const last = within[within.length - 1] ?? "";
  return last.replace(/\\"/g, '"').replace(/\\n/g, " ");
}

const FRAGMENT: Record<RoundKind, string> = {
  answer: "ANALYSING PROPOSAL",
  critique: "FILING OBJECTIONS",
  revise: "REVISING POSITION",
  vote: "CASTING VOTE",
  synthesis: "FORMING THE RESOLUTION",
};

const emptyLive = (): Record<UnitId, LiveUnit> => ({
  melchior: { kind: null, text: "", preview: "", retry: "", error: "", calls: 0, fragment: "", locked: false },
  balthasar: { kind: null, text: "", preview: "", retry: "", error: "", calls: 0, fragment: "", locked: false },
  casper: { kind: null, text: "", preview: "", retry: "", error: "", calls: 0, fragment: "", locked: false },
});

let runId = 0;
let ctl: AbortController | null = null;

export const magi = $state({
  phase: "idle" as "idle" | "deliberating" | "resolved",
  mode: "DEMO" as "DEMO" | "LIVE",
  stage: null as { kind: RoundKind; round: number; index: number; total: number } | null,
  step: "",
  proposal: "",
  code: 239,
  startedAt: 0,
  endedAt: 0,
  units: { melchior: "idle", balthasar: "idle", casper: "idle" } as Record<UnitId, UnitState>,
  live: emptyLive(),
  /** Finished calls so far, in order (the full record arrives at the end). */
  entries: [] as Entry[],
  letters: {} as Partial<Record<UnitId, string>>,
  models: {} as Partial<Record<UnitId, string>>,
  record: null as DeliberationRecord | null,
  verdict: null as Verdict | null,
  resolution: null as Resolution | null,
  tally: "",
  council: { id: "general", name: "GENERAL" },
  /** Running totals while deliberating. */
  tokens: 0,
  cost: 0,
  costKnown: true,
  /** Current session (a thread of turns). */
  sessionId: "",
  history: [] as Turn[],
  turn: 1,
  saveError: "",
  /** Bumped when the deliberation moves to the next stage (drives the phase-change effect). */
  shift: 0,
});

/** Hold between stages so the last brain's colour change (and its sound) can be seen. */
export const STAGE_HOLD_MS = 1000;

const STAGE_TXT: Record<RoundKind, string> = {
  answer: "ANSWER",
  critique: "CRITIQUE",
  revise: "REVISE",
  vote: "CROSS-VOTE",
  synthesis: "SYNTHESIS",
};

function begin(proposal: string, council: Council) {
  magi.proposal = proposal.trim();
  magi.code += 1 + Math.floor(Math.random() * 7);
  magi.phase = "deliberating";
  magi.verdict = null;
  magi.resolution = null;
  magi.record = null;
  magi.tally = "";
  magi.stage = null;
  magi.step = "";
  magi.tokens = 0;
  magi.cost = 0;
  magi.costKnown = true;
  magi.saveError = "";
  magi.live = emptyLive();
  magi.entries = [];
  magi.letters = {};
  magi.council = { id: council.id, name: council.name };
  magi.startedAt = performance.now();
  magi.endedAt = 0;
  for (const u of UNIT_ORDER) magi.units[u] = "thinking";
}

export function liveUnits(council: Council): EngineUnit[] {
  return UNIT_ORDER.map((id) => {
    const cfg = unitCfg[id];
    const c = conns.list.find((x) => x.id === cfg.connectionId);
    const label = `${UNITS[id].name}-${UNITS[id].num}`;
    const blocked = policyBlock() || (c ? connectionBlocked(c, pol.policy) : null);
    if (c && blocked) {
      return {
        id,
        label,
        persona: council.personas[id],
        model: "BLOCKED BY POLICY",
        price: null,
        call: async () => {
          throw new Error(blocked);
        },
      };
    }
    if (!c) {
      return {
        id,
        label,
        persona: council.personas[id],
        model: "NOT LINKED",
        price: null,
        call: async () => {
          throw new Error("UNIT NOT LINKED TO AN AI (SEE 接続 CONNECTIONS)");
        },
      };
    }
    return {
      id,
      label,
      persona: council.personas[id],
      model: `${c.name} / ${cfg.model || "DEFAULT"}`,
      price: c.api === "cli" ? { in: 0, out: 0 } : priceFor(c.provider, cfg.model, { in: cfg.priceIn, out: cfg.priceOut }),
      call: async (req) => {
        if (!cfg.model.trim() && c.api !== "cli") throw new Error("NO MODEL SELECTED FOR THIS UNIT (SEE 接続 CONNECTIONS)");
        return call(
          c,
          cfg.model,
          { system: req.system, messages: req.messages, images: req.images, json: req.json, maxTokens: req.maxTokens, signal: req.signal, onText: req.onText },
          {
            retries: Math.max(0, Math.min(5, settings.retries)),
            timeoutMs: Math.max(20, settings.timeoutSec) * 1000,
            onRetry: (a, w, e) => req.onRetry?.(a, w, e.message),
          },
        );
      },
    };
  });
}

/** Units that answer or vote count as the "thinking" slab; the colours come at the end. */
function slabFor(kind: RoundKind): UnitState {
  return kind === "vote" ? "voting" : "thinking";
}

export async function submit(proposal: string, opts: { followUp?: boolean; attachments?: Attachment[] } = {}) {
  const id = ++runId;
  ctl?.abort();
  ctl = new AbortController();
  const council = activeCouncil();
  if (!opts.followUp) {
    magi.sessionId = newSessionId();
    magi.history = [];
    magi.turn = 1;
  } else {
    magi.turn = magi.history.length + 1;
  }
  begin(proposal, council);
  if (!conns.loaded) await refresh().catch(() => {});
  if (id !== runId) return;

  const live = anyLinked();
  magi.mode = live ? "LIVE" : "DEMO";
  const units = live ? liveUnits(council) : demoUnits(settings.scenario, council.personas);
  const rules = live ? { ...applyRules(council.rules, pol.policy).rules, length: settings.answerLength } : DEMO_RULES;
  magi.models = Object.fromEntries(units.map((u) => [u.id, u.model]));
  const providerOf = (u: UnitId) => conns.list.find((x) => x.id === unitCfg[u].connectionId)?.provider ?? "none";

  const atts = opts.attachments ?? [];
  const rec = await deliberate({
    proposal: magi.proposal,
    context: attachmentContext(atts),
    images: live ? atts.filter((a) => a.kind === "image").map((a) => ({ mime: a.mime, data: a.data! })) : [],
    attachments: atts.map((a) => ({ name: a.name, kind: a.kind, size: a.size })),
    history: $state.snapshot(magi.history),
    units,
    rules,
    signal: ctl.signal,
    hooks: {
      between: () =>
        new Promise<void>((done) => {
          if (id !== runId || !ctl) return done();
          const sig = ctl.signal;
          const t = setTimeout(done, STAGE_HOLD_MS);
          sig.addEventListener("abort", () => (clearTimeout(t), done()), { once: true });
        }),
      stage: (kind, round, index, total) => {
        if (id !== runId) return;
        if (index > 1) magi.shift++;
        magi.stage = { kind, round, index, total };
        magi.step = `STAGE ${index}/${total} · ${STAGE_TXT[kind]}${kind === "critique" || kind === "revise" ? ` ${round}` : ""}`;
      },
      unit: (u, phase, kind, detail) => {
        if (id !== runId) return;
        const l = magi.live[u];
        if (phase === "thinking") {
          l.kind = kind;
          l.text = "";
          l.preview = "";
          l.retry = "";
          l.calls++;
          l.fragment = FRAGMENT[kind];
          magi.units[u] = slabFor(kind);
        } else if (phase === "failed") {
          l.error = detail ?? "FAILED";
          l.fragment = "SIGNAL LOST";
          magi.units[u] = kind === "answer" ? "none" : "waiting";
        } else if (phase === "waiting" || phase === "done") {
          if (magi.units[u] !== "none") magi.units[u] = "waiting";
        }
      },
      text: (u, kind, text) => {
        if (id !== runId) return;
        const l = magi.live[u];
        l.text = text;
        if (kind === "answer" || kind === "revise") {
          const step = lastReasoning(text);
          if (step) l.fragment = step.toUpperCase().slice(0, 80);
        }
        l.preview =
          kind === "synthesis"
            ? text
            : (partialField(text, "answer") ?? partialField(text, "reason") ?? (kind === "critique" ? "WRITING CRITIQUES…" : ""));
      },
      retry: (u, _k, attempt, waitMs, message) => {
        if (id !== runId) return;
        magi.live[u].retry = `RETRY ${attempt} IN ${Math.round(waitMs / 1000)} S · ${message.slice(0, 120)}`;
      },
      letters: (l) => {
        if (id === runId) magi.letters = l;
      },
      entry: (e) => {
        if (id !== runId) return;
        magi.entries.push(e);
        if (e.kind === "vote" && !e.error) {
          const l = magi.live[e.unit];
          l.fragment = "VOTE LOCKED";
          l.locked = true;
          setTimeout(() => (l.locked = false), 700);
        }
        if (live) {
          void audit({
            t: new Date().toISOString(),
            session: magi.sessionId,
            code: magi.code,
            council: council.name,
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
        }
        magi.tokens += e.usage.input + e.usage.output;
        if (e.cost == null) magi.costKnown = false;
        else magi.cost += e.cost;
      },
    },
  }).catch((e) => {
    if (isAbort(e)) return null;
    throw e;
  });
  if (id !== runId || !rec) return;
  finish(rec, council);
}

/** End state of a brain: green when it finished its work; a losing vote keeps a red edge; blue glitch if it never answered. */
function finalState(rec: DeliberationRecord, u: UnitId): UnitState {
  const o = rec.outcome;
  if (o.backers.includes(u)) return "approve";
  if (!rec.positions[u]?.answer) return "none";
  return o.verdict === "approve" || o.verdict === "vetoed" ? "reject" : "done";
}

function finish(rec: DeliberationRecord, council: Council) {
  const o = rec.outcome;
  magi.record = rec;
  magi.verdict = o.verdict;
  magi.tally = o.tally;
  for (const u of UNIT_ORDER) {
    magi.units[u] = finalState(rec, u);
  }
  if (o.verdict === "approve") {
    const unanimous = o.backers.length === 3;
    magi.resolution = {
      headlineJp: magi.mode === "DEMO" ? "承認" : unanimous ? "全会一致" : "多数決",
      headline: magi.mode === "DEMO" ? "APPROVED" : unanimous ? "UNANIMOUS" : "MAJORITY",
      body: o.final ?? "",
    };
    magi.history.push({ proposal: rec.proposal, answer: o.final ?? "" });
  } else if (o.verdict === "cancelled") {
    magi.resolution = { headlineJp: "中断", headline: "CANCELLED", body: "THE DELIBERATION WAS STOPPED. PARTIAL ANSWERS ARE KEPT IN THE UNITS." };
  } else {
    magi.resolution = null;
  }
  magi.stage = null;
  magi.step = "";
  magi.endedAt = performance.now();
  magi.phase = "resolved";
  // Save every turn, including deadlocks and cancels: the record is the product.
  void saveTurn(magi.sessionId, {
    at: Date.now(),
    code: magi.code,
    mode: magi.mode,
    council: { id: council.id, name: council.name },
    record: $state.snapshot(rec) as DeliberationRecord,
  }).catch((e) => (magi.saveError = String((e as Error).message ?? e)));
}

export function cancel() {
  ctl?.abort();
}

export function reset() {
  runId++;
  ctl?.abort();
  magi.phase = "idle";
  magi.verdict = null;
  magi.resolution = null;
  magi.record = null;
  magi.stage = null;
  magi.step = "";
  magi.live = emptyLive();
  magi.entries = [];
  magi.letters = {};
  magi.sessionId = "";
  magi.history = [];
  magi.turn = 1;
  for (const u of UNIT_ORDER) magi.units[u] = "idle";
}

/** Reopen an archived session in the deliberation screen, ready for a follow-up. */
export async function resume(id: string): Promise<Session | null> {
  const s = await getSession(id);
  if (!s || !s.turns.length) return null;
  runId++;
  ctl?.abort();
  const last = s.turns[s.turns.length - 1];
  magi.sessionId = s.id;
  magi.history = s.turns.slice(0, -1).filter((t) => t.record.outcome.final).map((t) => ({ proposal: t.record.proposal, answer: t.record.outcome.final! }));
  magi.turn = s.turns.length;
  magi.code = last.code;
  magi.mode = last.mode;
  magi.proposal = last.record.proposal;
  magi.live = emptyLive();
  magi.startedAt = 0;
  magi.endedAt = last.record.ms;
  magi.tokens = last.record.usage.input + last.record.usage.output;
  magi.cost = last.record.cost ?? 0;
  magi.costKnown = last.record.costKnown;
  magi.phase = "resolved";
  // show the stored record exactly as it ended; a resolved last turn joins the history
  const council: Council = { ...activeCouncil(), id: last.council.id, name: last.council.name };
  finishFromArchive(last.record, council);
  return s;
}

function finishFromArchive(rec: DeliberationRecord, council: Council) {
  const o = rec.outcome;
  magi.record = rec;
  magi.entries = rec.entries;
  magi.letters = rec.letters;
  magi.verdict = o.verdict;
  magi.tally = o.tally;
  magi.council = { id: council.id, name: council.name };
  for (const u of UNIT_ORDER) {
    magi.units[u] = finalState(rec, u);
  }
  if (o.verdict === "approve") {
    magi.resolution = { headlineJp: o.backers.length === 3 ? "全会一致" : "多数決", headline: o.backers.length === 3 ? "UNANIMOUS" : "MAJORITY", body: o.final ?? "" };
    magi.history.push({ proposal: rec.proposal, answer: o.final ?? "" });
  } else magi.resolution = null;
  magi.stage = null;
  magi.step = "";
}

export const unitLabel = (u: UnitId) => `${UNITS[u].name}·${UNITS[u].num}`;
