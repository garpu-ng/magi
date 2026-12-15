/*
 * Cost estimates. Prices are US dollars per million tokens (input, output).
 * Built in: Anthropic first-party list prices (checked 2026-12). Local servers cost nothing.
 * Everything else shows tokens only unless the user enters a price for that unit.
 * CLI subscriptions report no tokens; they are paid by the plan.
 */
import type { Usage } from "./sse";

export interface Price {
  in: number;
  out: number;
}

const CLAUDE: [RegExp, Price][] = [
  [/fable-5-2|mythos-5-2/, { in: 8, out: 40 }],
  [/fable-5|mythos-5/, { in: 10, out: 50 }],
  [/opus-5-5/, { in: 4, out: 20 }],
  [/opus-(5|4-[5-9])/, { in: 5, out: 25 }],
  [/sonnet-5/, { in: 2, out: 10 }],
  [/sonnet-4/, { in: 3, out: 15 }],
  [/haiku-5-5/, { in: 0.1, out: 0.5 }],
  [/haiku-4-5/, { in: 1, out: 5 }],
];

const LOCAL = new Set(["ollama", "lmstudio"]);

export function priceFor(provider: string, model: string, override?: { in?: number | null; out?: number | null }): Price | null {
  if (override && override.in != null && override.out != null && Number.isFinite(override.in) && Number.isFinite(override.out)) {
    return { in: override.in, out: override.out };
  }
  if (LOCAL.has(provider)) return { in: 0, out: 0 };
  if (provider === "anthropic") {
    const m = model.toLowerCase();
    for (const [re, p] of CLAUDE) if (re.test(m)) return p;
  }
  return null;
}

export const costOf = (u: Usage, p: Price | null): number | null =>
  p ? (u.input * p.in + u.output * p.out) / 1_000_000 : null;

export function fmtUsd(n: number | null | undefined) {
  if (n == null) return "—";
  if (n === 0) return "$0";
  if (n < 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(n < 1 ? 3 : 2)}`;
}

export const fmtTokens = (n: number) => (n >= 10_000 ? `${(n / 1000).toFixed(1)}K` : String(n));
