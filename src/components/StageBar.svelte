<!-- Progress through the council's stages, plus live tokens / cost and a cancel button. -->
<script lang="ts">
  import { magi, cancel } from "../lib/deliberation.svelte";
  import { STAGE_LABEL } from "../lib/report";
  import { fmtTokens, fmtUsd } from "../lib/pricing";
  import type { RoundKind } from "../lib/engine";
  import { activeCouncil } from "../lib/councils.svelte";
  import { anyLinked } from "../lib/units.svelte";

  const plan = $derived.by((): { kind: RoundKind; round: number }[] => {
    const rules = magi.mode === "DEMO" || !anyLinked() ? { protocol: "quick", synthesis: true } : activeCouncil().rules;
    const n = rules.protocol === "deep" ? 2 : rules.protocol === "debate" ? 1 : 0;
    const s: { kind: RoundKind; round: number }[] = [{ kind: "answer", round: 1 }];
    for (let r = 1; r <= n; r++) s.push({ kind: "critique", round: r }, { kind: "revise", round: r });
    s.push({ kind: "vote", round: 1 });
    if (rules.synthesis) s.push({ kind: "synthesis", round: 1 });
    return s;
  });
  const at = $derived(magi.stage?.index ?? 0);
</script>

<div class="stagebar" role="status" aria-live="polite" aria-label="Stage {at} of {plan.length}: {magi.stage ? STAGE_LABEL[magi.stage.kind].en : ''}">
  <ol class="segs">
    {#each plan as s, i (i)}
      <li class:done={i + 1 < at} class:now={i + 1 === at}>
        <span class="jp">{STAGE_LABEL[s.kind].jp}</span>
        <span class="ui">{STAGE_LABEL[s.kind].en}{s.kind === "critique" || s.kind === "revise" ? (plan.filter((p) => p.kind === s.kind).length > 1 ? ` ${s.round}` : "") : ""}</span>
      </li>
    {/each}
  </ol>
  <div class="meter mono">
    <span>TOKENS {fmtTokens(magi.tokens)}</span>
    <span>COST {magi.mode === "DEMO" ? "$0" : magi.costKnown ? fmtUsd(magi.cost) : magi.cost > 0 ? `≥${fmtUsd(magi.cost)}` : "N/A"}</span>
    <button class="stop ui" onclick={cancel} title="Stop the deliberation (Esc)">中断 · CANCEL</button>
  </div>
</div>

<style>
  .stagebar {
    display: flex;
    align-items: center;
    gap: 12px;
    border-top: 2px solid var(--amber);
    padding-top: 8px;
  }
  .segs {
    list-style: none;
    display: flex;
    gap: 4px;
    margin: 0;
    padding: 0;
    flex: 1;
    min-width: 0;
  }
  li {
    flex: 1;
    min-width: 0;
    border: 1px solid var(--amber-deep);
    padding: 3px 6px;
    display: flex;
    flex-direction: column;
    line-height: 1.1;
    color: var(--amber-deep);
    clip-path: polygon(0 0, calc(100% - 7px) 0, 100% 50%, calc(100% - 7px) 100%, 0 100%);
  }
  li .jp {
    font-family: var(--font-jp-display);
    font-weight: 800;
    font-size: 16px;
  }
  li .ui {
    font-size: 10px;
    letter-spacing: 0.08em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  li.done {
    background: var(--amber-deep);
    color: #000;
    border-color: var(--amber-deep);
  }
  li.now {
    background: var(--amber);
    color: #000;
    border-color: var(--amber);
    animation: pulse 1s steps(2, jump-none) infinite;
  }
  :global(.calm) li.now {
    animation: none;
  }
  @keyframes pulse {
    50% {
      background: var(--amber-hot);
    }
  }
  .meter {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 11px;
    color: var(--amber);
    white-space: nowrap;
  }
  .stop {
    background: #000;
    color: var(--alert);
    border: 1px solid var(--alert);
    font-size: 12px;
    padding: 4px 10px;
  }
  .stop:hover,
  .stop:focus-visible {
    background: var(--alert);
    color: #000;
  }
  :global(.layout-stack) .stagebar {
    flex-direction: column;
    align-items: stretch;
  }
  :global(.layout-stack) li .ui {
    display: none;
  }
  :global(.layout-stack) .meter {
    justify-content: space-between;
  }
</style>
