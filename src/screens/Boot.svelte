<!-- Boot: terminal self-check -> spinning-card loader -> ALL SYSTEMS NOMINAL -> deliberation. -->
<script lang="ts">
  import TypeOn from "../components/TypeOn.svelte";
  import { go } from "../lib/router.svelte";
  import { settings } from "../lib/settings.svelte";
  import { hostInfo } from "../lib/platform";
  import { UNITS, UNIT_ORDER } from "../lib/script";
  import { play } from "../lib/sound";
  import { soundPack } from "../lib/soundfx.svelte";

  // start-up sound once the clips are decoded (or right away if that is slow)
  let booted = false;
  const bootSound = () => {
    if (booted) return;
    booted = true;
    play("boot");
  };
  $effect(() => {
    if (soundPack.loaded) bootSound();
  });
  setTimeout(bootSound, 1200);

  let stage = $state<"term" | "cards" | "ready">("term");
  let host = $state("BROWSER");

  hostInfo().then((h) => (host = `${h.shell} / ${h.os} / v${h.version}`.toUpperCase())).catch(() => {});

  const lines = $derived([
    "MAGI-OS BOOT LOADER ver.0.1  (C) MAGI SYSTEM PROJECT",
    `HOST: ${host}`,
    "",
    "CO-CPU ............... CHECK ......... OK",
    "I/O VECTORS .......... CHECK ......... OK",
    "PERSONA TABLES ....... CHECK ......... OK",
    "CONSENSUS ENGINE ..... CHECK ......... OK",
    "VIRUS PROTECTION ..... CHECK ......... OK",
    "",
    "addr   unit        persona     state",
    "0x01   MELCHIOR    SCIENTIST   <ready>",
    "0x02   BALTHASAR   MOTHER      <ready>",
    "0x03   CASPER      WOMAN       <ready>",
    "",
    "LINKING UNITS…",
  ]);

  let timers: ReturnType<typeof setTimeout>[] = [];
  function termDone() {
    timers.push(setTimeout(() => (stage = "cards"), settings.calm ? 300 : 500));
    timers.push(
      setTimeout(() => {
        stage = "ready";
        play("ready");
      }, settings.calm ? 900 : 3400),
    );
    timers.push(setTimeout(() => go("deliberation"), settings.calm ? 1600 : 4800));
  }
  $effect(() => () => timers.forEach(clearTimeout));

  function skip() {
    go("deliberation");
  }
</script>

<svelte:window onkeydown={(e) => e.key !== "Tab" && skip()} />

<button class="boot" onclick={skip} aria-label="Skip boot sequence">
  {#if stage === "term"}
    <div class="term">
      <TypeOn {lines} msPerChar={4} onDone={termDone} />
    </div>
  {:else}
    <div class="loader">
      <div class="orbit">
        <span class="hub display">MAGI</span>
        <div class="ring">
        {#each UNIT_ORDER as u, i (u)}
          <div class="card" style:--i={i} class:lit={stage === "ready"}>
            <span class="nm ui">{UNITS[u].name}</span>
            <span class="num display">{UNITS[u].num}</span>
          </div>
        {/each}
        </div>
      </div>
      <div class="msg ui" class:ok={stage === "ready"}>
        {stage === "ready" ? "ALL SYSTEMS NOMINAL · 全システム正常" : "SYNCHRONISING · 同期中"}
      </div>
    </div>
  {/if}
  <span class="hint mono">PRESS ANY KEY TO SKIP</span>
</button>

<style>
  .boot {
    all: unset;
    position: relative;
    display: block;
    height: 100%;
    width: 100%;
    cursor: default;
    color: var(--amber);
  }
  .term {
    padding: 26px 30px;
    font-size: 13px;
    line-height: 1.45;
    text-shadow: var(--glow-amber);
    text-transform: uppercase;
  }
  .loader {
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 30px;
  }
  .orbit {
    position: relative;
    width: 320px;
    height: 320px;
    margin: 60px 0 40px;
  }
  .ring {
    position: absolute;
    inset: 0;
    width: 320px;
    height: 320px;
    border: 2px solid var(--amber);
    border-radius: 50%; /* the single allowed circle: an orbit, not a rounded box */
    animation: spin 3s steps(36) infinite;
  }
  .hub {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    z-index: 1;
    font-size: 40px;
    text-shadow: var(--glow-amber);
  }
  .card {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 96px;
    height: 96px;
    margin: -48px;
    border: 2px solid var(--amber);
    background: #000;
    transform: rotate(calc(var(--i) * 120deg)) translateY(-150px) rotate(20deg);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 6px;
  }
  .card.lit {
    background: var(--magi-green);
    border-color: var(--magi-green);
    color: #000;
  }
  .nm { font-size: 12px; }
  .num { font-size: 48px; align-self: flex-end; }
  @keyframes spin {
    to { transform: rotate(360deg); }
  }
  .msg {
    font-size: 18px;
    letter-spacing: 0.16em;
  }
  .msg.ok {
    color: var(--magi-green);
    text-shadow: var(--glow-green);
  }
  .hint {
    position: absolute;
    right: 18px;
    bottom: 14px;
    font-size: 10px;
    color: var(--amber-deep);
  }
  :global(:root.calm) .ring {
    animation: none;
  }
  @media (max-width: 500px) {
    .orbit { transform: scale(0.7); }
  }
</style>
