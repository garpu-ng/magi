<!--
  App shell. Two layouts:
   - stage: a fixed 1024x768 (4:3) canvas scaled to fit, letterboxed on black. Laptops, desktops, TVs.
   - stack: natural-width single column that scrolls. Phones and narrow windows.
-->
<script lang="ts">
  import CrtOverlay from "./components/CrtOverlay.svelte";
  import Boot from "./screens/Boot.svelte";
  import Deliberation from "./screens/Deliberation.svelte";
  import Status from "./screens/Status.svelte";
  import Connections from "./screens/Connections.svelte";
  import AlertTest from "./screens/AlertTest.svelte";
  import Archive from "./screens/Archive.svelte";
  import Councils from "./screens/Councils.svelte";
  import SettingsPanel from "./components/SettingsPanel.svelte";
  import Palette from "./components/Palette.svelte";
  import TitleBar from "./components/TitleBar.svelte";
  import SoundFx from "./components/SoundFx.svelte";
  import { initSound } from "./lib/soundfx.svelte";
  import { reset } from "./lib/deliberation.svelte";
  import { loadCouncils } from "./lib/councils.svelte";
  import { initApi, api } from "./lib/api.svelte";
  import { loadArchive, applyRetention } from "./lib/sessions.svelte";
  import { loadPolicy, pol } from "./lib/policy.svelte";

  // The policy comes first: it narrows councils, prunes the archive and can forbid the API.
  loadPolicy()
    .catch(() => {})
    .then(() => Promise.all([loadCouncils().catch(() => {}), loadArchive().then(() => applyRetention(pol.policy?.retentionDays)).catch(() => {})]))
    .then(() => initApi())
    .catch(() => {});
  initSound();
  let settingsOpen = $state(false);
  let paletteOpen = $state(false);

  const SCREEN_KEYS: Record<string, "deliberation" | "archive" | "councils" | "connections" | "status"> = {
    "1": "deliberation",
    "2": "archive",
    "3": "councils",
    "4": "connections",
    "5": "status",
  };

  /** Global shortcuts. Ctrl on Windows/Linux, Cmd on macOS. */
  function onGlobalKey(e: KeyboardEvent) {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === "k") {
      e.preventDefault();
      paletteOpen = !paletteOpen;
    } else if (k === "n" && !e.shiftKey) {
      e.preventDefault();
      reset();
      go("deliberation");
      setTimeout(() => (document.getElementById("proposal") as HTMLTextAreaElement | null)?.focus(), 30);
    } else if (k === ",") {
      e.preventDefault();
      settingsOpen = !settingsOpen;
    } else if (SCREEN_KEYS[k]) {
      e.preventDefault();
      go(SCREEN_KEYS[k]);
    }
  }
  import { router, go, SCREENS } from "./lib/router.svelte";
  import { settings, persistSettings } from "./lib/settings.svelte";
  import { isDesktop } from "./lib/platform";
  import UpdatePanel from "./components/UpdatePanel.svelte";
  import { upd, checkForUpdate } from "./lib/updater.svelte";

  // look for a new release shortly after start (desktop only, silent if offline)
  if (isDesktop) setTimeout(() => checkForUpdate(true), 4000);

  const W = 1024;
  const H = 768;
  let vw = $state(window.innerWidth);
  let vh = $state(window.innerHeight);

  /** Desktop: the window has no native frame, our title strip takes the top 30px. */
  const chrome = isDesktop ? 30 : 0;
  const ah = $derived(vh - chrome);
  const stack = $derived(vw < 760 || ah < 480 || vw / ah < 1);
  const scale = $derived(Math.min(vw / W, ah / H));

  $effect(() => {
    document.documentElement.classList.toggle("calm", settings.calm);
    document.documentElement.classList.toggle("readable", settings.readable);
    document.documentElement.classList.toggle("desktop", isDesktop);
    persistSettings();
  });
</script>

<svelte:window bind:innerWidth={vw} bind:innerHeight={vh} onkeydown={onGlobalKey} />

