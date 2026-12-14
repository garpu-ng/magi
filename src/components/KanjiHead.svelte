<!-- Kanji header on an amber bar plate with an English gloss underneath (bible 3.3.6). -->
<script lang="ts">
  let { jp, en, tone = "amber", size = 34 }: { jp: string; en?: string; tone?: "amber" | "red" | "green"; size?: number } = $props();
</script>

<div class="kh {tone}">
  <div class="bar"></div>
  <div class="jp" style:font-size="{size}px">{jp}</div>
  <div class="bar"></div>
  {#if en}<div class="en ui">{en}</div>{/if}
</div>

<style>
  .kh {
    display: inline-flex;
    flex-direction: column;
    align-items: stretch;
    color: var(--amber);
  }
  .kh.red { color: var(--alert); }
  .kh.green { color: var(--magi-green); }
  .bar {
    height: 4px;
    background: currentColor;
    box-shadow: var(--glow-amber);
  }
  .jp {
    font-family: var(--font-jp-display);
    font-weight: 800;
    line-height: 1.05;
    letter-spacing: 0.18em;
    padding: 1px 6px 0;
    transform: scaleX(0.82);
    transform-origin: left center;
    text-shadow: var(--glow-amber);
    white-space: nowrap;
  }
  .en {
    font-size: var(--fs-10);
    letter-spacing: 0.12em;
    margin-top: 2px;
    color: var(--amber-dim);
  }
</style>
