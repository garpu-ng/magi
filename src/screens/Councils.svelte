<!--
  Councils (評議会): who the three units are and how they decide. Six presets ship with
  the app; duplicate one to make your own, then share it as a JSON file.
-->
<script lang="ts">
  import KanjiHead from "../components/KanjiHead.svelte";
  import {
    councils,
    allCouncils,
    setActive,
    saveCouncil,
    deleteCouncil,
    newCouncilFrom,
    canCustomise,
    exportCouncil,
    importCouncil,
    PROTOCOL_LABEL,
    PROTOCOL_HELP,
    RULE_LABEL,
    type Council,
  } from "../lib/councils.svelte";
  import { UNITS, type UnitId } from "../lib/script";
  import { saveText, openText } from "../lib/files";
  import { go } from "../lib/router.svelte";
  import type { Protocol, VoteRule } from "../lib/engine";

  let selectedId = $state(councils.activeId);
  let draft = $state<Council>(structuredClone($state.snapshot(allCouncils().find((c) => c.id === councils.activeId) ?? allCouncils()[0])));
  let dirty = $state(false);
  let msg = $state("");
  let confirmDel = $state(false);

  const readOnly = $derived(!!draft.preset);
  const ORDER: UnitId[] = ["melchior", "balthasar", "casper"];

  function select(c: Council) {
    selectedId = c.id;
    draft = structuredClone($state.snapshot(c));
    dirty = false;
    confirmDel = false;
    msg = "";
  }

  function say(t: string) {
    msg = t;
    setTimeout(() => (msg = ""), 2200);
  }

  function use() {
    setActive(draft.id);
    say("ACTIVE COUNCIL SET");
  }

  async function duplicate() {
    const c = await saveCouncil(newCouncilFrom(draft));
    select(c);
    say("COPY CREATED · EDIT AND SAVE");
  }

  async function save() {
    try {
      const c = await saveCouncil(draft);
      select(c);
      say("SAVED");
    } catch (e) {
      say(String((e as Error).message ?? e));
    }
  }

  async function del() {
    if (!confirmDel) {
      confirmDel = true;
      return;
    }
    await deleteCouncil(draft.id);
    select(allCouncils()[0]);
  }

  async function doExport() {
    const r = await saveText(`magi-council-${draft.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`, exportCouncil(draft), "application/json");
    if (r) say("EXPORTED");
  }

  async function doImport() {
    const text = await openText();
    if (!text) return;
    try {
      select(await importCouncil(text));
      say("IMPORTED");
    } catch (e) {
      say(String((e as Error).message ?? e));
    }
  }

  const touch = () => (dirty = true);
  const budgetText = $derived(draft.rules.budgetUsd == null ? "" : String(draft.rules.budgetUsd));
</script>

