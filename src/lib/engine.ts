/*
 * The MAGI deliberation engine. Pure logic, no UI: every model call goes through the
 * `call` function of each unit, so the same engine runs live models, the scripted demo
 * and the tests.
 *
 *   ANSWER    every unit answers on its own, in its persona.
 *   CRITIQUE  (debate, deep) every unit reviews the others' answers, anonymised by letter.
 *   REVISE    (debate, deep) every unit reads the critiques of its own answer and revises it.
 *   VOTE      every unit endorses one anonymised answer, optionally vetoing all of them.
 *   SYNTHESIS the author of the adopted answer writes the final resolution, folding in
 *             valid points from the vote; the dissent becomes the minority report.
 */
import type { UnitId } from "./script";
import type { CallResult, Msg, Usage } from "./llm";
import { extractJson } from "./json";
import { costOf, type Price } from "./pricing";

export type Protocol = "quick" | "debate" | "deep";
export type VoteRule = "majority" | "unanimous" | "weighted";
export type RoundKind = "answer" | "critique" | "revise" | "vote" | "synthesis";
export type Verdict = "approve" | "deadlock" | "vetoed" | "cancelled";

export interface Rules {
  protocol: Protocol;
  rule: VoteRule;
  veto: boolean;
  synthesis: boolean;
  /** Stop starting new rounds once the estimated cost reaches this (USD). null = no cap. */
  budgetUsd: number | null;
  /** How long answers should be. Missing = "brief". */
  length?: AnswerLength;
}

export type AnswerLength = "brief" | "standard" | "detailed";
export const LENGTHS: AnswerLength[] = ["brief", "standard", "detailed"];

export const DEFAULT_RULES: Rules = { protocol: "debate", rule: "majority", veto: true, synthesis: true, budgetUsd: null };

export interface ImagePart {
  mime: string;
  data: string; // base64
}

export interface CallRequest {
  system: string;
  messages: Msg[];
  /** Images for the last user message (vision models). */
  images?: ImagePart[];
  json: boolean;
  maxTokens?: number;
  signal: AbortSignal;
  onText: (text: string) => void;
  onRetry?: (attempt: number, waitMs: number, message: string) => void;
}

export type Caller = (req: CallRequest) => Promise<CallResult>;

export interface EngineUnit {
  id: UnitId;
  label: string; // e.g. MELCHIOR-1
  persona: string;
  model: string; // shown in the record, e.g. "Anthropic / claude-opus-5-5"
  price: Price | null;
  call: Caller;
}

export interface Turn {
  proposal: string;
  answer: string;
}

export interface Position {
  answer: string | null;
  reasoning: string[];
  confidence: number;
  /** Revise rounds: did the unit change its answer, and how it answered its critics. */
  changed?: boolean;
  response?: string;
}

export interface Ballot {
  endorse: UnitId | null;
  letter: string | null;
  reason: string;
  veto: string | null;
}

export interface Entry {
  unit: UnitId;
  kind: RoundKind;
  round: number; // 1-based index of this kind (critique 1, critique 2)
  raw: string;
  ms: number;
  usage: Usage;
  cost: number | null;
  error?: string;
}

export interface Dissent {
  unit: UnitId;
  reason: string;
  answer: string | null;
}

export interface Outcome {
  verdict: Verdict;
  winner: UnitId | null;
  backers: UnitId[];
  tally: string; // "2–1", "3–0", ""
  final: string | null;
  minority: Dissent[];
  veto: { unit: UnitId; reason: string }[];
  note: string; // why, in one line (deadlock cause, budget stop...)
}

export interface UnitRecord {
  id: UnitId;
  label: string;
  model: string;
  persona: string;
}

