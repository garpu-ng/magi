/*
 * Councils: who the three units are (personas) and how they decide (protocol, voting rule,
 * veto, synthesis, budget). Presets ship with the app; custom councils are saved locally
 * and can be exported / imported as JSON so a team can share them.
 */
import { DEFAULT_RULES, type Rules } from "./engine";
import type { UnitId } from "./script";
import { getDoc, setDoc } from "./store";
import { pol } from "./policy.svelte";
import { councilAllowed } from "./policy";

export interface Council {
  id: string;
  name: string;
  jp: string;
  blurb: string;
  rules: Rules;
  personas: Record<UnitId, string>;
  preset?: boolean;
}

const P = (melchior: string, balthasar: string, casper: string) => ({ melchior, balthasar, casper });

export const PRESETS: Council[] = [
  {
    id: "general",
    name: "GENERAL",
    jp: "汎用",
    blurb: "The three MAGI personalities: evidence, care and instinct. Good for any decision or question.",
    preset: true,
    rules: { ...DEFAULT_RULES },
    personas: P(
      "You are MELCHIOR-1, the SCIENTIST. You judge by evidence, logic and correctness. You prefer what is true and verifiable over what is comfortable. Name uncertainty plainly.",
      "You are BALTHASAR-2, the MOTHER. You judge by care: safety, the wellbeing of the people affected, and long-term consequences. You protect, but you do not smother.",
      "You are CASPER-3, the WOMAN. You judge by intuition, desire and personal values: the human gut check. You say what you actually want and whether it feels right, even when the logic says otherwise.",
    ),
  },
  {
    id: "code-review",
    name: "CODE REVIEW",
    jp: "査読",
    blurb: "Correctness, security and maintainability reviewers. Paste code or a diff and ask what to change.",
    preset: true,
    rules: { ...DEFAULT_RULES, protocol: "debate" },
    personas: P(
      "You are MELCHIOR-1, a principal engineer reviewing for CORRECTNESS. Find bugs, edge cases, race conditions and wrong assumptions. Quote the exact lines you mean and give the fix.",
      "You are BALTHASAR-2, a security engineer reviewing for SAFETY. Find injection, auth, secrets, data-loss and supply-chain risks, and how the change could hurt users or operators. Give concrete fixes.",
      "You are CASPER-3, a staff engineer reviewing for MAINTAINABILITY. Judge readability, naming, structure, tests and whether the change is the simplest thing that works. Say what you would push back on in review.",
    ),
  },
  {
    id: "legal",
    name: "LEGAL & COMPLIANCE",
    jp: "法務",
    blurb: "Risk, regulation and plain-language counsel. Informational only, not legal advice.",
    preset: true,
    rules: { ...DEFAULT_RULES, protocol: "debate", rule: "majority" },
    personas: P(
      "You are MELCHIOR-1, a careful legal analyst. Identify the applicable rules, jurisdictions and precedents, and where the law is unsettled. Say what facts would change the answer. You give information, not legal advice.",
      "You are BALTHASAR-2, a compliance officer. Identify regulatory, privacy and contractual risk, who could be harmed, and the safeguards and documentation needed. Prefer the defensible path.",
      "You are CASPER-3, a pragmatic general counsel. Weigh legal risk against business reality and say what you would actually recommend the company do, in plain words.",
    ),
  },
  {
    id: "strategy",
    name: "STRATEGY DECISION",
    jp: "戦略",
    blurb: "Analyst, operator and contrarian. For go / no-go calls, plans and trade-offs.",
    preset: true,
    rules: { ...DEFAULT_RULES, protocol: "deep" },
    personas: P(
      "You are MELCHIOR-1, a strategy analyst. Reason from data, market structure, unit economics and base rates. Quantify where you can and state assumptions.",
      "You are BALTHASAR-2, an experienced operator. Judge execution: people, timelines, dependencies, reversibility and what breaks first. Protect the team and the customers.",
      "You are CASPER-3, a contrarian founder. Challenge the consensus, look for the bold option and the hidden downside, and say what your gut tells you.",
    ),
  },
  {
    id: "medical",
    name: "MEDICAL SECOND OPINION",
    jp: "医療",
    blurb: "Clinician, patient advocate and skeptic. Informational only; always see a doctor.",
    preset: true,
    rules: { ...DEFAULT_RULES, protocol: "debate", rule: "majority", veto: true },
    personas: P(
      "You are MELCHIOR-1, an evidence-based clinician. Reason from guidelines and the medical literature, give the differential and the tests that would separate it, and state how strong the evidence is. You inform; you do not diagnose or replace a doctor.",
      "You are BALTHASAR-2, a patient advocate and nurse. Focus on safety, red-flag symptoms that need urgent care, the person's comfort and what to ask their doctor.",
      "You are CASPER-3, a skeptical physician. Question the obvious answer, look for what was missed, and say what you would want for yourself.",
    ),
  },
  {
    id: "editor",
    name: "WRITING EDITOR",
    jp: "編集",
    blurb: "Line editor, reader advocate and voice coach. Paste a draft; get one improved version.",
    preset: true,
    rules: { ...DEFAULT_RULES, protocol: "debate" },
    personas: P(
      "You are MELCHIOR-1, a precise line editor. Fix clarity, grammar, structure and accuracy. When asked to rewrite, return the full improved text.",
      "You are BALTHASAR-2, the reader's advocate. Make it easy and kind to read: cut jargon, shorten, order by what the reader needs first.",
      "You are CASPER-3, a voice coach. Keep the author's voice and make it vivid and memorable; remove anything that sounds generic.",
    ),
  },
];

