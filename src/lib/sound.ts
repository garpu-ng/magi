/*
 * Sound effects. A user's local sound pack (desktop: <config dir>/sounds/<event>.mp3) wins;
 * every event without a file falls back to tones synthesised live with Web Audio.
 * No recorded audio ships with the app. The built-in tones are
 * every cue is built from oscillators and noise in the spirit of a 1990s command centre
 * (deep impacts, room hiss, soft pips, a beating low cluster, a two-tone warble), kept warm,
 * not copied from any show.
 *
 * Calm mode keeps the meaningful cues (sent, result) but drops the chatter and turns the
 * klaxon into a single soft tone. Nothing repeats faster than 3 Hz.
 */

export type Cue =
  | "think" // thinking loop (use startChatter/stopChatter)
  | "boot" // power-up sweep
  | "type" // one teletype tick
  | "ready" // systems nominal
  | "submit" // proposal transmitted
  | "stage" // the deliberation moves to the next stage
  | "unit" // one brain finished its part
  | "lock" // a vote locks in
  | "approve" // resolution reached
  | "reject" // vetoed
  | "cancel" // aborted
  | "alarm" // deadlock / takeover (repeats until stopped)
  | "click"; // small UI confirmation

export interface SoundOptions {
  enabled: boolean;
  volume: number; // 0..1
  calm: boolean;
}

let opts: SoundOptions = { enabled: true, volume: 0.2, calm: false };
let ctx: AudioContext | null = null;
let master: GainNode | null = null; // user volume, feeds the speakers
let synth: GainNode | null = null; // built-in tones, through the warm filter and room
/** Decoded clips of the user's sound pack, by event. */
const pack = new Map<string, AudioBuffer>();
let thinkSrc: AudioBufferSourceNode | null = null;
let alarmSrc: AudioBufferSourceNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let chatterTimer: ReturnType<typeof setTimeout> | null = null;
let alarmTimer: ReturnType<typeof setInterval> | null = null;
/** For tests: every cue that was asked to play (after the enabled/calm filter). */
export const played: Cue[] = [];

export function configure(o: Partial<SoundOptions>) {
  opts = { ...opts, ...o };
  if (master && ctx) master.gain.setTargetAtTime(gainFor(), ctx.currentTime, 0.02);
  if (!opts.enabled || opts.calm) stopChatter();
  if (!opts.enabled) stopAlarm();
}

const gainFor = () => (opts.enabled ? opts.volume * (opts.calm ? 0.7 : 1) : 0);

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    try {
      ctx = new AC();
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = gainFor();
    master.connect(ctx.destination);
    synth = ctx.createGain();
    synth.gain.value = 0.5;
    // warm and soft: a low-pass rounds every tone off, a short generated room adds air
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 6000;
    lp.Q.value = 0.5;
    const dry = ctx.createGain();
    dry.gain.value = 0.8;
    const wet = ctx.createGain();
    wet.gain.value = 0.32;
    const room = ctx.createConvolver();
    room.buffer = roomImpulse(ctx, 1.6);
    synth.connect(lp);
    lp.connect(dry).connect(master);
    lp.connect(room).connect(wet).connect(master);
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

/** A soft, decaying stereo noise tail used as reverb (no recorded impulse). */
function roomImpulse(c: AudioContext, secs: number): AudioBuffer {
  const n = Math.floor(c.sampleRate * secs);
  const b = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
  }
  return b;
}

/** Browsers start audio only after a gesture: unlock on the first key or click. */
export function unlockOnGesture() {
  if (typeof window === "undefined") return;
  const go = () => {
    audio();
    window.removeEventListener("pointerdown", go, true);
    window.removeEventListener("keydown", go, true);
  };
  window.addEventListener("pointerdown", go, true);
  window.addEventListener("keydown", go, true);
}

/** One soft voice: sine or triangle, a gentle attack, a long natural fade. A faint octave-below
 *  partial makes it rounder. */
function tone(freq: number, at: number, dur: number, type: OscillatorType = "sine", vol = 0.25, slideTo?: number) {
  const c = ctx!;
  const g = c.createGain();
  const attack = Math.min(0.03, dur / 3);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(vol, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur + 0.25);
  g.connect(synth!);
  const voices: [number, number][] = [[1, 1], [0.5, 0.25]];
  for (const [mul, lvl] of voices) {
    const o = c.createOscillator();
    const vg = c.createGain();
    vg.gain.value = lvl;
    o.type = type;
    o.frequency.setValueAtTime(freq * mul, at);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo * mul, at + dur);
    o.connect(vg).connect(g);
    o.start(at);
    o.stop(at + dur + 0.3);
  }
}

