/*
 * Deliberation state machine: idle -> deliberating -> resolved (approve | deadlock).
 * DEMO mode (no unit linked to an AI): scripted, always the same resolution.
 * LIVE mode: real models via ./protocol.ts (answer round, then cross-vote round). 2-of-3 wins.
 */
import type { UnitResult } from "./backend";
import { SCENARIOS, UNITS, UNIT_ORDER, type UnitId, type Vote } from "./script";
import { settings } from "./settings.svelte";
import { units as unitCfg, anyLinked } from "./units.svelte";
import { conns, refresh } from "./connections.svelte";
import { round1, round2, type Round1 } from "./protocol";

export type UnitState = "idle" | "thinking" | "voting" | Vote;
export type Verdict = "approve" | "reject" | "deadlock";

export interface Resolution {
  headlineJp: string;
  headline: string;
  body: string;
}

let runId = 0;

export const magi = $state({
  phase: "idle" as "idle" | "deliberating" | "resolved",
  mode: "DEMO" as "DEMO" | "LIVE",
  step: "" as string,
  proposal: "",
  code: 239,
  startedAt: 0,
  endedAt: 0,
  units: { melchior: "idle", balthasar: "idle", casper: "idle" } as Record<UnitId, UnitState>,
  results: {} as Partial<Record<UnitId, UnitResult>>,
  verdict: null as Verdict | null,
  resolution: null as Resolution | null,
  tally: "" as string,
});

export function tally(votes: Vote[]): Verdict {
  const yes = votes.filter((v) => v === "approve").length;
  const no = votes.filter((v) => v === "reject").length;
  if (yes >= 2) return "approve";
  if (no >= 2) return "reject";
  return "deadlock";
}

function begin(proposal: string) {
  magi.proposal = proposal.trim();
  magi.code += 1 + Math.floor(Math.random() * 7);
  magi.phase = "deliberating";
  magi.verdict = null;
  magi.resolution = null;
  magi.results = {};
  magi.tally = "";
  magi.startedAt = performance.now();
  magi.endedAt = 0;
  for (const u of UNIT_ORDER) magi.units[u] = "thinking";
}

function finish(id: number, verdict: Verdict, resolution: Resolution | null) {
  if (id !== runId) return;
  magi.verdict = verdict;
  magi.resolution = resolution;
  magi.endedAt = performance.now();
  magi.phase = "resolved";
  magi.step = "";
}

export async function submit(proposal: string) {
  const id = ++runId;
  begin(proposal);
  if (!conns.loaded) await refresh().catch(() => {});
  if (anyLinked()) return live(id);
  return demo(id);
}

// ---------- DEMO ----------
async function demo(id: number) {
  magi.mode = "DEMO";
  magi.step = "ROUND 1 · ANSWER";
  const sc = SCENARIOS[settings.scenario];
  await Promise.all(
    UNIT_ORDER.map(
      (u) =>
        new Promise<void>((res) =>
          setTimeout(() => {
            if (id !== runId) return res();
            const s = sc.units[u];
            magi.units[u] = s.vote;
            magi.results[u] = { unit: u, ...s, model: "DEMO SCRIPT" };
            res();
          }, sc.units[u].thinkMs),
        ),
    ),
  );
  const v = tally(UNIT_ORDER.map((u) => sc.units[u].vote));
  magi.tally = v === "approve" ? "2–1" : "";
  finish(id, v, v === "deadlock" ? null : sc.resolution);
}

