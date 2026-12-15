/*
 * DEMO mode: no AI linked. Scripted units run through the real engine (same rounds,
 * streaming and voting), so the demo shows exactly how a live council behaves,
 * and always reaches the same resolution whatever is typed.
 */
import type { Caller, EngineUnit, Rules } from "./engine";
import { SCENARIOS, UNITS, type ScenarioId, type UnitId } from "./script";

const ROUND = (prompt: string) => prompt.match(/\[MAGI ROUND: (\w+)\]/)?.[1] ?? "";

function letterFor(prompt: string, text: string): string | null {
  const re = /\[([ABC])\]\n([\s\S]*?)(?=\n\n\[[ABC]\]\n|\n\nVote for|$)/g;
  for (let m; (m = re.exec(prompt)); ) if (m[2].trim().startsWith(text.slice(0, 40))) return m[1];
  return null;
}

function stream(text: string, ms: number, onText: (t: string) => void, signal: AbortSignal) {
  return new Promise<void>((res, rej) => {
    const steps = Math.max(1, Math.min(60, Math.floor(ms / 50)));
    let i = 0;
    const tick = () => {
      if (signal.aborted) return rej(new DOMException("CANCELLED", "AbortError"));
      i++;
      onText(text.slice(0, Math.ceil((text.length * i) / steps)));
      if (i >= steps) res();
      else setTimeout(tick, ms / steps);
    };
    setTimeout(tick, ms / steps);
  });
}

export const DEMO_RULES: Rules = { protocol: "quick", rule: "majority", veto: false, synthesis: true, budgetUsd: null };

export function demoUnits(scenarioId: ScenarioId, personas: Record<UnitId, string>): EngineUnit[] {
  const sc = SCENARIOS[scenarioId];
  // nominal: MELCHIOR and BALTHASAR back MELCHIOR's answer, CASPER dissents
  const choice: Record<UnitId, UnitId> = { melchior: "melchior", balthasar: "melchior", casper: "casper" };
  return (["melchior", "balthasar", "casper"] as UnitId[]).map((id) => {
    const s = sc.units[id];
    const call: Caller = async (req) => {
      const prompt = req.messages[req.messages.length - 1].content;
      const round = ROUND(prompt);
      let text: string;
      let ms: number;
      if (round === "ANSWER") {
        text = JSON.stringify({ answer: s.vote === "none" ? null : s.answer, reasoning: s.log, confidence: s.confidence }, null, 1);
        ms = s.thinkMs;
      } else if (round === "VOTE") {
        const target = sc.units[choice[id]].answer;
        text = JSON.stringify({ endorse: letterFor(prompt, target), reason: id === "casper" ? "My own answer. I still don't want this." : "Sound, bounded and reversible." });
        ms = 900 + (id === "casper" ? 700 : 0);
      } else {
        text = sc.resolution.body;
        ms = 1600;
      }
      await stream(text, ms, req.onText, req.signal);
      return { text, usage: { input: 0, output: 0 }, stop: "end" };
    };
    return {
      id,
      label: `${UNITS[id].name}-${UNITS[id].num}`,
      persona: personas[id],
      model: "DEMO SCRIPT",
      price: { in: 0, out: 0 },
      call,
    };
  });
}
