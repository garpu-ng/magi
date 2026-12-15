<!-- Alert layer test bench: fire any takeover variant. In the app these are triggered by events. -->
<script lang="ts">
  import Takeover from "../components/Takeover.svelte";
  import type { TakeoverVariant } from "../lib/takeover";
  import KanjiHead from "../components/KanjiHead.svelte";
  import { play, stopAlarm } from "../lib/sound";

  let active = $state<TakeoverVariant | null>(null);
  const VARIANTS: { id: TakeoverVariant; jp: string; note: string }[] = [
    { id: "alert", jp: "警報", note: "GENERIC SYSTEM ALERT" },
    { id: "emergency", jp: "非常事態", note: "SCROLLING EMERGENCY BANNER" },
    { id: "refused", jp: "拒否", note: "COMMAND REFUSED BY MAGI" },
    { id: "deadlock", jp: "審議不能", note: "TWO OR MORE UNITS GAVE NO ANSWER" },
  ];
</script>

<div class="bench">
  <KanjiHead jp="警報試験" en="ALERT LAYER TEST" size={34} />
  <p class="mono note">SELECT A TAKEOVER. FLASHING IS LIMITED TO 2 HZ; CALM MODE STOPS ALL MOTION.</p>
  <div class="grid">
    {#each VARIANTS as v (v.id)}
      <button
        class="v"
        onclick={() => {
          active = v.id;
          stopAlarm();
          play(v.id === "refused" ? "reject" : "alarm");
        }}
      >
        <span class="jp">{v.jp}</span>
        <span class="display w">{v.id}</span>
        <span class="mono n">{v.note}</span>
      </button>
    {/each}
  </div>
  {#if active}
    <Takeover
      variant={active}
      onclose={() => {
        active = null;
        stopAlarm();
      }}
    />
  {/if}
</div>

<style>
  .bench {
    position: relative;
    height: 100%;
    padding: 22px 26px;
    border: 2px solid var(--amber);
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .note { font-size: 12px; color: var(--amber-dim); margin: 0; }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 14px;
  }
  .v {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    background: #000;
    border: 2px solid var(--alert);
    color: var(--alert);
    padding: 12px 14px;
    text-align: left;
    clip-path: polygon(0 0, calc(100% - 16px) 0, 100% 16px, 100% 100%, 0 100%);
  }
  .v:hover,
  .v:focus-visible {
    background: var(--alert);
    color: #000;
  }
  .jp { font-family: var(--font-jp-display); font-weight: 800; font-size: 24px; }
  .w { font-size: 56px; }
  .n { font-size: 10px; }
</style>
