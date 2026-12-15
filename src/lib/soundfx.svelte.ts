/* App side of the sound system: the local sound pack (desktop) and its state for Settings. */
import { isDesktop } from "./platform";
import { loadPack, PACK_EVENTS, unlockOnGesture } from "./sound";

export const soundPack = $state({ dir: "", events: [] as string[], loaded: false, error: "" });

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const core = await import("@tauri-apps/api/core");
  return core.invoke<T>(cmd, args);
}

/** Read <config dir>/sounds and decode every clip found there. */
export async function reloadSoundPack() {
  soundPack.error = "";
  if (!isDesktop) {
    soundPack.loaded = true;
    return;
  }
  try {
    const [dir, have] = await invoke<[string, string[]]>("sound_pack");
    soundPack.dir = dir;
    const wanted = have.filter((e) => (PACK_EVENTS as readonly string[]).includes(e));
    soundPack.events = await loadPack(wanted, (ev) => invoke<ArrayBuffer>("sound_read", { event: ev }));
    if (soundPack.events.length < wanted.length) soundPack.error = "SOME FILES COULD NOT BE DECODED";
  } catch (e) {
    soundPack.error = String(e).toUpperCase();
  }
  soundPack.loaded = true;
}

export async function openSoundFolder() {
  if (isDesktop) await invoke("sound_open_dir").catch((e) => (soundPack.error = String(e).toUpperCase()));
}

export function initSound() {
  unlockOnGesture();
  reloadSoundPack();
}