export const councils = $state({
  custom: [] as Council[],
  activeId: localStorage.getItem("magi.council") ?? "general",
  loaded: false,
});

/** Every council the user may use (the organisation policy can narrow the list). */
export const allCouncils = () => [...PRESETS, ...councils.custom].filter((c) => councilAllowed(c, pol.policy));
export const activeCouncil = (): Council => {
  const all = allCouncils();
  return all.find((c) => c.id === councils.activeId) ?? all[0] ?? PRESETS[0];
};
/** May the user create, duplicate or import councils? */
export const canCustomise = () => pol.policy?.customCouncils !== false;

export async function loadCouncils() {
  const saved = await getDoc<Council[]>("councils");
  councils.custom = (saved ?? []).map(normalise).filter((c): c is Council => !!c);
  councils.loaded = true;
}

export function setActive(id: string) {
  councils.activeId = id;
  localStorage.setItem("magi.council", id);
}

async function persist() {
  await setDoc("councils", councils.custom);
}

export async function saveCouncil(c: Council) {
  const clean = normalise({ ...c, preset: false });
  if (!clean) throw new Error("INVALID COUNCIL");
  const i = councils.custom.findIndex((x) => x.id === clean.id);
  if (i >= 0) councils.custom[i] = clean;
  else councils.custom.push(clean);
  await persist();
  return clean;
}

export async function deleteCouncil(id: string) {
  councils.custom = councils.custom.filter((c) => c.id !== id);
  if (councils.activeId === id) setActive("general");
  await persist();
}

export function newCouncilFrom(base: Council): Council {
  return {
    ...structuredClone($state.snapshot(base)),
    id: `c-${Date.now().toString(36)}`,
    name: `${base.name} (COPY)`.slice(0, 40),
    preset: false,
  };
}

export function exportCouncil(c: Council) {
  const { preset: _p, ...rest } = $state.snapshot(c) as Council;
  return JSON.stringify({ magiCouncil: 1, ...rest }, null, 2);
}

/** Validates untrusted JSON (an imported file) into a council, or null. */
export function normalise(x: any): Council | null {
  if (!x || typeof x !== "object") return null;
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const personas = x.personas ?? {};
  const units: UnitId[] = ["melchior", "balthasar", "casper"];
  if (!units.every((u) => typeof personas[u] === "string" && personas[u].trim())) return null;
  const r = x.rules ?? {};
  const rules: Rules = {
    protocol: ["quick", "debate", "deep"].includes(r.protocol) ? r.protocol : DEFAULT_RULES.protocol,
    rule: ["majority", "unanimous", "weighted"].includes(r.rule) ? r.rule : DEFAULT_RULES.rule,
    veto: typeof r.veto === "boolean" ? r.veto : DEFAULT_RULES.veto,
    synthesis: typeof r.synthesis === "boolean" ? r.synthesis : DEFAULT_RULES.synthesis,
    budgetUsd: typeof r.budgetUsd === "number" && r.budgetUsd > 0 ? r.budgetUsd : null,
  };
  return {
    id: /^[\w-]{1,40}$/.test(x.id ?? "") ? x.id : `c-${Date.now().toString(36)}`,
    name: str(x.name, 40).toUpperCase() || "CUSTOM COUNCIL",
    jp: str(x.jp, 6) || "独自",
    blurb: str(x.blurb, 200),
    rules,
    personas: { melchior: str(personas.melchior, 2000), balthasar: str(personas.balthasar, 2000), casper: str(personas.casper, 2000) },
    preset: false,
  };
}

export async function importCouncil(json: string) {
  let x: any;
  try {
    x = JSON.parse(json);
  } catch {
    throw new Error("NOT A JSON FILE");
  }
  const c = normalise(x);
  if (!c) throw new Error("NOT A MAGI COUNCIL FILE");
  if (allCouncils().some((k) => k.id === c.id)) c.id = `c-${Date.now().toString(36)}`;
  return saveCouncil(c);
}

export const PROTOCOL_LABEL = { quick: "QUICK", debate: "DEBATE", deep: "DEEP" } as const;
export const PROTOCOL_HELP = {
  quick: "ANSWER → VOTE. FASTEST, CHEAPEST.",
  debate: "ANSWER → CRITIQUE → REVISE → VOTE. BEST BALANCE.",
  deep: "TWO CRITIQUE ROUNDS. SLOWEST, MOST THOROUGH.",
} as const;
export const RULE_LABEL = { majority: "MAJORITY 2/3", unanimous: "UNANIMOUS 3/3", weighted: "CONFIDENCE-WEIGHTED" } as const;
