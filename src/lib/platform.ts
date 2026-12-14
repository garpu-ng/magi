/* Where are we running? The same bundle runs in a browser tab and inside the Tauri desktop shell. */
export const isDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function hostInfo(): Promise<{ shell: string; os: string; version: string }> {
  if (!isDesktop) {
    return { shell: "BROWSER", os: navigator.platform || "WEB", version: __APP_VERSION__ };
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke("host_info");
}

/** Open a link in the user's normal browser (the desktop webview would otherwise swallow it). */
export async function openExternal(e: Event, url: string) {
  if (!isDesktop) return; // let the <a target=_blank> work normally
  e.preventDefault();
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  await openUrl(url);
}
