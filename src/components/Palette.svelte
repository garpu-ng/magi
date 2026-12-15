<!--
  Command palette (Ctrl/Cmd+K): every action and screen, councils and archived sessions,
  found by typing. Arrow keys to move, Enter to run, Esc to close.
-->
<script lang="ts">
  import { go, type ScreenId } from "../lib/router.svelte";
  import { settings } from "../lib/settings.svelte";
  import { magi, reset, cancel, resume } from "../lib/deliberation.svelte";
  import { allCouncils, councils, setActive } from "../lib/councils.svelte";
  import { archive } from "../lib/sessions.svelte";

  let { onclose, onsettings }: { onclose: () => void; onsettings: () => void } = $props();

  interface Cmd {
    id: string;
    group: string;
    label: string;
    hint?: string;
    run: () => void | Promise<void>;
  }

  let q = $state("");
  let at = $state(0);
  let input: HTMLInputElement | undefined = $state();
  $effect(() => input?.focus());

  const focusProposal = () => setTimeout(() => (document.getElementById("proposal") as HTMLTextAreaElement | null)?.focus(), 30);
  const screen = (id: ScreenId, label: string, hint: string): Cmd => ({ id: `go-${id}`, group: "GO TO", label, hint, run: () => go(id) });

  const commands = $derived.by((): Cmd[] => {
    const list: Cmd[] = [
      {
        id: "new",
        group: "ACTION",
        label: "新規提訴 NEW PROPOSAL",
        hint: "CTRL+N",
        run: () => {
          reset();
          go("deliberation");
          focusProposal();
        },
      },
    ];
    if (magi.phase === "deliberating") list.push({ id: "cancel", group: "ACTION", label: "中断 CANCEL DELIBERATION", hint: "ESC", run: cancel });
    if (magi.record?.outcome.final)
      list.push({ id: "copy", group: "ACTION", label: "COPY THE RESOLUTION", run: () => navigator.clipboard.writeText(magi.record!.outcome.final!) });
    list.push(
      screen("deliberation", "審議 DELIBERATION", "CTRL+1"),
      screen("archive", "記録 ARCHIVE", "CTRL+2"),
      screen("councils", "評議会 COUNCILS", "CTRL+3"),
      screen("connections", "接続 CONNECTIONS", "CTRL+4"),
      screen("status", "状態 STATUS", "CTRL+5"),
      { id: "settings", group: "GO TO", label: "設定 SETTINGS", hint: "CTRL+,", run: onsettings },
      { id: "calm", group: "TOGGLE", label: `CALM MODE: ${settings.calm ? "ON → OFF" : "OFF → ON"}`, run: () => void (settings.calm = !settings.calm) },
      { id: "readable", group: "TOGGLE", label: `READABLE MODE: ${settings.readable ? "ON → OFF" : "OFF → ON"}`, run: () => void (settings.readable = !settings.readable) },
      { id: "clock", group: "TOGGLE", label: `ITERATION TIME: ${settings.clock ? "ON → OFF" : "OFF → ON"}`, run: () => void (settings.clock = !settings.clock) },
    );
    for (const c of allCouncils())
      list.push({
        id: `council-${c.id}`,
        group: "COUNCIL",
        label: `${c.jp} ${c.name}${councils.activeId === c.id ? " · ACTIVE" : ""}`,
        hint: c.rules.protocol.toUpperCase(),
        run: () => setActive(c.id),
      });
    for (const m of archive.index.slice(0, 200))
      list.push({
        id: `s-${m.id}`,
        group: "SESSION",
        label: m.title,
        hint: `CODE ${m.code}`,
        run: async () => {
          await resume(m.id);
          go("deliberation");
        },
      });
    return list;
  });

  const results = $derived.by(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = commands.filter((c) => words.every((w) => `${c.group} ${c.label} ${c.hint ?? ""}`.toLowerCase().includes(w)));
    // sessions only when searching, so the empty palette stays short
    return (words.length ? hits : hits.filter((c) => c.group !== "SESSION")).slice(0, 60);
  });

  $effect(() => {
    void q;
    at = 0;
  });

  async function runAt(i: number) {
    const c = results[i];
    if (!c) return;
    onclose();
    await c.run();
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      at = Math.min(results.length - 1, at + 1);
      document.getElementById(`cmd-${at}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      at = Math.max(0, at - 1);
      document.getElementById(`cmd-${at}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      runAt(at);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onclose();
    }
  }
</script>

<div class="scrim" role="presentation" onclick={onclose}></div>
<div class="pal" role="dialog" aria-modal="true" aria-label="Command palette">
  <div class="bar">
    <span class="jp">命令</span>
    <input
      bind:this={input}
      bind:value={q}
      onkeydown={onKey}
      class="mono"
      placeholder="TYPE A COMMAND, SCREEN, COUNCIL OR PAST QUESTION…"
      role="combobox"
      aria-expanded="true"
      aria-controls="cmd-list"
      aria-activedescendant="cmd-{at}"
      aria-label="Command"
    />
  </div>
  <ul id="cmd-list" role="listbox">
    {#each results as c, i (c.id)}
      <li id="cmd-{i}" role="option" aria-selected={i === at}>
        <button class:on={i === at} onmouseenter={() => (at = i)} onclick={() => runAt(i)}>
          <span class="g mono">{c.group}</span>
          <span class="l">{c.label}</span>
          {#if c.hint}<span class="h mono">{c.hint}</span>{/if}
        </button>
      </li>
    {:else}
      <li class="none mono">NO MATCH</li>
    {/each}
  </ul>
</div>

<style>
  .scrim {
    position: absolute;
    inset: 0;
    background: rgb(0 0 0 / 0.6);
    z-index: 50;
  }
  .pal {
    position: absolute;
    z-index: 51;
    left: 50%;
    top: 12%;
    transform: translateX(-50%);
    width: min(620px, 94%);
    background: var(--abyss);
    border: 2px solid var(--amber);
    outline: 1px solid var(--amber);
    outline-offset: 3px;
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 10px;
    border-bottom: 2px solid var(--amber);
    padding: 8px 10px;
  }
  .bar .jp {
    font: 800 20px var(--font-jp-display);
    background: var(--amber);
    color: #000;
    padding: 0 6px;
  }
  input {
    flex: 1;
    background: none;
    border: none;
    color: var(--amber-hot);
    font-size: 14px;
    outline: none;
  }
  input::placeholder {
    color: var(--amber-deep);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 4px 0;
    max-height: 380px;
    overflow-y: auto;
  }
  button {
    width: 100%;
    display: flex;
    align-items: baseline;
    gap: 10px;
    background: none;
    border: none;
    padding: 5px 12px;
    text-align: left;
    color: var(--amber);
  }
  button.on {
    background: var(--amber);
    color: #000;
  }
  .g {
    font-size: 9px;
    width: 58px;
    flex: none;
    opacity: 0.7;
  }
  .l {
    flex: 1;
    font: 13px var(--font-mono);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .h {
    font-size: 10px;
    opacity: 0.7;
  }
  .none {
    padding: 10px 12px;
    color: var(--amber-dim);
    font-size: 12px;
  }
</style>
