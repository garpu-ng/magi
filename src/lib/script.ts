/*
 * Scripted content for prototype v1. No real AI is called: whatever the user types,
 * the MAGI always reach the same resolution. Replace `ScriptedBackend` in
 * ./backend.ts with a real model backend later; this file then becomes test data.
 */
export type UnitId = "melchior" | "balthasar" | "casper";
export type Vote = "approve" | "reject" | "none";

export interface UnitDef {
  id: UnitId;
  name: string;
  num: number;
  persona: string; // English role label
  personaJp: string;
  model: string; // placeholder until real models are wired in
}

export const UNITS: Record<UnitId, UnitDef> = {
  melchior: { id: "melchior", name: "MELCHIOR", num: 1, persona: "SCIENTIST", personaJp: "科学者", model: "SCRIPTED-A" },
  balthasar: { id: "balthasar", name: "BALTHASAR", num: 2, persona: "MOTHER", personaJp: "母", model: "SCRIPTED-B" },
  casper: { id: "casper", name: "CASPER", num: 3, persona: "WOMAN", personaJp: "女", model: "SCRIPTED-C" },
};

export const UNIT_ORDER: UnitId[] = ["balthasar", "casper", "melchior"];

export interface UnitScript {
  thinkMs: number;
  vote: Vote;
  confidence: number;
  log: string[]; // reasoning stream, typed on in the unit detail panel
  answer: string; // the unit's own (hidden) answer
}

export interface Scenario {
  id: "nominal" | "deadlock";
  label: string;
  units: Record<UnitId, UnitScript>;
  /** Agreed answer shown as the main output when a majority exists. */
  resolution: { headlineJp: string; headline: string; body: string };
}

const NOMINAL: Scenario = {
  id: "nominal",
  label: "NOMINAL",
  units: {
    melchior: {
      thinkMs: 2600,
      vote: "approve",
      confidence: 0.87,
      log: [
        "PARSE PROPOSAL ............ OK",
        "TOKENISE / ENTROPY ........ 3.71",
        "EVIDENCE SEARCH ........... 12 SOURCES",
        "CONTRADICTIONS ............ NONE",
        "FAILURE MODES ............. 2 (BOUNDED)",
        "EXPECTED VALUE ............ POSITIVE",
      ],
      answer: "Proceed. The evidence supports it and the known risks are bounded.",
    },
    balthasar: {
      thinkMs: 3500,
      vote: "approve",
      confidence: 0.74,
      log: [
        "PARSE PROPOSAL ............ OK",
        "PEOPLE AFFECTED ........... ESTIMATED",
        "HARM SCAN ................. LOW",
        "REVERSIBILITY ............. HIGH",
        "LONG-TERM WELLBEING ....... NEUTRAL+",
        "SAFEGUARDS ................ REQUIRED",
      ],
      answer: "Proceed, but keep someone in the loop who can stop it.",
    },
    casper: {
      thinkMs: 4700,
      vote: "reject",
      confidence: 0.61,
      log: [
        "PARSE PROPOSAL ............ OK",
        "GUT CHECK ................. UNEASY",
        "DESIRE / OBLIGATION ....... 0.38",
        "SELF-CONSISTENCY .......... DIVERGENT",
        "OVERRIDE REQUEST .......... DENIED",
        "DISSENT ................... LOGGED",
      ],
      answer: "No. I can't say why yet, but I don't want this.",
    },
  },
  resolution: {
    headlineJp: "承認",
    headline: "APPROVED",
    body: "PROCEED. THE PROPOSAL IS ACCEPTED BY A 2–1 MAJORITY. ACT WITHIN THE STATED LIMITS, KEEP A HUMAN ABLE TO HALT IT, AND REPORT BACK. ONE DISSENT IS ON RECORD.",
  },
};

const DEADLOCK: Scenario = {
  id: "deadlock",
  label: "DEADLOCK TEST",
  units: {
    melchior: { ...NOMINAL.units.melchior },
    balthasar: {
      thinkMs: 5200,
      vote: "none",
      confidence: 0,
      log: ["PARSE PROPOSAL ............ OK", "HARM SCAN ................. UNDEFINED", "RECURSION DEPTH ........... EXCEEDED", "NO ANSWER"],
      answer: "—",
    },
    casper: {
      thinkMs: 5600,
      vote: "none",
      confidence: 0,
      log: ["PARSE PROPOSAL ............ OK", "GUT CHECK ................. NO SIGNAL", "SELF-CONSISTENCY .......... LOST", "NO ANSWER"],
      answer: "—",
    },
  },
  resolution: NOMINAL.resolution,
};

export const SCENARIOS = { nominal: NOMINAL, deadlock: DEADLOCK } as const;
export type ScenarioId = keyof typeof SCENARIOS;
