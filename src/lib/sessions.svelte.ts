/*
 * Sessions: every deliberation is saved with its full record. A session is a thread of
 * turns; a follow-up question carries the earlier resolutions to all three units.
 */
import type { DeliberationRecord, Verdict } from "./engine";
import { deleteDoc, getDoc, setDoc } from "./store";

export interface SessionTurn {
  at: number; // epoch ms
  code: number;
  mode: "LIVE" | "DEMO";
  council: { id: string; name: string };
  record: DeliberationRecord;
  /** Where the question came from: the app itself, or the local API. */
  source?: "app" | "api";
}

export interface Session {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  pinned: boolean;
  turns: SessionTurn[];
}

export interface SessionMeta {
  id: string;
  title: string;
  updatedAt: number;
  pinned: boolean;
  turns: number;
  verdict: Verdict;
  code: number;
  council: string;
  /** Set when the session came in through the local API. */
  api?: boolean;
  cost: number | null;
  /** Lower-case text for search: proposals and final answers. */
  text: string;
}

const MAX_SESSIONS = 500;

export const archive = $state({ index: [] as SessionMeta[], loaded: false });

const key = (id: string) => `session-${id}`;

export async function loadArchive() {
  archive.index = (await getDoc<SessionMeta[]>("sessions-index")) ?? [];
  archive.loaded = true;
}

/** Delete sessions last touched more than `days` ago (organisation retention policy). */
export async function applyRetention(days: number | null | undefined, now = Date.now()) {
  if (!days) return 0;
  const cutoff = now - days * 86_400_000;
  const old = archive.index.filter((m) => m.updatedAt < cutoff);
  for (const m of old) await deleteDoc(key(m.id)).catch(() => {});
  if (old.length) {
    archive.index = archive.index.filter((m) => m.updatedAt >= cutoff);
    await writeIndex();
  }
  return old.length;
}

function metaOf(s: Session): SessionMeta {
  const last = s.turns[s.turns.length - 1];
  const costs = s.turns.map((t) => t.record.cost);
  return {
    id: s.id,
    title: s.title,
    updatedAt: s.updatedAt,
    pinned: s.pinned,
    turns: s.turns.length,
    verdict: last.record.outcome.verdict,
    code: last.code,
    council: last.council.name,
    ...(s.turns.some((t) => t.source === "api") ? { api: true } : {}),
    cost: costs.every((c) => c == null) ? null : costs.reduce<number>((a, c) => a + (c ?? 0), 0),
    text: s.turns
      .map((t) => `${t.record.proposal}\n${t.record.outcome.final ?? ""}`)
      .join("\n")
      .toLowerCase()
      .slice(0, 4000),
  };
}

async function writeIndex() {
  archive.index.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  // keep pinned sessions; drop the oldest unpinned beyond the cap
  const keep: SessionMeta[] = [];
  const drop: SessionMeta[] = [];
  for (const m of archive.index) (keep.length < MAX_SESSIONS || m.pinned ? keep : drop).push(m);
  archive.index = keep;
  await setDoc("sessions-index", $state.snapshot(archive.index));
  for (const d of drop) await deleteDoc(key(d.id)).catch(() => {});
}

export const titleFrom = (proposal: string) => {
  const t = proposal.replace(/\s+/g, " ").trim();
  return (t.length > 72 ? `${t.slice(0, 70)}…` : t) || "(EMPTY PROPOSAL)";
};

export function newSessionId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export async function getSession(id: string) {
  return getDoc<Session>(key(id));
}

/** Append a turn to a session (creating it if needed) and update the index. */
export async function saveTurn(sessionId: string, turn: SessionTurn): Promise<Session> {
  const existing = await getSession(sessionId);
  const s: Session = existing ?? {
    id: sessionId,
    title: titleFrom(turn.record.proposal),
    createdAt: turn.at,
    updatedAt: turn.at,
    pinned: false,
    turns: [],
  };
  s.turns.push(turn);
  s.updatedAt = turn.at;
  await setDoc(key(s.id), s);
  archive.index = [metaOf(s), ...archive.index.filter((m) => m.id !== s.id)];
  await writeIndex();
  return s;
}

export async function updateSession(id: string, patch: Partial<Pick<Session, "title" | "pinned">>) {
  const s = await getSession(id);
  if (!s) return;
  Object.assign(s, patch);
  await setDoc(key(id), s);
  archive.index = archive.index.map((m) => (m.id === id ? metaOf(s) : m));
  await writeIndex();
}

export async function deleteSession(id: string) {
  await deleteDoc(key(id));
  archive.index = archive.index.filter((m) => m.id !== id);
  await writeIndex();
}

export function searchIndex(q: string, verdict: Verdict | "all") {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return archive.index.filter(
    (m) => (verdict === "all" || m.verdict === verdict) && words.every((w) => m.text.includes(w) || m.title.toLowerCase().includes(w) || String(m.code) === w),
  );
}
