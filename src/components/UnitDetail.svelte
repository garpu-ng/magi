<!-- Unit detail / reasoning panel (bible 6.2): the unit's hidden answer, shown on request. -->
<script lang="ts">
  import { UNITS, type UnitId } from "../lib/script";
  import type { UnitResult } from "../lib/backend";
  import TypeOn from "./TypeOn.svelte";

  let { unit, result, proposal, onclose }: { unit: UnitId; result?: UnitResult; proposal: string; onclose: () => void } =
    $props();
  const u = $derived(UNITS[unit]);
  const tone = $derived(result?.vote === "approve" ? "green" : result?.vote === "reject" ? "red" : result ? "sky" : "amber");
  const voteJp = $derived(
    result?.vote === "approve" ? "承認 WITH MAJORITY" : result?.vote === "reject" ? "否決 DISSENT" : result ? "無回答 NO ANSWER" : "審議中 THINKING",
  );
  const subject = $derived(`SUBJECT : ${proposal.slice(0, 70).toUpperCase() || "(EMPTY)"}${proposal.length > 70 ? "…" : ""}`);
  const lines = $derived(
    result
      ? [subject, ...result.log, "", `STATUS  : ${voteJp}`, "", "ANSWER  :", ...result.answer.split("\n")]
      : [subject, "AWAITING UNIT…"],
  );
</script>

<svelte:window onkeydown={(e) => e.key === "Escape" && onclose()} />

<div class="scrim" role="presentation" onclick={onclose}></div>
<div class="panel {tone}" role="dialog" aria-modal="true" aria-label="{u.name} {u.num} answer">
  <header>
    <div class="title display">{u.name}·{u.num}</div>
    <div class="persona">
      <span class="jp">{u.personaJp}</span>
      <span class="ui">{u.persona}</span>
    </div>
    <button class="x ui" onclick={onclose} aria-label="Close">CLOSE ✕</button>
  </header>
  <div class="meta mono">
    <span>MODEL : {result?.model ?? "—"}</span>
    <span>CONF : {result ? result.confidence.toFixed(2) : "--"}</span>
    <span>LATENCY : {result ? (result.thinkMs / 1000).toFixed(2) + "s" : "--"}</span>
  </div>
  <div class="log">
    {#key result}
      <TypeOn {lines} msPerChar={4} />
    {/key}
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
    width: min(640px, 92%);
    max-height: 86%;
    overflow: auto;
    background: var(--abyss);
    border: 2px solid var(--amber);
    outline: 1px solid var(--amber);
    outline-offset: 3px;
    clip-path: polygon(0 0, calc(100% - 18px) 0, 100% 18px, 100% 100%, 18px 100%, 0 calc(100% - 18px));
    padding: 14px 16px 16px;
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
    gap: 6px 18px;
    font-size: var(--fs-12);
    color: var(--amber-dim);
    margin: 8px 0 10px;
  }
  .log {
    font-size: 13px;
    line-height: 1.55;
    color: var(--amber);
    text-shadow: var(--glow-amber);
    min-height: 220px;
  }
</style>
