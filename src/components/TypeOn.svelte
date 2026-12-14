<!-- Mono text that types itself in line by line with a block cursor (bible 5.1). -->
<script lang="ts">
  import { settings } from "../lib/settings.svelte";

  let { lines, msPerChar = 14, onDone }: { lines: string[]; msPerChar?: number; onDone?: () => void } = $props();

  let shown = $state<string[]>([]);
  let done = $state(false);

  $effect(() => {
    const src = lines;
    if (settings.calm) {
      shown = [...src];
      done = true;
      onDone?.();
      return;
    }
    shown = [];
    done = false;
    let li = 0;
    let ci = 0;
    const id = setInterval(() => {
      if (li >= src.length) {
        clearInterval(id);
        done = true;
        onDone?.();
        return;
      }
      ci += 2;
      const cur = src[li].slice(0, ci);
      shown = [...src.slice(0, li), cur];
      if (ci >= src[li].length) {
        li += 1;
        ci = 0;
      }
    }, msPerChar * 2);
    return () => clearInterval(id);
  });
</script>

<div class="typeon mono">
  {#each shown as l, i (i)}
    <div class="line">{l}{#if !done && i === shown.length - 1}<span class="cursor">█</span>{/if}</div>
  {/each}
  {#if done}<span class="cursor blink">█</span>{/if}
</div>

<style>
  .typeon {
    white-space: pre-wrap;
    word-break: break-word;
  }
  .cursor {
    color: currentColor;
  }
</style>
