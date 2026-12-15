import { describe, expect, it } from "vitest";
import { decide, deliberate, DEFAULT_RULES, parseBallot, parseCritiques, parsePosition, type Rules } from "../../src/lib/engine";
import { ballot, letterOf, pos, unit, type Script } from "./helpers";

const quick: Rules = { ...DEFAULT_RULES, protocol: "quick", synthesis: false, veto: false };

/** Each unit answers `answers[id]` and votes for the answer containing `votes[id]`. */
function council(answers: Record<string, string | null>, votes: Record<string, string | null>, extra: Partial<Record<string, Script>> = {}) {
  const mk = (id: "melchior" | "balthasar" | "casper") =>
    unit(id, (kind, prompt) => {
      if (extra[id]) {
        const r = extra[id]!(kind, prompt, 0);
        if (r !== "") return r;
      }
      if (kind === "ANSWER") return pos(answers[id]);
      if (kind === "VOTE") return ballot(votes[id] ? letterOf(prompt, votes[id]!) : null, `because ${id}`);
      if (kind === "CRITIQUE") return JSON.stringify({ critiques: { A: "weak", B: "weak", C: "weak" } });
      if (kind === "REVISE") return pos(answers[id], 0.9, { changed: false, response: "kept" });
      return `FINAL by ${id}`;
    });
  return [mk("melchior"), mk("balthasar"), mk("casper")];
}

describe("parsing", () => {
  it("reads a structured position and clamps confidence", () => {
    const p = parsePosition('```json\n{"answer":"Yes","reasoning":["a","b"],"confidence":7}\n```');
    expect(p).toMatchObject({ answer: "Yes", reasoning: ["a", "b"], confidence: 1 });
  });
  it("keeps an unstructured reply as the answer", () => {
    expect(parsePosition("Just do it.").answer).toBe("Just do it.");
  });
  it("treats an empty answer as no answer", () => {
    expect(parsePosition('{"answer":"  ","confidence":0.2}').answer).toBeNull();
  });
  it("reads ballots, ignores invalid letters and null-ish vetoes", () => {
    expect(parseBallot('{"endorse":"b","reason":"x","veto":"none"}', ["A", "B"])).toEqual({ letter: "B", reason: "x", veto: null });
    expect(parseBallot('{"endorse":"C","reason":"x"}', ["A", "B"]).letter).toBeNull();
    expect(parseBallot("I pick B.", ["A", "B"]).letter).toBe("B");
    expect(parseBallot('{"endorse":null,"veto":"Unsafe advice"}', ["A"]).veto).toBe("Unsafe advice");
  });
  it("reads critiques keyed by letter", () => {
    expect(parseCritiques('{"critiques":{"A":"Wrong date.","B":"Fine"}}', ["A", "B"])).toEqual({ A: "Wrong date.", B: "Fine" });
  });
});

