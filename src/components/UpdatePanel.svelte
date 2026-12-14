<!-- 更新 UPDATE panel: what's new, install with a segmented progress bar, restart. -->
<script lang="ts">
  import { upd, installUpdate, checkForUpdate } from "../lib/updater.svelte";
  import KanjiHead from "./KanjiHead.svelte";

  const SEGMENTS = 24;
  const lit = $derived(
    upd.phase === "installing" || upd.phase === "ready"
      ? SEGMENTS
      : upd.total
        ? Math.floor((upd.got / upd.total) * SEGMENTS)
        : upd.phase === "downloading"
          ? 1
          : 0,
  );
  const mb = (n: number) => (n / 1048576).toFixed(1);
  const busy = $derived(upd.phase === "downloading" || upd.phase === "installing" || upd.phase === "ready");
</script>

<svelte:window onkeydown={(e) => e.key === "Escape" && !busy && (upd.open = false)} />

<div class="scrim" role="presentation" onclick={() => !busy && (upd.open = false)}></div>
<div class="panel" role="dialog" aria-modal="true" aria-label="Update">
  <header>
    <KanjiHead jp="更新" en="SYSTEM UPDATE" size={30} />
    <div class="vers mono">
      <div>CURRENT : v{upd.current}</div>
      <div class:new={!!upd.version}>LATEST : {upd.version ? `v${upd.version}` : "—"}</div>
    </div>
    {#if !busy}<button class="x ui" onclick={() => (upd.open = false)}>CLOSE ✕</button>{/if}
  </header>

  {#if upd.phase === "checking"}
    <p class="st mono blink">CHECKING RELEASE CHANNEL…</p>
  {:else if upd.phase === "uptodate"}
    <p class="st ok mono">NO UPDATE · THIS IS THE LATEST VERSION</p>
  {:else if upd.phase === "error"}
    <p class="st err mono">UPDATE FAILED · {upd.error}</p>
  {:else if upd.version}
    {#if upd.notes}<pre class="notes mono">{upd.notes}</pre>{/if}
    <div class="bar" aria-label="Download progress">
      {#each Array(SEGMENTS) as _, i (i)}<span class:on={i < lit}></span>{/each}
    </div>
    <p class="st mono">
      {#if upd.phase === "available"}READY TO DOWNLOAD{:else if upd.phase === "downloading"}DOWNLOADING · {mb(upd.got)}{upd.total ? ` / ${mb(upd.total)}` : ""} MB{:else if upd.phase === "installing"}INSTALLING · THE APP WILL RESTART{:else if upd.phase === "ready"}RESTARTING…{/if}
    </p>
  {/if}

  <div class="actions">
    <button class="btn ui" disabled={busy || upd.phase === "checking"} onclick={() => checkForUpdate()}>CHECK AGAIN</button>
    {#if upd.phase === "available"}
      <button class="btn go ui" onclick={installUpdate}>INSTALL v{upd.version} · 実行</button>
    {/if}
  </div>
</div>

<style>
  .scrim {
    position: absolute;
    inset: 0;
    background: rgb(0 0 0 / 0.65);
    z-index: 45;
  }
  .panel {
    position: absolute;
    z-index: 46;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(600px, 92%);
    max-height: 86%;
    overflow: auto;
    background: var(--abyss);
    border: 2px solid var(--amber);
    outline: 1px solid var(--amber);
    outline-offset: 3px;
    clip-path: polygon(0 0, calc(100% - 18px) 0, 100% 18px, 100% 100%, 18px 100%, 0 calc(100% - 18px));
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  header {
    display: flex;
    align-items: flex-start;
    gap: 18px;
  }
  .vers {
    font-size: 12px;
    line-height: 1.4;
    color: var(--amber-dim);
  }
  .vers .new {
    color: var(--magi-green);
    text-shadow: var(--glow-green);
  }
  .x {
    margin-left: auto;
    background: none;
    border: 1px solid var(--amber);
    font-size: 11px;
    padding: 2px 8px;
  }
  .notes {
    margin: 0;
    font-size: 11px;
    white-space: pre-wrap;
    color: var(--amber-hot);
    border-left: 3px solid var(--amber);
    padding: 4px 8px;
    max-height: 180px;
    overflow: auto;
  }
  .bar {
    display: flex;
    gap: 3px;
  }
  .bar span {
    flex: 1;
    height: 18px;
    border: 1px solid var(--amber-deep);
    transform: skewX(-24deg);
  }
  .bar span.on {
    background: var(--magi-green);
    border-color: var(--magi-green);
    box-shadow: var(--glow-green);
  }
  .st {
    font-size: 12px;
    margin: 0;
  }
  .ok {
    color: var(--magi-green);
  }
  .err {
    color: var(--alert);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  .btn {
    background: #000;
    border: 1px solid var(--amber);
    color: var(--amber);
    font-size: 13px;
    padding: 4px 14px;
  }
  .btn.go {
    background: var(--magi-green);
    border-color: var(--magi-green);
    color: #000;
  }
  .btn:disabled {
    opacity: 0.35;
  }
</style>
