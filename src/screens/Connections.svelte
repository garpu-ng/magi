<!--
  接続 CONNECTIONS: bring your own AI.
  Left: links (API keys, local servers, subscription CLIs). Right: which link and model powers each unit.
-->
<script lang="ts">
  import KanjiHead from "../components/KanjiHead.svelte";
  import { PRESETS, presetById, CLI_MODELS, type ProviderPreset } from "../lib/providers";
  import { pol } from "../lib/policy.svelte";
  import { connectionBlocked } from "../lib/policy";
  import { conns, refresh, saveConnection, deleteConnection, type Connection } from "../lib/connections.svelte";
  import { units, persistUnits } from "../lib/units.svelte";
  import { listModels, ping } from "../lib/llm";
  import { priceFor } from "../lib/pricing";
  import { go } from "../lib/router.svelte";
  import { UNITS, UNIT_ORDER, type UnitId } from "../lib/script";
  import { isDesktop, openExternal } from "../lib/platform";

  // ---------- link form ----------
  let editing = $state<string | null>(null); // id being edited, or null for new
  let presetId = $state("anthropic");
  let name = $state("");
  let baseUrl = $state(PRESETS[0].baseUrl);
  let apiKey = $state("");
  let msg = $state<{ text: string; tone: "ok" | "err" | "info" } | null>(null);
  let busy = $state(false);
  const preset = $derived(presetById(presetId));
  const presets = $derived(PRESETS.filter((p) => (isDesktop || !p.desktopOnly) && (!pol.policy?.providers || pol.policy.providers.includes(p.id))));
  const groups = ["KEY", "LOCAL", "SUBSCRIPTION", "CUSTOM"] as const;
  const GROUP_LABEL = { KEY: "API KEY", LOCAL: "LOCAL MODEL", SUBSCRIPTION: "SUBSCRIPTION (DESKTOP)", CUSTOM: "CUSTOM" };

  refresh().catch((e) => (msg = { text: String(e), tone: "err" }));

  function pickPreset(id: string) {
    presetId = id;
    const p = presetById(id);
    baseUrl = p.baseUrl;
    if (!editing) name = "";
  }

  function newId() {
    return `${presetId}-${Math.random().toString(36).slice(2, 8)}`;
  }

  async function save(e: Event) {
    e.preventDefault();
    busy = true;
    msg = null;
    try {
      const p = preset;
      const c: Connection = {
        id: editing ?? newId(),
        name: (name.trim() || p.label).toUpperCase().slice(0, 40),
        provider: p.id,
        api: p.api,
        baseUrl: p.api === "cli" ? p.baseUrl : baseUrl.trim(),
        auth: p.auth,
        headers: p.id === "openrouter" ? { "HTTP-Referer": "https://magi.local", "X-Title": "MAGI System" } : {},
        hasKey: false,
        keyStore: "",
      };
      if (p.api === "cli" && !conns.clis.find((x) => x.id === p.baseUrl)?.found) {
        msg = { text: `${p.baseUrl.toUpperCase()} WAS NOT FOUND ON THIS COMPUTER. SAVED ANYWAY; INSTALL IT AND SIGN IN, THEN TEST.`, tone: "info" };
      }
      await saveConnection(c, apiKey ? apiKey : undefined);
      // auto-assign to any unit that has no link yet
      for (const u of UNIT_ORDER) if (!units[u].connectionId) units[u].connectionId = c.id;
      persistUnits();
      msg ??= { text: `LINK ${c.name} SAVED${apiKey ? (isDesktop ? " · KEY STORED IN OS KEYCHAIN" : " · KEY STORED IN THIS BROWSER") : ""}`, tone: "ok" };
      cancelEdit();
    } catch (err) {
      msg = { text: String((err as Error).message ?? err).toUpperCase(), tone: "err" };
    } finally {
      busy = false;
    }
  }

  function edit(c: Connection) {
    editing = c.id;
    presetId = c.provider;
    name = c.name;
    baseUrl = c.baseUrl;
    apiKey = "";
  }

  function cancelEdit() {
    editing = null;
    name = "";
    apiKey = "";
    baseUrl = preset.baseUrl;
  }

  async function remove(c: Connection) {
    await deleteConnection(c.id);
    for (const u of UNIT_ORDER) if (units[u].connectionId === c.id) units[u].connectionId = "";
    persistUnits();
    msg = { text: `LINK ${c.name} REMOVED`, tone: "info" };
  }

  // ---------- models + tests ----------
  let models = $state<Record<string, string[]>>({});
  let testState = $state<Record<string, string>>({});

  async function fetchModels(c: Connection) {
    testState[c.id] = "LISTING MODELS…";
    try {
      const m = await listModels(c);
      models[c.id] = m;
      testState[c.id] = m.length ? `OK · ${m.length} MODELS` : c.api === "cli" ? "CLI · TYPE A MODEL OR LEAVE EMPTY FOR ITS DEFAULT" : "OK · NO MODEL LIST";
    } catch (e) {
      testState[c.id] = `FAILED · ${String((e as Error).message ?? e).toUpperCase().slice(0, 160)}`;
    }
  }

  // Subscription CLIs: load their model list at once (built-in list, plus what the CLI reports).
  $effect(() => {
    for (const c of conns.list) {
      if (c.api === "cli" && !models[c.id]) {
        models[c.id] = [];
        listModels(c)
          .then((m) => (models[c.id] = m))
          .catch(() => {});
      }
    }
  });
  const cliLabel = (cli: string, id: string) => CLI_MODELS[cli]?.find((m) => m.id === id)?.label ?? id.toUpperCase();
  let typing = $state<Record<string, boolean>>({});
  function pickCliModel(u: UnitId, v: string) {
    if (v === "__other") {
      typing[u] = true;
      return;
    }
    typing[u] = false;
    units[u].model = v;
    persistUnits();
  }

  let unitTest = $state<Record<string, string>>({});
  async function testUnit(u: UnitId) {
    const c = conns.list.find((x) => x.id === units[u].connectionId);
    if (!c) return;
    unitTest[u] = "TESTING…";
    const t = performance.now();
    try {
      const r = await ping(c, units[u].model);
      unitTest[u] = `${((performance.now() - t) / 1000).toFixed(1)}S · "${r.trim().slice(0, 40).toUpperCase()}"`;
    } catch (e) {
      unitTest[u] = `FAILED · ${String((e as Error).message ?? e).toUpperCase().slice(0, 160)}`;
    }
  }

  function applyToAll(from: UnitId) {
    for (const u of UNIT_ORDER) {
      units[u].connectionId = units[from].connectionId;
      units[u].model = units[from].model;
    }
    persistUnits();
  }

  const NUM_ORDER: UnitId[] = ["melchior", "balthasar", "casper"];
  let priceOpen = $state<UnitId | null>(null);
  const builtInPrice = (u: UnitId) => {
    const c = conns.list.find((x) => x.id === units[u].connectionId);
    if (!c) return null;
    if (c.api === "cli") return "PAID BY YOUR PLAN";
    const p = priceFor(c.provider, units[u].model);
    return p ? `$${p.in} IN / $${p.out} OUT PER M TOKENS` : null;
  };
  const num = (v: string) => (v.trim() === "" ? null : Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);

  const connName = (id: string) => conns.list.find((c) => c.id === id)?.name ?? "";
  const presetOf = (c: Connection): ProviderPreset => presetById(c.provider);