describe("decide", () => {
  const P = { melchior: { answer: "m", reasoning: [], confidence: 0.9 }, balthasar: { answer: "b", reasoning: [], confidence: 0.6 }, casper: { answer: "c", reasoning: [], confidence: 0.3 } };
  const B = (endorse: "melchior" | "balthasar" | "casper" | null, veto: string | null = null) => ({ endorse, letter: null, reason: "", veto });

  it("majority: two endorsements win 2–1", () => {
    const t = decide({ melchior: B("melchior"), balthasar: B("melchior"), casper: B("casper") }, P, { rule: "majority", veto: false });
    expect(t).toMatchObject({ verdict: "approve", winner: "melchior", tally: "2–1" });
  });
  it("majority: three-way split deadlocks", () => {
    const t = decide({ melchior: B("melchior"), balthasar: B("balthasar"), casper: B("casper") }, P, { rule: "majority", veto: false });
    expect(t.verdict).toBe("deadlock");
  });
  it("unanimous needs all three", () => {
    expect(decide({ melchior: B("casper"), balthasar: B("casper"), casper: B("balthasar") }, P, { rule: "unanimous", veto: false }).verdict).toBe("deadlock");
    expect(decide({ melchior: B("casper"), balthasar: B("casper"), casper: B("casper") }, P, { rule: "unanimous", veto: false })).toMatchObject({ verdict: "approve", tally: "3–0" });
  });
  it("weighted: confident voters outweigh", () => {
    // melchior (0.9) + casper (0.3) back melchior = 1.2 of 1.8 > half
    const t = decide({ melchior: B("melchior"), balthasar: B("balthasar"), casper: B("melchior") }, P, { rule: "weighted", veto: false });
    expect(t).toMatchObject({ verdict: "approve", winner: "melchior" });
    // balthasar (0.6) + casper (0.3) = 0.9 of 1.8, not more than half
    const t2 = decide({ melchior: B("melchior"), balthasar: B("balthasar"), casper: B("balthasar") }, P, { rule: "weighted", veto: false });
    expect(t2.verdict).toBe("deadlock");
  });
  it("a veto blocks even a unanimous vote, only when vetoes are allowed", () => {
    const ballots = { melchior: B("melchior"), balthasar: B("melchior"), casper: B("melchior", "harmful") };
    expect(decide(ballots, P, { rule: "majority", veto: true }).verdict).toBe("vetoed");
    expect(decide(ballots, P, { rule: "majority", veto: false }).verdict).toBe("approve");
  });
  it("fewer than two answers deadlocks", () => {
    expect(decide({}, { melchior: P.melchior }, { rule: "majority", veto: false })).toMatchObject({ verdict: "deadlock", note: "ONLY ONE UNIT ANSWERED" });
  });
});

