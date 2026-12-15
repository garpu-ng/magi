<!-- Settings (設定): display, demo, reliability and test screens, in one place. -->
<script lang="ts">
  import { settings } from "../lib/settings.svelte";
  import { go } from "../lib/router.svelte";
  import { storePath } from "../lib/store";
  import { readAudit, toCsv } from "../lib/audit";
  import { saveText, stamp } from "../lib/files";
  import { fmtUsd } from "../lib/pricing";
  import { isDesktop, openExternal } from "../lib/platform";
  const SOURCE = "https://github.com/garpu-ng/magi";
  import { api, startApi, stopApi, regenerateToken, apiAllowed } from "../lib/api.svelte";
  import { pol } from "../lib/policy.svelte";
  import { PROTOCOL_LABEL, RULE_LABEL } from "../lib/councils.svelte";
  import { soundPack, reloadSoundPack, openSoundFolder } from "../lib/soundfx.svelte";
  import { play, PACK_EVENTS } from "../lib/sound";

  const policyLines = $derived.by(() => {
    const p = pol.policy;
    if (!p) return [] as string[];
    const l: string[] = [];
    if (p.providers) l.push(`PROVIDERS: ${p.providers.join(", ")}`);
    if (p.hosts) l.push(`HOSTS: ${p.hosts.join(", ")}`);
    if (p.protocols) l.push(`PROTOCOLS: ${p.protocols.map((x) => PROTOCOL_LABEL[x]).join(", ")}`);
    if (p.rules) l.push(`RULES: ${p.rules.map((x) => RULE_LABEL[x]).join(", ")}`);
    if (p.requireVeto) l.push("VETO ALWAYS ON");
    if (p.maxBudgetUsd != null) l.push(`BUDGET CAP: $${p.maxBudgetUsd} PER QUESTION`);
    if (p.councils) l.push(`COUNCILS: ${p.councils.join(", ")}`);
    if (!p.customCouncils) l.push("NO CUSTOM COUNCILS");
    if (!p.localApi) l.push("LOCAL API OFF");
    if (p.retentionDays) l.push(`ARCHIVE KEPT ${p.retentionDays} DAYS`);
    return l;
  });

  let showToken = $state(false);
  let copied = $state("");
  const base = $derived(`http://127.0.0.1:${api.port ?? settings.apiPort}/v1`);
  const example = $derived(
    `curl ${base}/chat/completions \\\n  -H "Authorization: Bearer ${showToken ? api.token : "$MAGI_TOKEN"}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"magi","messages":[{"role":"user","content":"Should we ship on Friday?"}]}'`,
  );
  async function copy(what: string, text: string) {
    await navigator.clipboard.writeText(text).catch(() => {});
    copied = what;
    setTimeout(() => (copied = ""), 1500);
  }

  let auditInfo = $state("");
  readAudit()
    .then((l) => {
      const cost = l.reduce((s, x) => s + (x.cost ?? 0), 0);
      auditInfo = `${l.length} CALLS LOGGED · ${fmtUsd(cost)} ESTIMATED`;
    })
    .catch(() => (auditInfo = "UNAVAILABLE"));
  async function exportAudit() {
    const lines = await readAudit();
    await saveText(`magi-audit-${stamp()}.csv`, toCsv(lines), "text/csv");
  }

  let { onclose }: { onclose: () => void } = $props();
  let where = $state("");
  storePath().then((p) => (where = p)).catch(() => {});
  let box: HTMLDivElement | undefined = $state();
  $effect(() => box?.focus());

  const clampInt = (v: string, lo: number, hi: number, d: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
  };
</script>

<svelte:window onkeydown={(e) => e.key === "Escape" && onclose()} />

