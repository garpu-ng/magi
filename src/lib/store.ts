/*
 * Local document store. Desktop: JSON files in the app data folder (via Rust).
 * Browser: localStorage. Same API for both.
 */
import { isDesktop } from "./platform";

const LS = "magi.store.";

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const core = await import("@tauri-apps/api/core");
  return core.invoke<T>(cmd, args);
}

export async function getDoc<T>(key: string): Promise<T | null> {
  try {
    const raw = isDesktop ? await invoke<string | null>("store_get", { key }) : localStorage.getItem(LS + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function setDoc(key: string, value: unknown): Promise<void> {
  const raw = JSON.stringify(value);
  if (isDesktop) await invoke("store_set", { key, value: raw });
  else localStorage.setItem(LS + key, raw);
}

export async function deleteDoc(key: string): Promise<void> {
  if (isDesktop) await invoke("store_delete", { key });
  else localStorage.removeItem(LS + key);
}

export async function storePath(): Promise<string> {
  return isDesktop ? invoke<string>("store_path") : "THIS BROWSER (LOCAL STORAGE)";
}