describe("deliberate", () => {
  it("quick protocol: 2–1 majority, dissent on record", async () => {
    const units = council({ melchior: "Answer M", balthasar: "Answer B", casper: "Answer C" }, { melchior: "Answer M", balthasar: "Answer M", casper: "Answer C" });
    const r = await deliberate({ proposal: "Q?", units: units.map((x) => x.u), rules: quick });
    expect(r.outcome).toMatchObject({ verdict: "approve", winner: "melchior", backers: ["melchior", "balthasar"], tally: "2–1", final: "Answer M" });
    expect(r.outcome.minority).toEqual([{ unit: "casper", reason: "because casper", answer: "Answer C" }]);
    expect(units[0].calls.map((c) => c.kind)).toEqual(["ANSWER", "VOTE"]);
  });

  it("anonymises: vote prompts carry letters, never unit names", async () => {
    const units = council({ melchior: "Answer M", balthasar: "Answer B", casper: "Answer C" }, { melchior: "Answer M", balthasar: "Answer M", casper: "Answer M" });
    await deliberate({ proposal: "Q?", units: units.map((x) => x.u), rules: quick });
    const vote = units[2].calls.find((c) => c.kind === "VOTE")!.prompt;
    expect(vote).toMatch(/\[A\]/);
    expect(vote).not.toMatch(/melchior|balthasar/i);
  });

  it("debate protocol runs critique and revise, revised answers are voted on", async () => {
    const units = council(
      { melchior: "Answer M", balthasar: "Answer B", casper: "Answer C" },
      { melchior: "Better B", balthasar: "Better B", casper: "Answer C" },
      {
        balthasar: (kind) => (kind === "REVISE" ? pos("Better B", 0.9, { changed: true, response: "fixed" }) : ""),
      },
    );
    const r = await deliberate({ proposal: "Q?", units: units.map((x) => x.u), rules: { ...quick, protocol: "debate" } });
    expect(units[0].calls.map((c) => c.kind)).toEqual(["ANSWER", "CRITIQUE", "REVISE", "VOTE"]);
    expect(r.initial.balthasar?.answer).toBe("Answer B");
    expect(r.positions.balthasar?.answer).toBe("Better B");
    expect(r.outcome).toMatchObject({ verdict: "approve", winner: "balthasar" });
    // each unit critiques the two others
    expect(r.critiques.length).toBe(6);
    // revise prompt for melchior contains the critiques it received
    expect(units[0].calls[2].prompt).toContain("weak");
  });

  it("deep protocol runs two critique rounds", async () => {
    const units = council({ melchior: "M", balthasar: "B", casper: "C" }, { melchior: "M", balthasar: "M", casper: "M" });
    await deliberate({ proposal: "Q?", units: units.map((x) => x.u), rules: { ...quick, protocol: "deep" } });
    expect(units[1].calls.map((c) => c.kind)).toEqual(["ANSWER", "CRITIQUE", "REVISE", "CRITIQUE", "REVISE", "VOTE"]);
  });

  it("synthesis: the winning author writes the final answer with objections", async () => {
    const units = council({ melchior: "Answer M", balthasar: "Answer B", casper: "Answer C" }, { melchior: "Answer M", balthasar: "Answer M", casper: "Answer C" });
    const r = await deliberate({ proposal: "Q?", units: units.map((x) => x.u), rules: { ...quick, synthesis: true } });
    expect(r.outcome.final).toBe("FINAL by melchior");
    const syn = units[0].calls.find((c) => c.kind === "SYNTHESIS")!.prompt;
    expect(syn).toContain("because casper");
    expect(units[1].calls.some((c) => c.kind === "SYNTHESIS")).toBe(false);
  });

  it("deadlock when two units fail; errors recorded, no vote held", async () => {
    const units = council({ melchior: "Answer M", balthasar: null, casper: "x" }, {}, { casper: (k) => (k === "ANSWER" ? new Error("HTTP 401: bad key") : "") });
    const r = await deliberate({ proposal: "Q?", units: units.map((x) => x.u), rules: quick });
    expect(r.outcome.verdict).toBe("deadlock");
    expect(r.errors).toMatchObject({ balthasar: "DECLINED TO ANSWER", casper: "HTTP 401: bad key" });
    expect(units[0].calls.map((c) => c.kind)).toEqual(["ANSWER"]);
  });

  it("one failed unit still allows a 2–0 decision under majority", async () => {
    const units = council({ melchior: "M", balthasar: "B", casper: "C" }, { melchior: "B", balthasar: "B" }, { casper: (k) => (k === "ANSWER" ? new Error("down") : "") });
    const r = await deliberate({ proposal: "Q?", units: units.map((x) => x.u), rules: quick });
    expect(r.outcome).toMatchObject({ verdict: "approve", winner: "balthasar", tally: "2–1" });
    expect(r.outcome.minority[0]).toMatchObject({ unit: "casper", reason: "down" });
  });

  it("veto stops the decision and records who and why", async () => {
    const units = council({ melchior: "M", balthasar: "B", casper: "C" }, { melchior: "M", balthasar: "M" }, { casper: (k) => (k === "VOTE" ? ballot(null, "no", "This would hurt people") : "") });
    const r = await deliberate({ proposal: "Q?", units: units.map((x) => x.u), rules: { ...quick, veto: true } });
    expect(r.outcome.verdict).toBe("vetoed");
    expect(r.outcome.veto).toEqual([{ unit: "casper", reason: "This would hurt people" }]);
  });

  it("tracks tokens and cost; unknown price makes cost unknown", async () => {
    const units = council({ melchior: "M", balthasar: "B", casper: "C" }, { melchior: "M", balthasar: "M", casper: "M" });
    const r = await deliberate({ proposal: "Q?", units: units.map((x) => x.u), rules: quick });
    // 6 calls x (1000 in, 200 out) at $1/$5 per M = 6 x 0.002
    expect(r.usage).toEqual({ input: 6000, output: 1200 });
    expect(r.cost).toBeCloseTo(0.012, 6);
    const free = units.map((x) => ({ ...x.u, price: null }));
    const r2 = await deliberate({ proposal: "Q?", units: free, rules: quick });
    expect(r2.cost).toBeNull();
    expect(r2.costKnown).toBe(false);
  });

  it("budget cap shortens the debate", async () => {
    const units = council({ melchior: "M", balthasar: "B", casper: "C" }, { melchior: "M", balthasar: "M", casper: "M" });
    const r = await deliberate({ proposal: "Q?", units: units.map((x) => x.u), rules: { ...quick, protocol: "debate", budgetUsd: 0.001 } });
    expect(units[0].calls.map((c) => c.kind)).toEqual(["ANSWER", "VOTE"]);
    expect(r.outcome.note).toContain("BUDGET");
  });

  it("cancel returns a cancelled record with what was done", async () => {
    const ctl = new AbortController();
    const units = council({ melchior: "M", balthasar: "B", casper: "C" }, {}, {
      melchior: (k) => {
        if (k === "CRITIQUE") ctl.abort();
        return "";
      },
    });
    const r = await deliberate({ proposal: "Q?", units: units.map((x) => x.u), rules: { ...quick, protocol: "debate" }, signal: ctl.signal });
    expect(r.outcome.verdict).toBe("cancelled");
    expect(r.positions.melchior?.answer).toBe("M");
  });

  it("follow-ups carry the earlier resolution as context", async () => {
    const units = council({ melchior: "M", balthasar: "B", casper: "C" }, { melchior: "M", balthasar: "M", casper: "M" });
    await deliberate({ proposal: "And then?", history: [{ proposal: "First?", answer: "First answer" }], units: units.map((x) => x.u), rules: quick });
    expect(units[0].calls[0].prompt).toContain("And then?");
  });

  it("streams text and stage progress to hooks", async () => {
    const units = council({ melchior: "M", balthasar: "B", casper: "C" }, { melchior: "M", balthasar: "M", casper: "M" });
    const stages: string[] = [];
    const texts = new Set<string>();
    await deliberate({
      proposal: "Q?",
      units: units.map((x) => x.u),
      rules: { ...quick, protocol: "debate", synthesis: true },
      hooks: { stage: (k, _r, i, n) => stages.push(`${k}${i}/${n}`), text: (u) => texts.add(u) },
    });
    expect(stages).toEqual(["answer1/5", "critique2/5", "revise3/5", "vote4/5", "synthesis5/5"]);
    expect(texts.size).toBe(3);
  });
});

