/*
 * Organisation policy (see src-tauri/src/policy.rs for where the file lives). Pure helpers: parse
 * and validate the file, and apply it to rules, connections and councils. The Rust side also
 * blocks disallowed providers and hosts on every model call, so the UI is not the only guard.
 *
 * {
 *   "name": "ACME Corp",                          shown in the app ("MANAGED BY ACME CORP")
 *   "notice": "Do not paste customer data.",       shown under the question box
 *   "providers": ["anthropic", "ollama"],         allowed provider presets (omit = any)
 *   "hosts": ["api.anthropic.com", "localhost"],  allowed API hosts, "*.x.com" wildcards (omit = any)
 *   "protocols": ["debate", "deep"],              allowed protocols (omit = any)
 *   "rules": ["majority", "unanimous"],           allowed decision rules (omit = any)
 *   "requireVeto": true,                          the veto is always on
 *   "maxBudgetUsd": 2,                            cost cap per question, for every council
 *   "customCouncils": false,                      users may not create or import councils
 *   "councils": ["general", "code-review"],       only these councils (omit = all)
 *   "localApi": false,                            the local API may not be turned on
 *   "retentionDays": 90                           archive entries older than this are deleted
 * }
 */
import type { Protocol, Rules, VoteRule } from "./engine";

export interface Policy {
  name: string;
  notice: string;
  providers: string[] | null;
  hosts: string[] | null;
  protocols: Protocol[] | null;
  rules: VoteRule[] | null;
  requireVeto: boolean;
  maxBudgetUsd: number | null;
  customCouncils: boolean;
  councils: string[] | null;
  localApi: boolean;
  retentionDays: number | null;
}

const PROTOCOLS: Protocol[] = ["quick", "debate", "deep"];
const RULES: VoteRule[] = ["majority", "unanimous", "weighted"];
const KNOWN = new Set(["name", "notice", "providers", "hosts", "protocols", "rules", "requireVeto", "maxBudgetUsd", "customCouncils", "councils", "localApi", "retentionDays", "$schema", "version"]);

/** Validate a policy file. Throws with every problem listed, so admins can fix it in one go. */
export function parsePolicy(raw: unknown): { policy: Policy; warnings: string[] } {
  const problems: string[] = [];
  const warnings: string[] = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("the policy must be a JSON object");
  const r = raw as Record<string, unknown>;
  for (const k of Object.keys(r)) if (!KNOWN.has(k)) warnings.push(`unknown field "${k}" ignored`);

  const str = (k: string) => {
    if (r[k] == null) return "";
    if (typeof r[k] !== "string") problems.push(`"${k}" must be text`);
    return String(r[k]);
  };
  const list = <T extends string>(k: string, allowed?: readonly T[]): T[] | null => {
    if (r[k] == null) return null;
    const v = r[k];
    if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) {
      problems.push(`"${k}" must be a list of text`);
      return [];
    }
    if (allowed) for (const x of v) if (!allowed.includes(x as T)) problems.push(`"${k}" has unknown value "${x}" (use ${allowed.join(", ")})`);
    if (v.length === 0) problems.push(`"${k}" is empty: nothing would be allowed`);
    return v as T[];
  };
  const bool = (k: string, d: boolean) => {
    if (r[k] == null) return d;
    if (typeof r[k] !== "boolean") problems.push(`"${k}" must be true or false`);
    return r[k] === true;
  };
  const num = (k: string) => {
    if (r[k] == null) return null;
    const n = r[k];
    if (typeof n !== "number" || !(n > 0)) {
      problems.push(`"${k}" must be a positive number`);
      return null;
    }
    return n;
  };

  const policy: Policy = {
    name: str("name").trim() || "YOUR ORGANISATION",
    notice: str("notice").trim(),
    providers: list("providers"),
    hosts: list("hosts"),
    protocols: list("protocols", PROTOCOLS),
    rules: list("rules", RULES),
    requireVeto: bool("requireVeto", false),
    maxBudgetUsd: num("maxBudgetUsd"),
    customCouncils: bool("customCouncils", true),
    councils: list("councils"),
    localApi: bool("localApi", true),
    retentionDays: num("retentionDays"),
  };
  if (problems.length) throw new Error(problems.join("; "));
  return { policy, warnings };
}

/** The rules a council actually runs with under a policy, and what was changed. */
export function applyRules(rules: Rules, p: Policy | null): { rules: Rules; changed: string[] } {
  if (!p) return { rules, changed: [] };
  const out = { ...rules };
  const changed: string[] = [];
  if (p.protocols && !p.protocols.includes(out.protocol)) {
    // Prefer the next more thorough protocol that is allowed.
    const order = PROTOCOLS.slice(PROTOCOLS.indexOf(out.protocol)).concat([...PROTOCOLS].reverse());
    out.protocol = order.find((x) => p.protocols!.includes(x)) ?? p.protocols[0];
    changed.push(`protocol ${rules.protocol} → ${out.protocol}`);
  }
  if (p.rules && !p.rules.includes(out.rule)) {
    out.rule = p.rules[0];
    changed.push(`rule ${rules.rule} → ${out.rule}`);
  }
  if (p.requireVeto && !out.veto) {
    out.veto = true;
    changed.push("veto on");
  }
  if (p.maxBudgetUsd != null && (out.budgetUsd == null || out.budgetUsd > p.maxBudgetUsd)) {
    out.budgetUsd = p.maxBudgetUsd;
    changed.push(`budget capped at $${p.maxBudgetUsd}`);
  }
  return { rules: out, changed };
}

export function hostMatches(pattern: string, host: string) {
  const pat = pattern.trim().toLowerCase();
  const h = host.toLowerCase();
  return pat.startsWith("*.") ? h.endsWith(pat.slice(1)) : h === pat;
}

/** Why a connection is blocked, or null if it is allowed. Mirrors policy.rs. */
export function connectionBlocked(c: { provider: string; api: string; baseUrl: string }, p: Policy | null): string | null {
  if (!p) return null;
  if (p.providers && !p.providers.includes(c.provider)) return `PROVIDER "${c.provider.toUpperCase()}" NOT ALLOWED BY ${p.name.toUpperCase()}`;
  if (p.hosts && c.api !== "cli") {
    let host = "";
    try {
      host = new URL(c.baseUrl).hostname.replace(/^\[|\]$/g, "");
    } catch {
      return "INVALID URL";
    }
    if (!p.hosts.some((h) => hostMatches(h, host))) return `HOST "${host}" NOT ALLOWED BY ${p.name.toUpperCase()}`;
  }
  return null;
}

export const councilAllowed = (c: { id: string; preset?: boolean }, p: Policy | null) =>
  !p || ((p.councils == null || p.councils.includes(c.id)) && (c.preset || p.customCouncils));