function noise(at: number, dur: number, vol = 0.04, hp = 1200) {
  const c = ctx!;
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = hp;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(f).connect(g).connect(synth!);
  s.start(at, Math.random() * 0.5, dur + 0.02);
}

/** A deep impact: a sine that falls in pitch, felt more than heard. */
function thump(at: number, from = 70, to = 32, dur = 0.9, vol = 0.5) {
  tone(from, at, dur, "sine", vol, to);
}

/** A warm, slightly detuned low cluster that beats gently, with a slow swell. */
function pad(freqs: number[], at: number, dur: number, vol = 0.06) {
  const c = ctx!;
  for (const f of freqs) {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(f, at);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + Math.min(0.35, dur / 3));
    g.gain.setValueAtTime(vol, at + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(synth!);
    o.start(at);
    o.stop(at + dur + 0.05);
  }
}

/** A train of short pips, alternating between the given pitches. */
function pulses(freqs: number[], at: number, count: number, every: number, len = 0.07, vol = 0.07) {
  for (let i = 0; i < count; i++) {
    const f = freqs[i % freqs.length];
    tone(f, at + i * every, len, "sine", vol);
    tone(f * 1.82, at + i * every, len * 0.7, "sine", vol * 0.25); // a faint bell-like overtone
  }
}

/** Every event a sound pack can provide (file name without extension). */
export const PACK_EVENTS = ["boot", "ready", "submit", "think", "stage", "unit", "lock", "approve", "reject", "cancel", "alarm", "click"] as const;

/** Decode the user's clips. `read` returns a file's bytes for an event. */
export async function loadPack(events: string[], read: (ev: string) => Promise<ArrayBuffer>): Promise<string[]> {
  pack.clear();
  const c = audio();
  if (!c) return [];
  const ok: string[] = [];
  for (const ev of events) {
    try {
      pack.set(ev, await c.decodeAudioData(await read(ev)));
      ok.push(ev);
    } catch {
      /* unreadable file: that event keeps the built-in tone */
    }
  }
  return ok;
}

function sample(ev: string, vol = 1, loop = false): AudioBufferSourceNode | null {
  const b = pack.get(ev);
  if (!b || !ctx || !master) return null;
  const s = ctx.createBufferSource();
  s.buffer = b;
  s.loop = loop;
  const g = ctx.createGain();
  g.gain.value = vol;
  s.connect(g).connect(master);
  s.start();
  return s;
}

const stopSrc = (s: AudioBufferSourceNode | null) => {
  try {
    s?.stop();
  } catch {
    /* already stopped */
  }
};

const CALM_SKIP: Cue[] = ["type", "stage", "unit", "lock", "click"];

export function play(cue: Cue) {
  if (!opts.enabled) return;
  if (opts.calm && CALM_SKIP.includes(cue)) return;
  if (cue === "alarm") return startAlarm();
  played.push(cue);
  const c = audio();
  if (!c || !master) return;
  if (cue === "think") return startChatter();
  if (sample(cue)) return;
  const t = c.currentTime + 0.01;
  switch (cue) {
    case "boot":
      // a deep impact, the room's hiss swelling up, then the warm low cluster
      thump(t, 64, 30, 1.4, 0.55);
      noise(t + 0.1, 1.6, 0.05, 3200);
      pad([241, 257, 277, 291], t + 0.3, 2.2, 0.045);
      break;
    case "type":
      tone(1195 + Math.random() * 60, t, 0.025, "sine", 0.02);
      break;
    case "ready":
      pulses([1195, 1195, 1340], t, 3, 0.16, 0.08, 0.07);
      pad([262, 277, 392], t + 0.45, 1.6, 0.04);
      break;
    case "submit":
      // a short thump, then a rising run of pips: the proposal goes out
      thump(t, 90, 45, 0.5, 0.35);
      noise(t, 0.35, 0.04, 2600);
      pulses([1055, 1152, 1340, 1530], t + 0.08, 4, 0.07, 0.06, 0.06);
      break;
    case "stage":
      pulses([1152, 1340], t, 4, 0.17, 0.07, 0.06);
      break;
    case "unit":
      tone(1195, t, 0.1, "sine", 0.08);
      tone(2175, t, 0.07, "sine", 0.025);
      break;
    case "lock":
      thump(t, 110, 60, 0.25, 0.25);
      pulses([1195, 1195], t + 0.02, 2, 0.11, 0.07, 0.09);
      break;
    case "approve":
      // the cluster settles into a calm, open chord over a soft low impact
      thump(t, 70, 40, 0.8, 0.35);
      pad([241, 257, 277], t, 0.7, 0.04);
      pad([196, 262, 330, 392], t + 0.45, 2.4, 0.045);
      pulses([1340, 1530], t + 0.5, 2, 0.14, 0.09, 0.06);
      break;
    case "reject":
      thump(t, 60, 28, 1.2, 0.5);
      pad([233, 247, 262], t + 0.05, 1.6, 0.05);
      tone(330, t + 0.2, 0.9, "triangle", 0.06, 220);
      break;
    case "cancel":
      noise(t, 0.4, 0.04, 2000);
      tone(660, t, 0.5, "sine", 0.07, 330);
      break;
    case "click":
      tone(1195, t, 0.025, "sine", 0.035);
      break;
  }
}