<div class="cnc">
  <section class="list">
    <KanjiHead jp="評議会" en="COUNCILS" size={30} />
    <ul>
      {#each allCouncils() as c (c.id)}
        <li>
          <button class="item" class:sel={selectedId === c.id} onclick={() => select(c)} aria-current={councils.activeId === c.id}>
            <span class="jp">{c.jp}</span>
            <span class="nm ui">{c.name}</span>
            {#if councils.activeId === c.id}<span class="act mono">ACTIVE</span>{:else if !c.preset}<span class="own mono">CUSTOM</span>{/if}
          </button>
        </li>
      {/each}
    </ul>
    {#if canCustomise()}
      <button class="mini" onclick={doImport}>IMPORT COUNCIL FILE…</button>
    {:else}
      <p class="mono hint">CUSTOM COUNCILS ARE TURNED OFF BY YOUR ORGANISATION'S POLICY.</p>
    {/if}
  </section>

  <section class="edit">
    <header>
      <div class="titles">
        {#if readOnly}
          <h2 class="ui">{draft.jp} · {draft.name}</h2>
        {:else}
          <div class="names">
            <input class="jpin" maxlength="6" bind:value={draft.jp} oninput={touch} aria-label="Japanese name" />
            <input class="nmin ui" maxlength="40" bind:value={draft.name} oninput={touch} aria-label="Council name" />
          </div>
        {/if}
        {#if readOnly}
          <p class="blurb mono">{draft.blurb}</p>
        {:else}
          <input class="blurbin mono" maxlength="200" bind:value={draft.blurb} oninput={touch} placeholder="WHAT IS THIS COUNCIL FOR?" aria-label="Description" />
        {/if}
      </div>
      <div class="acts">
        <button class="btn" onclick={use} disabled={councils.activeId === draft.id && !dirty}>
          {councils.activeId === draft.id ? "ACTIVE" : "使用 · USE"}
        </button>
        {#if councils.activeId === draft.id}<button class="mini" onclick={() => go("deliberation")}>ASK IT →</button>{/if}
      </div>
    </header>

    <div class="rules">
      <fieldset disabled={readOnly}>
        <legend class="ui">PROTOCOL</legend>
        {#each ["quick", "debate", "deep"] as p (p)}
          <label class="opt" class:on={draft.rules.protocol === p}>
            <input type="radio" name="protocol" value={p} checked={draft.rules.protocol === p} onchange={() => ((draft.rules.protocol = p as Protocol), touch())} />
            <b>{PROTOCOL_LABEL[p as Protocol]}</b>
            <span class="mono">{PROTOCOL_HELP[p as Protocol]}</span>
          </label>
        {/each}
      </fieldset>
      <fieldset disabled={readOnly}>
        <legend class="ui">DECISION</legend>
        {#each ["majority", "unanimous", "weighted"] as r (r)}
          <label class="opt" class:on={draft.rules.rule === r}>
            <input type="radio" name="rule" value={r} checked={draft.rules.rule === r} onchange={() => ((draft.rules.rule = r as VoteRule), touch())} />
            <b>{RULE_LABEL[r as VoteRule]}</b>
          </label>
        {/each}
        <label class="chk"><input type="checkbox" bind:checked={draft.rules.veto} onchange={touch} /> VETO: ANY UNIT MAY BLOCK A HARMFUL ANSWER</label>
        <label class="chk"><input type="checkbox" bind:checked={draft.rules.synthesis} onchange={touch} /> SYNTHESIS: WINNER WRITES THE FINAL ANSWER</label>
        <label class="chk">
          BUDGET CAP $
          <input
            class="num"
            inputmode="decimal"
            value={budgetText}
            placeholder="NONE"
            onchange={(e) => {
              const v = Number(e.currentTarget.value);
              draft.rules.budgetUsd = e.currentTarget.value.trim() && v > 0 ? v : null;
              touch();
            }}
          />
          PER QUESTION
        </label>
      </fieldset>
    </div>

    <div class="personas">
      {#each ORDER as u (u)}
        <label class="persona">
          <span class="ph"><b class="display">{UNITS[u].name}·{UNITS[u].num}</b> <span class="mono">PERSONA</span></span>
          <textarea class="mono" rows="5" maxlength="2000" readonly={readOnly} bind:value={draft.personas[u]} oninput={touch}></textarea>
        </label>
      {/each}
    </div>

    <footer>
      {#if readOnly}
        <span class="mono hint">PRESETS ARE READ-ONLY.</span>
        {#if canCustomise()}<button class="mini" onclick={duplicate}>DUPLICATE TO EDIT</button>{/if}
      {:else}
        <button class="btn" onclick={save} disabled={!dirty}>保存 · SAVE</button>
        {#if canCustomise()}<button class="mini" onclick={duplicate}>DUPLICATE</button>{/if}
        <button class="mini danger" onclick={del}>{confirmDel ? "CONFIRM DELETE" : "DELETE"}</button>
      {/if}
      <button class="mini" onclick={doExport}>EXPORT</button>
      {#if msg}<span class="ok mono" role="status">{msg}</span>{/if}
    </footer>
  </section>
</div>

<style>
  .cnc {
    height: 100%;
    display: grid;
    grid-template-columns: 250px 1fr;
    gap: 16px;
    padding: 16px 20px;
    border: 2px solid var(--amber);
    outline: 1px solid var(--amber-deep);
    outline-offset: -8px;
    min-height: 0;
  }
  section {
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 10px 0;
    overflow-y: auto;
    flex: 1;
  }
  .item {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    background: none;
    border: none;
    border-bottom: 1px solid var(--amber-deep);
    padding: 6px 4px;
    text-align: left;
    color: var(--amber);
  }
  .item:hover,
  .item:focus-visible,
  .item.sel {
    background: rgb(247 142 5 / 0.12);
    outline: none;
  }
  .item.sel {
    box-shadow: inset 3px 0 0 var(--amber);
  }
  .item .jp {
    font: 800 18px var(--font-jp-display);
    min-width: 44px;
  }
  .item .nm {
    font-size: 12px;
    flex: 1;
  }
  .act {
    font-size: 9px;
    background: var(--magi-green);
    color: #000;
    padding: 0 4px;
  }
  .own {
    font-size: 9px;
    color: var(--sky);
  }
  header {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    border-bottom: 2px solid var(--amber);
    padding-bottom: 8px;
  }
  .titles {
    flex: 1;
    min-width: 0;
  }
  h2 {
    margin: 0;
    font-size: 22px;
    color: var(--amber-hot);
  }
  .blurb {
    margin: 4px 0 0;
    font-size: 11px;
    color: var(--amber-dim);
  }
  .names {
    display: flex;
    gap: 6px;
  }
  input,
  textarea {
    background: #000;
    border: 1px solid var(--amber-dim);
    color: var(--amber-hot);
    border-radius: 0;
    padding: 3px 6px;
  }
  input:focus,
  textarea:focus {
    outline: 1px solid var(--amber-hot);
  }
  .jpin {
    width: 70px;
    font: 800 18px var(--font-jp-display);
  }
  .nmin {
    flex: 1;
    font-size: 18px;
    text-transform: uppercase;
  }
  .blurbin {
    width: 100%;
    margin-top: 4px;
    font-size: 11px;
  }
  .acts {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: flex-end;
  }
  .rules {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin: 10px 0;
  }
  fieldset {
    border: 1px solid var(--amber-deep);
    margin: 0;
    padding: 6px 10px 8px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  legend {
    font-size: 11px;
    letter-spacing: 0.14em;
    color: var(--amber-dim);
    padding: 0 4px;
  }
  .opt {
    display: grid;
    grid-template-columns: auto auto 1fr;
    gap: 6px;
    align-items: baseline;
    font-size: 12px;
    color: var(--amber-dim);
  }
  .opt.on {
    color: var(--amber-hot);
  }
  .opt.on b {
    background: var(--amber);
    color: #000;
    padding: 0 4px;
  }
  .opt span {
    font-size: 10px;
  }
  .chk {
    font: 11px var(--font-mono);
    color: var(--amber);
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .num {
    width: 60px;
    font: 11px var(--font-mono);
  }
  input[type="radio"],
  input[type="checkbox"] {
    accent-color: var(--amber);
  }
  fieldset:disabled {
    opacity: 0.75;
  }
  .personas {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
    flex: 1;
    min-height: 0;
  }
  .persona {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .ph {
    font-size: 11px;
    color: var(--amber-dim);
    margin-bottom: 3px;
  }
  .ph b {
    font-size: 18px;
    color: var(--amber);
  }
  .persona textarea {
    flex: 1;
    resize: none;
    font-size: 11px;
    line-height: 1.45;
  }
  .persona textarea[readonly] {
    color: var(--amber-dim);
  }
  footer {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 10px;
  }
  .hint {
    font-size: 11px;
    color: var(--amber-dim);
  }
  .btn {
    background: #000;
    border: 2px solid var(--amber);
    color: var(--amber);
    font: 800 13px var(--font-display);
    font-stretch: var(--stretch-ui);
    padding: 3px 12px;
  }
  .btn:hover:not(:disabled),
  .btn:focus-visible {
    background: var(--amber);
    color: #000;
  }
  .btn:disabled {
    opacity: 0.5;
  }
  .mini {
    background: #000;
    border: 1px solid var(--amber-dim);
    color: var(--amber);
    font: 11px var(--font-mono);
    padding: 3px 8px;
  }
  .mini:hover,
  .mini:focus-visible {
    background: var(--amber);
    color: #000;
  }
  .mini.danger {
    border-color: var(--alert);
    color: var(--alert);
  }
  .mini.danger:hover {
    background: var(--alert);
    color: #000;
  }
  .ok {
    font-size: 11px;
    color: var(--magi-green);
  }
  :global(.layout-stack) .cnc {
    grid-template-columns: 1fr;
    padding: 12px;
    border-width: 1px;
    outline: none;
  }
  :global(.layout-stack) .rules,
  :global(.layout-stack) .personas {
    grid-template-columns: 1fr;
  }
  :global(.layout-stack) ul {
    max-height: 30vh;
  }
</style>