</script>

<div class="conn">
  <section class="links">
    <KanjiHead jp="接続" en="LINKS · BRING YOUR OWN AI" size={30} />

    {#if !isDesktop}
      <p class="warn mono">BROWSER MODE: KEYS ARE KEPT IN THIS BROWSER'S STORAGE. THE DESKTOP APP KEEPS THEM IN THE OS KEYCHAIN AND CAN ALSO USE YOUR CHATGPT, CLAUDE OR GOOGLE PLAN.</p>
    {/if}

    <div class="list">
      {#each conns.list as c (c.id)}
        <div class="row">
          <div class="rhead">
            <span class="nm ui">{c.name}</span>
            <span class="badge ui">{presetOf(c).group === "SUBSCRIPTION" ? "PLAN" : c.api.toUpperCase()}</span>
            {#if c.hasKey}<span class="badge ok ui">KEY · {c.keyStore}</span>{:else if presetOf(c).needsKey}<span class="badge bad ui">NO KEY</span>{/if}
            {#if connectionBlocked(c, pol.policy)}<span class="badge bad ui" title={connectionBlocked(c, pol.policy)}>BLOCKED BY POLICY</span>{/if}
          </div>
          <div class="url mono">{c.api === "cli" ? `RUNS ${c.baseUrl.toUpperCase()} CLI ON THIS COMPUTER` : c.baseUrl}</div>
          <div class="ractions">
            <button class="mini ui" onclick={() => fetchModels(c)}>TEST</button>
            <button class="mini ui" onclick={() => edit(c)}>EDIT</button>
            <button class="mini ui danger" onclick={() => remove(c)}>DELETE</button>
            {#if testState[c.id]}<span class="ts mono" class:fail={testState[c.id].startsWith("FAILED")}>{testState[c.id]}</span>{/if}
          </div>
        </div>
      {:else}
        <div class="empty mono">NO LINKS YET. ADD ONE BELOW. UNTIL THEN THE MAGI RUN A SCRIPTED DEMO.</div>
      {/each}
    </div>

    <form class="form" onsubmit={save}>
      <div class="fhead ui">{editing ? `EDIT LINK · ${connName(editing)}` : "ADD LINK"}</div>
      <label class="f">
        <span class="ui">PROVIDER</span>
        <select value={presetId} onchange={(e) => pickPreset((e.target as HTMLSelectElement).value)} disabled={!!editing}>
          {#each groups as g (g)}
            <optgroup label={GROUP_LABEL[g]}>
              {#each presets.filter((p) => p.group === g) as p (p.id)}
                <option value={p.id}>{p.label}</option>
              {/each}
            </optgroup>
          {/each}
        </select>
      </label>
      <label class="f">
        <span class="ui">NAME</span>
        <input bind:value={name} placeholder={preset.label} maxlength="40" />
      </label>
      {#if preset.api !== "cli"}
        <label class="f">
          <span class="ui">BASE URL</span>
          <input bind:value={baseUrl} spellcheck="false" readonly={preset.group === "KEY"} class:ro={preset.group === "KEY"} />
        </label>
        <label class="f">
          <span class="ui">API KEY {preset.needsKey ? "" : "(OPTIONAL)"}</span>
          <input
            type="password"
            bind:value={apiKey}
            autocomplete="off"
            spellcheck="false"
            placeholder={editing ? "LEAVE EMPTY TO KEEP THE SAVED KEY" : preset.needsKey ? "PASTE KEY" : "NOT NEEDED"}
          />
        </label>
      {:else}
        {@const cli = conns.clis.find((x) => x.id === preset.baseUrl)}
        <div class="clistat mono" class:fail={!cli?.found}>
          {cli?.found ? `FOUND · ${cli.path}` : `${preset.baseUrl.toUpperCase()} NOT FOUND ON THIS COMPUTER`}
        </div>
      {/if}
      {#if preset.note}<p class="note mono">{preset.note}</p>{/if}
      <div class="factions">
        {#if preset.keyUrl}<a class="mini ui" href={preset.keyUrl} target="_blank" rel="noreferrer" onclick={(e) => openExternal(e, preset.keyUrl!)}>GET A KEY ↗</a>{/if}
        <span class="spacer"></span>
        {#if editing}<button type="button" class="mini ui" onclick={cancelEdit}>CANCEL</button>{/if}
        <button class="btn ui" disabled={busy || (preset.needsKey && !apiKey && !editing)}>{editing ? "UPDATE" : "SAVE LINK"}</button>
      </div>
      {#if msg}<div class="msg mono {msg.tone}">{msg.text}</div>{/if}
    </form>
  </section>

  <section class="assign">
    <KanjiHead jp="配属" en="UNIT ASSIGNMENT" size={30} />
    <p class="hint mono">
      GIVE EACH UNIT ITS OWN MODEL FOR REAL DISAGREEMENT, OR ONE MODEL FOR ALL THREE. UNITS WITHOUT A LINK STAY SILENT.
      PERSONAS AND VOTING RULES LIVE IN <button class="inl" onclick={() => go("councils")}>評議会 COUNCILS →</button>
    </p>
    {#each NUM_ORDER as u (u)}
      {@const cfg = units[u]}
      {@const c = conns.list.find((x) => x.id === cfg.connectionId)}
      <div class="unit">
        <div class="uhead">
          <span class="uname display">{UNITS[u].name}·{UNITS[u].num}</span>
          <span class="persona"><span class="jp">{UNITS[u].personaJp}</span> <span class="ui">{UNITS[u].persona}</span></span>
          <span class="spacer"></span>
          <span class="state ui" class:live={!!c && (!!cfg.model || c.api === "cli")}>
            {!c ? "OFFLINE" : !cfg.model && c.api !== "cli" ? "PICK A MODEL" : "LINKED"}
          </span>
        </div>
        <div class="ugrid">
          <label class="f">
            <span class="ui">LINK</span>
            <select bind:value={cfg.connectionId} onchange={persistUnits}>
              <option value="">— NONE —</option>
              {#each conns.list as cc (cc.id)}<option value={cc.id}>{cc.name}</option>{/each}
            </select>
          </label>
          <label class="f">
            <span class="ui">MODEL</span>
            {#if c?.api === "cli" && !typing[u] && (!cfg.model || (models[c.id] ?? []).includes(cfg.model))}
              <select value={cfg.model} onchange={(e) => pickCliModel(u, e.currentTarget.value)} aria-label="Model for {UNITS[u].name}">
                <option value="">CLI DEFAULT</option>
                {#each models[c.id] ?? [] as m (m)}<option value={m}>{cliLabel(c.baseUrl, m)}</option>{/each}
                <option value="__other">OTHER… (TYPE A MODEL NAME)</option>
              </select>
            {:else}
              <input
                bind:value={cfg.model}
                onchange={persistUnits}
                list="models-{u}"
                spellcheck="false"
                placeholder={c ? (presetOf(c).modelHint ?? (c.api === "cli" ? "CLI DEFAULT" : "PRESS TEST ON THE LINK TO LIST MODELS")) : ""}
                disabled={!c}
              />
              <datalist id="models-{u}">
                {#each models[cfg.connectionId] ?? [] as m (m)}<option value={m}></option>{/each}
              </datalist>
            {/if}
          </label>
        </div>
        <div class="uactions">
          <button class="mini ui" disabled={!c} onclick={() => testUnit(u)}>TEST UNIT</button>
          <button class="mini ui" onclick={() => (priceOpen = priceOpen === u ? null : u)}>PRICE {priceOpen === u ? "▲" : "▼"}</button>
          {#if u === NUM_ORDER[0]}<button class="mini ui" disabled={!c} onclick={() => applyToAll(u)}>COPY TO ALL UNITS</button>{/if}
          {#if unitTest[u]}<span class="ts mono" class:fail={unitTest[u].startsWith("FAILED")}>{unitTest[u]}</span>{/if}
        </div>
        {#if priceOpen === u}
          <div class="price mono">
            <span>BUILT IN: {builtInPrice(u) ?? "UNKNOWN FOR THIS PROVIDER"}</span>
            <label>$/M IN <input inputmode="decimal" value={cfg.priceIn ?? ""} onchange={(e) => ((cfg.priceIn = num(e.currentTarget.value)), persistUnits())} /></label>
            <label>$/M OUT <input inputmode="decimal" value={cfg.priceOut ?? ""} onchange={(e) => ((cfg.priceOut = num(e.currentTarget.value)), persistUnits())} /></label>
            <span class="dim">SET BOTH TO OVERRIDE. USED ONLY FOR THE COST ESTIMATE AND BUDGET CAP.</span>
          </div>
        {/if}
      </div>
    {/each}
  </section>
</div>

<style>
  .conn {
    height: 100%;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 18px;
    padding: 18px 22px;
    border: 2px solid var(--amber);
    overflow-y: auto;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .warn,
  .hint,
  .note {
    font-size: 10px;
    line-height: 1.4;
    color: var(--amber-dim);
    margin: 0;
  }
  .warn {
    color: var(--sky);
    border: 1px solid var(--sky);
    padding: 4px 6px;
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .row {
    border: 1px solid var(--amber-deep);
    border-left: 4px solid var(--amber);
    padding: 5px 8px;
    background: var(--abyss);
  }
  .rhead {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .nm {
    font-size: 15px;
  }
  .badge {
    font-size: 9px;
    border: 1px solid var(--amber-dim);
    color: var(--amber-dim);
    padding: 0 4px;
  }
  .badge.ok {
    color: var(--magi-green);
    border-color: var(--magi-green);
  }
  .badge.bad {
    color: var(--alert);
    border-color: var(--alert);
  }
  .url {
    font-size: 10px;
    color: var(--amber-dim);
    margin: 2px 0 4px;
    word-break: break-all;
  }
  .ractions,
  .uactions,
  .factions {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }
  .ts {
    font-size: 10px;
    color: var(--magi-green);
  }
  .ts.fail,
  .clistat.fail {
    color: var(--alert);
  }
  .empty {
    font-size: 11px;
    color: var(--amber-dim);
    border: 1px dashed var(--amber-deep);
    padding: 10px;
  }
  .form {
    border-top: 2px solid var(--amber);
    padding-top: 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .fhead {
    font-size: 13px;
    letter-spacing: 0.12em;
  }
  .f {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .f > .ui {
    font-size: 10px;
    color: var(--amber-dim);
    letter-spacing: 0.1em;
  }
  input,
  select {
    background: #000;
    border: 1px solid var(--amber-dim);
    color: var(--amber-hot);
    font-family: var(--font-mono);
    font-size: 12px;
    padding: 4px 6px;
    border-radius: 0;
    min-width: 0;
  }
  input:focus,
  select:focus {
    outline: 1px solid var(--amber-hot);
  }
  input.ro {
    color: var(--amber-dim);
  }
  input:disabled {
    opacity: 0.4;
  }
  select option,
  select optgroup {
    background: #000;
    color: var(--amber);
  }
  .clistat {
    font-size: 10px;
    color: var(--magi-green);
    word-break: break-all;
  }
  .spacer {
    flex: 1;
  }
  .mini {
    background: #000;
    border: 1px solid var(--amber-dim);
    color: var(--amber);
    font-size: 10px;
    padding: 2px 7px;
    text-decoration: none;
    letter-spacing: 0.06em;
  }
  .mini:hover:not(:disabled),
  .mini:focus-visible {
    background: var(--amber);
    color: #000;
  }
  .mini:disabled {
    opacity: 0.35;
  }
  .mini.danger {
    border-color: var(--blood);
    color: var(--alert);
  }
  .btn {
    background: var(--amber);
    color: #000;
    border: none;
    font-size: 13px;
    padding: 4px 16px;
    clip-path: polygon(0 0, calc(100% - 8px) 0, 100% 8px, 100% 100%, 8px 100%, 0 calc(100% - 8px));
  }
  .btn:disabled {
    opacity: 0.35;
  }
  .msg {
    font-size: 10px;
    padding: 4px 6px;
    border: 1px solid currentColor;
  }
  .msg.ok {
    color: var(--magi-green);
  }
  .msg.err {
    color: var(--alert);
  }
  .msg.info {
    color: var(--sky);
  }
  .unit {
    border: 1px solid var(--amber-deep);
    padding: 6px 8px;
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .uhead {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }
  .uname {
    font-size: 24px;
  }
  .persona .jp {
    font-family: var(--font-jp-display);
    font-weight: 800;
  }
  .persona .ui {
    font-size: 10px;
    color: var(--amber-dim);
  }
  .state {
    font-size: 10px;
    color: var(--sky);
    border: 1px solid currentColor;
    padding: 0 5px;
  }
  .state.live {
    color: var(--magi-green);
  }
  .ugrid {
    display: grid;
    grid-template-columns: 1fr 1.3fr;
    gap: 6px;
  }
  .price {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    align-items: center;
    font-size: 11px;
    color: var(--amber);
    margin-top: 6px;
  }
  .price input {
    width: 64px;
    background: var(--abyss);
    border: 1px solid var(--amber-dim);
    color: var(--amber-hot);
    font: inherit;
    padding: 1px 4px;
  }
  .price .dim {
    color: var(--amber-dim);
    flex-basis: 100%;
  }
  .inl {
    background: none;
    border: none;
    padding: 0;
    color: var(--amber-hot);
    font: inherit;
    text-decoration: underline;
  }
  :global(.layout-stack) .conn {
    grid-template-columns: 1fr;
    padding: 12px;
    border-width: 1px;
    overflow: visible;
  }
</style>
