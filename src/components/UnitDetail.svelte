<!--
  Unit detail (bible 6.2): everything one unit did in this deliberation, round by round,
  streaming live while it thinks. Answers render as Markdown.
-->
<script lang="ts">
  import { UNITS, UNIT_ORDER, type UnitId } from "../lib/script";
  import { magi } from "../lib/deliberation.svelte";
  import { parseBallot, parseCritiques, parsePosition, type Entry } from "../lib/engine";
  import { STAGE_LABEL } from "../lib/report";
  import { fmtTokens, fmtUsd } from "../lib/pricing";
  import Markdown from "./Markdown.svelte";

  let { unit, onclose }: { unit: UnitId; onclose: () => void } = $props();

  const u = $derived(UNITS[unit]);
  const slab = $derived(magi.units[unit]);
  const tone = $derived(slab === "approve" || slab === "done" ? "green" : slab === "reject" ? "red" : slab === "none" && magi.phase === "resolved" ? "sky" : "amber");
  const status = $derived(
    magi.phase === "deliberating"
      ? magi.live[unit].kind
        ? `${STAGE_LABEL[magi.live[unit].kind!].jp} ${STAGE_LABEL[magi.live[unit].kind!].en}`
        : "待機 STANDBY"
      : slab === "approve"
        ? "承認 BACKED THE RESOLUTION"
        : slab === "done"
          ? "完了 FINISHED"
          : slab === "reject"
          ? "否決 DISSENT"
          : slab === "none"
            ? "無回答 NO ANSWER / NO QUORUM"
            : "待機 STANDBY",
  );
  const mine = $derived(magi.entries.filter((e) => e.unit === unit));
  const tokens = $derived(mine.reduce((s, e) => s + e.usage.input + e.usage.output, 0));
  const cost = $derived(mine.some((e) => e.cost == null) ? null : mine.reduce((s, e) => s + (e.cost ?? 0), 0));
  const ms = $derived(mine.reduce((s, e) => s + e.ms, 0));
  const model = $derived(magi.record?.units.find((x) => x.id === unit)?.model ?? magi.models[unit] ?? "—");
  const lastPos = $derived(magi.record?.positions[unit]);
  const unitOfLetter = (l: string) => UNIT_ORDER.find((x) => magi.letters[x] === l);
  const nameOf = (id?: UnitId | null) => (id ? `${UNITS[id].name}·${UNITS[id].num}` : "NONE");
  const isLive = $derived(magi.phase === "deliberating" && !!magi.live[unit].kind && magi.live[unit].calls > mine.length);

  function view(e: Entry) {
    if (e.error) return { kind: "error" as const, text: e.error };
    if (e.kind === "answer" || e.kind === "revise") return { kind: "pos" as const, p: parsePosition(e.raw) };
    if (e.kind === "critique") {
      const others = UNIT_ORDER.filter((x) => x !== unit && magi.letters[x]).map((x) => magi.letters[x]!);
      return { kind: "crit" as const, c: Object.entries(parseCritiques(e.raw, others)) };
    }
    if (e.kind === "vote") return { kind: "vote" as const, b: parseBallot(e.raw, ["A", "B", "C"]) };
    return { kind: "text" as const, text: e.raw };
  }

  let panel: HTMLDivElement | undefined = $state();
  $effect(() => panel?.focus());
</script>

<svelte:window onkeydown={(e) => e.key === "Escape" && onclose()} />

