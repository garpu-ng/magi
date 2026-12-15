<!--
  Deliberation (home): proposal console -> three units debate -> one agreed answer.
  After a resolution the console becomes the resolution panel, with the minority report,
  exports and a follow-up line that continues the same session.
-->
<script lang="ts">
  import TriCore from "../components/TriCore.svelte";
  import KanjiHead from "../components/KanjiHead.svelte";
  import Stamp from "../components/Stamp.svelte";
  import UnitDetail from "../components/UnitDetail.svelte";
  import Takeover from "../components/Takeover.svelte";
  import IterationClock from "../components/IterationClock.svelte";
  import StageBar from "../components/StageBar.svelte";
  import Markdown from "../components/Markdown.svelte";
  import { anyLinked } from "../lib/units.svelte";
  import { go } from "../lib/router.svelte";
  import { magi, submit, reset, cancel } from "../lib/deliberation.svelte";
  import { settings, persistSettings } from "../lib/settings.svelte";
  import { LENGTHS } from "../lib/engine";
  import { stopAlarm } from "../lib/sound";
  import { splitLead } from "../lib/lead";
  function cycleLength() {
    settings.answerLength = LENGTHS[(LENGTHS.indexOf(settings.answerLength) + 1) % LENGTHS.length];
    persistSettings();
  }
  import { activeCouncil, PROTOCOL_LABEL, RULE_LABEL } from "../lib/councils.svelte";
  import { pol } from "../lib/policy.svelte";
  import { applyRules } from "../lib/policy";
  import { UNITS, UNIT_ORDER, type UnitId } from "../lib/script";
  import { turnMarkdown, recordJson } from "../lib/report";
  import { saveText, stamp as fileStamp } from "../lib/files";
  import { fmtTokens, fmtUsd } from "../lib/pricing";
  import { readAttachment, fmtSize, MAX_FILES, type Attachment } from "../lib/attachments";

  let atts = $state<Attachment[]>([]);
  let attErr = $state("");
  let reading = $state(0);
  let dragging = $state(false);
  let filePick: HTMLInputElement | undefined = $state();

  async function addFiles(files: FileList | File[] | null | undefined) {
    attErr = "";
    for (const f of Array.from(files ?? [])) {
      if (atts.length >= MAX_FILES) {
        attErr = `UP TO ${MAX_FILES} FILES`;
        break;
      }
      reading++;
      try {
        atts.push(await readAttachment(f));
      } catch (e) {
        attErr = String((e as Error).message ?? e).toUpperCase();
      } finally {
        reading--;
      }
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    dragging = false;
    if (magi.phase !== "idle") return;
    addFiles(e.dataTransfer?.files);
  }

  function onPaste(e: ClipboardEvent) {
    const files = Array.from(e.clipboardData?.files ?? []);
    if (files.length) {
      e.preventDefault();
      addFiles(files);
    }
  }

  let draft = $state("");
  let follow = $state("");
  let open = $state<UnitId | null>(null);
  let dismissed = $state(false);
  let toast = $state("");
  let input: HTMLTextAreaElement | undefined = $state();

  const council = $derived(activeCouncil());
  const effective = $derived(applyRules(council.rules, pol.policy));
  const live = $derived(magi.phase === "idle" ? anyLinked() : magi.mode === "LIVE");
  const o = $derived(magi.record?.outcome);
  const lead = $derived(o?.final ? splitLead(o.final) : null);
  /** The full resolution is behind a button; the lead sentence stands alone. */
  let full = $state(false);
  $effect(() => {
    if (magi.phase !== "resolved") full = false;
  });
  const STAGE_NAME: Record<string, string> = { answer: "ANSWER", critique: "CRITIQUE", revise: "REVISE", vote: "CROSS-VOTE", synthesis: "SYNTHESIS" };
  const STAGE_JP: Record<string, string> = { answer: "回答", critique: "批判", revise: "修正", vote: "相互投票", synthesis: "統合" };

  const stamp = $derived.by(() => {
    if (magi.phase === "deliberating") return { jp: "審議中", en: "DELIBERATING", tone: "red" as const, blink: true };
    if (magi.verdict === "approve") return { jp: "承認", en: `RESOLVED ${magi.tally}`, tone: "green" as const, blink: false };
    if (magi.verdict === "vetoed") return { jp: "否決", en: "VETOED", tone: "red" as const, blink: false };
    if (magi.verdict === "deadlock") return { jp: "審議不能", en: "DEADLOCK", tone: "red" as const, blink: true };
    if (magi.verdict === "cancelled") return { jp: "中断", en: "CANCELLED", tone: "amber" as const, blink: false };
    return { jp: "待機", en: "STANDBY", tone: "amber" as const, blink: false };
  });

  const takeover = $derived(
    magi.phase === "resolved" && !dismissed && (magi.verdict === "deadlock" || magi.verdict === "vetoed") ? magi.verdict : null,
  );

  function flash(t: string) {
    toast = t;
    setTimeout(() => (toast = ""), 1800);
  }

  function send(e?: Event) {
    e?.preventDefault();
    if (magi.phase === "deliberating" || !draft.trim() || reading) return;
    open = null;
    dismissed = false;
    const files = $state.snapshot(atts) as Attachment[];
    atts = [];
    attErr = "";
    submit(draft, { attachments: files });
  }

  function sendFollow(e?: Event) {
    e?.preventDefault();
    if (magi.phase === "deliberating" || !follow.trim()) return;
    open = null;
    dismissed = false;
    draft = follow;
    submit(follow, { followUp: true });
    follow = "";
  }

  function again() {
    reset();
    draft = "";
    dismissed = false;
    queueMicrotask(() => input?.focus());
  }

  function onKey(e: KeyboardEvent, fn: (e?: Event) => void) {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) fn(e);
  }

  function onWindowKey(e: KeyboardEvent) {
    if (e.key === "Escape" && magi.phase === "deliberating" && !open) cancel();
  }

  const meta = () => ({ at: Date.now(), code: magi.code, mode: magi.mode, council: magi.council });

  async function copyAnswer() {
    if (!o?.final) return;
    await navigator.clipboard.writeText(o.final).then(() => flash("ANSWER COPIED"), () => flash("COPY FAILED"));
  }
  async function exportMd() {
    if (!magi.record) return;
    const r = await saveText(`magi-${magi.code}-${fileStamp()}.md`, turnMarkdown(magi.record, meta()), "text/markdown").catch((e) => flash(String(e)));
    if (r) flash("REPORT SAVED");
  }
  async function exportJson() {
    if (!magi.record) return;
    const r = await saveText(`magi-${magi.code}-${fileStamp()}.json`, recordJson({ ...meta(), record: magi.record }), "application/json").catch((e) => flash(String(e)));
    if (r) flash("RECORD SAVED");
  }

  const voteLabel = (u: UnitId) => {
    const s = magi.units[u];
    return s === "approve" ? "承認" : s === "reject" ? "否決" : s === "none" ? "無回答" : s === "voting" ? "投票中" : s === "waiting" ? "待機中" : s === "done" ? "完了" : s === "thinking" ? "審議中" : "待機";
  };
  const unitName = (u: UnitId) => `${UNITS[u].name}·${UNITS[u].num}`;
