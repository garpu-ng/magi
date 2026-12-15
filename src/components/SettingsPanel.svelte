<!-- Settings (設定): display, demo, reliability and test screens, in one place. -->
<script lang="ts">
  import { settings } from "../lib/settings.svelte";
  import { go } from "../lib/router.svelte";
  import { storePath } from "../lib/store";
  import { readAudit, toCsv } from "../lib/audit";
  import { saveText, stamp } from "../lib/files";
  import { fmtUsd } from "../lib/pricing";

  let auditInfo = $state("");
  readAudit()
    .then((l) => {
      const cost = l.reduce((s, x) => s + (x.cost ?? 0), 0);
      auditInfo = `${l.length} CALLS LOGGED · ${fmtUsd(cost)} ESTIMATED`;
    })
    .catch(() => (auditInfo = "UNAVAILABLE"));
  async function exportAudit() {
    const lines = await readAudit();
    await saveText(`magi-audit-${stamp()}.csv`, toCsv(lines), "text/csv");
  }

  let { onclose }: { onclose: () => void } = $props();
  let where = $state("");
  storePath().then((p) => (where = p)).catch(() => {});
  let box: HTMLDivElement | undefined = $state();
  $effect(() => box?.focus());

  const clampInt = (v: string, lo: number, hi: number, d: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
  };
</script>

<svelte:window onkeydown={(e) => e.key === "Escape" && onclose()} />

<div class="scrim" role="presentation" onclick={onclose}></div>
<div class="panel" role="dialog" aria-modal="true" aria-label="Settings" tabindex="-1" bind:this={box}>
  <header>
    <span class="jp">設定</span><span class="ui">SETTINGS</span>
    <button class="x ui" onclick={onclose} aria-label="Close">CLOSE ✕</button>
  </header>

  <h3 class="ui">DISPLAY</h3>
  <label class="row"><input type="checkbox" bind:checked={settings.calm} /> <b>CALM MODE</b> <span>NO FLICKER, STROBE, GLITCH OR TYPE-ON</span></label>
  <label class="row"><input type="checkbox" bind:checked={settings.readable} /> <b>READABLE MODE</b> <span>LARGER, PLAIN TEXT FOR LONG ANSWERS</span></label>
  <label class="row"><input type="checkbox" bind:checked={settings.clock} /> <b>ITERATION TIME</b> <span>SHOW HOW LONG THE COUNCIL THINKS</span></label>

  <h3 class="ui">RELIABILITY</h3>
  <label class="row">
    <b>TIMEOUT PER CALL</b>
    <input class="num" inputmode="numeric" value={settings.timeoutSec} onchange={(e) => (settings.timeoutSec = clampInt(e.currentTarget.value, 20, 900, 180))} /> <span>SECONDS (20–900)</span>
  </label>
  <label class="row">
    <b>RETRIES</b>
    <input class="num" inputmode="numeric" value={settings.retries} onchange={(e) => (settings.retries = clampInt(e.currentTarget.value, 0, 5, 2))} /> <span>ON RATE LIMITS, OVERLOAD, TIMEOUTS (0–5)</span>
  </label>

  <h3 class="ui">AUDIT LOG</h3>
  <div class="row">
    <span>{auditInfo}</span>
    <button class="mini" onclick={exportAudit}>EXPORT CSV</button>
  </div>
  <p class="note mono">ONE LINE PER MODEL CALL: TIME, UNIT, PROVIDER, MODEL, TOKENS, COST, DURATION, ERRORS. NEVER THE PROMPT OR THE ANSWER.</p>

  <h3 class="ui">DEMO (NO AI LINKED)</h3>
  <div class="row">
    <b>SCENARIO</b>
    <button class="mini" class:on={settings.scenario === "nominal"} onclick={() => (settings.scenario = "nominal")}>NOMINAL 2–1</button>
    <button class="mini" class:on={settings.scenario === "deadlock"} onclick={() => (settings.scenario = "deadlock")}>DEADLOCK</button>
  </div>

  <h3 class="ui">TEST SCREENS</h3>
  <div class="row">
    <button class="mini" onclick={() => (go("alert"), onclose())}>警報 ALERT TEST</button>
    <button class="mini" onclick={() => (go("boot"), onclose())}>起動 REPLAY BOOT</button>
  </div>

  <p class="where mono">DATA IS STORED ONLY ON THIS MACHINE: {where}</p>
</div>

<style>
  .scrim {
    position: absolute;
    inset: 0;
    background: rgb(0 0 0 / 0.55);
    z-index: 40;
  }
  .panel {
    position: absolute;
    z-index: 41;
    right: 12px;
    top: 44px;
    width: min(460px, 94%);
    background: var(--abyss);
    border: 2px solid var(--amber);
    padding: 12px 14px 14px;
    clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 14px 100%, 0 calc(100% - 14px));
  }
  .panel:focus {
    outline: none;
  }
  header {
    display: flex;
    align-items: baseline;
    gap: 10px;
    border-bottom: 2px solid var(--amber);
    padding-bottom: 4px;
  }
  header .jp {
    font: 800 24px var(--font-jp-display);
    background: var(--amber);
    color: #000;
    padding: 0 8px;
  }
  header .ui {
    font-size: 13px;
    letter-spacing: 0.14em;
  }
  .x {
    margin-left: auto;
    background: none;
    border: 1px solid var(--amber);
    font-size: 11px;
    padding: 2px 8px;
  }
  .x:hover,
  .x:focus-visible {
    background: var(--amber);
    color: #000;
  }
  h3 {
    font-size: 11px;
    letter-spacing: 0.16em;
    color: var(--amber-dim);
    margin: 12px 0 4px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    font: 11px var(--font-mono);
    color: var(--amber);
    padding: 3px 0;
    flex-wrap: wrap;
  }
  .row b {
    color: var(--amber-hot);
    font-weight: 600;
  }
  .row span {
    color: var(--amber-dim);
    font-size: 10px;
  }
  input[type="checkbox"] {
    accent-color: var(--amber);
  }
  .num {
    width: 56px;
    background: #000;
    border: 1px solid var(--amber-dim);
    color: var(--amber-hot);
    font: inherit;
    padding: 1px 4px;
  }
  .mini {
    background: #000;
    border: 1px solid var(--amber-dim);
    color: var(--amber);
    font: 11px var(--font-mono);
    padding: 3px 8px;
  }
  .mini.on,
  .mini:hover,
  .mini:focus-visible {
    background: var(--amber);
    color: #000;
  }
  .note {
    font-size: 10px;
    color: var(--amber-deep);
    margin: 2px 0 0;
  }
  .where {
    margin: 12px 0 0;
    font-size: 10px;
    color: var(--amber-deep);
    overflow-wrap: anywhere;
  }
</style>
