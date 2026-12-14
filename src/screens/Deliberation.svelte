<!-- Deliberation (home): proposal console -> three units think -> one agreed answer. -->
<script lang="ts">
  import TriCore from "../components/TriCore.svelte";
  import KanjiHead from "../components/KanjiHead.svelte";
  import Stamp from "../components/Stamp.svelte";
  import TypeOn from "../components/TypeOn.svelte";
  import UnitDetail from "../components/UnitDetail.svelte";
  import Takeover from "../components/Takeover.svelte";
  import IterationClock from "../components/IterationClock.svelte";
  import { anyLinked } from "../lib/units.svelte";
  import { go } from "../lib/router.svelte";
  import { magi, submit, reset } from "../lib/deliberation.svelte";
  import { settings } from "../lib/settings.svelte";
  import { UNITS, UNIT_ORDER, type UnitId } from "../lib/script";

  let draft = $state("");
  let open = $state<UnitId | null>(null);
  let input: HTMLTextAreaElement | undefined = $state();

  const stamp = $derived.by(() => {
    if (magi.phase === "deliberating") return { jp: "審議中", en: "DELIBERATING", tone: "red" as const, blink: true };
    if (magi.verdict === "approve") return { jp: "承認", en: `APPROVED ${magi.tally}`, tone: "green" as const, blink: false };
    if (magi.verdict === "reject") return { jp: "否決", en: "REJECTED", tone: "red" as const, blink: false };
    if (magi.verdict === "deadlock") return { jp: "審議不能", en: "DEADLOCK", tone: "red" as const, blink: true };
    return { jp: "待機", en: "STANDBY", tone: "amber" as const, blink: false };
  });

  const showDeadlock = $derived(magi.phase === "resolved" && magi.verdict === "deadlock");

  function send(e?: Event) {
    e?.preventDefault();
    if (magi.phase === "deliberating") return;
    open = null;
    submit(draft);
  }

  function again() {
    reset();
    draft = "";
    queueMicrotask(() => input?.focus());
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) send(e);
  }

  const voteLabel = (u: UnitId) => {
    const s = magi.units[u];
    return s === "approve" ? "承認" : s === "reject" ? "否決" : s === "none" ? "無回答" : s === "voting" ? "投票中" : s === "thinking" ? "審議中" : "待機";
  };
</script>