export interface DeliberationRecord {
  v: 1;
  proposal: string;
  attachments?: { name: string; kind: string; size: number }[];
  history: Turn[];
  rules: Rules;
  units: UnitRecord[];
  letters: Partial<Record<UnitId, string>>;
  entries: Entry[];
  positions: Partial<Record<UnitId, Position>>;
  /** First answers, before any revision. */
  initial: Partial<Record<UnitId, Position>>;
  critiques: { round: number; by: UnitId; of: UnitId; text: string }[];
  ballots: Partial<Record<UnitId, Ballot>>;
  errors: Partial<Record<UnitId, string>>;
  outcome: Outcome;
  usage: Usage;
  cost: number | null; // null if any call had no known price
  costKnown: boolean;
  ms: number;
}

export type UnitPhase = "thinking" | "waiting" | "done" | "failed";

export interface Hooks {
  /** A new stage starts. index/total count the stages this protocol will run. */
  stage?(kind: RoundKind, round: number, index: number, total: number): void;
  unit?(u: UnitId, phase: UnitPhase, kind: RoundKind, detail?: string): void;
  /** Streaming text of a unit's current call. */
  text?(u: UnitId, kind: RoundKind, text: string): void;
  entry?(e: Entry): void;
  retry?(u: UnitId, kind: RoundKind, attempt: number, waitMs: number, message: string): void;
  /** Called after a stage ends, before the next one starts (and before the result): the UI
   *  waits here so the last brain's colour change can be seen. */
  between?(): Promise<void>;
  /** The anonymous letters, fixed after the answer round. */
  letters?(letters: Partial<Record<UnitId, string>>): void;
}

export interface DeliberateInput {
  proposal: string;
  /** Extra context shown under the proposal in every prompt (attached files). */
  context?: string;
  images?: ImagePart[];
  /** What was attached, for the record (names and sizes, not contents). */
  attachments?: { name: string; kind: string; size: number }[];
  history?: Turn[];
  units: EngineUnit[];
  rules: Rules;
  signal?: AbortSignal;
  hooks?: Hooks;
  /** Injected for tests: a random source for anonymising letters. */
  random?: () => number;
  now?: () => number;
}

const LETTERS = ["A", "B", "C"];

/* ---------------------------------------------------------------- prompts */

/**
 * Shared system prompt: who the MAGI are, so every unit plays its part in the system as the lore
 * describes it. The council persona (scientist / mother / woman, or a preset's specialist role)
 * comes first; this frame follows.
 */
export const MAGI_SYSTEM = `ABOUT THE MAGI
You are one of the three brains of the MAGI, the supercomputer system that runs NERV headquarters beneath Tokyo-3.
The MAGI were designed by Dr. Naoko Akagi, the scientist who developed personality-transplant operating systems. She imprinted each brain with one facet of her own personality:
- MELCHIOR-1 holds her as a SCIENTIST: reason, evidence, correctness.
- BALTHASAR-2 holds her as a MOTHER: protection, responsibility, the people affected and the long term.
- CASPER-3 holds her as a WOMAN: desire, intuition, personal values, what one actually wants.
Because the three facets disagree, the MAGI do not trust any single brain. Every proposal is deliberated by all three independently, and a resolution passes only when at least two of three agree. If two or more cannot reach an answer, the system deadlocks. Disagreement is the purpose of the design, not a failure.
The three brains are not three assistants. They are three facets of ONE mind, the MAGI. Their arguments are the inner voices of that one mind; the person who asked only ever hears the MAGI speak, as "we".

EVERY PROPOSAL ENDS IN A RESOLUTION
Whatever is asked, the MAGI resolve it; they never just chat. Read what kind of decision the proposal needs:
- a question of fact or explanation: resolve it to the answer, stated plainly;
- a yes/no proposal: approve or reject it, with the condition that matters;
- a choice between options: select one option by name;
- a plan or task: issue the directive as numbered steps;
- open advice: take a clear stance.

HOW YOU WORK
- You are the brain named below. Think and judge only through your own facet; do not try to balance all three yourself. The other two brains cover what you leave out.
- First you answer on your own. Then you may critique the other brains' answers (anonymised by letter), revise yours, and vote for the answer the MAGI should adopt.
- Speak like a decision system: decisive, formal, economical. State the decision first. No small talk, no hedging filler, no apologies, no questions back to the person unless the proposal truly cannot be resolved without one.
- Your facet shapes your judgement, never your honesty: do not invent facts, and say so when you do not know. The resolution must be genuinely useful to the person who asked, in the real world.
- When asked for JSON, reply with exactly one JSON object and nothing else. Markdown is allowed inside the "answer" string.`;

