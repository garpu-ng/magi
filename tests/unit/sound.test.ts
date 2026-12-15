import { readFileSync } from "node:fs";
import { describe, it, expect, beforeEach } from "vitest";
import { cuesFor, configure, play, played, type SoundSnapshot } from "../../src/lib/sound";

const base = (o: Partial<SoundSnapshot> = {}): SoundSnapshot => ({
  phase: "idle",
  stage: "",
  units: { melchior: "idle", balthasar: "idle", casper: "idle" },
  locked: { melchior: false, balthasar: false, casper: false },
  verdict: null,
  ...o,
});

describe("sound cues", () => {
  it("plays submit when a deliberation starts", () => {
    expect(cuesFor(base(), base({ phase: "deliberating" }))).toEqual(["submit"]);
  });

  it("plays stage, unit and lock during a deliberation", () => {
    const a = base({ phase: "deliberating", stage: "answer:0", units: { melchior: "thinking", balthasar: "thinking", casper: "thinking" } });
    const b = base({
      phase: "deliberating",
      stage: "vote:0",
      units: { melchior: "waiting", balthasar: "thinking", casper: "thinking" },
      locked: { melchior: false, balthasar: true, casper: false },
    });
    expect(cuesFor(a, b).sort()).toEqual(["lock", "stage", "unit"]);
  });

  it("maps each verdict to its cue", () => {
    const d = base({ phase: "deliberating" });
    expect(cuesFor(d, base({ phase: "resolved", verdict: "approve" }))).toEqual(["approve"]);
    expect(cuesFor(d, base({ phase: "resolved", verdict: "vetoed" }))).toEqual(["reject"]);
    expect(cuesFor(d, base({ phase: "resolved", verdict: "cancelled" }))).toEqual(["cancel"]);
    expect(cuesFor(d, base({ phase: "resolved", verdict: "deadlock" }))).toEqual(["alarm"]);
  });

  describe("switches", () => {
    beforeEach(() => {
      played.length = 0;
    });
    it("is silent when muted", () => {
      configure({ enabled: false, calm: false });
      play("approve");
      expect(played).toEqual([]);
    });
    it("calm mode drops the chatter-like cues but keeps results", () => {
      configure({ enabled: true, calm: true });
      play("lock");
      play("stage");
      play("approve");
      expect(played).toEqual(["approve"]);
      configure({ enabled: true, calm: false });
    });
    it("defaults to 20 % volume", () => {
      const src = readFileSync(new URL("../../src/lib/settings.svelte.ts", import.meta.url), "utf8");
      expect(src).toContain('volume: load("magi.volume", 0.2)');
    });
  });
});
