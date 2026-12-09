/**
 * Guest session credentials. The token is an unpredictable secret issued by the server; only its
 * hash is stored server-side. We keep it in localStorage (to survive reloads / browser restarts
 * within the grace period) and mark which seat *this tab* is using in sessionStorage so two tabs
 * in one browser can hold two different seats.
 */
export interface StoredSession {
  code: string;
  playerId: string;
  token: string;
  name: string;
  at: number;
}

const LS_KEY = "confluence.sessions.v1";
const TAB_KEY = (code: string) => `confluence.tab.${code}`;

function readAll(): Record<string, StoredSession[]> {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) ?? "{}") as Record<string, StoredSession[]>;
  } catch {
    return {};
  }
}
function writeAll(all: Record<string, StoredSession[]>) {
  // prune anything older than a day
  const cutoff = Date.now() - 24 * 3600_000;
  for (const k of Object.keys(all)) {
    all[k] = (all[k] ?? []).filter((s) => s.at > cutoff);
    if (!all[k]!.length) delete all[k];
  }
  localStorage.setItem(LS_KEY, JSON.stringify(all));
}

export function saveSession(s: StoredSession) {
  const all = readAll();
  all[s.code] = [s, ...(all[s.code] ?? []).filter((x) => x.playerId !== s.playerId)];
  writeAll(all);
  sessionStorage.setItem(TAB_KEY(s.code), s.playerId);
}

export function tabSession(code: string): StoredSession | null {
  const pid = sessionStorage.getItem(TAB_KEY(code));
  if (!pid) return null;
  return (readAll()[code] ?? []).find((s) => s.playerId === pid) ?? null;
}

/** Sessions stored in this browser for a room that this tab isn't using (offer "rejoin as …"). */
export function otherSessions(code: string): StoredSession[] {
  return readAll()[code] ?? [];
}

export function adoptSession(s: StoredSession) {
  sessionStorage.setItem(TAB_KEY(s.code), s.playerId);
}

export function forgetSession(code: string, playerId: string) {
  const all = readAll();
  all[code] = (all[code] ?? []).filter((s) => s.playerId !== playerId);
  writeAll(all);
  if (sessionStorage.getItem(TAB_KEY(code)) === playerId) sessionStorage.removeItem(TAB_KEY(code));
}

const ID_KEY = "confluence.identity.v1";
export interface SavedIdentity {
  name: string;
  color: string;
  emblem: string;
}
export const loadIdentity = (): SavedIdentity | null => {
  try {
    return JSON.parse(localStorage.getItem(ID_KEY) ?? "null") as SavedIdentity | null;
  } catch {
    return null;
  }
};
export const saveIdentity = (i: SavedIdentity) => localStorage.setItem(ID_KEY, JSON.stringify(i));