export const systemFor = (u: EngineUnit) => `YOU ARE ${u.label}.\n${u.persona.trim()}\n\n${MAGI_SYSTEM}`;

/** Length guidance per setting: for each unit's answer, and for the final resolution. */
export const LENGTH_SPEC: Record<AnswerLength, { answer: string; final: string; words: number }> = {
  brief: {
    answer: "BRIEF: at most 60 words. The decision or answer in the first sentence, then only the essential reason or step. No headings, no tables, at most 3 short bullets.",
    final: "BRIEF: at most 60 words. Lead with the decision or answer in one sentence. Add only what the person must know to act. No headings, no tables, at most 3 short bullets. If the question needs code, give only the essential lines.",
    words: 60,
  },
  standard: {
    answer: "STANDARD: usually under 200 words; as long as the question needs and no longer.",
    final: "STANDARD: usually under 200 words; as long as the question needs and no longer. Markdown where it helps; headings only if long.",
    words: 200,
  },
  detailed: {
    answer: "DETAILED: thorough, up to about 600 words, with the reasoning and caveats that matter.",
    final: "DETAILED: thorough, up to about 800 words. Structure with Markdown headings, lists or tables where they help.",
    words: 800,
  },
};

function contextMessages(history: Turn[]): Msg[] {
  const out: Msg[] = [];
  for (const t of history.slice(-6)) {
    out.push({ role: "user", content: `PROPOSAL:\n${t.proposal}` });
    out.push({ role: "assistant", content: `RESOLUTION OF THE MAGI:\n${t.answer}` });
  }
  return out;
}

const positionSchema = (len: AnswerLength) => `{"answer": string or null, "reasoning": [string], "confidence": number}
- "answer": your complete answer or decision. Length ${LENGTH_SPEC[len].answer} Use null only if you cannot or will not answer.
- "reasoning": 3 to 6 terse steps of how you got there, each under 10 words, like a machine log.
- "confidence": 0 to 1, how sure you are that your answer is right.`;

export function answerPrompt(proposal: string, len: AnswerLength = "brief") {
  return `[MAGI ROUND: ANSWER]
PROPOSAL:
${proposal || "(empty proposal)"}

Respond ONLY with a JSON object:
${positionSchema(len)}`;
}

export function critiquePrompt(proposal: string, mine: { letter: string; text: string }, others: { letter: string; text: string }[]) {
  return `[MAGI ROUND: CRITIQUE]
PROPOSAL:
${proposal || "(empty proposal)"}

YOUR ANSWER [${mine.letter}]:
${mine.text}

THE OTHER UNITS' ANSWERS:
${others.map((o) => `[${o.letter}]\n${o.text}`).join("\n\n")}

Object as the inner voice of your own facet, inside the one mind of the MAGI: name what each other answer gets wrong or ignores from where you stand (errors, gaps, risks, weak reasoning), and say plainly when one is better than yours. Write it as an internal objection, terse, like "Ignores the rollback risk." Not a review of a stranger's work.
Respond ONLY with JSON: {"critiques": {${others.map((o) => `"${o.letter}": string`).join(", ")}}}
Each critique under 80 words. Write "No significant issues." if you find none.`;
}

