/*
 * In-app updates (desktop only). Checks GitHub Releases (latest.json) on start and on demand,
 * downloads the signed installer, installs it and restarts. Updates are verified against the
 * public key in tauri.conf.json, so only builds signed with the project's key are accepted.
 */
import { isDesktop } from "./platform";

type Phase = "idle" | "checking" | "uptodate" | "available" | "downloading" | "installing" | "ready" | "error";

export const upd = $state({
  phase: "idle" as Phase,
  current: __APP_VERSION__,
  version: "",
  notes: "",
  date: "",
  got: 0,
  total: 0,
  error: "",
  open: false,
});

let pending: import("@tauri-apps/plugin-updater").Update | null = null;

export async function checkForUpdate(silent = false) {
  if (!isDesktop) {
    upd.phase = "error";
    upd.error = "UPDATES ARE ONLY AVAILABLE IN THE DESKTOP APP";
    return;
  }
  if (upd.phase === "downloading" || upd.phase === "installing") return;
  upd.phase = "checking";
  upd.error = "";
  try {
    const { check } = await import("@tauri-apps/plugin-updater");
    const u = await check({ timeout: 20000 });
    if (u) {
      pending = u;
      upd.version = u.version;
      upd.notes = u.body ?? "";
      upd.date = u.date ?? "";
      upd.phase = "available";
      if (!silent) upd.open = true;
    } else {
      upd.phase = "uptodate";
    }
  } catch (e) {
    upd.phase = silent ? "idle" : "error";
    upd.error = String((e as Error)?.message ?? e).toUpperCase().slice(0, 240);
  }
}

export async function installUpdate() {
  if (!pending) return;
  upd.phase = "downloading";
  upd.got = 0;
  upd.total = 0;
  try {
    await pending.downloadAndInstall((ev) => {
      if (ev.event === "Started") upd.total = ev.data.contentLength ?? 0;
      else if (ev.event === "Progress") upd.got += ev.data.chunkLength;
      else if (ev.event === "Finished") upd.phase = "installing";
    });
    upd.phase = "ready";
    // Windows exits on its own to run the installer; elsewhere we restart into the new version.
    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
  } catch (e) {
    upd.phase = "error";
    upd.error = String((e as Error)?.message ?? e).toUpperCase().slice(0, 240);
  }
}
