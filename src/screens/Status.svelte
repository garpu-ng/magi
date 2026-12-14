<!-- Status views: phase stacks per unit (6.3), parallelogram matrix (6.4), link table. -->
<script lang="ts">
  import KanjiHead from "../components/KanjiHead.svelte";
  import Stamp from "../components/Stamp.svelte";
  import { UNITS, UNIT_ORDER } from "../lib/script";
  import { magi } from "../lib/deliberation.svelte";

  const PHASES = Array.from({ length: 10 }, (_, i) => `PHASE ${String(i + 8).padStart(2, "0")}`);

  let fill = $state(0); // how many phases are lit (step fill)
  const rollFails = () => Object.fromEntries(UNIT_ORDER.map((u) => [u, 6 + Math.floor(Math.random() * 6)]));
  let fails = $state<Record<string, number>>(rollFails());
  let matrix = $state(Array.from({ length: 6 }, () => Array.from({ length: 9 }, () => Math.random() > 0.18)));
  let frame = $state(0);

  $effect(() => {
    const id = setInterval(() => {
      frame += 1;
      fill = fill >= PHASES.length + 4 ? 0 : fill + 1;
      if (fill === 0) {
        fails = rollFails();
      }
      const c = Math.floor(Math.random() * 6);
      const r = Math.floor(Math.random() * 9);
      matrix[c][r] = !matrix[c][r];
    }, 260);
    return () => clearInterval(id);
  });

  const okCount = $derived(matrix.flat().filter(Boolean).length);
  const total = 54;
</script>

<div class="status">
  <header>
    <KanjiHead jp="定期検診" en="ROUTINE CHECK" size={34} />
    <div class="meta mono">
      <div>CODE : {magi.code}</div>
      <div>FILE : MAGI_CHK</div>
      <div>FRAME : {String(frame).padStart(6, "0")}</div>
    </div>
    <div class="right"><Stamp jp="点検中" en="INSPECTING" tone="red" blink /></div>
  </header>

  <section class="phases">
    {#each UNIT_ORDER as u (u)}
      <div class="col">
        <div class="colhead ui">{UNITS[u].name}·{UNITS[u].num}</div>
        {#each PHASES as p, i (p)}
          {@const lit = i < fill}
          {@const bad = lit && i >= (fails[u] ?? 99)}
          <div class="ph">
            <span class="pl mono">{p}</span>
            <span class="bar" class:lit class:bad></span>
          </div>
        {/each}
        <div class="result ui" class:done={fill >= PHASES.length}>
          {fill >= PHASES.length ? "CHECK O.K." : "· · ·"}
        </div>
      </div>
    {/each}
  </section>

  <section class="matrix">
    <div class="mhead">
      <span class="ui">SUB-PROCESS MATRIX</span>
      <span class="mono">{okCount}/{total} NOMINAL</span>
    </div>
    <div class="cols">
      {#each matrix as col, c (c)}
        <div class="mcol">
          {#each col as ok, r (r)}
            <div class="pg" class:ok class:ng={!ok}><span class="mono">{(c * 9 + r + 101).toString(16).toUpperCase()}</span></div>
          {/each}
        </div>
      {/each}
    </div>
    <div class="border ui">BORDER-LINE</div>
  </section>

  <section class="links mono">
    <div class="lt ui">DIRECT LINK STATUS</div>
    {#each UNIT_ORDER as u, i (u)}
      <div class="lrow">
        <span>LINK {126 + i * 7}</span>
        <span>{UNITS[u].name}</span>
        <span>{UNITS[u].model}</span>
        <span class="ok">CONNECTED</span>
      </div>
    {/each}
    <div class="lrow"><span>LINK 147</span><span>EXTERNAL</span><span>—</span><span class="off">SUSPENDED</span></div>
  </section>
</div>

<style>
  .status {
    height: 100%;
    display: grid;
    grid-template-columns: 1.25fr 1fr;
    grid-template-rows: auto 1fr auto;
    grid-template-areas: "h h" "p m" "p l";
    gap: 14px 20px;
    padding: 22px 26px;
    border: 2px solid var(--amber);
  }
  header {
    grid-area: h;
    display: flex;
    gap: 22px;
    align-items: flex-start;
  }
  header .right { margin-left: auto; }
  .meta { font-size: 12px; text-shadow: var(--glow-amber); line-height: 1.3; }
  .phases {
    grid-area: p;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 14px;
  }
  .colhead {
    font-size: 14px;
    border-bottom: 1px solid var(--amber);
    margin-bottom: 6px;
    padding-bottom: 2px;
  }
  .ph {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 34px;
  }
  .pl { font-size: 10px; color: var(--amber-dim); width: 64px; }
  .bar {
    flex: 1;
    height: 18px;
    border: 1px solid var(--amber-deep);
  }
  .bar.lit { background: var(--magi-green); border-color: var(--magi-green); box-shadow: var(--glow-green); }
  .bar.bad { background: var(--alert); border-color: var(--alert); box-shadow: var(--glow-red); }
  .result {
    margin-top: 8px;
    text-align: center;
    border: 1px solid var(--amber);
    padding: 4px;
    font-size: 14px;
  }
  .result.done { background: var(--amber); color: #000; }

  .matrix { grid-area: m; position: relative; }
  .mhead { display: flex; justify-content: space-between; font-size: 12px; border-bottom: 1px solid var(--amber); margin-bottom: 8px; }
  .cols { display: flex; gap: 10px; }
  .mcol { flex: 1; display: flex; flex-direction: column; gap: 5px; }
  .pg {
    height: 22px;
    transform: skewY(var(--skew));
    display: flex;
    align-items: center;
    justify-content: flex-end;
    padding-right: 3px;
  }
  .pg span { font-size: 8px; color: #000; transform: skewY(32deg); }
  .pg.ok { background: var(--magi-green); }
  .pg.ng { background: var(--alert); }
  .border {
    position: absolute;
    left: 20%;
    top: 46%;
    transform: rotate(-20deg);
    background: #000;
    border: 2px solid var(--alert);
    color: var(--alert);
    padding: 2px 10px;
    font-size: 14px;
    letter-spacing: 0.18em;
    text-shadow: var(--glow-red);
  }
  .links { grid-area: l; font-size: 11px; border-top: 2px solid var(--amber); padding-top: 6px; }
  .lt { font-size: 12px; margin-bottom: 4px; }
  .lrow { display: grid; grid-template-columns: 1fr 1.2fr 1fr 1fr; padding: 2px 0; border-bottom: 1px solid var(--amber-deep); }
  .ok { color: var(--magi-green); }
  .off { color: var(--sky); }

  :global(.layout-stack) .status {
    grid-template-columns: 1fr;
    grid-template-areas: "h" "p" "m" "l";
    padding: 14px 12px;
  }
  :global(.layout-stack) header { flex-wrap: wrap; }
</style>
