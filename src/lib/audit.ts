/*
 * Audit log: one line per model call (time, session, unit, provider, model, tokens, cost,
 * duration, outcome). Never the prompt or the answer. Desktop: append-only audit.jsonl in the
 * app data folder. Browser: the last 2000 lines in localStorage. Exportable as CSV.
 */
import { isDesktop } from "./platform";

export interface AuditLine {
  t: string; // ISO time
  session: string;
  code: number;
  council: string;
  unit: string;
  stage: string;
  provider: string;
  model: string;
  in: number;
  out: number;
  cost: number | null;
  ms: number;
  ok: boolean;
  error?: string;
}

const LS = "magi.audit";
const MAX_LS = 2000;

export async function audit(line: AuditLine) {
  const raw = JSON.stringify(line);
  try {
    if (isDesktop) {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("audit_append", { line: raw });
    } else {
      const all = (localStorage.getItem(LS) ?? "").split("\n").filter(Boolean);
      all.push(raw);
      localStorage.setItem(LS, all.slice(-MAX_LS).join("\n"));
    }
  } catch {
    /* the audit log must never break a deliberation */
  }
}

export async function readAudit(): Promise<AuditLine[]> {
  let text = "";
  if (isDesktop) {
    const { invoke } = await import("@tauri-apps/api/core");
    text = await invoke<string>("audit_read");
  } else text = localStorage.getItem(LS) ?? "";
  return text
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l) as AuditLine;
      } catch {
        return null;
      }
    })
    .filter((x): x is AuditLine => !!x);
}

const COLS: (keyof AuditLine)[] = ["t", "session", "code", "council", "unit", "stage", "provider", "model", "in", "out", "cost", "ms", "ok", "error"];

export function toCsv(lines: AuditLine[]) {
  const cell = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [COLS.join(","), ...lines.map((l) => COLS.map((c) => cell(l[c])).join(","))].join("\n");
}
