<!-- Turns deliberation state changes into sound cues. Renders nothing. -->
<script lang="ts">
  import { magi } from "../lib/deliberation.svelte";
  import { settings } from "../lib/settings.svelte";
  import { configure, cuesFor, play, startChatter, stopChatter, stopAlarm, type SoundSnapshot } from "../lib/sound";
  import { UNIT_ORDER } from "../lib/script";

  $effect(() => {
    configure({ enabled: settings.sound, volume: settings.volume, calm: settings.calm });
  });

  const snap = (): SoundSnapshot => ({
    phase: magi.phase,
    stage: magi.stage ? `${magi.stage.kind}:${magi.stage.round}` : "",
    units: Object.fromEntries(UNIT_ORDER.map((u) => [u, magi.units[u]])),
    locked: Object.fromEntries(UNIT_ORDER.map((u) => [u, magi.live[u].locked])),
    verdict: magi.verdict,
  });

  let prev = snap();
  $effect(() => {
    const next = snap();
    for (const c of cuesFor(prev, next)) play(c);
    // let the "proposal sent" cue ring out before the thinking loop starts
    if (next.phase === "deliberating" && prev.phase !== "deliberating") setTimeout(() => magi.phase === "deliberating" && startChatter(), 900);
    if (next.phase !== "deliberating") stopChatter();
    if (next.phase !== "resolved") stopAlarm();
    prev = next;
  });

  $effect(() => () => {
    stopChatter();
    stopAlarm();
  });
</script>
