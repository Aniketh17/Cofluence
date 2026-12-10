/** Shared test helpers for the Contested Gates rules. */
import { usableGatesByDistance, type BoardLayout } from "../src/domain/hex/layout.ts";
import type { Territory } from "../src/domain/conquest/targets.ts";

/**
 * A route (Home Base first) from a seat's Home Base to the nearest Gate it may use, avoiding
 * territory other seats hold, so set-ups for several seats don't overwrite each other. A Gate
 * still held by its own region's player (its starting garrison) may be taken over; a Gate another
 * seat has already claimed is skipped.
 */
export function entryRoute(layout: BoardLayout, territories: readonly Territory[], seat: number): number[] {
  const gates = usableGatesByDistance(layout, seat);
  for (const gate of gates) {
    const o = territories[gate]!.owner;
    if (o !== null && o !== seat && layout.gateOrigin[layout.gates.indexOf(gate)] !== o) continue;
    const path = walkAvoiding(layout, territories, seat, gate);
    if (path) return path;
  }
  throw new Error(`no free route to a usable Gate for seat ${seat}`);
}

function walkAvoiding(
  layout: BoardLayout,
  territories: readonly Territory[],
  seat: number,
  target: number,
): number[] | null {
  const from = layout.homes[seat]!;
  const prev = new Map<number, number>([[from, -1]]);
  const q = [from];
  for (let i = 0; i < q.length && !prev.has(target); i++)
    for (const x of layout.adjacency[q[i]!]!) {
      if (prev.has(x) || x === layout.coreId || layout.tiles[x]!.kind === "home") continue;
      const o = territories[x]!.owner;
      if (x !== target && o !== null && o !== seat) continue;
      prev.set(x, q[i]!);
      q.push(x);
    }
  if (!prev.has(target)) return null;
  const out: number[] = [];
  for (let v = target; v !== -1; v = prev.get(v)!) out.unshift(v);
  return out;
}