describe("MAGI system prompt and answer length", () => {
  it("tells each brain who it is and how the MAGI decide", async () => {
    const [m] = council({ melchior: "Yes", balthasar: "Yes", casper: "No" }, { melchior: "Yes", balthasar: "Yes", casper: "No" });
    const { systemFor, MAGI_SYSTEM } = await import("../../src/lib/engine");
    const sys = systemFor({ ...m.u, label: "MELCHIOR-1" });
    expect(sys.startsWith("YOU ARE MELCHIOR-1.")).toBe(true);
    expect(sys).toContain(MAGI_SYSTEM);
    expect(MAGI_SYSTEM).toMatch(/Naoko Akagi/);
    expect(MAGI_SYSTEM).toMatch(/at least two of three/);
  });
  it("asks for brief answers by default and longer ones when set", async () => {
    const run = async (length?: "brief" | "detailed") => {
      const units = council({ melchior: "Yes", balthasar: "Yes", casper: "No" }, { melchior: "Yes", balthasar: "Yes", casper: "No" });
      await deliberate({ proposal: "Q", units: units.map((x) => x.u), rules: { ...quick, synthesis: true, ...(length ? { length } : {}) } });
      return units.flatMap((x) => x.calls);
    };
    const brief = await run();
    expect(brief.find((c) => c.kind === "ANSWER")!.prompt).toMatch(/BRIEF: at most 60 words/);
    expect(brief.find((c) => c.kind === "SYNTHESIS")!.prompt).toMatch(/BRIEF: at most 60 words/);
    const long = await run("detailed");
    expect(long.find((c) => c.kind === "ANSWER")!.prompt).toMatch(/DETAILED/);
  });
});
