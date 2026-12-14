<script lang="ts"></script>

<!--
  CRT layer over the whole stage: scanlines, slight phosphor flicker, a slow rolling band
  and a vignette. Flicker amplitude stays under 4 % luminance so it never counts as a
  flash (WCAG 2.3.1). Calm mode keeps only static scanlines.
-->
<div class="crt" aria-hidden="true">
  <div class="scan"></div>
  <div class="roll"></div>
  <div class="flicker"></div>
  <div class="vignette"></div>
</div>

<style>
  .crt {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 50;
    overflow: hidden;
  }
  .crt > div {
    position: absolute;
    inset: 0;
  }
  .scan {
    background: repeating-linear-gradient(
      to bottom,
      rgb(0 0 0 / 0) 0px,
      rgb(0 0 0 / 0) 2px,
      rgb(0 0 0 / 0.32) 2px,
      rgb(0 0 0 / 0.32) 3px
    );
  }
  .roll {
    height: 18%;
    top: -20%;
    bottom: auto;
    background: linear-gradient(to bottom, rgb(255 180 80 / 0), rgb(255 180 80 / 0.045), rgb(255 180 80 / 0));
    animation: roll 7s linear infinite;
  }
  .flicker {
    background: #000;
    opacity: 0;
    animation: flicker 3.2s steps(1, end) infinite;
  }
  .vignette {
    background: radial-gradient(ellipse at center, rgb(0 0 0 / 0) 58%, rgb(0 0 0 / 0.55) 100%);
  }
  @keyframes roll {
    to {
      transform: translateY(700%);
    }
  }
  /* irregular low-amplitude dimming, roughly 8 Hz in short bursts */
  @keyframes flicker {
    0% { opacity: 0.02; }
    7% { opacity: 0; }
    13% { opacity: 0.035; }
    19% { opacity: 0.01; }
    31% { opacity: 0; }
    52% { opacity: 0.03; }
    56% { opacity: 0; }
    71% { opacity: 0.015; }
    83% { opacity: 0.035; }
    88% { opacity: 0; }
  }
  :global(:root.calm) .roll,
  :global(:root.calm) .flicker {
    display: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .roll,
    .flicker {
      display: none;
    }
  }
</style>
