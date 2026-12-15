/* User-facing switches. Calm mode removes flicker, strobe, glitch and type-on (bible 5.2). */
import type { ScenarioId } from "./script";
import type { AnswerLength } from "./engine";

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
  /** Per-call limit before a unit counts as failed (and is retried). */
  timeoutSec: load("magi.timeoutSec", 180),
  retries: load("magi.retries", 2),
  /** Readable mode: larger, calmer type for long reading; no glow. */
  readable: load("magi.readable", false),
  /** How long answers are: brief by default. */
  answerLength: load<AnswerLength>("magi.answerLength", "brief"),
  /** Local OpenAI-compatible API (desktop only). */
  apiEnabled: load("magi.apiEnabled", false),
  apiPort: load("magi.apiPort", 7377),
  /** Sound effects on/off and volume (0..1, default 20 %). */
  sound: load("magi.sound", true),
  volume: load("magi.volume", 0.2),
});

export function persistSettings() {
  try {
    localStorage.setItem("magi.calm", JSON.stringify(settings.calm));
    localStorage.setItem("magi.scenario", JSON.stringify(settings.scenario));
    localStorage.setItem("magi.clock", JSON.stringify(settings.clock));
    localStorage.setItem("magi.timeoutSec", JSON.stringify(settings.timeoutSec));
    localStorage.setItem("magi.retries", JSON.stringify(settings.retries));
    localStorage.setItem("magi.readable", JSON.stringify(settings.readable));
    localStorage.setItem("magi.answerLength", JSON.stringify(settings.answerLength));
    localStorage.setItem("magi.apiEnabled", JSON.stringify(settings.apiEnabled));
    localStorage.setItem("magi.apiPort", JSON.stringify(settings.apiPort));
    localStorage.setItem("magi.sound", JSON.stringify(settings.sound));
    localStorage.setItem("magi.volume", JSON.stringify(settings.volume));
  } catch {
    /* storage may be unavailable (private mode); ignore */
  }
}