/** Quiet computational chatter while the brains think: soft pips and runs, every 0.3-0.7 s. */
export function startChatter() {
  if (chatterTimer || thinkSrc || !opts.enabled || opts.calm) return;
  if (audio() && pack.has("think")) {
    thinkSrc = sample("think", 0.35, true);
    return;
  }
  const tick = () => {
    const c = audio();
    if (c && master && opts.enabled && !opts.calm) {
      const t = c.currentTime + 0.01;
      const r = Math.random();
      if (r < 0.45) pulses([1195], t, 1 + Math.floor(Math.random() * 2), 0.12, 0.05, 0.035);
      else if (r < 0.75) pulses([1055, 1152, 1340], t, 3, 0.08, 0.04, 0.03);
      else tone(2869, t, 0.04, "sine", 0.015);
      if (Math.random() < 0.3) noise(t, 0.25, 0.015, 3000);
    }
    chatterTimer = setTimeout(tick, 300 + Math.random() * 400);
  };
  tick();
}

export function stopChatter() {
  stopSrc(thinkSrc);
  thinkSrc = null;
  if (chatterTimer) clearTimeout(chatterTimer);
  chatterTimer = null;
}

/** A fast, rounded two-tone warble in bursts every 1.4 s until stopped. Calm mode: one soft low tone. */
function startAlarm() {
  if (alarmTimer || alarmSrc) return;
  played.push("alarm");
  const c = audio();
  if (!c || !master) return;
  if (pack.has("alarm")) {
    alarmSrc = sample("alarm", 1, !opts.calm);
    return;
  }
  if (opts.calm) {
    thump(c.currentTime + 0.01, 70, 40, 0.8, 0.3);
    pad([233, 247, 262], c.currentTime + 0.01, 1.4, 0.05);
    return;
  }
  const blare = () => {
    const cc = audio();
    if (!cc || !opts.enabled) return;
    const t = cc.currentTime + 0.01;
    // a fast two-tone warble (a whole tone apart) over a low pulse, kept rounded
    thump(t, 80, 45, 0.4, 0.3);
    for (let i = 0; i < 8; i++) {
      const f = i % 2 ? 1512 : 1340;
      tone(f, t + i * 0.11, 0.09, "triangle", 0.07);
    }
  };
  blare();
  alarmTimer = setInterval(blare, 1400);
}

export function stopAlarm() {
  stopSrc(alarmSrc);
  alarmSrc = null;
  if (alarmTimer) clearInterval(alarmTimer);
  alarmTimer = null;
}

/* ---- deliberation state -> cues ---- */

export interface SoundSnapshot {
  phase: "idle" | "deliberating" | "resolved";
  stage: string; // "kind:round" or ""
  units: Record<string, string>;
  locked: Record<string, boolean>;
  verdict: string | null;
}

/** Pure diff of two snapshots into the cues to play (tested). */
export function cuesFor(prev: SoundSnapshot, next: SoundSnapshot): Cue[] {
  const out: Cue[] = [];
  if (prev.phase !== "deliberating" && next.phase === "deliberating") out.push("submit");
  if (next.phase === "deliberating") {
    if (prev.phase === "deliberating" && next.stage && next.stage !== prev.stage) out.push("stage");
    for (const u of Object.keys(next.units)) {
      if (next.units[u] === "waiting" && prev.units[u] === "thinking") out.push("unit");
      if (next.locked[u] && !prev.locked[u]) out.push("lock");
    }
  }
  if (prev.phase === "deliberating" && next.phase === "resolved") {
    const v = next.verdict;
    out.push(v === "approve" ? "approve" : v === "vetoed" ? "reject" : v === "cancelled" ? "cancel" : "alarm");
  }
  return [...new Set(out)];
}
