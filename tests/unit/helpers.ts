import type { Caller, EngineUnit } from "../../src/lib/engine";
import type { UnitId } from "../../src/lib/script";

export type Kind = "ANSWER" | "CRITIQUE" | "REVISE" | "VOTE" | "SYNTHESIS";

export const kindOf = (prompt: string) => (prompt.match(/\[MAGI ROUND: (\w+)\]/)?.[1] ?? "?") as Kind;

/** Letter of the candidate whose text contains `needle`, from a vote/critique prompt. */
export function letterOf(prompt: string, needle: string): string | null {
  const re = /\[([ABC])\]\n([\s\S]*?)(?=\n\n\[[ABC]\]\n|\n\nVote for|\n\nReview each|$)/g;
  for (let m; (m = re.exec(prompt)); ) if (m[2].includes(needle)) return m[1];
  return null;
}

export type Script = (kind: Kind, prompt: string, call: number) => string | Error | Promise<string | Error>;

export function unit(id: UnitId, script: Script, opts: { price?: { in: number; out: number } | null; tokens?: [number, number] } = {}) {
  const calls: { kind: Kind; prompt: string; system: string }[] = [];
  const call: Caller = async (req) => {
    const prompt = req.messages.at(-1)!.content;
    const kind = kindOf(prompt);
    calls.push({ kind, prompt, system: req.system });
    if (req.signal.aborted) throw new DOMException("CANCELLED", "AbortError");
    const out = await script(kind, prompt, calls.length);
    if (out instanceof Error) throw out;
    req.onText(out);
    const [i, o] = opts.tokens ?? [1000, 200];
    return { text: out, usage: { input: i, output: o }, stop: "end" };
  };
  const u: EngineUnit = {
    id,
    label: id.toUpperCase(),
    persona: `You are ${id}.`,
    model: `mock/${id}`,
    price: opts.price === undefined ? { in: 1, out: 5 } : opts.price,
    call,
  };
  return { u, calls };
}

export const pos = (answer: string | null, confidence = 0.8, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ answer, reasoning: ["STEP ONE", "STEP TWO"], confidence, ...extra });

export const ballot = (endorse: string | null, reason = "best", veto: string | null = null) => JSON.stringify({ endorse, reason, veto });

/** Deterministic: identity order, so letters follow the unit order given. */
export const fixed = () => 0.999;
