<!--
  Archive (記録): every session the MAGI deliberated, newest first, as coded rows.
  Search, filter by verdict, pin, read the full record, export, or continue a session.
-->
<script lang="ts">
  import KanjiHead from "../components/KanjiHead.svelte";
  import Markdown from "../components/Markdown.svelte";
  import { archive, searchIndex, getSession, deleteSession, updateSession, type Session } from "../lib/sessions.svelte";
  import { resume } from "../lib/deliberation.svelte";
  import { go } from "../lib/router.svelte";
  import { sessionMarkdown, recordJson } from "../lib/report";
  import { saveText, stamp } from "../lib/files";
  import { fmtUsd } from "../lib/pricing";
  import { storePath } from "../lib/store";
  import { UNITS } from "../lib/script";
  import type { Verdict } from "../lib/engine";

  let q = $state("");
  let filter = $state<Verdict | "all">("all");
  let selected = $state<string | null>(null);
  let session = $state<Session | null>(null);
  let confirmDel = $state(false);
  let msg = $state("");
  let where = $state("");

  storePath().then((p) => (where = p)).catch(() => {});

  const rows = $derived(searchIndex(q, filter));
  const VJ: Record<Verdict, string> = { approve: "承認", deadlock: "審議不能", vetoed: "否決", cancelled: "中断" };
  const VE: Record<Verdict, string> = { approve: "RESOLVED", deadlock: "DEADLOCK", vetoed: "VETOED", cancelled: "CANCELLED" };
  const date = (t: number) => new Date(t).toLocaleString(undefined, { year: "2-digit", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

  async function pick(id: string) {
    selected = id;
    confirmDel = false;
    session = await getSession(id);
  }

  $effect(() => {
    if (!selected && rows.length) pick(rows[0].id);
  });

  async function cont() {
    if (!session) return;
    await resume(session.id);
    go("deliberation");
  }

  async function del() {
    if (!session) return;
    if (!confirmDel) {
      confirmDel = true;
      return;
    }
    await deleteSession(session.id);
    session = null;
    selected = null;
    confirmDel = false;
  }

  async function pin() {
    if (!session) return;
    await updateSession(session.id, { pinned: !session.pinned });
    session.pinned = !session.pinned;
  }

  const metaOf = (t: Session["turns"][number]) => ({ at: t.at, code: t.code, mode: t.mode, council: t.council });

  async function exportMd() {
    if (!session) return;
    const s = session;
    const ok = await saveText(`magi-session-${stamp()}.md`, sessionMarkdown(s.title, s.turns.map((t) => ({ record: t.record, meta: metaOf(t) }))), "text/markdown");
    msg = ok ? "SAVED" : "";
  }
  async function exportJson() {
    if (!session) return;
    const ok = await saveText(`magi-session-${stamp()}.json`, recordJson({ session: $state.snapshot(session) }), "application/json");
    msg = ok ? "SAVED" : "";
  }

  function onKey(e: KeyboardEvent) {
    if (!["ArrowDown", "ArrowUp"].includes(e.key) || !rows.length) return;
    e.preventDefault();
    const i = rows.findIndex((r) => r.id === selected);
    const n = e.key === "ArrowDown" ? Math.min(rows.length - 1, i + 1) : Math.max(0, i - 1);
    pick(rows[n].id);
    document.getElementById(`row-${rows[n].id}`)?.focus();
  }
</script>

<div class="arch">
  <section class="list">
    <KanjiHead jp="記録" en="ARCHIVE" size={30} />
    <div class="tools">
      <input class="search mono" type="search" bind:value={q} placeholder="SEARCH PROPOSALS AND ANSWERS…" aria-label="Search the archive" />
      <div class="filters" role="radiogroup" aria-label="Filter by verdict">
        {#each [["all", "ALL"], ["approve", "承認"], ["deadlock", "審議不能"], ["vetoed", "否決"]] as [v, l] (v)}
          <button role="radio" aria-checked={filter === v} class:on={filter === v} onclick={() => (filter = v as Verdict | "all")}>{l}</button>
        {/each}
      </div>
    </div>
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <ol class="rows" role="listbox" aria-label="Sessions" tabindex="-1" onkeydown={onKey}>
      {#each rows as r (r.id)}
        <li role="option" aria-selected={selected === r.id}>
          <button id="row-{r.id}" class="row {r.verdict}" class:sel={selected === r.id} onclick={() => pick(r.id)}>
            <span class="code mono">CODE : {r.code}</span>
            <span class="v">{VJ[r.verdict]}</span>
            <span class="t">{r.pinned ? "◆ " : ""}{r.title}</span>
            <span class="d mono">{date(r.updatedAt)}{r.turns > 1 ? ` · ${r.turns} TURNS` : ""} · {r.council}{r.api ? " · VIA API" : ""}</span>
          </button>
        </li>
      {:else}
        <li class="empty mono">{archive.index.length ? "NO MATCH." : "NOTHING ON RECORD YET. EVERY DELIBERATION IS SAVED HERE, ON THIS MACHINE ONLY."}</li>
      {/each}
    </ol>
    <p class="where mono">{archive.index.length} SESSIONS · STORED IN {where}</p>
  </section>

  <section class="detail">
    {#if session}
      {@const s = session}
      <header>
        <h2 class="ui">{s.title}</h2>
        <div class="acts">
          <button class="btn" onclick={cont}>続行 · CONTINUE</button>
          <button class="mini" onclick={pin}>{s.pinned ? "UNPIN" : "PIN"}</button>
          <button class="mini" onclick={exportMd}>EXPORT .MD</button>
          <button class="mini" onclick={exportJson}>.JSON</button>
          <button class="mini danger" onclick={del}>{confirmDel ? "CONFIRM DELETE" : "DELETE"}</button>
          {#if msg}<span class="ok mono">{msg}</span>{/if}
        </div>
      </header>
      <div class="turns">
        {#each s.turns as t, i (i)}
          {@const o = t.record.outcome}
          <article class="turn {o.verdict}">
            <div class="th mono">
              <span class="badge">{VJ[o.verdict]} {VE[o.verdict]} {o.tally}</span>
              <span>CODE {t.code} · {date(t.at)} · {t.council.name} · {t.source === "api" ? "API" : t.mode} · {(t.record.ms / 1000).toFixed(1)}S · {t.mode === "DEMO" ? "$0" : t.record.costKnown ? fmtUsd(t.record.cost) : "COST N/A"}</span>
            </div>
            <blockquote class="mono">&gt; {t.record.proposal}</blockquote>
            {#if o.final}
              <Markdown text={o.final} />
            {:else}
              <p class="mono note">{o.note}</p>
            {/if}
            {#if o.minority.length}
              <ul class="dis mono">
                {#each o.minority as d (d.unit)}<li><b>{UNITS[d.unit].name}·{UNITS[d.unit].num}</b> {d.reason}</li>{/each}
              </ul>
            {/if}
          </article>
        {/each}
      </div>
    {:else}
      <p class="mono empty">SELECT A SESSION.</p>
    {/if}
  </section>
</div>

<style>
  .arch {
    height: 100%;
    display: grid;
    grid-template-columns: 380px 1fr;
    gap: 14px;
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
  .tools {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 8px 0;
  }
  .search {
    background: #000;
    border: 1px solid var(--amber-dim);
    color: var(--amber-hot);
    font-size: 12px;
    padding: 5px 8px;
    border-radius: 0;
  }
  .search:focus {
    outline: 1px solid var(--amber-hot);
  }
  .filters {
    display: flex;
    gap: 4px;
  }
  .filters button {
    flex: 1;
    background: #000;
    border: 1px solid var(--amber-deep);
    color: var(--amber-dim);
    font: 800 13px var(--font-jp-display);
    padding: 2px 0;
  }
  .filters button.on {
    background: var(--amber);
    color: #000;
    border-color: var(--amber);
  }
  .rows {
    list-style: none;
    margin: 0;
    padding: 0 4px 0 0;
    overflow-y: auto;
    flex: 1;
    border-top: 1px solid var(--amber-deep);
  }
  .row {
    width: 100%;
    display: grid;
    grid-template-columns: auto 1fr auto;
    grid-template-areas: "code t v" "d d d";
    gap: 0 8px;
    text-align: left;
    background: none;
    border: none;
    border-bottom: 1px solid var(--amber-deep);
    padding: 5px 4px;
    color: var(--amber);
  }
  .row:hover,
  .row:focus-visible,
  .row.sel {
    background: rgb(247 142 5 / 0.12);
    outline: none;
  }
  .row.sel {
    box-shadow: inset 3px 0 0 var(--amber);
  }
  .code {
    grid-area: code;
    font-size: 11px;
    color: var(--amber-dim);
  }
  .t {
    grid-area: t;
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-family: var(--font-mono);
    color: var(--amber-hot);
  }
  .v {
    grid-area: v;
    font: 800 13px var(--font-jp-display);
    color: var(--magi-green);
  }
  .deadlock .v,
  .vetoed .v {
    color: var(--alert);
  }
  .cancelled .v {
    color: var(--amber-dim);
  }
  .d {
    grid-area: d;
    font-size: 10px;
    color: var(--amber-dim);
  }
  .empty {
    font-size: 12px;
    color: var(--amber-dim);
    padding: 10px 0;
  }
  .where {
    font-size: 10px;
    color: var(--amber-deep);
    margin: 6px 0 0;
    overflow-wrap: anywhere;
  }
  header {
    border-bottom: 2px solid var(--amber);
    padding-bottom: 8px;
  }
  h2 {
    margin: 0 0 8px;
    font-size: 18px;
    letter-spacing: 0.04em;
    color: var(--amber-hot);
    overflow-wrap: anywhere;
  }
  .acts {
    display: flex;
    gap: 6px;
    align-items: center;
    flex-wrap: wrap;
  }
  .btn {
    background: #000;
    border: 2px solid var(--amber);
    color: var(--amber);
    font: 800 13px var(--font-display);
    font-stretch: var(--stretch-ui);
    padding: 3px 12px;
  }
  .btn:hover,
  .btn:focus-visible {
    background: var(--amber);
    color: #000;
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
  .mini.danger:hover,
  .mini.danger:focus-visible {
    background: var(--alert);
    color: #000;
  }
  .ok {
    font-size: 11px;
    color: var(--magi-green);
  }
  .turns {
    overflow-y: auto;
    flex: 1;
    padding-right: 6px;
  }
  .turn {
    border-bottom: 1px dashed var(--amber-deep);
    padding: 10px 0;
  }
  .th {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    align-items: center;
    font-size: 10px;
    color: var(--amber-dim);
    margin-bottom: 6px;
  }
  .badge {
    background: var(--magi-green);
    color: #000;
    padding: 0 6px;
    font-size: 11px;
    font-weight: 700;
  }
  .deadlock .badge,
  .vetoed .badge {
    background: var(--alert);
  }
  .cancelled .badge {
    background: var(--amber-dim);
  }
  blockquote {
    margin: 0 0 8px;
    font-size: 12px;
    color: var(--amber);
    white-space: pre-wrap;
    max-height: 120px;
    overflow: auto;
  }
  .note {
    font-size: 12px;
    color: var(--alert);
  }
  .dis {
    list-style: none;
    padding: 0;
    margin: 6px 0 0;
    font-size: 11px;
    color: var(--amber-dim);
  }
  .dis b {
    color: var(--alert);
    margin-right: 6px;
  }
  :global(.layout-stack) .arch {
    grid-template-columns: 1fr;
    padding: 12px;
    border-width: 1px;
    outline: none;
  }
  :global(.layout-stack) .rows {
    max-height: 40vh;
  }
</style>
