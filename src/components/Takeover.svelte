<!--
  Full-screen takeover alerts (bible 6.9). The field is static; only the word strobes
  (2 Hz) and the chevron bands scroll, so no large area flashes. Calm mode: no motion.
-->
<script lang="ts">
  import type { TakeoverVariant } from "../lib/takeover";

  let {
    variant,
    detail = [],
    onclose,
    sub,
  }: { variant: TakeoverVariant; detail?: string[]; onclose?: () => void; sub?: string } = $props();

  const COPY: Record<TakeoverVariant, { jp: string; word: string; sub: string }> = {
    alert: { jp: "警報", word: "ALERT", sub: "SYSTEM ANOMALY DETECTED" },
    emergency: { jp: "非常事態", word: "EMERGENCY", sub: "ALL PERSONNEL TO STATIONS" },
    refused: { jp: "拒否", word: "REFUSED", sub: "COMMAND REJECTED BY MAGI" },
    deadlock: { jp: "審議不能", word: "DEADLOCK", sub: "NO MAJORITY · TWO OR MORE UNITS RETURNED NO ANSWER" },
  };
  const c = $derived({ ...COPY[variant], ...(sub ? { sub } : {}) });
</script>

<div class="takeover {variant}" role="alertdialog" aria-label="{c.word}: {c.sub}">
  <div class="band top"><div class="chev"></div></div>

  <div class="plates">
    <span class="jpplate">{c.jp}</span>
    <span class="jpplate">{c.jp}</span>
  </div>

  {#if variant === "emergency"}
    <div class="marquee display" aria-hidden="true">
      <span>EMERGENCY EMERGENCY EMERGENCY&nbsp;</span><span>EMERGENCY EMERGENCY EMERGENCY&nbsp;</span>
    </div>
  {:else if variant === "refused"}
    <div class="ruled">
      <div class="small ui">WARNING</div>
      <div class="boxed display blink">{c.word}</div>
    </div>
  {:else}
    <div class="word display blink">{c.word}</div>
  {/if}

  <div class="sub ui">{c.sub}</div>
  {#if detail.length}
    <div class="detail mono">
      {#each detail as d, i (i)}<div>{d}</div>{/each}
    </div>
  {/if}

  <div class="band bottom"><div class="chev"></div></div>

  {#if onclose}
    <button class="ack ui" onclick={onclose}>ACKNOWLEDGE · 確認</button>
  {/if}
</div>

<style>
  .takeover {
    position: absolute;
    inset: 0;
    z-index: 40;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    background: radial-gradient(ellipse at center, var(--alert) 0%, var(--alert-core) 35%, var(--blood) 75%, var(--ember) 100%);
    color: #000;
    overflow: hidden;
    padding: 0 20px;
  }
  .band {
    position: absolute;
    left: 0;
    right: 0;
    height: 12%;
    overflow: hidden;
  }
  .band.top { top: 3%; }
  .band.bottom { bottom: 3%; }
  .chev {
    position: absolute;
    inset: 0 -200px 0 -200px;
    background: repeating-linear-gradient(115deg, #000 0 34px, transparent 34px 68px);
    animation: slide 1.6s linear infinite;
  }
  .bottom .chev {
    background: repeating-linear-gradient(65deg, #000 0 34px, transparent 34px 68px);
    animation-direction: reverse;
  }
  @keyframes slide {
    to { transform: translateX(136px); }
  }
  .plates {
    display: flex;
    gap: 40%;
    width: 100%;
    justify-content: center;
  }
  .jpplate {
    font-family: var(--font-jp-display);
    font-weight: 800;
    font-size: clamp(18px, 4.4vmin, 34px);
    padding: 0 12px;
    border-left: 4px solid #000;
    border-right: 4px solid #000;
    letter-spacing: 0.2em;
  }
  .word {
    font-size: clamp(80px, 24vmin, 230px);
    letter-spacing: -0.01em;
    line-height: 0.85;
    color: #000;
  }
  .deadlock .word {
    font-size: clamp(64px, 18vmin, 180px);
  }
  .marquee {
    width: 100%;
    white-space: nowrap;
    font-size: clamp(70px, 20vmin, 190px);
    color: var(--amber);
    background: #000;
    padding: 10px 0 4px;
    text-shadow: var(--glow-amber);
    overflow: hidden;
  }
  .marquee span {
    display: inline-block;
    animation: marquee 6s linear infinite;
  }
  @keyframes marquee {
    to { transform: translateX(-100%); }
  }
  .ruled {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }
  .small {
    font-size: clamp(16px, 3.5vmin, 30px);
    letter-spacing: 0.3em;
  }
  .boxed {
    font-size: clamp(70px, 17vmin, 160px);
    border: 4px solid #000;
    outline: 2px solid #000;
    outline-offset: 5px;
    padding: 6px 24px 0;
  }
  .sub {
    font-size: clamp(12px, 2.4vmin, 20px);
    letter-spacing: 0.18em;
    text-align: center;
  }
  .detail {
    font-size: 12px;
    text-align: left;
    background: rgb(0 0 0 / 0.75);
    color: var(--amber);
    padding: 8px 12px;
    border: 1px solid var(--amber);
    max-width: 92%;
  }
  .ack {
    position: absolute;
    bottom: 17%;
    background: #000;
    color: var(--amber);
    border: 2px solid #000;
    padding: 6px 18px;
    font-size: 14px;
    letter-spacing: 0.16em;
  }
  .ack:hover,
  .ack:focus-visible {
    color: var(--amber-hot);
    outline: 2px solid var(--amber-hot);
  }
  :global(:root.calm) .chev,
  :global(:root.calm) .marquee span {
    animation: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .chev,
    .marquee span {
      animation: none;
    }
  }
</style>