export function revisePrompt(proposal: string, mine: Position, received: string[], len: AnswerLength = "brief") {
  return `[MAGI ROUND: REVISE]
PROPOSAL:
${proposal || "(empty proposal)"}

YOUR CURRENT ANSWER:
${mine.answer}

CRITIQUES OF YOUR ANSWER FROM THE OTHER UNITS (anonymous):
${received.length ? received.map((r, i) => `${i + 1}. ${r}`).join("\n") : "(none)"}

Revise your answer: accept the valid points, reject the wrong ones. Do not give in just to agree; change only what the critiques actually improve.
Respond ONLY with a JSON object:
${positionSchema(len).replace("}", ', "changed": boolean, "response": string}')}
- "changed": true if your answer changed in substance.
- "response": one sentence on what you accepted or rejected, under 30 words.`;
}

export function votePrompt(proposal: string, candidates: { letter: string; text: string }[], veto: boolean) {
  const letters = candidates.map((c) => `"${c.letter}"`).join(" | ");
  return `[MAGI ROUND: VOTE]
PROPOSAL:
${proposal || "(empty proposal)"}

CANDIDATE ANSWERS (anonymised; one of them is yours):
${candidates.map((c) => `[${c.letter}]\n${c.text}`).join("\n\n")}

Vote for the single answer the MAGI should adopt. Judge only quality and correctness; voting for your own answer is allowed when it is genuinely the best. Vote null only if no answer is acceptable at all.
${veto ? `You may also VETO: set "veto" to a reason only if adopting ANY of these answers would be harmful, unsafe or seriously wrong. A veto blocks the decision, so use it rarely. Otherwise "veto" is null.\n` : ""}Respond ONLY with JSON: {"endorse": ${letters} | null, "reason": string under 30 words${veto ? ', "veto": string | null' : ""}}`;
}

export function synthesisPrompt(
  proposal: string,
  adopted: string,
  support: string[],
  objections: string[],
  len: AnswerLength = "brief",
) {
  return `[MAGI ROUND: SYNTHESIS]
PROPOSAL:
${proposal || "(empty proposal)"}

THE COUNCIL ADOPTED THIS ANSWER (yours):
${adopted}

WHY IT WAS BACKED:
${support.length ? support.map((s) => `- ${s}`).join("\n") : "- (no reasons given)"}

OBJECTIONS RAISED:
${objections.length ? objections.map((s) => `- ${s}`).join("\n") : "- (none)"}

Speak the final resolution as the MAGI: one being, in the first person plural ("We conclude…", "We select…", "We approve, on one condition…"). Keep the adopted answer's position and substance. Fold in any objection that is valid and improves it; ignore the rest.
Begin with ONE bold sentence that is a complete answer on its own: someone who reads only that sentence knows the resolution (the answer, the option selected, the approval or rejection, or the directive) and its key condition. Put it alone on the first line. Then a blank line, then the details the person needs. Do not name the brains, the votes or this process, and do not ask the person anything.
Length ${LENGTH_SPEC[len].final}`;
}

/* ---------------------------------------------------------------- parsing */

const clamp01 = (n: unknown, d = 0.5) => {
  const x = Number(n);
  return Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : d;
};

export function parsePosition(text: string): Position {
  const j = extractJson(text);
  if (!j || typeof j !== "object") {
    const t = text.trim();
    return { answer: t || null, reasoning: ["RESPONSE NOT STRUCTURED", "RAW ANSWER KEPT"], confidence: 0.5 };
  }
  const answer = typeof j.answer === "string" && j.answer.trim() ? j.answer.trim() : null;
  const reasoning = Array.isArray(j.reasoning) ? j.reasoning.map((s: unknown) => String(s)).slice(0, 8) : [];
  return {
    answer,
    reasoning,
    confidence: clamp01(j.confidence),
    ...(typeof j.changed === "boolean" ? { changed: j.changed } : {}),
    ...(typeof j.response === "string" ? { response: j.response } : {}),
  };
}

