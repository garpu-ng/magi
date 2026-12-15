/*
 * The active organisation policy. Desktop: from policy_get (machine-wide file first, then the app
 * config folder). Browser: a policy.json served next to the app, if the company hosts it.
 */
import { isDesktop } from "./platform";
import { parsePolicy, type Policy } from "./policy";

export const pol = $state({
  loaded: false,
  policy: null as Policy | null,
  source: "",
  /** The file exists but is broken: every live run is blocked until it's fixed. */
  error: "",
  warnings: [] as string[],
});

export async function loadPolicy() {
  let raw: unknown = null;
  let source = "";
  let error = "";
  try {
    if (isDesktop) {
      const { invoke } = await import("@tauri-apps/api/core");
      const info = await invoke<{ source: string | null; policy: unknown; error: string | null }>("policy_get");
      raw = info.policy;
      source = info.source ?? "";
      error = info.error ?? "";
    } else {
      const res = await fetch("./policy.json", { cache: "no-store" }).catch(() => null);
      if (res?.ok && (res.headers.get("content-type") ?? "").includes("json")) {
        source = new URL("./policy.json", location.href).href;
        raw = await res.json().catch(() => {
          error = "policy.json is not valid JSON";
          return null;
        });
      }
    }
    if (raw != null) {
      const { policy, warnings } = parsePolicy(raw);
      pol.policy = policy;
      pol.warnings = warnings;
    }
  } catch (e) {
    error = String((e as Error)?.message ?? e);
  }
  pol.source = source;
  pol.error = error;
  if (error) pol.policy = null;
  pol.loaded = true;
}

/** Text for a blocked live run, or "" if runs may go ahead. */
export const policyBlock = () => (pol.error ? `BLOCKED: THE ORGANISATION POLICY FILE IS BROKEN (${pol.error})`.toUpperCase() : "");
