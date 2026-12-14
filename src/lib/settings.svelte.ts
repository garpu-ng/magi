/* User-facing switches. Calm mode removes flicker, strobe, glitch and type-on (bible 5.2). */
import type { ScenarioId } from "./script";

const prefersReduced =
  typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}

export const settings = $state({
  calm: load("magi.calm", prefersReduced),
  scenario: load<ScenarioId>("magi.scenario", "nominal"),
  clock: load("magi.clock", true),
});

export function persistSettings() {
  try {
    localStorage.setItem("magi.calm", JSON.stringify(settings.calm));
    localStorage.setItem("magi.scenario", JSON.stringify(settings.scenario));
    localStorage.setItem("magi.clock", JSON.stringify(settings.clock));
  } catch {
    /* storage may be unavailable (private mode); ignore */
  }
}
