<!--
  MAGI Tri-Core (bible 6.1): three interlocking chamfered slabs around a MAGI hub.
  States per unit: idle (outline), thinking / voting (hatched, blinking at 2 Hz), waiting (blue overlay:
  done with the current stage), and at the end green for every brain that finished (approve, done;
  a losing vote, reject, keeps a red edge), none (blue with glitch blocks eating in).
  Clicking a slab opens that unit's hidden answer.
-->
<script lang="ts">
  import { UNITS, type UnitId } from "../lib/script";
  import type { UnitState } from "../lib/deliberation.svelte";

  let {
    units,
    onselect,
    selectable = false,
    fragments = {},
    locked = {},
    pulse = false,
  }: {
    units: Record<UnitId, UnitState>;
    onselect?: (u: UnitId) => void;
    selectable?: boolean;
    /** A short line of what each facet is thinking, shown under its name. */
    fragments?: Partial<Record<UnitId, string>>;
    /** Brains whose vote just locked in (one flash). */
    locked?: Partial<Record<UnitId, boolean>>;
    /** Finished (green) brains breathe slowly while the resolution is open. */
    pulse?: boolean;
  } = $props();
  const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1) + "…" : t);
  const FRAG_MAX: Record<UnitId, number> = { balthasar: 26, casper: 30, melchior: 30 };

  const SHAPES: Record<UnitId, { points: string; label: [number, number]; rotate?: number }> = {
    balthasar: { points: "215,12 425,12 425,150 362,213 278,213 215,150", label: [320, 112] },
    casper: { points: "12,176 168,176 240,248 240,402 12,402", label: [118, 300] },
    melchior: { points: "628,176 472,176 400,248 400,402 628,402", label: [522, 300] },
  };

  // deterministic "glitch" blocks for the compromised / no-answer state
  function blocks(seed: number) {
    const out: { x: number; y: number; w: number; h: number; d: number }[] = [];
    let s = seed;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    for (let i = 0; i < 16; i++) {
      out.push({ x: rnd() * 620, y: rnd() * 400, w: 14 + rnd() * 70, h: 6 + rnd() * 22, d: rnd() * 2.4 });
    }
    return out;
  }
  const GLITCH = { melchior: blocks(7), balthasar: blocks(19), casper: blocks(41) };

  const ids: UnitId[] = ["balthasar", "casper", "melchior"];
</script>