<div class="scrim" role="presentation" onclick={onclose}></div>
<div class="panel {tone}" role="dialog" aria-modal="true" aria-label="{u.name} {u.num}: everything this unit said" tabindex="-1" bind:this={panel}>
  <header>
    <div class="title display">{u.name}·{u.num}</div>
    <div class="persona">
      <span class="jp">{u.personaJp}</span>
      <span class="ui">{u.persona} · {status}</span>
    </div>
    <button class="x ui" onclick={onclose} aria-label="Close">CLOSE ✕</button>
  </header>
  <div class="meta mono">
    <span>MODEL : {model}</span>
    <span>CONF : {lastPos ? lastPos.confidence.toFixed(2) : "--"}</span>
    <span>TOKENS : {fmtTokens(tokens)}</span>
    <span>COST : {magi.mode === "DEMO" ? "$0" : fmtUsd(cost)}</span>
    <span>TIME : {(ms / 1000).toFixed(1)}s</span>
    {#if magi.letters[unit]}<span>FILED AS : [{magi.letters[unit]}]</span>{/if}
  </div>

  <div class="body">
    {#if !mine.length && !isLive}
      <p class="dim mono">AWAITING UNIT…</p>
    {/if}
    {#each mine as e, i (i)}
      {@const v = view(e)}
      <section class="entry">
        <h3 class="ui">
          <span class="jp">{STAGE_LABEL[e.kind].jp}</span>{STAGE_LABEL[e.kind].en}{e.kind === "critique" || e.kind === "revise" ? ` ${e.round}` : ""}
          <span class="mono stat">{(e.ms / 1000).toFixed(1)}s · {fmtTokens(e.usage.input + e.usage.output)} TOK</span>
        </h3>
        {#if v.kind === "error"}
          <p class="err mono">ERROR · {v.text}</p>
        {:else if v.kind === "pos"}
          {#if v.p.reasoning.length}
            <ul class="log mono">
              {#each v.p.reasoning as r, j (j)}<li>· {r.toUpperCase()}</li>{/each}
            </ul>
          {/if}
          {#if e.kind === "revise" && v.p.response}
            <p class="mono note">{v.p.changed ? "CHANGED" : "KEPT"} · {v.p.response}</p>
          {/if}
          {#if v.p.answer}
            <Markdown text={v.p.answer} />
          {:else}
            <p class="err mono">DECLINED TO ANSWER</p>
          {/if}
          <p class="mono dim">CONFIDENCE {v.p.confidence.toFixed(2)}</p>
        {:else if v.kind === "crit"}
          {#each v.c as [letter, text] (letter)}
            <p class="crit"><b class="mono">OF [{letter}] {nameOf(unitOfLetter(letter))}</b> {text}</p>
          {:else}
            <p class="dim mono">NO CRITIQUE PARSED</p>
          {/each}
        {:else if v.kind === "vote"}
          <p class="vote mono">
            ENDORSED → {v.b.letter ? `[${v.b.letter}] ${nameOf(unitOfLetter(v.b.letter))}` : "NONE"}{v.b.reason ? ` · ${v.b.reason}` : ""}
          </p>
          {#if v.b.veto}<p class="err mono">VETO · {v.b.veto}</p>{/if}
        {:else}
          <Markdown text={v.text} />
        {/if}
      </section>
    {/each}
    {#if isLive}
      {@const l = magi.live[unit]}
      <section class="entry live" aria-live="off">
        <h3 class="ui"><span class="jp">{STAGE_LABEL[l.kind!].jp}</span>{STAGE_LABEL[l.kind!].en} <span class="mono stat blink">● LIVE</span></h3>
        {#if l.retry}<p class="err mono">{l.retry}</p>{/if}
        {#if l.preview}
          <Markdown text={l.preview} />
        {:else}
          <pre class="raw mono">{l.text.slice(-1200) || "…"}</pre>
        {/if}
      </section>
    {/if}
  </div>
</div>

<style>
  .scrim {
    position: absolute;
    inset: 0;
    background: rgb(0 0 0 / 0.6);
    z-index: 30;
  }
  .panel {
    position: absolute;
    z-index: 31;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(720px, 94%);
    max-height: 90%;
    display: flex;
    flex-direction: column;
    background: var(--abyss);
    border: 2px solid var(--amber);
    outline: 1px solid var(--amber);
    outline-offset: 3px;
    clip-path: polygon(0 0, calc(100% - 18px) 0, 100% 18px, 100% 100%, 18px 100%, 0 calc(100% - 18px));
    padding: 14px 16px 16px;
  }
  .panel:focus {
    outline: 1px solid var(--amber);
  }
  header {
    display: flex;
    align-items: flex-end;
    gap: 14px;
    border-bottom: 2px solid var(--amber);
    padding-bottom: 6px;
  }
  .title {
    font-size: var(--fs-48);
    color: var(--void);
    background: var(--amber);
    padding: 4px 10px 0;
  }
  .green .title { background: var(--magi-green); }
  .red .title { background: var(--alert); }
  .sky .title { background: var(--sky); }
  .persona {
    display: flex;
    flex-direction: column;
    line-height: 1.1;
    min-width: 0;
  }
  .persona .jp {
    font-family: var(--font-jp-display);
    font-weight: 800;
    font-size: 22px;
  }
  .persona .ui {
    font-size: var(--fs-12);
    color: var(--amber-dim);
  }
  .x {
    margin-left: auto;
    background: none;
    border: 1px solid var(--amber);
    font-size: var(--fs-12);
    padding: 3px 8px;
  }
  .x:hover,
  .x:focus-visible {
    background: var(--amber);
    color: #000;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    font-size: 11px;
    color: var(--amber-dim);
    margin: 8px 0 6px;
  }
  .body {
    overflow-y: auto;
    min-height: 200px;
    padding-right: 6px;
  }
  .entry {
    border-top: 1px solid var(--amber-deep);
    padding: 8px 0 10px;
  }
  h3 {
    margin: 0 0 6px;
    font-size: 13px;
    letter-spacing: 0.1em;
    display: flex;
    align-items: baseline;
    gap: 8px;
    color: var(--amber);
  }
  h3 .jp {
    font-family: var(--font-jp-display);
    font-weight: 800;
    font-size: 16px;
  }
  .stat {
    margin-left: auto;
    font-size: 10px;
    color: var(--amber-dim);
    letter-spacing: 0;
  }
  .log {
    list-style: none;
    margin: 0 0 6px;
    padding: 0;
    font-size: 12px;
    color: var(--amber);
    text-shadow: var(--glow-amber);
  }
  .note,
  .dim {
    font-size: 11px;
    color: var(--amber-dim);
    margin: 4px 0;
  }
  .err {
    color: var(--alert);
    font-size: 12px;
    margin: 4px 0;
  }
  .crit {
    font-family: var(--font-mono);
    font-size: 12px;
    line-height: 1.5;
    color: var(--amber-hot);
    margin: 0 0 6px;
  }
  .crit b {
    color: var(--amber);
    font-size: 11px;
    margin-right: 6px;
  }
  .vote {
    font-size: 13px;
    color: var(--amber-hot);
    margin: 0;
  }
  .raw {
    font-size: 11px;
    color: var(--amber-dim);
    white-space: pre-wrap;
    margin: 0;
    max-height: 160px;
    overflow: hidden;
  }
  .live h3 .stat {
    color: var(--alert);
  }
</style>
