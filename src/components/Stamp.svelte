<!-- Status stamp: kanji in a double-outlined plate (審議中 / 承認 / 否決 ...). -->
<script lang="ts">
  let {
    jp,
    en,
    tone = "red",
    blink = false,
  }: { jp: string; en?: string; tone?: "red" | "green" | "amber" | "sky"; blink?: boolean } = $props();
</script>

<div class="stamp {tone}" class:blink role="status">
  <span class="jp">{jp}</span>
  {#if en}<span class="en ui">{en}</span>{/if}
</div>

<style>
  .stamp {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    padding: 3px 10px 2px;
    border: 2px solid currentColor;
    outline: 1px solid currentColor;
    outline-offset: 3px;
    background: rgb(0 0 0 / 0.6);
  }
  .red { color: var(--alert); text-shadow: var(--glow-red); }
  .green { color: var(--magi-green); text-shadow: var(--glow-green); }
  .amber { color: var(--amber); text-shadow: var(--glow-amber); }
  .sky { color: var(--sky); text-shadow: var(--glow-sky); }
  .jp {
    font-family: var(--font-jp-display);
    font-weight: 800;
    font-size: 26px;
    letter-spacing: 0.12em;
    line-height: 1.1;
  }
  .en {
    font-size: var(--fs-10);
    letter-spacing: 0.14em;
  }
</style>
