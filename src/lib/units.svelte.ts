/* Which connection + model powers each MAGI unit, and its persona prompt. Stored locally (no secrets). */
import type { UnitId } from "./script";

export interface UnitConfig {
  connectionId: string; // "" = not linked
  model: string;
  /** Legacy (v0.3): personas now live in councils. Kept so old settings still load. */
  persona: string;
  /** Optional price override, US dollars per million tokens, for providers MAGI has no price for. */
  priceIn: number | null;
  priceOut: number | null;
}

export const DEFAULT_PERSONAS: Record<UnitId, string> = {
  melchior:
    "You are MELCHIOR-1, the SCIENTIST. You judge by evidence, logic and correctness. You prefer what is true and verifiable over what is comfortable. Name uncertainty plainly.",
  balthasar:
    "You are BALTHASAR-2, the MOTHER. You judge by care: safety, the wellbeing of the people affected, and long-term consequences. You protect, but you do not smother.",
  casper:
    "You are CASPER-3, the WOMAN. You judge by intuition, desire and personal values: the human gut check. You say what you actually want and whether it feels right, even when the logic says otherwise.",
};

function load(): Record<UnitId, UnitConfig> {
  const base = (u: UnitId): UnitConfig => ({ connectionId: "", model: "", persona: DEFAULT_PERSONAS[u], priceIn: null, priceOut: null });
  let saved: Partial<Record<UnitId, Partial<UnitConfig>>> = {};
  try {
    saved = JSON.parse(localStorage.getItem("magi.units") ?? "{}") ?? {};
  } catch {
    /* ignore */
  }
  return {
    melchior: { ...base("melchior"), ...saved.melchior },
    balthasar: { ...base("balthasar"), ...saved.balthasar },
    casper: { ...base("casper"), ...saved.casper },
  };
}

export const units = $state(load());

export function persistUnits() {
  localStorage.setItem("magi.units", JSON.stringify(units));
}

export const anyLinked = () => Object.values(units).some((u) => u.connectionId);