<SoundFx />
{#if isDesktop}<TitleBar />{/if}
<div class="viewport" class:layout-stack={stack} class:layout-stage={!stack} style:top="{chrome}px">
  <div
    class="stage"
    style:width={stack ? undefined : `${W}px`}
    style:height={stack ? undefined : `${H}px`}
    style:transform={stack ? undefined : `translate(-50%, -50%) scale(${scale})`}
  >
    {#if router.screen !== "boot"}
      <nav class="strip" aria-label="Screens">
        <span class="brand display">MAGI</span>
        {#each SCREENS.filter((x) => !x.hidden) as s (s.id)}
          <button class="tab" class:on={router.screen === s.id} aria-current={router.screen === s.id} onclick={() => go(s.id)}>
            <span class="jp">{s.jp}</span><span class="ui">{s.en}</span>
          </button>
        {/each}
        <span class="spacer"></span>
        {#if isDesktop}
          <button
            class="tog ui upd"
            class:avail={upd.phase === "available"}
            onclick={() => {
              upd.open = true;
              if (upd.phase !== "available") checkForUpdate();
            }}
          >
            {upd.phase === "available" ? `UPDATE v${upd.version} ▲` : `v${upd.current}`}
          </button>
        {/if}
        {#if pol.policy || pol.error}
          <button class="tog ui" class:bad={!!pol.error} title={pol.error ? `Policy file broken: ${pol.error}` : `Managed by ${pol.policy?.name} (${pol.source})`} onclick={() => (settingsOpen = true)}>
            <span class="jp">管理</span> {pol.error ? "POLICY ERROR" : pol.policy?.name.toUpperCase()}
          </button>
        {/if}
        {#if api.running}
          <button class="tog ui" class:on={api.active > 0} title="Local API on 127.0.0.1:{api.port}: {api.served} answered" onclick={() => (settingsOpen = true)}>
            API {api.active > 0 ? `● ${api.active}` : "○"}
          </button>
        {/if}
        <button class="tog ui" class:on={settings.sound} aria-pressed={settings.sound} title="Sound effects on or off (volume in Settings)" onclick={() => (settings.sound = !settings.sound)}>
          <span class="jp">音響</span> {settings.sound ? `SOUND ${Math.round(settings.volume * 100)}%` : "MUTED"}
        </button>
        <button class="tog ui" aria-haspopup="dialog" title="Command palette (Ctrl+K)" onclick={() => (paletteOpen = true)}>
          <span class="jp">命令</span> CTRL+K
        </button>
        <button class="tog ui" class:on={settingsOpen} aria-haspopup="dialog" title="Settings (Ctrl+,)" onclick={() => (settingsOpen = !settingsOpen)}>
          <span class="jp">設定</span> SETTINGS
        </button>
      </nav>
    {/if}

    <main class="screen">
      {#if router.screen === "boot"}
        <Boot />
      {:else if router.screen === "deliberation"}
        <Deliberation />
      {:else if router.screen === "status"}
        <Status />
      {:else if router.screen === "connections"}
        <Connections />
      {:else if router.screen === "archive"}
        <Archive />
      {:else if router.screen === "councils"}
        <Councils />
      {:else}
        <AlertTest />
      {/if}
    </main>

    {#if upd.open}<UpdatePanel />{/if}
    {#if settingsOpen}<SettingsPanel onclose={() => (settingsOpen = false)} />{/if}
    {#if paletteOpen}
      <Palette
        onclose={() => (paletteOpen = false)}
        onsettings={() => (settingsOpen = true)}
      />
    {/if}

    <CrtOverlay />
  </div>
</div>

<style>
  .viewport {
    position: fixed;
    inset: 0;
    background: var(--void);
  }
  .layout-stage .stage {
    position: absolute;
    left: 50%;
    top: 50%;
    transform-origin: center;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--void);
  }
  .layout-stack {
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }
  .layout-stack .stage {
    position: relative;
    min-height: 100%;
    display: flex;
    flex-direction: column;
  }
  .layout-stack :global(.crt) {
    position: fixed;
  }
  .screen {
    position: relative;
    flex: 1;
    min-height: 0;
    padding: 6px;
  }
  .strip {
    display: flex;
    align-items: stretch;
    gap: 2px;
    border-bottom: 2px solid var(--amber);
    padding: 4px 6px 0;
    flex-wrap: wrap;
  }
  .brand {
    font-size: 24px;
    padding: 0 10px 0 4px;
    text-shadow: var(--glow-amber);
    align-self: center;
  }
  .tab {
    display: flex;
    align-items: baseline;
    gap: 5px;
    background: #000;
    border: 1px solid var(--amber-deep);
    border-bottom: none;
    color: var(--amber-dim);
    padding: 3px 9px 2px;
    clip-path: polygon(0 0, calc(100% - 8px) 0, 100% 8px, 100% 100%, 0 100%);
  }
  .tab .jp {
    font-family: var(--font-jp-display);
    font-weight: 800;
    font-size: 14px;
  }
  .tab .ui {
    font-size: 11px;
  }
  .tab:hover,
  .tab:focus-visible {
    color: var(--amber-hot);
  }
  .tab.on {
    background: var(--amber);
    border-color: var(--amber);
    color: #000;
  }
  .spacer {
    flex: 1;
  }
  .tog {
    background: #000;
    border: 1px solid var(--amber-deep);
    color: var(--amber-dim);
    font-size: 11px;
    padding: 2px 8px;
    margin-bottom: 4px;
  }
  .tog .jp {
    font: 800 13px var(--font-jp-display);
    margin-right: 2px;
  }
  .tog.on {
    border-color: var(--amber);
    color: var(--amber-hot);
  }
  .tog.bad {
    border-color: var(--alert);
    color: var(--alert);
  }
  .tog.avail {
    background: var(--magi-green);
    border-color: var(--magi-green);
    color: #000;
  }
  .layout-stack .tab .ui {
    display: none;
  }
  .layout-stack .brand {
    font-size: 20px;
  }
</style>
