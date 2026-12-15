/* Minimal screen router. Hash-based so deep links work on static hosts and in Tauri. */
export type ScreenId = "boot" | "deliberation" | "archive" | "councils" | "connections" | "status" | "alert";

export const SCREENS: { id: ScreenId; jp: string; en: string; hidden?: boolean }[] = [
  { id: "deliberation", jp: "審議", en: "DELIBERATION" },
  { id: "archive", jp: "記録", en: "ARCHIVE" },
  { id: "councils", jp: "評議会", en: "COUNCILS" },
  { id: "connections", jp: "接続", en: "CONNECTIONS" },
  { id: "status", jp: "状態", en: "STATUS" },
  { id: "alert", jp: "警報", en: "ALERT TEST", hidden: true },
  { id: "boot", jp: "起動", en: "BOOT", hidden: true },
];

function fromHash(): ScreenId {
  const h = location.hash.replace("#/", "") as ScreenId;
  return SCREENS.some((s) => s.id === h) ? h : "boot";
}

export const router = $state({ screen: fromHash() });

export function go(screen: ScreenId) {
  router.screen = screen;
  history.replaceState(null, "", `#/${screen}`);
}

window.addEventListener("hashchange", () => (router.screen = fromHash()));
