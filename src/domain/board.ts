import { CORE, NODE_COUNT } from "./constants.ts";
import type { NodeId, PlayerId, Presence } from "./types.ts";

/** APPROVED topology: 8-node ring, each outer node also linked to the CORE. */
export function neighbors(node: NodeId): NodeId[] {
  if (node === CORE) return [0, 1, 2, 3, 4, 5, 6, 7];
  return [(node + 7) % 8, (node + 1) % 8, CORE];
}

export function isAdjacent(a: NodeId, b: NodeId): boolean {
  return a !== b && neighbors(a).includes(b);
}

const DIST: number[][] = (() => {
  const d: number[][] = [];
  for (let s = 0; s < NODE_COUNT; s++) {
    const row = new Array<number>(NODE_COUNT).fill(Infinity);
    row[s] = 0;
    const queue = [s];
    while (queue.length) {
      const n = queue.shift()!;
      for (const m of neighbors(n)) {
        if (row[m] === Infinity) {
          row[m] = row[n]! + 1;
          queue.push(m);
        }
      }
    }
    d.push(row);
  }
  return d;
})();

/** Shortest-path distance in links (D-03 Open Network uses this; intermediate ownership is irrelevant). */
export function distance(a: NodeId, b: NodeId): number {
  return DIST[a]![b]!;
}

export function isValidNode(n: unknown): n is NodeId {
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n < NODE_COUNT;
}

export function emptyPresence(): Presence {
  return Array.from({ length: NODE_COUNT }, () => ({}));
}

export function clonePresence(p: Presence): Presence {
  return p.map((n) => ({ ...n }));
}

export function at(p: Presence, node: NodeId, pid: PlayerId): number {
  return p[node]?.[pid] ?? 0;
}

export function add(p: Presence, node: NodeId, pid: PlayerId, delta: number): void {
  const cell = p[node]!;
  const next = (cell[pid] ?? 0) + delta;
  if (next < 0) throw new Error("Presence underflow");
  if (next === 0) delete cell[pid];
  else cell[pid] = next;
}

export function totalOnBoard(p: Presence, pid: PlayerId): number {
  let t = 0;
  for (const cell of p) t += cell[pid] ?? 0;
  return t;
}

export type Control =
  | { kind: "neutral" }
  | { kind: "controlled"; by: PlayerId; level: number }
  | { kind: "contested"; tied: PlayerId[]; level: number };

/** APPROVED: control = strictly more Presence than every individual opponent; a tie for highest = contested. */
export function controlOf(p: Presence, node: NodeId): Control {
  const cell = p[node]!;
  let best = 0;
  let leaders: PlayerId[] = [];
  for (const [pid, n] of Object.entries(cell)) {
    if (n <= 0) continue;
    if (n > best) {
      best = n;
      leaders = [pid];
    } else if (n === best) leaders.push(pid);
  }
  if (best === 0) return { kind: "neutral" };
  if (leaders.length === 1) return { kind: "controlled", by: leaders[0]!, level: best };
  return { kind: "contested", tied: leaders.sort(), level: best };
}

export function controller(p: Presence, node: NodeId): PlayerId | null {
  const c = controlOf(p, node);
  return c.kind === "controlled" ? c.by : null;
}

export function controlledNodes(p: Presence, pid: PlayerId): NodeId[] {
  const out: NodeId[] = [];
  for (let n = 0; n < NODE_COUNT; n++) if (controller(p, n) === pid) out.push(n);
  return out;
}

export function nodesWithPresence(p: Presence, pid: PlayerId): NodeId[] {
  const out: NodeId[] = [];
  for (let n = 0; n < NODE_COUNT; n++) if (at(p, n, pid) > 0) out.push(n);
  return out;
}

export const ADJACENT_PAIRS: [NodeId, NodeId][] = (() => {
  const pairs: [NodeId, NodeId][] = [];
  for (let a = 0; a < NODE_COUNT; a++) for (const b of neighbors(a)) if (a < b) pairs.push([a, b]);
  return pairs;
})();