<div class="scrim" role="presentation" onclick={onclose}></div>
<div class="panel" role="dialog" aria-modal="true" aria-label="Settings" tabindex="-1" bind:this={box}>
  <header>
    <span class="jp">設定</span><span class="ui">SETTINGS</span>
    <button class="x ui" onclick={onclose} aria-label="Close">CLOSE ✕</button>
  </header>

  <h3 class="ui">DISPLAY</h3>
  <label class="row"><input type="checkbox" bind:checked={settings.calm} /> <b>CALM MODE</b> <span>NO FLICKER, STROBE, GLITCH OR TYPE-ON</span></label>
  <label class="row"><input type="checkbox" bind:checked={settings.readable} /> <b>READABLE MODE</b> <span>LARGER, PLAIN TEXT FOR LONG ANSWERS</span></label>
  <label class="row"><input type="checkbox" bind:checked={settings.clock} /> <b>ITERATION TIME</b> <span>SHOW HOW LONG THE COUNCIL THINKS</span></label>

  <h3 class="ui">SOUND</h3>
  <label class="row"><input type="checkbox" bind:checked={settings.sound} /> <b>SOUND EFFECTS</b> <span>CALM MODE KEEPS ONLY SENT, RESULT AND ALERT</span></label>
  <label class="row">
    <b>VOLUME</b>
    <input type="range" min="0" max="1" step="0.05" bind:value={settings.volume} aria-label="Volume" />
    <span>{Math.round(settings.volume * 100)}%</span>
    <button class="mini" onclick={() => play("approve")}>TEST</button>
  </label>
  {#if isDesktop}
    <div class="row">
      <b>SOUND PACK</b>
      <span>{soundPack.events.length ? `${soundPack.events.length}/${PACK_EVENTS.length} OWN CLIPS` : "BUILT-IN TONES"}</span>
      <button class="mini" onclick={openSoundFolder}>OPEN FOLDER</button>
      <button class="mini" onclick={reloadSoundPack}>RELOAD</button>
    </div>
    <p class="note mono">
      PUT YOUR OWN CLIPS IN THE FOLDER, ONE PER EVENT: {PACK_EVENTS.join(", ").toUpperCase()} (.MP3 .WAV .OGG). MISSING EVENTS USE THE BUILT-IN TONES.
      {#if soundPack.error}<br /><span class="err">{soundPack.error}</span>{/if}
    </p>
  {/if}

  <h3 class="ui">ANSWERS</h3>
  <div class="row">
    <b>LENGTH</b>
    <button class="mini" class:on={settings.answerLength === "brief"} onclick={() => (settings.answerLength = "brief")}>BRIEF</button>
    <button class="mini" class:on={settings.answerLength === "standard"} onclick={() => (settings.answerLength = "standard")}>STANDARD</button>
    <button class="mini" class:on={settings.answerLength === "detailed"} onclick={() => (settings.answerLength = "detailed")}>DETAILED</button>
  </div>
  <p class="note mono">BRIEF: ABOUT 60 WORDS, DECISION FIRST. STANDARD: UNDER 200. DETAILED: UP TO 800.</p>

  <h3 class="ui">RELIABILITY</h3>
  <label class="row">
    <b>TIMEOUT PER CALL</b>
    <input class="num" inputmode="numeric" value={settings.timeoutSec} onchange={(e) => (settings.timeoutSec = clampInt(e.currentTarget.value, 20, 900, 180))} /> <span>SECONDS (20–900)</span>
  </label>
  <label class="row">
    <b>RETRIES</b>
    <input class="num" inputmode="numeric" value={settings.retries} onchange={(e) => (settings.retries = clampInt(e.currentTarget.value, 0, 5, 2))} /> <span>ON RATE LIMITS, OVERLOAD, TIMEOUTS (0–5)</span>
  </label>

  <h3 class="ui">AUDIT LOG</h3>
  <div class="row">
    <span>{auditInfo}</span>
    <button class="mini" onclick={exportAudit}>EXPORT CSV</button>
  </div>
  <p class="note mono">ONE LINE PER MODEL CALL: TIME, UNIT, PROVIDER, MODEL, TOKENS, COST, DURATION, ERRORS. NEVER THE PROMPT OR THE ANSWER.</p>

  {#if pol.policy || pol.error}
    <h3 class="ui">ORGANISATION POLICY</h3>
    {#if pol.error}
      <p class="note mono err">THE POLICY FILE IS BROKEN, SO LIVE RUNS ARE BLOCKED: {pol.error}</p>
    {:else if pol.policy}
      <div class="row"><b>MANAGED BY</b> <span>{pol.policy.name.toUpperCase()}</span></div>
      {#each policyLines as l (l)}<div class="row"><span>· {l.toUpperCase()}</span></div>{/each}
      {#each pol.warnings as w (w)}<p class="note mono">WARNING: {w.toUpperCase()}</p>{/each}
    {/if}
    <p class="note mono">FROM {pol.source}</p>
  {/if}

  <h3 class="ui">LOCAL API</h3>
  {#if isDesktop && !apiAllowed()}
    <p class="note mono">TURNED OFF BY {pol.policy?.name.toUpperCase()} POLICY.</p>
  {:else if isDesktop}
    <div class="row">
      <label class="row inl"><input type="checkbox" checked={api.running} onchange={(e) => (e.currentTarget.checked ? startApi() : stopApi())} /> <b>SERVE THE COUNCIL</b></label>
      <b>PORT</b>
      <input class="num" inputmode="numeric" aria-label="API port" value={settings.apiPort} onchange={(e) => ((settings.apiPort = clampInt(e.currentTarget.value, 1024, 65535, 7377)), api.running && startApi())} />
      <span>{api.running ? `RUNNING · ${api.served} SERVED${api.active ? ` · ${api.active} ACTIVE` : ""}` : "OFF"}</span>
    </div>
    {#if api.error}<p class="note mono err">{api.error}</p>{/if}
    <div class="row">
      <b>TOKEN</b>
      <code class="tok">{showToken ? api.token : "magi-••••••••••••"}</code>
      <button class="mini" onclick={() => (showToken = !showToken)}>{showToken ? "HIDE" : "SHOW"}</button>
      <button class="mini" onclick={() => copy("token", api.token)}>{copied === "token" ? "COPIED" : "COPY"}</button>
      <button class="mini" onclick={regenerateToken}>NEW</button>
    </div>
    <div class="row">
      <b>BASE URL</b> <code class="tok">{base}</code>
      <button class="mini" onclick={() => copy("curl", example)}>{copied === "curl" ? "COPIED" : "COPY CURL EXAMPLE"}</button>
    </div>
    <p class="note mono">OPENAI-COMPATIBLE. MODEL "magi" USES THE ACTIVE COUNCIL, "magi:&lt;id&gt;" A NAMED ONE (GET /v1/models). ONLY THIS MACHINE CAN CONNECT; BROWSER PAGES ARE REFUSED. ANSWERS ARE ARCHIVED AND AUDITED.</p>
  {:else}
    <p class="note mono">AVAILABLE IN THE DESKTOP APP: LETS SCRIPTS, EDITORS AND AGENTS ON THIS MACHINE ASK THE COUNCIL THROUGH AN OPENAI-COMPATIBLE ENDPOINT.</p>
  {/if}

  <h3 class="ui">DEMO (NO AI LINKED)</h3>
  <div class="row">
    <b>SCENARIO</b>
    <button class="mini" class:on={settings.scenario === "nominal"} onclick={() => (settings.scenario = "nominal")}>NOMINAL 2–1</button>
    <button class="mini" class:on={settings.scenario === "deadlock"} onclick={() => (settings.scenario = "deadlock")}>DEADLOCK</button>
  </div>

  <h3 class="ui">TEST SCREENS</h3>
  <div class="row">
    <button class="mini" onclick={() => (go("alert"), onclose())}>警報 ALERT TEST</button>
    <button class="mini" onclick={() => (go("boot"), onclose())}>起動 REPLAY BOOT</button>
  </div>

  <p class="where mono">DATA IS STORED ONLY ON THIS MACHINE: {where}</p>
  <p class="where mono">
    FREE SOFTWARE UNDER THE GNU AGPL V3 · <a href={SOURCE} target="_blank" rel="noreferrer" onclick={(e) => openExternal(e, SOURCE)}>SOURCE CODE ↗</a> · UNOFFICIAL FAN WORK, NOT AFFILIATED WITH THE OWNERS OF EVANGELION
  </p>
</div>

<style>
  .scrim {
    position: absolute;
    inset: 0;
    background: rgb(0 0 0 / 0.55);
    z-index: 40;
  }
  .panel {
    position: absolute;
    z-index: 41;
    right: 12px;
    top: 44px;
    width: min(460px, 94%);
    background: var(--abyss);
    border: 2px solid var(--amber);
    padding: 12px 14px 14px;
    clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 14px 100%, 0 calc(100% - 14px));
    max-height: calc(100% - 56px);
    overflow-y: auto;
  }
  .tok {
    font: 11px var(--font-mono, monospace);
    color: var(--amber);
    border: 1px solid var(--amber-deep);
    padding: 1px 5px;
    overflow-wrap: anywhere;
    min-width: 0;
  }
  .row.inl {
    margin: 0;
    padding: 0;
    border: 0;
  }
  .err {
    color: var(--alert);
  }
  .panel:focus {
    outline: none;
  }
  header {
    display: flex;
    align-items: baseline;
    gap: 10px;
    border-bottom: 2px solid var(--amber);
    padding-bottom: 4px;
  }
  header .jp {
    font: 800 24px var(--font-jp-display);
    background: var(--amber);
    color: #000;
    padding: 0 8px;
  }
  header .ui {
    font-size: 13px;
    letter-spacing: 0.14em;
  }
  .x {
    margin-left: auto;
    background: none;
    border: 1px solid var(--amber);
    font-size: 11px;
    padding: 2px 8px;
  }
  .x:hover,
  .x:focus-visible {
    background: var(--amber);
    color: #000;
  }
  h3 {
    font-size: 11px;
    letter-spacing: 0.16em;
    color: var(--amber-dim);
    margin: 12px 0 4px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    font: 11px var(--font-mono);
    color: var(--amber);
    padding: 3px 0;
    flex-wrap: wrap;
  }
  .row b {
    color: var(--amber-hot);
    font-weight: 600;
  }
  .row span {
    color: var(--amber-dim);
    font-size: 10px;
  }
  input[type="checkbox"] {
    accent-color: var(--amber);
  }
  .num {
    width: 56px;
    background: #000;
    border: 1px solid var(--amber-dim);
    color: var(--amber-hot);
    font: inherit;
    padding: 1px 4px;
  }
  .err {
    color: var(--alert);
  }
  input[type="range"] {
    width: 160px;
    accent-color: var(--magi-orange, #ff8a1c);
  }
  .mini {
    background: #000;
    border: 1px solid var(--amber-dim);
    color: var(--amber);
    font: 11px var(--font-mono);
    padding: 3px 8px;
  }
  .mini.on,
  .mini:hover,
  .mini:focus-visible {
    background: var(--amber);
    color: #000;
  }
  .note {
    font-size: 10px;
    color: var(--amber-deep);
    margin: 2px 0 0;
  }
  .where a {
    color: var(--amber);
  }
  .where {
    margin: 12px 0 0;
    font-size: 10px;
    color: var(--amber-deep);
    overflow-wrap: anywhere;
  }
</style>