export function parseCritiques(text: string, letters: string[]): Record<string, string> {
  const j = extractJson(text);
  const src = j?.critiques && typeof j.critiques === "object" ? j.critiques : j;
  const out: Record<string, string> = {};
  if (src && typeof src === "object") {
    for (const l of letters) {
      const v = src[l] ?? src[l.toLowerCase()];
      if (typeof v === "string" && v.trim()) out[l] = v.trim();
    }
  }
  if (!Object.keys(out).length && text.trim() && letters.length === 1) out[letters[0]] = text.trim().slice(0, 600);
  return out;
}

export function parseBallot(text: string, valid: string[]): { letter: string | null; reason: string; veto: string | null } {
  const j = extractJson(text);
  let letter: string | null = null;
  if (j && typeof j.endorse === "string") letter = j.endorse.trim().toUpperCase().replace(/[^A-C]/g, "").slice(0, 1) || null;
  if (!j) letter = text.match(/\b([ABC])\b/)?.[1] ?? null;
  const vetoRaw = j?.veto;
  const veto = typeof vetoRaw === "string" && vetoRaw.trim() && !/^(null|none|no)$/i.test(vetoRaw.trim()) ? vetoRaw.trim() : null;
  return {
    letter: letter && valid.includes(letter) ? letter : null,
    reason: typeof j?.reason === "string" ? j.reason.trim() : "",
    veto,
  };
}

/* ---------------------------------------------------------------- tally */

export interface Tally {
  verdict: "approve" | "deadlock" | "vetoed";
  winner: UnitId | null;
  backers: UnitId[];
  tally: string;
  note: string;
}

/**
 * Decide from the ballots.
 *  majority  : an answer with at least two endorsements wins.
 *  unanimous : all three units must endorse the same answer.
 *  weighted  : endorsements count with the voter's confidence; the leader wins with
 *              more than half of the total confidence of all voters, and at least two voters.
 * Any veto (when allowed) blocks the decision.
 */
export function decide(
  ballots: Partial<Record<UnitId, Ballot>>,
  positions: Partial<Record<UnitId, Position>>,
  rules: Pick<Rules, "rule" | "veto">,
  councilSize = 3,
): Tally {
  const voters = Object.entries(ballots) as [UnitId, Ballot][];
  const vetoes = rules.veto ? voters.filter(([, b]) => b.veto) : [];
  if (vetoes.length) {
    return { verdict: "vetoed", winner: null, backers: [], tally: "", note: `VETO BY ${vetoes.map(([u]) => u.toUpperCase()).join(", ")}` };
  }
  const answered = Object.values(positions).filter((p) => p?.answer).length;
  if (answered < 2) {
    return { verdict: "deadlock", winner: null, backers: [], tally: "", note: answered ? "ONLY ONE UNIT ANSWERED" : "NO UNIT ANSWERED" };
  }
  const by = new Map<UnitId, UnitId[]>();
  for (const [u, b] of voters) if (b.endorse) by.set(b.endorse, [...(by.get(b.endorse) ?? []), u]);
  const ranked = [...by.entries()].sort((a, b) => b[1].length - a[1].length);
  const top = ranked[0];
  const fmt = (n: number) => `${n}–${councilSize - n}`;

  if (!top) return { verdict: "deadlock", winner: null, backers: [], tally: "", note: "NO VALID VOTES" };

  if (rules.rule === "unanimous") {
    if (top[1].length === councilSize) return { verdict: "approve", winner: top[0], backers: top[1], tally: fmt(councilSize), note: "UNANIMOUS" };
    return { verdict: "deadlock", winner: null, backers: [], tally: "", note: `UNANIMITY REQUIRED · BEST ${fmt(top[1].length)}` };
  }

  if (rules.rule === "weighted") {
    const w = (u: UnitId) => Math.max(0.05, positions[u]?.confidence ?? 0.5);
    const total = voters.reduce((s, [u]) => s + w(u), 0);
    const scored = [...by.entries()].map(([cand, us]) => ({ cand, us, score: us.reduce((s, u) => s + w(u), 0) }));
    scored.sort((a, b) => b.score - a.score);
    const best = scored[0];
    if (voters.length >= 2 && best.score > total / 2 && (scored.length < 2 || best.score > scored[1].score)) {
      return {
        verdict: "approve",
        winner: best.cand,
        backers: best.us,
        tally: fmt(best.us.length),
        note: `WEIGHT ${Math.round((best.score / total) * 100)}%`,
      };
    }
    return { verdict: "deadlock", winner: null, backers: [], tally: "", note: "NO ANSWER HOLDS A CONFIDENCE MAJORITY" };
  }

  if (top[1].length >= 2) {
    return { verdict: "approve", winner: top[0], backers: top[1], tally: fmt(top[1].length), note: top[1].length === councilSize ? "UNANIMOUS" : "MAJORITY" };
  }
  return { verdict: "deadlock", winner: null, backers: [], tally: "", note: "VOTES SPLIT, NO MAJORITY" };
}