</script>

<svelte:window onkeydown={onWindowKey} />

<div class="delib" class:resolved={magi.phase === "resolved"} class:full class:busy={magi.phase === "deliberating"}>
  <div class="head-l">
    <KanjiHead jp="提訴" en="PROPOSAL" size={38} />
    <div class="meta mono">
      <div>CODE : {magi.code}{magi.turn > 1 ? ` · TURN ${magi.turn}` : ""}</div>
      <div>
        COUNCIL :
        <button class="chip" onclick={() => go("councils")} disabled={magi.phase === "deliberating"} title="Choose the council">
          {magi.phase === "idle" ? council.name : magi.council.name} ▸
        </button>
      </div>
      <div>PROTOCOL : {live ? `${PROTOCOL_LABEL[effective.rules.protocol]} · ${RULE_LABEL[effective.rules.rule]}` : "QUICK · SCRIPTED"}{#if live && effective.changed.length}<span class="polmark" title="Adjusted by {pol.policy?.name} policy: {effective.changed.join(', ')}">&nbsp;·&nbsp;POLICY</span>{/if}</div>
      {#if live}
        <div>
          LENGTH :
          <button class="chip" onclick={cycleLength} disabled={magi.phase === "deliberating"} title="Answer length (click to change)">{settings.answerLength} ▸</button>
        </div>
      {/if}
      <div>EX_MODE : {live ? "LIVE" : "DEMO"}</div>
    </div>
  </div>

  <div class="head-r">
    <KanjiHead jp="決議" en="RESOLUTION" size={38} />
    <div class="stampwrap"><Stamp {...stamp} /></div>
    {#if settings.clock}<div class="clockwrap"><IterationClock /></div>{/if}
  </div>

  <div class="core">
    <TriCore
      units={magi.units}
      selectable={magi.phase !== "idle"}
      onselect={(u) => (open = u)}
      fragments={magi.phase === "deliberating" ? Object.fromEntries(UNIT_ORDER.map((u) => [u, magi.live[u].fragment])) : {}}
      locked={Object.fromEntries(UNIT_ORDER.map((u) => [u, magi.live[u].locked]))}
      pulse={magi.phase === "resolved"}
    />
    {#key magi.shift}
      {#if magi.phase === "deliberating" && magi.shift > 0 && magi.stage}
        <div class="shift" aria-hidden="true">
          <div class="sweep"></div>
          <div class="shiftlabel">
            <span class="sjp">{STAGE_JP[magi.stage.kind]}</span>
            <span class="sen ui">STAGE {magi.stage.index}/{magi.stage.total} · {STAGE_NAME[magi.stage.kind]}</span>
          </div>
        </div>
      {/if}
    {/key}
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

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="console"
    class:drag={dragging}
    ondragover={(e) => {
      if (magi.phase === "idle" && e.dataTransfer?.types.includes("Files")) {
        e.preventDefault();
        dragging = true;
      }
    }}
    ondragleave={() => (dragging = false)}
    ondrop={onDrop}
  >
    {#if magi.phase === "deliberating"}
      <StageBar />
      <div class="echo mono" title={magi.proposal}><span class="pno">PROPOSAL {magi.code} · SUBMITTED BY OPERATOR</span> &gt; {magi.proposal}</div>
      <div class="pfoot mono">
        <span>SELECT A BRAIN TO MONITOR ITS FACET</span>
        <span>ESC TO ABORT</span>
      </div>
    {:else if magi.phase === "resolved" && magi.record && o}
      <div class="verdict {magi.verdict}">
        <div class="vhead">
          {#if magi.resolution}
            <span class="vjp">{magi.resolution.headlineJp}</span>
            <span class="vword display">{magi.resolution.headline}</span>
          {:else if magi.verdict === "vetoed"}
            <span class="vjp">否決</span><span class="vword display">VETOED</span>
          {:else}
            <span class="vjp">審議不能</span><span class="vword display">DEADLOCK</span>
          {/if}
          <span class="vmeta mono">
            {#if o.tally}<b>{o.tally}</b>{/if}
            <span>{o.note}</span>
            <span>{fmtTokens(magi.record.usage.input + magi.record.usage.output)} TOK · {magi.mode === "DEMO" ? "$0" : magi.record.costKnown ? fmtUsd(magi.record.cost) : "COST N/A"}</span>
          </span>
        </div>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div class="vbody" tabindex="0" role="region" aria-label="Resolution">
          <div class="q mono" title={magi.proposal}>PROPOSAL {magi.code} &gt; {magi.proposal}</div>
          {#if magi.record.attachments?.length}
            <div class="q mono">⎘ {magi.record.attachments.map((a) => a.name).join(" · ")}</div>
          {/if}
          {#if o.final && lead && !full}
            <p class="lead">{lead.lead}</p>
            {#if lead.rest || o.minority.length}
              <button class="mini more" onclick={() => (full = true)}>全文 FULL RESOLUTION ▾</button>
            {/if}
          {:else if o.final}
            <Markdown text={o.final} />
          {:else if magi.verdict === "cancelled"}
            <p class="mono dim">{magi.resolution?.body}</p>
          {:else}
            <ul class="why mono">
              {#each o.minority as d (d.unit)}
                <li><b>{unitName(d.unit)}</b> {d.reason}</li>
              {/each}
            </ul>
          {/if}
          {#if o.verdict === "approve" && o.minority.length && full}
            <div class="minority">
              <div class="mh ui"><span class="jp">内部葛藤</span> INTERNAL CONFLICT · {o.tally}</div>
              {#each o.minority as d (d.unit)}
                <button class="mrow" onclick={() => (open = d.unit)}>
                  <b class="mono">{unitName(d.unit)} OBJECTS</b>
                  <span>{d.reason}</span>
                </button>
              {/each}
            </div>
          {/if}
          {#if o.final && full}
            <button class="mini more" onclick={() => (full = false)}>要約 LEAD ONLY ▴</button>
            <div class="eot mono">— END OF RESOLUTION · {o.backers.length}/3 AGREE —</div>
          {/if}
        </div>
        <div class="vfoot">
          <div class="acts">
            {#if o.final}<button class="mini" onclick={copyAnswer}>COPY</button>{/if}
            <button class="mini" onclick={exportMd}>EXPORT .MD</button>
            <button class="mini" onclick={exportJson}>.JSON</button>
            <button class="mini" onclick={() => go("archive")}>記録 ARCHIVE</button>
            {#if toast}<span class="toast mono" role="status">{toast}</span>{:else if magi.saveError}<span class="toast err mono">NOT SAVED: {magi.saveError}</span>{/if}
          </div>
          <button class="btn" onclick={again}>新規提訴 · NEW</button>
        </div>
        <form class="follow" onsubmit={sendFollow}>
          <span class="prompt mono">&gt;&gt;</span>
          <textarea
            bind:value={follow}
            onkeydown={(e) => onKey(e, sendFollow)}
            rows="1"
            maxlength="20000"
            spellcheck="false"
            aria-label="Follow-up question"
            placeholder="FOLLOW-UP · THE MAGI REMEMBER THIS SESSION…"
          ></textarea>
          <button class="btn mini-btn" type="submit" disabled={!follow.trim()}><span class="jp">続行</span></button>
        </form>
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
            onkeydown={(e) => onKey(e, send)}
            onpaste={onPaste}
            rows="2"
            maxlength="20000"
            spellcheck="false"
            placeholder="AWAITING PROPOSAL · A QUESTION, A DECISION, A CHOICE OR A PLAN…"
          ></textarea>
          <div class="side">
            <button class="btn submit" type="submit" disabled={!draft.trim() || reading > 0}>
              <span class="jp">提出</span><span class="ui">SUBMIT</span>
            </button>
            <button type="button" class="attach mono" onclick={() => filePick?.click()} title="Attach text, code, PDF or images (or drop / paste them)">
              添付 ATTACH
            </button>
            <input
              bind:this={filePick}
              type="file"
              multiple
              hidden
              accept=".txt,.md,.csv,.json,.pdf,.png,.jpg,.jpeg,.webp,.gif,.py,.js,.ts,.tsx,.jsx,.rs,.go,.java,.c,.cpp,.h,.cs,.rb,.php,.sh,.sql,.yaml,.yml,.toml,.xml,.html,.css,.svelte,.diff,.patch,.log,text/*,image/*,application/pdf"
              onchange={(e) => {
                addFiles(e.currentTarget.files);
                e.currentTarget.value = "";
              }}
            />
          </div>
        </div>
        {#if atts.length || reading || attErr}
          <ul class="chips mono" aria-label="Attached files">
            {#each atts as a (a.id)}
              <li class={a.kind}>
                <span>{a.kind === "image" ? "▣" : "⎘"} {a.name}</span>
                <span class="sz">{fmtSize(a.size)}{a.note ? ` · ${a.note}` : ""}</span>
                <button type="button" aria-label="Remove {a.name}" onclick={() => (atts = atts.filter((x) => x.id !== a.id))}>✕</button>
              </li>
            {/each}
            {#if reading}<li class="busy">READING {reading} FILE{reading > 1 ? "S" : ""}…</li>{/if}
            {#if attErr}<li class="err">{attErr}</li>{/if}
          </ul>
        {/if}
        {#if pol.policy?.notice || pol.error}
          <div class="notice mono" class:bad={!!pol.error} role="note">
            {pol.error ? `POLICY FILE BROKEN: LIVE RUNS ARE BLOCKED. ${pol.error}` : `${pol.policy?.name}: ${pol.policy?.notice}`}
          </div>
        {/if}
        <div class="pfoot mono">
          <span>{draft.length.toString().padStart(5, "0")}/20000</span>
          {#if !anyLinked()}
            <button type="button" class="link" onclick={() => go("connections")}>DEMO MODE · LINK YOUR AI IN 接続 CONNECTIONS →</button>
          {:else}
            <span class="stepl">LIVE · ENTER TO SUBMIT · SHIFT+ENTER FOR NEW LINE</span>
          {/if}
        </div>
      </form>
    {/if}
  </div>

  {#if open}
    <UnitDetail unit={open} onclose={() => (open = null)} />
  {/if}

  {#if takeover && o}
    <Takeover
      variant={takeover === "vetoed" ? "refused" : "deadlock"}
      sub={takeover === "vetoed" ? "A UNIT VETOED EVERY ANSWER" : o.note}
      detail={takeover === "vetoed"
        ? o.veto.map((v) => `${unitName(v.unit)} ....... VETO · ${v.reason.toUpperCase()}`)
        : UNIT_ORDER.map((u) => {
            const d = o.minority.find((m) => m.unit === u);
            return `${unitName(u)} ....... ${d ? d.reason.toUpperCase() : "ENDORSED"}`;
          })}
      onclose={() => {
        dismissed = true;
        stopAlarm();
      }}
    />
  {/if}
</div>

<style>
  .notice {
    font-size: 10px;
    color: var(--amber);
    border-left: 3px solid var(--amber);
    padding: 2px 8px;
    margin: 4px 0 0;
    text-transform: uppercase;
  }
  .notice.bad {
    color: var(--alert);
    border-color: var(--alert);
  }
  .polmark {
    color: var(--amber-hot);
  }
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
  .vote.done { background: var(--magi-green); color: #000; border-color: var(--magi-green); }
  .vote.reject { background: var(--magi-green); color: #000; border-color: var(--alert); box-shadow: inset 0 0 0 2px var(--alert); }
  .vote.waiting { border-color: var(--sky); color: var(--sky); }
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

  /* --- council chip, live echo, resolution panel --- */
  .chip {
    background: none;
    border: 1px solid var(--amber-dim);
    color: var(--amber-hot);
    font: inherit;
    padding: 0 6px;
    text-transform: uppercase;
  }
  .chip:hover:not(:disabled),
  .chip:focus-visible {
    background: var(--amber);
    color: #000;
  }
  .echo {
    margin-top: 8px;
    font-size: 13px;
    color: var(--amber-hot);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    text-transform: uppercase;
  }
  /* resolved: the brains move up into the free space between the two headers */
  .delib.resolved .core {
    margin-top: -200px;
  }
  /* full resolution open: the answer gets the room, the brains stay readable */
  .delib.resolved.full {
    grid-template-rows: auto minmax(0, 0.6fr) auto minmax(0, 1.4fr);
  }
  .delib.resolved.full .core {
    margin-top: -170px;
  }
  .delib.resolved.full .core :global(svg) {
    max-width: 540px;
  }
  .lead {
    margin: 10px 0 12px;
    font-size: 22px;
    line-height: 1.35;
    font-weight: 700;
    color: var(--magi-green);
    text-shadow: 0 0 8px rgb(82 242 154 / 0.35);
  }
  .more {
    margin: 4px 0 8px;
  }
  .core {
    position: relative;
  }
  .shift {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: hidden;
  }
  .sweep {
    position: absolute;
    left: 10%;
    right: 10%;
    height: 3px;
    top: 0;
    background: var(--amber-hot);
    box-shadow: 0 0 18px 6px rgb(255 160 40 / 0.45);
    animation: sweep 0.8s ease-in forwards;
  }
  @keyframes sweep {
    from { transform: translateY(0); opacity: 1; }
    to { transform: translateY(420px); opacity: 0; }
  }
  .shiftlabel {
    position: absolute;
    left: 0;
    right: 0;
    top: 38%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    animation: shiftin 1.6s ease-out forwards;
  }
  .sjp {
    font-family: var(--font-display, serif);
    font-size: 44px;
    color: var(--amber-hot);
    text-shadow: var(--glow-amber);
    background: rgb(0 0 0 / 0.65);
    padding: 0 14px;
  }
  .sen {
    font-size: 13px;
    letter-spacing: 0.08em;
    color: var(--amber-hot);
    background: rgb(0 0 0 / 0.65);
    padding: 2px 10px;
  }
  @keyframes shiftin {
    0% { opacity: 0; transform: scaleY(0.2); }
    15% { opacity: 1; transform: scaleY(1); }
    70% { opacity: 1; }
    100% { opacity: 0; }
  }
  :global(:root.calm) .sweep { display: none; }
  :global(:root.calm) .shiftlabel { animation: shiftfade 1.6s ease-out forwards; }
  @keyframes shiftfade {
    0%, 70% { opacity: 1; }
    100% { opacity: 0; }
  }
  .delib.resolved .console {
    min-height: 0;
    display: flex;
  }
  .delib.resolved .verdict {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .delib.resolved .vbody {
    flex: 1;
    max-height: none;
  }
  .vmeta {
    margin-left: auto;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    font-size: 11px;
    color: var(--amber-dim);
    text-align: right;
    line-height: 1.35;
  }
  .vmeta b {
    font-size: 18px;
    color: var(--magi-green);
  }
  .deadlock .vjp,
  .vetoed .vjp {
    background: var(--alert);
  }
  .deadlock .vword,
  .vetoed .vword {
    color: var(--alert);
    text-shadow: var(--glow-red);
  }
  .cancelled .vjp {
    background: var(--amber);
  }
  .cancelled .vword {
    color: var(--amber);
    text-shadow: var(--glow-amber);
  }
  .vbody:focus-visible {
    outline: 1px solid var(--amber-dim);
  }
  .q {
    font-size: 12px;
    color: var(--amber-dim);
    margin-bottom: 6px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .follow textarea::placeholder {
    font-family: var(--font-mono);
    text-shadow: none;
  }
  .console.drag {
    outline: 2px dashed var(--amber);
    outline-offset: 4px;
  }
  .side {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .attach {
    background: #000;
    border: 1px solid var(--amber-dim);
    color: var(--amber);
    font-size: 10px;
    padding: 2px 4px;
    white-space: nowrap;
  }
  .attach:hover,
  .attach:focus-visible {
    background: var(--amber);
    color: #000;
  }
  .chips {
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin: 6px 0 0 22px;
    padding: 0;
    font-size: 11px;
  }
  .chips li {
    display: flex;
    align-items: center;
    gap: 6px;
    border: 1px solid var(--amber-dim);
    padding: 1px 4px 1px 6px;
    color: var(--amber-hot);
    max-width: 100%;
  }
  .chips li.image {
    border-color: var(--sky);
  }
  .chips .sz {
    color: var(--amber-dim);
    font-size: 10px;
  }
  .chips button {
    background: none;
    border: none;
    color: var(--amber-dim);
    font: inherit;
    padding: 0 2px;
  }
  .chips button:hover,
  .chips button:focus-visible {
    color: var(--alert);
  }
  .chips .busy {
    border-style: dashed;
  }
  .chips .err {
    border-color: var(--alert);
    color: var(--alert);
  }
  .why {
    list-style: none;
    padding: 0;
    margin: 0;
    font-size: 12px;
    color: var(--amber-hot);
  }
  .why li {
    margin-bottom: 4px;
  }
  .why b {
    color: var(--alert);
    margin-right: 8px;
  }
  .dim {
    color: var(--amber-dim);
  }
  .pno {
    color: var(--amber-dim);
    margin-right: 6px;
  }
  .eot {
    margin-top: 10px;
    font-size: 10px;
    letter-spacing: 0.14em;
    color: var(--amber-deep);
    text-align: center;
  }
  .minority {
    margin-top: 10px;
    border-top: 1px dashed var(--amber-deep);
    padding-top: 6px;
  }
  .mh {
    font-size: 11px;
    letter-spacing: 0.12em;
    color: var(--alert);
    margin-bottom: 4px;
  }
  .mh .jp {
    font-family: var(--font-jp-display);
    font-weight: 800;
    font-size: 14px;
    margin-right: 6px;
  }
  .mrow {
    display: flex;
    gap: 10px;
    width: 100%;
    text-align: left;
    background: none;
    border: none;
    padding: 2px 0;
    font: 12px/1.45 var(--font-mono);
    color: var(--amber-hot);
  }
  .mrow b {
    color: var(--alert);
    white-space: nowrap;
  }
  .mrow:hover span,
  .mrow:focus-visible span {
    text-decoration: underline;
  }
  .acts {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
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
  .toast {
    font-size: 11px;
    color: var(--magi-green);
  }
  .toast.err {
    color: var(--alert);
  }
  .follow {
    display: flex;
    align-items: stretch;
    gap: 8px;
    margin-top: 8px;
  }
  .follow textarea {
    font-size: 14px;
    padding: 4px 8px;
  }
  .follow .prompt {
    font-size: 16px;
    line-height: 1.8;
  }
  .mini-btn {
    padding: 2px 12px;
  }
  .mini-btn .jp {
    font-family: var(--font-jp-display);
    font-size: 18px;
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
  :global(.layout-stack) .delib.resolved,
  :global(.layout-stack) .delib.resolved.full {
    grid-template-rows: auto auto auto auto;
  }
  :global(.layout-stack) .delib.resolved .core :global(svg),
  :global(.layout-stack) .delib.resolved.full .core :global(svg) {
    max-width: 100%;
  }
  :global(.layout-stack) .vmeta {
    margin-left: 0;
    align-items: flex-start;
    text-align: left;
    width: 100%;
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
