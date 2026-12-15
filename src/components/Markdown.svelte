<!--
  Safe Markdown: model output is untrusted, so the HTML from `marked` is sanitised with
  DOMPurify before it is shown. Links open in the system browser; code blocks get a copy button.
-->
<script lang="ts">
  import { marked } from "marked";
  import DOMPurify from "dompurify";
  import { isDesktop } from "../lib/platform";

  let { text, tone = "amber" }: { text: string; tone?: "amber" | "bone" } = $props();

  marked.setOptions({ gfm: true, breaks: true });

  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    if (node.tagName === "A") {
      const href = node.getAttribute("href") ?? "";
      if (!/^(https?:|mailto:)/i.test(href)) node.removeAttribute("href");
      node.setAttribute("target", "_blank");
      node.setAttribute("rel", "noopener noreferrer");
    }
  });

  const html = $derived(
    DOMPurify.sanitize(marked.parse(text ?? "", { async: false }) as string, {
      FORBID_TAGS: ["style", "img", "iframe", "form", "input", "button", "svg", "math"],
      FORBID_ATTR: ["style", "class", "id"],
    }),
  );

  let el: HTMLDivElement | undefined = $state();

  $effect(() => {
    void html;
    if (!el) return;
    for (const pre of el.querySelectorAll("pre")) {
      if (pre.querySelector(".cp")) continue;
      const b = document.createElement("button");
      b.className = "cp";
      b.type = "button";
      b.textContent = "COPY";
      b.setAttribute("aria-label", "Copy code");
      pre.appendChild(b);
    }
  });

  async function onclick(e: MouseEvent) {
    const t = e.target as HTMLElement;
    if (t.classList.contains("cp")) {
      const code = t.parentElement?.querySelector("code")?.textContent ?? "";
      await navigator.clipboard.writeText(code).catch(() => {});
      t.textContent = "COPIED";
      setTimeout(() => (t.textContent = "COPY"), 1200);
      return;
    }
    const a = t.closest("a");
    if (a && isDesktop && a.href) {
      e.preventDefault();
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      await openUrl(a.href);
    }
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="md {tone}" bind:this={el} {onclick}>{@html html}</div>

<style>
  .md {
    font-family: var(--font-read, var(--font-mono));
    font-size: var(--read-size, 14px);
    line-height: 1.55;
    color: var(--amber-hot);
    overflow-wrap: anywhere;
  }
  .md.bone {
    color: var(--bone);
  }
  .md :global(:first-child) {
    margin-top: 0;
  }
  .md :global(:last-child) {
    margin-bottom: 0;
  }
  .md :global(p),
  .md :global(ul),
  .md :global(ol),
  .md :global(pre),
  .md :global(table),
  .md :global(blockquote) {
    margin: 0 0 0.7em;
  }
  .md :global(ul),
  .md :global(ol) {
    padding-left: 1.8em;
  }
  .md :global(li) {
    margin: 0.15em 0;
  }
  .md :global(h1),
  .md :global(h2),
  .md :global(h3),
  .md :global(h4) {
    font-family: var(--font-display);
    font-stretch: var(--stretch-ui);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--amber);
    margin: 0.9em 0 0.35em;
    font-size: 1.05em;
    border-bottom: 1px solid var(--amber-deep);
  }
  .md :global(strong) {
    color: #fff3dc;
  }
  .md :global(a) {
    color: var(--sky);
  }
  .md :global(code) {
    font-family: var(--font-mono);
    background: var(--glass);
    padding: 0 4px;
    font-size: 0.92em;
  }
  .md :global(pre) {
    position: relative;
    background: var(--abyss);
    border: 1px solid var(--amber-deep);
    padding: 8px 10px;
    overflow-x: auto;
  }
  .md :global(pre code) {
    background: none;
    padding: 0;
    color: var(--bone);
  }
  .md :global(.cp) {
    position: absolute;
    top: 4px;
    right: 4px;
    font: 10px var(--font-mono);
    background: #000;
    color: var(--amber);
    border: 1px solid var(--amber-dim);
    padding: 1px 6px;
  }
  .md :global(.cp:hover),
  .md :global(.cp:focus-visible) {
    background: var(--amber);
    color: #000;
  }
  .md :global(table) {
    border-collapse: collapse;
    display: block;
    overflow-x: auto;
  }
  .md :global(th),
  .md :global(td) {
    border: 1px solid var(--amber-deep);
    padding: 3px 8px;
    text-align: left;
  }
  .md :global(th) {
    color: var(--amber);
  }
  .md :global(blockquote) {
    border-left: 2px solid var(--amber-dim);
    padding-left: 10px;
    color: var(--amber-dim);
  }
  .md :global(hr) {
    border: none;
    border-top: 1px solid var(--amber-deep);
  }
</style>
