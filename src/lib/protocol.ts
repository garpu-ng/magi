/*
 * The MAGI protocol for live models.
 * Round 1: each unit answers the proposal on its own, in its persona.
 * Round 2: each unit that answered sees all answers (anonymised, shuffled) and endorses one.
 * Two or more endorsements on the same answer = resolution. Fewer than two answers,
 * or no answer with two endorsements = deadlock.
 */
import { chat, extractJson } from "./llm";
import type { Connection } from "./connections.svelte";

export const PROTOCOL = `You are one of the three units of the MAGI, a council of three AIs that must reach a 2-of-3 decision.
Stay in your persona, but be genuinely helpful and accurate. Write plain text (no markdown) inside JSON strings.`;

export interface Round1 {
  answer: string | null;
  reasoning: string[];
  confidence: number;
}

export async function round1(c: Connection, model: string, persona: string, proposal: string): Promise<Round1> {
  if (!model.trim() && c.api !== "cli") throw new Error("NO MODEL SELECTED FOR THIS UNIT (SEE 接続 CONNECTIONS)");
  const user = `PROPOSAL:
${proposal || "(empty proposal)"}

Respond ONLY with a JSON object, no other text:
{"answer": string or null, "reasoning": [string], "confidence": number}
- "answer": your complete answer or decision on the proposal. Under 160 words unless it truly needs more. Use null only if you cannot or will not answer.
- "reasoning": 3 to 6 terse steps of how you got there, each under 9 words, written like a machine log.
- "confidence": 0 to 1.`;
  const text = await chat(c, model, `${persona}\n\n${PROTOCOL}`, user);
  const j = extractJson(text);
  if (!j) {
    const t = text.trim();
    return { answer: t || null, reasoning: ["RESPONSE NOT STRUCTURED", "RAW ANSWER KEPT"], confidence: 0.5 };
  }
  const answer = typeof j.answer === "string" && j.answer.trim() ? j.answer.trim() : null;
  const reasoning = Array.isArray(j.reasoning) ? j.reasoning.map((s: unknown) => String(s)).slice(0, 8) : [];
  const conf = Number(j.confidence);
  return { answer, reasoning, confidence: Number.isFinite(conf) ? Math.min(1, Math.max(0, conf)) : 0.5 };
}

export interface Round2 {
  endorse: string | null; // letter
  reason: string;
}

export async function round2(
  c: Connection,
  model: string,
  persona: string,
  proposal: string,
  candidates: { letter: string; text: string }[],
): Promise<Round2> {
  const list = candidates.map((x) => `[${x.letter}] ${x.text}`).join("\n\n");
  const letters = candidates.map((x) => `"${x.letter}"`).join(" | ");
  const user = `PROPOSAL:
${proposal || "(empty proposal)"}

CANDIDATE ANSWERS FROM THE THREE UNITS (anonymised; one of them is yours):
${list}

Vote for the single answer the MAGI should adopt as its resolution. You may vote for your own. Vote null only if no answer is acceptable at all.
Respond ONLY with JSON: {"endorse": ${letters} | null, "reason": string under 25 words}`;
  const text = await chat(c, model, `${persona}\n\n${PROTOCOL}`, user);
  const j = extractJson(text);
  const valid = new Set(candidates.map((x) => x.letter));
  let e: string | null = j && typeof j.endorse === "string" ? j.endorse.trim().toUpperCase().replace(/[^A-C]/g, "") : null;
  if (!j) e = text.match(/\b([ABC])\b/)?.[1] ?? null;
  return { endorse: e && valid.has(e) ? e : null, reason: typeof j?.reason === "string" ? j.reason : "" };
}