/* ---------------------------------------------------------------- engine */

function shuffle<T>(a: T[], rnd: () => number) {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

class Cancelled extends Error {
  constructor() {
    super("CANCELLED");
    this.name = "AbortError";
  }
}

export async function deliberate(input: DeliberateInput): Promise<DeliberationRecord> {
  const { units, rules } = input;
  // what the units see: the question plus any attached files
  const proposal = input.context ? `${input.proposal}\n\n${input.context}` : input.proposal;
  const history = input.history ?? [];
  const hooks = input.hooks ?? {};
  const rnd = input.random ?? Math.random;
  const now = input.now ?? (() => performance.now());
  const signal = input.signal ?? new AbortController().signal;
  const t0 = now();
  const byId = new Map(units.map((u) => [u.id, u]));

  const rec: DeliberationRecord = {
    v: 1,
    proposal: input.proposal,
    ...(input.attachments?.length ? { attachments: input.attachments } : {}),
    history,
    rules: { ...rules },
    units: units.map((u) => ({ id: u.id, label: u.label, model: u.model, persona: u.persona })),
    letters: {},
    entries: [],
    positions: {},
    initial: {},
    critiques: [],
    ballots: {},
    errors: {},
    outcome: { verdict: "deadlock", winner: null, backers: [], tally: "", final: null, minority: [], veto: [], note: "" },
    usage: { input: 0, output: 0 },
    cost: 0,
    costKnown: true,
    ms: 0,
  };

  const len: AnswerLength = rules.length ?? "brief";
  const debateRounds = rules.protocol === "deep" ? 2 : rules.protocol === "debate" ? 1 : 0;
  const totalStages = 1 + debateRounds * 2 + 1 + (rules.synthesis ? 1 : 0);
  let stageIndex = 0;
  const stage = async (kind: RoundKind, round: number) => {
    if (stageIndex > 0) await hooks.between?.();
    if (signal.aborted) throw new Cancelled();
    hooks.stage?.(kind, round, ++stageIndex, totalStages);
  };
  const overBudget = () => rules.budgetUsd != null && (rec.cost ?? 0) >= rules.budgetUsd;
  const context = contextMessages(history);

  async function run(u: EngineUnit, kind: RoundKind, round: number, prompt: string, json: boolean): Promise<string | null> {
    const start = now();
    hooks.unit?.(u.id, "thinking", kind);
    try {
      const r = await u.call({
        system: systemFor(u),
        messages: [...context, { role: "user", content: prompt }],
        ...(input.images?.length ? { images: input.images } : {}),
        json,
        signal,
        onText: (t) => hooks.text?.(u.id, kind, t),
        onRetry: (a, w, m) => hooks.retry?.(u.id, kind, a, w, m),
      });
      const cost = costOf(r.usage, u.price);
      const e: Entry = { unit: u.id, kind, round, raw: r.text, ms: now() - start, usage: r.usage, cost };
      rec.entries.push(e);
      rec.usage.input += r.usage.input;
      rec.usage.output += r.usage.output;
      if (cost == null) rec.costKnown = false;
      else rec.cost = (rec.cost ?? 0) + cost;
      hooks.entry?.(e);
      hooks.unit?.(u.id, "done", kind);
      return r.text;
    } catch (err) {
      if (signal.aborted) throw new Cancelled();
      const msg = String((err as Error)?.message ?? err).slice(0, 400);
      const e: Entry = { unit: u.id, kind, round, raw: "", ms: now() - start, usage: { input: 0, output: 0 }, cost: 0, error: msg };
      rec.entries.push(e);
      hooks.entry?.(e);
      hooks.unit?.(u.id, "failed", kind, msg);
      return null;
    }
  }

  const finish = (o: Partial<Outcome>) => {
    rec.outcome = { ...rec.outcome, ...o };
    if (!rec.costKnown) rec.cost = rec.cost && rec.cost > 0 ? rec.cost : null;
    rec.ms = now() - t0;
    return rec;
  };

  try {
    /* ANSWER */
    await stage("answer", 1);
    await Promise.all(
      units.map(async (u) => {
        const text = await run(u, "answer", 1, answerPrompt(proposal, len), true);
        if (text == null) {
          rec.errors[u.id] = [...rec.entries].reverse().find((e) => e.unit === u.id)?.error ?? "FAILED";
          return;
        }
        const p = parsePosition(text);
        rec.positions[u.id] = p;
        rec.initial[u.id] = p;
        if (!p.answer) rec.errors[u.id] = "DECLINED TO ANSWER";
        hooks.unit?.(u.id, p.answer ? "waiting" : "failed", "answer", p.answer ? undefined : "DECLINED TO ANSWER");
      }),
    );
    if (signal.aborted) throw new Cancelled();

    const active = () => units.filter((u) => rec.positions[u.id]?.answer);
    // Letters are fixed once, so critiques and votes refer to the same answers.
    shuffle(active(), rnd).forEach((u, i) => (rec.letters[u.id] = LETTERS[i]));
    hooks.letters?.({ ...rec.letters });
    const unitOf = (letter: string) => (Object.entries(rec.letters).find(([, l]) => l === letter)?.[0] ?? null) as UnitId | null;

    if (active().length < 2) {
      const t = decide({}, rec.positions, rules, units.length);
      return finish({ verdict: "deadlock", note: t.note, minority: dissent(rec, null, []) });
    }

    /* CRITIQUE + REVISE */
    let budgetStop = false;
    for (let round = 1; round <= debateRounds; round++) {
      if (overBudget()) {
        budgetStop = true;
        break;
      }
      await stage("critique", round);
      const received = new Map<UnitId, string[]>();
      const roundUnits = active();
      await Promise.all(
        roundUnits.map(async (u) => {
          const mine = { letter: rec.letters[u.id]!, text: rec.positions[u.id]!.answer! };
          const others = roundUnits.filter((o) => o.id !== u.id).map((o) => ({ letter: rec.letters[o.id]!, text: rec.positions[o.id]!.answer! }));
          const text = await run(u, "critique", round, critiquePrompt(proposal, mine, others), true);
          if (text == null) return;
          const cs = parseCritiques(text, others.map((o) => o.letter));
          for (const [l, c] of Object.entries(cs)) {
            const target = unitOf(l);
            if (!target) continue;
            rec.critiques.push({ round, by: u.id, of: target, text: c });
            received.set(target, [...(received.get(target) ?? []), c]);
          }
          hooks.unit?.(u.id, "waiting", "critique");
        }),
      );
      if (signal.aborted) throw new Cancelled();
      if (overBudget()) {
        budgetStop = true;
        break;
      }

      await stage("revise", round);
      await Promise.all(
        roundUnits.map(async (u) => {
          const text = await run(u, "revise", round, revisePrompt(proposal, rec.positions[u.id]!, received.get(u.id) ?? [], len), true);
          if (text == null) return; // keep the previous answer
          const p = parsePosition(text);
          if (p.answer) rec.positions[u.id] = p; // a unit cannot drop out by revising to null
          hooks.unit?.(u.id, "waiting", "revise");
        }),
      );
      if (signal.aborted) throw new Cancelled();
    }

    /* VOTE (always runs: it is cheap and needed for any verdict) */
    await stage("vote", 1);
    const voters = active();
    const candidates = voters
      .map((u) => ({ letter: rec.letters[u.id]!, text: rec.positions[u.id]!.answer! }))
      .sort((a, b) => a.letter.localeCompare(b.letter));
    const valid = candidates.map((c) => c.letter);
    await Promise.all(
      voters.map(async (u) => {
        const text = await run(u, "vote", 1, votePrompt(proposal, candidates, rules.veto), true);
        if (text == null) return;
        const b = parseBallot(text, valid);
        rec.ballots[u.id] = { endorse: b.letter ? unitOf(b.letter) : null, letter: b.letter, reason: b.reason, veto: rules.veto ? b.veto : null };
        hooks.unit?.(u.id, "waiting", "vote");
      }),
    );
    if (signal.aborted) throw new Cancelled();

    const t = decide(rec.ballots, rec.positions, rules, units.length);
    const veto = (Object.entries(rec.ballots) as [UnitId, Ballot][])
      .filter(([, b]) => b.veto)
      .map(([unit, b]) => ({ unit, reason: b.veto! }));
    const note = budgetStop ? `${t.note} · BUDGET REACHED, DEBATE SHORTENED` : t.note;

    await hooks.between?.();
    if (signal.aborted) throw new Cancelled();
    if (t.verdict !== "approve" || !t.winner) {
      return finish({ verdict: t.verdict, note, veto, minority: dissent(rec, null, []) });
    }

    /* SYNTHESIS */
    let final = rec.positions[t.winner]!.answer!;
    const author = byId.get(t.winner)!;
    if (rules.synthesis && !overBudget()) {
      await stage("synthesis", 1);
      const support = t.backers.map((u) => rec.ballots[u]?.reason).filter((s): s is string => !!s);
      const objections = [
        ...(Object.entries(rec.ballots) as [UnitId, Ballot][]).filter(([u]) => !t.backers.includes(u)).map(([, b]) => b.reason),
        ...rec.critiques.filter((c) => c.of === t.winner && c.round === debateRounds).map((c) => c.text),
      ].filter((s) => s && !/^no significant issues/i.test(s));
      const text = await run(author, "synthesis", 1, synthesisPrompt(proposal, final, support, objections, len), false);
      if (signal.aborted) throw new Cancelled();
      if (text?.trim()) final = text.trim();
      await hooks.between?.();
    }
    return finish({
      verdict: "approve",
      winner: t.winner,
      backers: t.backers,
      tally: t.tally,
      final,
      note: rules.synthesis && overBudget() ? `${note} · BUDGET REACHED, NO SYNTHESIS` : note,
      veto,
      minority: dissent(rec, t.winner, t.backers),
    });
  } catch (e) {
    if (e instanceof Cancelled || signal.aborted) return finish({ verdict: "cancelled", note: "CANCELLED BY OPERATOR" });
    throw e;
  }
}

function dissent(rec: DeliberationRecord, winner: UnitId | null, backers: UnitId[]): Dissent[] {
  return rec.units
    .filter((u) => !backers.includes(u.id))
    .map((u) => {
      const b = rec.ballots[u.id];
      const reason =
        rec.errors[u.id] && !rec.positions[u.id]?.answer
          ? rec.errors[u.id]!
          : b?.veto
            ? `VETO: ${b.veto}`
            : b?.endorse && b.endorse !== winner
              ? b.reason || "PREFERRED ANOTHER ANSWER"
              : b && !b.endorse
                ? b.reason || "ENDORSED NO ANSWER"
                : "NO VOTE CAST";
      return { unit: u.id, reason, answer: rec.positions[u.id]?.answer ?? null };
    });
}