// ---------- LIVE ----------
async function live(id: number) {
  magi.mode = "LIVE";
  magi.step = "ROUND 1 · ANSWER";
  const t0 = performance.now();
  const r1: Partial<Record<UnitId, Round1 & { ms: number }>> = {};
  const errors: Partial<Record<UnitId, string>> = {};

  const connFor = (u: UnitId) => conns.list.find((c) => c.id === unitCfg[u].connectionId);
  const modelLabel = (u: UnitId) => {
    const c = connFor(u);
    return c ? `${c.name} / ${unitCfg[u].model || "DEFAULT"}` : "NOT LINKED";
  };

  await Promise.all(
    UNIT_ORDER.map(async (u) => {
      const c = connFor(u);
      if (!c) {
        errors[u] = "UNIT NOT LINKED TO AN AI";
        magi.units[u] = "none";
        return;
      }
      try {
        const res = await round1(c, unitCfg[u].model, unitCfg[u].persona, magi.proposal);
        if (id !== runId) return;
        r1[u] = { ...res, ms: performance.now() - t0 };
        magi.units[u] = res.answer ? "voting" : "none";
        if (!res.answer) errors[u] = "DECLINED TO ANSWER";
      } catch (e) {
        if (id !== runId) return;
        errors[u] = String((e as Error).message ?? e).slice(0, 300);
        magi.units[u] = "none";
      }
    }),
  );
  if (id !== runId) return;

  const answered = UNIT_ORDER.filter((u) => r1[u]?.answer);
  const letters = ["A", "B", "C"];
  const shuffled = [...answered].sort(() => Math.random() - 0.5);
  const letterOf = Object.fromEntries(shuffled.map((u, i) => [u, letters[i]])) as Partial<Record<UnitId, string>>;
  const candidates = shuffled.map((u, i) => ({ letter: letters[i], text: r1[u]!.answer! }));
  const endorse: Partial<Record<UnitId, { letter: string | null; reason: string }>> = {};

  if (answered.length >= 2) {
    magi.step = "ROUND 2 · CROSS-VOTE";
    await Promise.all(
      answered.map(async (u) => {
        try {
          const v = await round2(connFor(u)!, unitCfg[u].model, unitCfg[u].persona, magi.proposal, candidates);
          endorse[u] = { letter: v.endorse, reason: v.reason };
        } catch (e) {
          errors[u] = String((e as Error).message ?? e).slice(0, 300);
          endorse[u] = { letter: null, reason: "" };
        }
      }),
    );
  }
  if (id !== runId) return;

  const counts: Record<string, number> = {};
  for (const u of answered) {
    const l = endorse[u]?.letter;
    if (l) counts[l] = (counts[l] ?? 0) + 1;
  }
  const winner = Object.entries(counts).find(([, n]) => n >= 2)?.[0] ?? null;

  for (const u of UNIT_ORDER) {
    const a = r1[u];
    const e = endorse[u];
    const vote: Vote = !a?.answer || !e?.letter ? "none" : winner && e.letter === winner ? "approve" : "reject";
    magi.units[u] = vote;
    const log = [
      ...(a?.reasoning ?? []).map((s) => `· ${s.toUpperCase()}`),
      ...(a?.answer ? [`OWN ANSWER FILED AS [${letterOf[u]}]`] : []),
      ...(e ? [`VOTE → ${e.letter ? `[${e.letter}]` : "NONE"}${e.reason ? ` · ${e.reason.toUpperCase()}` : ""}`] : []),
      ...(errors[u] ? [`ERROR · ${errors[u]}`] : []),
    ];
    magi.results[u] = {
      unit: u,
      vote,
      confidence: a?.confidence ?? 0,
      log,
      answer: a?.answer ?? "—",
      thinkMs: performance.now() - t0,
      model: modelLabel(u),
      error: errors[u],
    };
  }

  if (!winner) return finish(id, "deadlock", null);
  const n = counts[winner];
  magi.tally = n === 3 ? "3–0" : "2–1";
  finish(id, "approve", {
    headlineJp: n === 3 ? "全会一致" : "多数決",
    headline: n === 3 ? "UNANIMOUS" : "MAJORITY",
    body: candidates.find((c) => c.letter === winner)!.text,
  });
}

export function reset() {
  runId++;
  magi.phase = "idle";
  magi.verdict = null;
  magi.resolution = null;
  magi.results = {};
  magi.step = "";
  for (const u of UNIT_ORDER) magi.units[u] = "idle";
}

export const unitLabel = (u: UnitId) => `${UNITS[u].name}·${UNITS[u].num}`;
