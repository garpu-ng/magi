<!-- Desktop window chrome (bible 10.5): an amber title strip that drags the window. Windows and
     Linux get MAGI-styled minimise / maximise / close; macOS keeps its native traffic lights. -->
<script lang="ts">
  import { onMount } from "svelte";

  const mac = /Mac/i.test(navigator.platform || navigator.userAgent);
  let maximised = $state(false);
  type Win = Awaited<ReturnType<typeof getWin>>;
  let win: Win | null = null;

  async function getWin() {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    return getCurrentWindow();
  }

  onMount(() => {
    let off: (() => void) | undefined;
    getWin().then(async (w) => {
      win = w;
      maximised = await w.isMaximized().catch(() => false);
      off = await w.onResized(async () => (maximised = await w.isMaximized().catch(() => false)));
    });
    return () => off?.();
  });
</script>

<header class="tb" class:mac data-tauri-drag-region>
  <span class="mark" data-tauri-drag-region>MAGI</span>
  <span class="name ui" data-tauri-drag-region>SYSTEM · 第3新東京市 · 人工進化研究所</span>
  {#if !mac}
    <div class="ctl">
      <button aria-label="Minimise" title="Minimise" onclick={() => win?.minimize()}>
        <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 5.5h8" /></svg>
      </button>
      <button aria-label={maximised ? "Restore" : "Maximise"} title={maximised ? "Restore" : "Maximise"} onclick={() => win?.toggleMaximize()}>
        <svg viewBox="0 0 10 10" aria-hidden="true">
          {#if maximised}<path d="M2.5 3.5h4v4h-4zM3.5 3.5V2.5h4v4h-1" />{:else}<path d="M1.5 1.5h7v7h-7z" />{/if}
        </svg>
      </button>
      <button class="close" aria-label="Close" title="Close" onclick={() => win?.close()}>
        <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" /></svg>
      </button>
    </div>
  {/if}
</header>

<style>
  .tb {
    position: fixed;
    inset: 0 0 auto 0;
    height: var(--titlebar-h);
    display: flex;
    align-items: center;
    gap: 10px;
    padding-left: 10px;
    background: #000;
    border-bottom: 1px solid var(--amber-deep);
    z-index: 100;
    user-select: none;
    -webkit-user-select: none;
  }
  .tb.mac {
    padding-left: 80px; /* room for the traffic lights */
  }
  .mark {
    font: 800 14px var(--font-display);
    letter-spacing: 0.08em;
    background: var(--amber);
    color: #000;
    padding: 0 6px;
    line-height: 18px;
  }
  .name {
    font-size: 10px;
    letter-spacing: 0.16em;
    color: var(--amber-dim);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }
  .ctl {
    margin-left: auto;
    display: flex;
    height: 100%;
  }
  .ctl button {
    width: 44px;
    height: 100%;
    background: transparent;
    border: 0;
    border-left: 1px solid #1a1206;
    color: var(--amber-dim);
    display: grid;
    place-items: center;
    cursor: default;
  }
  .ctl svg {
    width: 10px;
    height: 10px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.2;
  }
  .ctl button:hover,
  .ctl button:focus-visible {
    background: var(--amber);
    color: #000;
    outline: none;
  }
  .ctl .close:hover,
  .ctl .close:focus-visible {
    background: var(--alert);
    color: #000;
  }
</style>
