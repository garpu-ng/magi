/*
 * App side of the sound system. Each event plays, in order of preference: the user's own clip
 * from the local sound folder (desktop), the bundled MAGI clip, or the synthesised tone.
 */
import { isDesktop } from "./platform";
import { loadPack, PACK_EVENTS, unlockOnGesture } from "./sound";

export const soundPack = $state({ dir: "", events: [] as string[], own: [] as string[], loaded: false, error: "" });

/** Clips bundled with the app, by event name. */
const BUNDLED: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob("../assets/sounds/*.mp3", { query: "?url", import: "default", eager: true }) as Record<string, string>).map(
    ([path, url]) => [path.replace(/^.*\/|\.mp3$/g, ""), url],
  ),
);

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const core = await import("@tauri-apps/api/core");
  return core.invoke<T>(cmd, args);
}

/** Read <config dir>/sounds and decode every clip found there. */
export async function reloadSoundPack() {
  soundPack.error = "";
  let own: string[] = [];
  if (isDesktop) {
    try {
      const [dir, have] = await invoke<[string, string[]]>("sound_pack");
      soundPack.dir = dir;
      own = have.filter((e) => (PACK_EVENTS as readonly string[]).includes(e));
    } catch (e) {
      soundPack.error = String(e).toUpperCase();
    }
  }
  const wanted = PACK_EVENTS.filter((e) => own.includes(e) || BUNDLED[e]);
  const read = async (ev: string): Promise<ArrayBuffer> =>
    own.includes(ev) ? invoke<ArrayBuffer>("sound_read", { event: ev }) : (await fetch(BUNDLED[ev])).arrayBuffer();
  soundPack.events = await loadPack([...wanted], read);
  soundPack.own = own.filter((e) => soundPack.events.includes(e));
  if (soundPack.events.length < wanted.length) soundPack.error = "SOME FILES COULD NOT BE DECODED";
  soundPack.loaded = true;
}

export async function openSoundFolder() {
  if (isDesktop) await invoke("sound_open_dir").catch((e) => (soundPack.error = String(e).toUpperCase()));
}

export function initSound() {
  unlockOnGesture();
  reloadSoundPack();
}
