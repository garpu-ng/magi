<!-- Iteration time: how long the MAGI have been thinking. Slanted seven-segment digits, counts up. -->
<script lang="ts">
  import { magi } from "../lib/deliberation.svelte";

  let elapsed = $state(0);

  $effect(() => {
    if (magi.phase !== "deliberating") {
      elapsed = magi.phase === "resolved" ? magi.endedAt - magi.startedAt : 0;
      return;
    }
    let raf = 0;
    const tick = () => {
      elapsed = performance.now() - magi.startedAt;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  });

  const text = $derived.by(() => {
    const cs = Math.floor(elapsed / 10);
    const s = Math.floor(cs / 100);
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}:${String(cs % 100).padStart(2, "0")}`;
  });
</script>

<div class="iclock" class:live={magi.phase === "deliberating"} class:done={magi.phase === "resolved"}>
  <div class="tag">
    <span class="hz"></span>
    <span class="jp">思考時間</span>
    <span class="ui">ITERATION TIME</span>
  </div>
  <div class="digits" role="timer" aria-label="Iteration time {text}">
    <span class="ghost">88:88:88</span>
    <span class="val">{text}</span>
  </div>
  <div class="step mono">{magi.phase === "deliberating" ? magi.step || "THINKING" : magi.phase === "resolved" ? "STOPPED" : "STANDBY"}</div>
</div>

<style>
  .iclock {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
    transform: skewX(-6deg) rotate(-3deg);
    color: var(--amber-dim);
  }
  .tag {
    display: grid;
    grid-template-columns: 18px auto;
    grid-template-rows: auto auto;
    border: 1px solid currentColor;
    padding: 1px 6px 1px 0;
    line-height: 1;
  }
  .hz {
    grid-row: span 2;
    margin-right: 5px;
    background: repeating-linear-gradient(135deg, var(--alert) 0 4px, #000 4px 8px);
  }
  .jp {
    font-family: var(--font-jp-display);
    font-weight: 800;
    font-size: 15px;
  }
  .ui {
    font-size: 9px;
    letter-spacing: 0.1em;
  }
  .digits {
    position: relative;
    font-family: var(--font-seg);
    font-style: italic;
    font-weight: 700;
    font-size: 40px;
    line-height: 1.1;
  }
  .ghost {
    color: rgb(247 142 5 / 0.08);
  }
  .val {
    position: absolute;
    inset: 0;
    color: var(--amber-deep);
  }
  .live,
  .done {
    color: var(--amber);
  }
  .live .val {
    color: var(--alert);
    text-shadow: var(--glow-red);
  }
  .done .val {
    color: var(--amber);
    text-shadow: var(--glow-amber);
  }
  .step {
    font-size: 10px;
    letter-spacing: 0.08em;
  }
</style>