<svg class="tricore" class:pulse viewBox="0 0 640 414" role="group" aria-label="MAGI units">
  <defs>
    <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="6" height="6" fill="#000" />
      <rect width="2" height="6" fill="var(--amber-deep)" />
    </pattern>
    {#each ids as id (id)}
      <clipPath id="clip-{id}"><polygon points={SHAPES[id].points} /></clipPath>
    {/each}
  </defs>

  <!-- connectors to the hub -->
  <g class="conn">
    <rect x="312" y="213" width="16" height="44" />
    <rect x="240" y="306" width="38" height="12" />
    <rect x="362" y="306" width="38" height="12" />
  </g>

  <text class="hub" x="320" y="324" text-anchor="middle">MAGI</text>

  {#each ids as id, i (id)}
    {@const st = units[id]}
    {@const u = UNITS[id]}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <g
      class="unit {st}"
      class:lock={locked[id]}
      style:--phase="{i * 170}ms"
      role={selectable ? "button" : undefined}
      tabindex={selectable ? 0 : undefined}
      aria-label="{u.name} {u.num}: {st}"
      onclick={() => selectable && onselect?.(id)}
      onkeydown={(e) => selectable && (e.key === "Enter" || e.key === " ") && onselect?.(id)}
    >
      <polygon class="fill" points={SHAPES[id].points} />
      {#if st === "none"}
        <g clip-path="url(#clip-{id})" class="glitch">
          {#each GLITCH[id] as b, k (k)}
            <rect x={b.x} y={b.y} width={b.w} height={b.h} style:animation-delay="{b.d}s" />
          {/each}
        </g>
      {/if}
      <polygon class="edge" points={SHAPES[id].points} />
      <text class="label" x={SHAPES[id].label[0]} y={SHAPES[id].label[1]} text-anchor="middle">
        {u.name}·{u.num}
      </text>
      {#if fragments[id] && st !== "idle"}
        <text class="frag" x={SHAPES[id].label[0]} y={SHAPES[id].label[1] + 30} text-anchor="middle">› {clip(fragments[id]!, FRAG_MAX[id])}</text>
      {/if}
    </g>
  {/each}
</svg>

<style>
  .tricore {
    width: 100%;
    height: 100%;
    overflow: visible;
    display: block;
  }
  .conn rect {
    fill: var(--amber);
    filter: drop-shadow(0 0 3px rgb(247 142 5 / 0.6));
  }
  .hub {
    font-family: var(--font-display);
    font-stretch: 75%;
    font-weight: 900;
    font-size: 30px;
    letter-spacing: 0.06em;
    fill: var(--amber);
    filter: drop-shadow(0 0 4px rgb(247 142 5 / 0.6));
  }
  .unit {
    outline: none;
  }
  .unit[role="button"] {
    cursor: pointer;
  }
  .edge {
    fill: none;
    stroke: var(--amber);
    stroke-width: 2;
    filter: drop-shadow(0 0 3px rgb(247 142 5 / 0.55));
  }
  .unit:focus-visible .edge,
  .unit[role="button"]:hover .edge {
    stroke: var(--amber-hot);
    stroke-width: 4;
  }
  .fill {
    fill: #000;
  }
  .label {
    font-family: var(--font-display);
    font-stretch: 75%;
    font-weight: 800;
    font-size: 30px;
    letter-spacing: 0.04em;
    fill: var(--amber);
  }

  /* thinking: hatched ground blinking at 2 Hz, staggered per unit */
  .thinking .fill,
  .voting .fill {
    fill: url(#hatch);
    animation: think var(--blink) steps(1, end) infinite;
    animation-delay: var(--phase);
  }
  /* waiting: finished its part of the current stage; a steady blue overlay */
  .waiting .fill {
    fill: var(--sky);
    fill-opacity: 0.42;
    filter: drop-shadow(0 0 8px rgb(67 168 231 / 0.35));
  }
  .waiting .edge {
    stroke: var(--sky);
  }
  .waiting .label {
    fill: #e8f6ff;
  }
  .thinking .label,
  .voting .label {
    fill: var(--amber-hot);
  }
  @keyframes think {
    0%, 49.99% { fill-opacity: 1; }
    50%, 100% { fill-opacity: 0; }
  }

  .approve .fill,
  .done .fill,
  .reject .fill {
    fill: var(--magi-green);
    filter: drop-shadow(0 0 10px rgb(82 242 154 / 0.45));
  }
  /* resolved: the green brains breathe, about 0.6 Hz (well under the 3 Hz flash limit) */
  .pulse .approve .fill,
  .pulse .done .fill,
  .pulse .reject .fill {
    animation: breathe 1.6s ease-in-out infinite;
    animation-delay: var(--phase);
  }
  @keyframes breathe {
    0%, 100% { fill-opacity: 1; }
    50% { fill-opacity: 0.35; }
  }
  :global(:root.calm) .pulse .fill {
    animation: none;
  }
  .none .fill {
    fill: var(--sky);
    filter: drop-shadow(0 0 10px rgb(67 168 231 / 0.45));
  }
  .approve .label,
  .done .label,
  .reject .label,
  .none .label {
    fill: #04140b;
  }
  .approve .edge,
  .done .edge { stroke: var(--magi-green); }
  /* outvoted: finished (green) but its answer lost, so the edge stays red */
  .reject .edge { stroke: var(--alert); stroke-width: 6; }
  .none .edge { stroke: var(--sky); }

  .frag {
    font-family: var(--font-mono);
    font-size: 12px;
    letter-spacing: 0.04em;
    fill: var(--amber-hot);
  }
  .waiting .frag { fill: #e8f6ff; }
  .approve .frag,
  .done .frag,
  .reject .frag,
  .none .frag { fill: #04140b; }

  /* vote lock-in: one hard white flash, then back (a single event, well under 3 Hz) */
  .lock .fill {
    animation: lock 0.6s steps(1, end) 1;
  }
  @keyframes lock {
    0% { fill: #fff; fill-opacity: 1; }
    35% { fill: var(--amber-hot); fill-opacity: 1; }
    100% { }
  }

  /* glitch blocks: red pixel staircases flicking in and out in steps */
  .glitch rect {
    fill: var(--blood);
    opacity: 0;
    animation: eat 2.4s steps(1, end) infinite;
  }
  @keyframes eat {
    0% { opacity: 0; }
    20% { opacity: 1; }
    60% { opacity: 1; }
    75% { opacity: 0; }
  }

  :global(:root.calm) .lock .fill,
  :global(:root.calm) .thinking .fill,
  :global(:root.calm) .voting .fill,
  :global(:root.calm) .glitch rect {
    animation: none;
  }
  :global(:root.calm) .glitch rect {
    opacity: 0.8;
  }
  @media (prefers-reduced-motion: reduce) {
    .thinking .fill,
    .voting .fill,
    .glitch rect {
      animation: none;
    }
  }
</style>
