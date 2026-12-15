/* Human-readable and machine-readable exports of a deliberation. Pure, unit-tested. */
import type { DeliberationRecord, RoundKind } from "./engine";
import { fmtUsd } from "./pricing";

const NAME: Record<string, string> = { melchior: "MELCHIOR-1", balthasar: "BALTHASAR-2", casper: "CASPER-3" };
const VERDICT = { approve: "RESOLVED", deadlock: "DEADLOCK", vetoed: "VETOED", cancelled: "CANCELLED" } as const;
const PROTO = { quick: "quick (answer, vote)", debate: "debate (answer, critique, revise, vote)", deep: "deep (two critique rounds)" } as const;
const RULE = { majority: "majority 2 of 3", unanimous: "unanimous", weighted: "confidence-weighted" } as const;

export interface TurnMeta {
  at: number;
  code: number;
  mode: "LIVE" | "DEMO";
  council: { id: string; name: string };
}

const quote = (s: string) =>
  s
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n");

export function turnMarkdown(r: DeliberationRecord, m: TurnMeta, opts: { full?: boolean } = { full: true }) {
  const o = r.outcome;
  const out: string[] = [];
  out.push(`## ${VERDICT[o.verdict]}${o.tally ? ` ${o.tally}` : ""} · CODE ${m.code}`);
  out.push("");
  out.push(`**Proposal**`);
  out.push("");
  out.push(quote(r.proposal || "(empty)"));
  out.push("");
  if (o.final) {
    out.push("**Resolution**");
    out.push("");
    out.push(o.final);
    out.push("");
  } else {
    out.push(`**No resolution.** ${o.note}`);
    out.push("");
  }
  if (o.veto.length) {
    out.push("**Veto**");
    out.push("");
    for (const v of o.veto) out.push(`- ${NAME[v.unit]}: ${v.reason}`);
    out.push("");
  }
  if (o.verdict === "approve" && o.minority.length) {
    out.push("**Internal conflict (dissenting facet)**");
    out.push("");
    for (const d of o.minority) out.push(`- ${NAME[d.unit]}: ${d.reason}`);
    out.push("");
  }
  out.push(
    `*${new Date(m.at).toISOString().replace("T", " ").slice(0, 16)} UTC · council ${m.council.name} · ${PROTO[r.rules.protocol]} · ${RULE[r.rules.rule]}${r.rules.veto ? " · veto on" : ""} · ${m.mode} · ${(r.ms / 1000).toFixed(1)} s · ${r.usage.input + r.usage.output} tokens · ${r.costKnown ? fmtUsd(r.cost) : "cost n/a"}*`,
  );
  if (!opts.full) return out.join("\n");

  out.push("");
  out.push("### Units");
  out.push("");
  for (const u of r.units) {
    const p = r.positions[u.id];
    const b = r.ballots[u.id];
    out.push(`#### ${NAME[u.id]} · ${u.model}`);
    out.push("");
    if (r.errors[u.id] && !p?.answer) out.push(`Error: ${r.errors[u.id]}`);
    if (p?.answer) {
      const first = r.initial[u.id];
      if (first?.answer && first.answer !== p.answer) {
        out.push("First answer:");
        out.push("");
        out.push(quote(first.answer));
        out.push("");
        out.push(`Revised answer${p.response ? ` (${p.response})` : ""}:`);
      } else out.push(`Answer (confidence ${p.confidence.toFixed(2)}):`);
      out.push("");
      out.push(quote(p.answer));
    }
    const crit = r.critiques.filter((c) => c.by === u.id);
    if (crit.length) {
      out.push("");
      out.push("Critiques written:");
      for (const c of crit) out.push(`- round ${c.round}, of ${NAME[c.of]}: ${c.text}`);
    }
    if (b) {
      out.push("");
      out.push(`Vote: ${b.endorse ? NAME[b.endorse] : "none"}${b.reason ? ` · ${b.reason}` : ""}${b.veto ? ` · VETO: ${b.veto}` : ""}`);
    }
    out.push("");
  }
  return out.join("\n");
}

export function sessionMarkdown(title: string, turns: { record: DeliberationRecord; meta: TurnMeta }[]) {
  return [`# MAGI · ${title}`, "", ...turns.map((t, i) => `${turns.length > 1 ? `\n---\n\n*Turn ${i + 1} of ${turns.length}*\n\n` : ""}${turnMarkdown(t.record, t.meta)}`)].join("\n");
}

export function recordJson(payload: unknown) {
  return JSON.stringify({ magiRecord: 1, exportedAt: new Date().toISOString(), ...(payload as object) }, null, 2);
}

export const STAGE_LABEL: Record<RoundKind, { jp: string; en: string }> = {
  answer: { jp: "回答", en: "ANSWER" },
  critique: { jp: "批評", en: "CRITIQUE" },
  revise: { jp: "修正", en: "REVISE" },
  vote: { jp: "投票", en: "VOTE" },
  synthesis: { jp: "統合", en: "SYNTHESIS" },
};
