/**
 * Fairness checker for board layouts. A player count is only enabled if its layout passes.
 *
 * Measured per seat, using walking distance over the board (water blocks movement):
 *  - journey:        steps from Home Base to own Gate, +1 for the bridge to the CORE
 *  - region:         land nearer this Home Base than any rival's (ties shared)
 *  - nearestRival:   steps to the closest rival Home Base
 *  - homeNeighbours: territories touching the Home Base (turn-1 expansion options)
 *  - nearby2/nearby3: own-region territories within 2 / 3 steps (early expansion room)
 *  - rivalBorders:   rivals whose natural region touches this seat's region
 *  - gateSpacing:    steps from own Gate to the nearest rival Gate (pressure near the CORE)
 *
 * Note: rivalBorders is reported, not enforced. With five players the hex grid cannot give every
 * seat the same number of neighbours; that difference is surfaced, never hidden.
 */
import type { BoardLayout } from "./layout.ts";

export interface SeatMetrics {
  seat: number;
  journey: number;
  region: number;
  nearestRival: number;
  homeNeighbours: number;
  nearby2: number;
  nearby3: number;
  rivalBorders: number;
  gateSpacing: number;
}

export interface FairnessReport {
  players: number;
  landCount: number;
  seats: SeatMetrics[];
  failures: string[];
  ok: boolean;
}

/** Tolerances: what "comparable" means, written down so the test suite can enforce it. */
export const TOLERANCE = {
  journey: 0, // identical walk to the CORE for every seat
  region: 1, // natural room within one territory
  nearestRival: 1,
  homeNeighbours: 0,
  nearby2: 1,
  nearby3: 1,
  gateSpacing: 1,
  minRegion: 12, // the CORE needs 9 territories; leave room to qualify
} as const;

/** Breadth-first walking distances from one tile over land (the CORE is not walkable land). */
export function walkDistances(layout: BoardLayout, from: number): number[] {
  const dist = new Array<number>(layout.tiles.length).fill(Infinity);
  dist[from] = 0;
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i]!;
    for (const n of layout.adjacency[cur]!) {
      if (n === layout.coreId || dist[n] !== Infinity) continue;
      dist[n] = dist[cur]! + 1;
      queue.push(n);
    }
  }
  return dist;
}

export function measure(layout: BoardLayout): FairnessReport {
  const n = layout.players;
  const fromHome = layout.homes.map((h) => walkDistances(layout, h));
  const fromGate = layout.gates.map((g) => walkDistances(layout, g));

  // Region ownership per tile (fractional on ties), and each tile's set of nearest seats.
  const share = new Array<number>(n).fill(0);
  const nearestSeats: number[][] = layout.tiles.map(() => []);
  for (const t of layout.tiles) {
    if (t.id === layout.coreId) continue;
    const ds = fromHome.map((d) => d[t.id]!);
    const best = Math.min(...ds);
    const winners = ds.flatMap((x, i) => (x === best ? [i] : []));
    nearestSeats[t.id] = winners;
    for (const w of winners) share[w]! += 1 / winners.length;
  }

  const seats: SeatMetrics[] = layout.homes.map((home, seat) => {
    const own = (id: number) => nearestSeats[id]!.includes(seat);
    const within = (k: number) =>
      layout.tiles.filter(
        (t) => t.id !== home && t.id !== layout.coreId && own(t.id) && fromHome[seat]![t.id]! <= k,
      ).length;
    const borders = new Set<number>();
    for (const t of layout.tiles) {
      if (t.id === layout.coreId || !own(t.id)) continue;
      for (const nb of layout.adjacency[t.id]!) {
        if (nb === layout.coreId) continue;
        for (const s of nearestSeats[nb]!) if (s !== seat) borders.add(s);
      }
    }
    return {
      seat,
      journey: fromHome[seat]![layout.gates[seat]!]! + 1,
      region: Math.round(share[seat]! * 100) / 100,
      nearestRival: Math.min(...layout.homes.filter((_, s) => s !== seat).map((h) => fromHome[seat]![h]!)),
      homeNeighbours: layout.adjacency[home]!.length,
      nearby2: within(2),
      nearby3: within(3),
      rivalBorders: borders.size,
      gateSpacing: Math.min(...layout.gates.filter((_, s) => s !== seat).map((g) => fromGate[seat]![g]!)),
    };
  });

  const failures: string[] = [];
  const spread = (key: keyof typeof TOLERANCE & keyof SeatMetrics) => {
    const vals = seats.map((s) => s[key]);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    if (!Number.isFinite(hi) || hi - lo > TOLERANCE[key] + 1e-9)
      failures.push(`${key} differs between seats: ${lo}–${hi} (allowed spread ${TOLERANCE[key]})`);
  };
  spread("journey");
  spread("region");
  spread("nearestRival");
  spread("homeNeighbours");
  spread("nearby2");
  spread("nearby3");
  spread("gateSpacing");
  for (const s of seats) {
    if (s.region < TOLERANCE.minRegion)
      failures.push(
        `seat ${s.seat} has only ${s.region} territories of natural room (< ${TOLERANCE.minRegion})`,
      );
  }
  // Every territory must be reachable on foot from every Home Base.
  for (const [seat, d] of fromHome.entries()) {
    if (layout.tiles.some((t) => t.id !== layout.coreId && d[t.id] === Infinity))
      failures.push(`seat ${seat} cannot reach every territory`);
  }

  return { players: n, landCount: layout.landCount, seats, failures, ok: failures.length === 0 };
}