<div class="delib">
  <div class="head-l">
    <KanjiHead jp="提訴" en="PROPOSAL" size={38} />
    <div class="meta mono">
      <div>CODE : {magi.code}</div>
      <div>FILE : MAGI_SYS</div>
      <div>EXTENTION : 4088</div>
      <div>EX_MODE : {magi.phase === "idle" ? (anyLinked() ? "LIVE" : "DEMO") : magi.mode}</div>
      <div>PRIORITY : AAA</div>
    </div>
  </div>

  <div class="head-r">
    <KanjiHead jp="決議" en="RESOLUTION" size={38} />
    <div class="stampwrap"><Stamp {...stamp} /></div>
    {#if settings.clock}<div class="clockwrap"><IterationClock /></div>{/if}
  </div>

  <div class="core">
    <TriCore units={magi.units} selectable={magi.phase !== "idle"} onselect={(u) => (open = u)} />
  </div>

  <div class="votes">
    {#each UNIT_ORDER as u (u)}
      <button class="vote ui {magi.units[u]}" disabled={magi.phase === "idle"} onclick={() => (open = u)}>
        <span class="n">{UNITS[u].num}</span>
        <span class="nm">{UNITS[u].name}</span>
        <span class="v">{voteLabel(u)}</span>
      </button>
    {/each}
  </div>

  {#if settings.clock}<div class="clock-stack"><IterationClock /></div>{/if}

  <div class="console">
    {#if magi.phase === "resolved" && magi.resolution}
      <div class="verdict {magi.verdict}">
        <div class="vhead">
          <span class="vjp">{magi.resolution.headlineJp}</span>
          <span class="vword display">{magi.resolution.headline}</span>
        </div>
        <div class="vbody">
          <TypeOn lines={magi.resolution.body.split("\n")} msPerChar={magi.mode === "LIVE" ? 5 : 18} />
        </div>
        <div class="vfoot ui">
          <span>SELECT A UNIT TO VIEW ITS OWN ANSWER</span>
          <button class="btn" onclick={again}>新規提訴 · NEW PROPOSAL</button>
        </div>
      </div>
    {:else}
      <form class="prop" onsubmit={send}>
        <label class="plabel" for="proposal">
          <span class="jp">提訴内容</span>
          <span class="ui">ENTER PROPOSAL FOR MAGI RESOLUTION</span>
        </label>
        <div class="row">
          <span class="prompt mono">&gt;</span>
          <textarea
            id="proposal"
            bind:this={input}
            bind:value={draft}
            onkeydown={onKey}
            rows="2"
            maxlength="4000"
            spellcheck="false"
            placeholder="TYPE ANYTHING…"
            disabled={magi.phase === "deliberating"}
          ></textarea>
          <button class="btn submit" type="submit" disabled={magi.phase === "deliberating"}>
            <span class="jp">提出</span><span class="ui">SUBMIT</span>
          </button>
        </div>
        <div class="pfoot mono">
          <span>{draft.length.toString().padStart(4, "0")}/4000</span>
          {#if magi.phase === "deliberating"}
            <span class="stepl">{magi.step}</span>
          {:else if !anyLinked()}
            <button type="button" class="link" onclick={() => go("connections")}>DEMO MODE · LINK YOUR AI IN 接続 CONNECTIONS →</button>
          {:else}
            <span class="stepl">LIVE · ENTER TO SUBMIT · SHIFT+ENTER FOR NEW LINE</span>
          {/if}
        </div>
      </form>
    {/if}
  </div>

  {#if open}
    <UnitDetail unit={open} result={magi.results[open]} proposal={magi.proposal} onclose={() => (open = null)} />
  {/if}

  {#if showDeadlock}
    <Takeover
      variant="deadlock"
      detail={UNIT_ORDER.map(
        (u) =>
          `${UNITS[u].name}·${UNITS[u].num} ....... ${magi.units[u] === "none" ? (magi.results[u] && magi.results[u]?.answer !== "—" ? "ANSWERED · NO QUORUM" : "NO ANSWER") : magi.units[u] === "approve" ? "ENDORSED" : "SPLIT VOTE"}${magi.results[u]?.error ? ` · ${magi.results[u]?.error}` : ""}`,
      )}
      onclose={again}
    />
  {/if}
</div>

<style>
  .delib {
    position: relative;
    height: 100%;
    display: grid;
    grid-template-columns: 1fr 1fr;
    grid-template-rows: auto 1fr auto auto;
    grid-template-areas:
      "hl hr"
      "core core"
      "votes votes"
      "console console";
    padding: 22px 26px 20px;
    gap: 6px 10px;
    border: 2px solid var(--amber);
    outline: 1px solid var(--amber-deep);
    outline-offset: -8px;
  }
  .head-l { grid-area: hl; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
  .head-r { grid-area: hr; display: flex; flex-direction: column; align-items: flex-end; gap: 10px; }
  .meta {
    font-size: 12px;
    line-height: 1.25;
    color: var(--amber);
    text-shadow: var(--glow-amber);
    text-transform: uppercase;
  }
  .core {
    grid-area: core;
    min-height: 0;
    display: flex;
    justify-content: center;
    margin-top: -64px;
  }
  .core :global(svg) {
    max-width: 640px;
  }
  .votes {
    grid-area: votes;
    display: none;
    gap: 6px;
  }
  .vote {
    flex: 1;
    display: flex;
    align-items: baseline;
    gap: 6px;
    background: #000;
    border: 1px solid var(--amber);
    padding: 4px 6px;
    font-size: 12px;
  }
  .vote .n { font-size: 18px; font-weight: 900; }
  .vote .v { white-space: nowrap; margin-left: auto; font-family: var(--font-jp-display); }
  .vote.approve { background: var(--magi-green); color: #000; border-color: var(--magi-green); }
  .vote.reject { background: var(--alert); color: #000; border-color: var(--alert); }
  .vote.none { background: var(--sky); color: #000; border-color: var(--sky); }

  .console {
    grid-area: console;
  }
  .prop,
  .verdict {
    border-top: 2px solid var(--amber);
    padding-top: 8px;
  }
  .plabel {
    display: flex;
    align-items: baseline;
    gap: 12px;
    margin-bottom: 6px;
  }
  .plabel .jp {
    font-family: var(--font-jp-display);
    font-weight: 800;
    font-size: 20px;
    background: var(--amber);
    color: #000;
    padding: 0 8px;
  }
  .plabel .ui {
    font-size: var(--fs-12);
    color: var(--amber-dim);
    letter-spacing: 0.12em;
  }
  .row {
    display: flex;
    align-items: stretch;
    gap: 8px;
  }
  .prompt {
    font-size: 22px;
    line-height: 1.6;
    color: var(--amber-hot);
  }
  textarea {
    flex: 1;
    resize: none;
    background: var(--abyss);
    border: 1px solid var(--amber-dim);
    color: var(--amber-hot);
    font-family: var(--font-mono);
    font-size: 16px;
    padding: 6px 10px;
    text-transform: uppercase;
    caret-color: var(--amber-hot);
    text-shadow: var(--glow-amber);
    border-radius: 0;
  }
  textarea::placeholder {
    color: var(--amber-deep);
  }
  textarea:focus {
    outline: 2px solid var(--amber);
    outline-offset: 0;
  }
  .btn {
    background: #000;
    border: 2px solid var(--amber);
    outline: 1px solid var(--amber);
    outline-offset: 2px;
    color: var(--amber);
    font-family: var(--font-display);
    font-stretch: var(--stretch-ui);
    font-weight: 800;
    text-transform: uppercase;
    padding: 4px 14px;
    clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 10px 100%, 0 calc(100% - 10px));
  }
  .btn:hover:not(:disabled),
  .btn:focus-visible {
    background: var(--amber);
    color: #000;
  }
  .btn:disabled {
    opacity: 0.35;
    cursor: wait;
  }
  .submit {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-width: 96px;
  }
  .submit .jp {
    font-family: var(--font-jp-display);
    font-size: 22px;
    line-height: 1;
  }
  .submit .ui {
    font-size: 12px;
    letter-spacing: 0.2em;
  }
  .pfoot {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 11px;
    color: var(--amber-dim);
    margin-top: 4px;
    padding-left: 22px;
  }
  .clockwrap {
    margin-top: 10px;
    margin-right: 6px;
  }
  .clock-stack {
    display: none;
  }
  .stepl {
    color: var(--amber);
  }
  .link {
    background: none;
    border: none;
    color: var(--amber-hot);
    font: inherit;
    padding: 0;
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .vhead {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .vjp {
    white-space: nowrap;
    font-family: var(--font-jp-display);
    font-weight: 800;
    font-size: 40px;
    padding: 0 10px;
    color: #000;
    background: var(--magi-green);
    line-height: 1.15;
  }
  .vword {
    font-size: 64px;
    color: var(--magi-green);
    text-shadow: var(--glow-green);
    letter-spacing: 0.01em;
    padding-top: 6px;
  }
  .reject .vjp { background: var(--alert); }
  .reject .vword { color: var(--alert); text-shadow: var(--glow-red); }
  .vbody {
    font-size: 14px;
    line-height: 1.5;
    color: var(--amber-hot);
    text-shadow: var(--glow-amber);
    min-height: 44px;
    max-height: 150px;
    overflow-y: auto;
    margin: 6px 0;
    padding-right: 6px;
  }
  .vfoot {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 11px;
    color: var(--amber-dim);
    letter-spacing: 0.1em;
    gap: 10px;
  }
  .vfoot .btn {
    font-size: 13px;
  }

  /* --- stacked phone layout --- */
  :global(.layout-stack) .delib {
    grid-template-columns: 1fr auto;
    grid-template-rows: auto auto auto auto;
    padding: 14px 12px;
    border-width: 1px;
    outline: none;
  }
  :global(.layout-stack) .core {
    margin-top: 0;
  }
  :global(.layout-stack) .votes {
    display: flex;
  }
  :global(.layout-stack) .vword {
    font-size: 42px;
  }
  :global(.layout-stack) .vjp {
    font-size: 28px;
  }
  :global(.layout-stack) .vhead {
    flex-wrap: wrap;
    gap: 4px 10px;
  }
  :global(.layout-stack) .vbody {
    max-height: none;
  }
  :global(.layout-stack) .clockwrap {
    display: none;
  }
  :global(.layout-stack) .clock-stack {
    display: flex;
    grid-column: 1 / -1;
    justify-content: flex-end;
    padding: 6px 8px 2px;
  }
  :global(.layout-stack) .vfoot {
    flex-direction: column;
    align-items: stretch;
  }
  :global(.layout-stack) .head-r :global(.stamp .jp) {
    font-size: 20px;
  }
</style>
