/**
 * PROTOTYPE (not used by the game): board geometry for the Contested Gates redesign
 * (docs/GATE_REDESIGN.md). Nothing in the production engine imports this file.
 *
 * Every board is a whole hex island (radius 3 to 5, about 14–18 territories per seat, like the
 * current boards):
 *  - the CORE at the centre, ring 1 is the moat (water), and every Gate sits on ring 2 with one
 *    bridge to the CORE;
 *  - each seat has a Home Base on the outer ring and one Gate inside its own starting region;
 *  - a 2-player board also has two Free Gates, which belong to no region (decision G-2);
 *  - only the 5-player board has water inside the disc: five seats can't be symmetric on a hex
 *    grid, so its water list (found by `scripts/gate-boards-search.ts`) evens out the distances.
 *    It is frozen here, so every room gets the identical, validated board.
 */
import { type Hex, ORIGIN, disc, hexDistance, hexKey, neighbours, ring } from "../../domain/hex/coords.ts";
import type { BoardLayout, BoardTile, TileKind } from "../../domain/hex/layout.ts";

export interface GateBoardSpec {
  players: number;
  /** Board radius: the Home Bases sit on this outer ring. */
  radius: number;
  /** Home Base per seat, as an index on the outer ring (corners at multiples of 5). */
  homes: number[];
  /** The Gate in each seat's starting region, as an index on ring 2 (corners at even indices). */
  gates: number[];
  /** Free Gates (no original region), as indices on ring 2. */
  freeGates: number[];
  /** Land tiles turned to water (hex keys), besides the moat. */
  water: string[];
}

export interface GateLayout extends BoardLayout {
  /** Every Gate: index = seat for the seats' own Gates, then the Free Gates. */
  readonly gates: readonly number[];
  /** Original region of each entry in `gates`: the seat, or null for a Free Gate. */
  readonly gateOrigin: readonly (number | null)[];
  /** Starting region of each tile (nearest Home Base by walking distance), or null on a tie. */
  readonly region: readonly (number | null)[];
  readonly spec: GateBoardSpec;
}

/**
 * The five boards. Seats are numbered in order around the board, so a seat's PACT ring
 * neighbours are seat − 1 and seat + 1 (wrapping).
 */
export const GATE_BOARDS: Record<number, GateBoardSpec> = {
  // A radius-3 island. Opposite corners; each Gate sits between its Home Base and the CORE. The
  // two Free Gates sit on the perpendicular axis, 4 steps from both players.
  2: { players: 2, radius: 3, homes: [0, 9], gates: [0, 6], freeGates: [3, 9], water: [] },
  // A radius-4 island, alternate corners, 120° symmetry: both rival Gates are 6 steps away.
  3: { players: 3, radius: 4, homes: [0, 8, 16], gates: [0, 4, 8], freeGates: [], water: [] },
  // A radius-4 island, two facing pairs (180° + mirror symmetry). Each Gate is set one step
  // outward, away from its pair partner, so every seat has two equally near rival Gates (5 and 5)
  // instead of one obvious one.
  4: { players: 4, radius: 4, homes: [0, 4, 12, 16], gates: [11, 3, 5, 9], freeGates: [], water: [] },
  // A radius-5 island. Five seats can't be symmetric on a hex grid: the water evens out the
  // distances (found by scripts/gate-boards-search.ts).
  5: {
    players: 5,
    radius: 5,
    homes: [0, 6, 12, 18, 24],
    gates: [0, 2, 5, 7, 10],
    freeGates: [],
    water: ["-1,-4", "2,-3", "3,-2", "3,-4", "4,-3", "4,-5", "4,1", "5,-4"],
  },
  // The reference board: a radius-5 island, all six corners, 60° symmetry, nothing submerged.
  6: {
    players: 6,
    radius: 5,
    homes: [0, 5, 10, 15, 20, 25],
    gates: [0, 2, 4, 6, 8, 10],
    freeGates: [],
    water: [],
  },
};

const cache = new Map<number, GateLayout>();

export function getGateLayout(players: number): GateLayout {
  let l = cache.get(players);
  if (!l) {
    const spec = GATE_BOARDS[players];
    if (!spec) throw new Error(`No prototype board for ${players} players`);
    l = buildGateLayout(spec);
    cache.set(players, l);
  }
  return l;
}

/** Builds a board from a spec. Exported for the search and analysis tools. */
export function buildGateLayout(spec: GateBoardSpec): GateLayout {
  const outer = ring(spec.radius);
  const inner = ring(2);
  const homes = spec.homes.map((i) => outer[i]!);
  const gates = [...spec.gates, ...spec.freeGates].map((i) => inner[i]!);
  const water = new Set(spec.water);
  const land = disc(spec.radius).filter((h) => hexDistance(h, ORIGIN) >= 2 && !water.has(hexKey(h)));

  const homeSeat = new Map(homes.map((h, s) => [hexKey(h), s]));
  const gateIndex = new Map(gates.map((h, i) => [hexKey(h), i]));
  const hexes = [ORIGIN, ...land].sort(
    (a, b) => hexDistance(a, ORIGIN) - hexDistance(b, ORIGIN) || angle(a) - angle(b),
  );
  const tiles: BoardTile[] = hexes.map((hex, id) => {
    const k = hexKey(hex);
    const kind: TileKind = id === 0 ? "core" : homeSeat.has(k) ? "home" : gateIndex.has(k) ? "gate" : "land";
    const gi = gateIndex.get(k);
    const seat = homeSeat.get(k) ?? (gi !== undefined && gi < spec.players ? gi : null);
    return { id, hex, kind, seat, terrain: "meadow", facility: null };
  });
  const idByKey = new Map(tiles.map((t) => [hexKey(t.hex), t.id]));
  const gateIds = gates.map((h) => idByKey.get(hexKey(h))!);
  const adjacency = tiles.map((t) => {
    if (t.kind === "core") return [...gateIds];
    const list = neighbours(t.hex)
      .map((n) => idByKey.get(hexKey(n)))
      .filter((x): x is number => x !== undefined && x !== 0);
    if (t.kind === "gate") list.push(0);
    return list;
  });
  const homeIds = homes.map((h) => idByKey.get(hexKey(h))!);
  const base = {
    players: spec.players,
    tiles,
    adjacency,
    coreId: 0,
    homes: homeIds,
    gates: gateIds,
    gateOrigin: gateIds.map((_, i) => (i < spec.players ? i : null)),
    landCount: tiles.length - 1,
    spec,
    region: [] as (number | null)[],
  };
  const dist = homeIds.map((_, s) => walk(base, s));
  base.region = tiles.map((t) => {
    if (t.kind === "core") return null;
    const ds = dist.map((d) => d[t.id] ?? Infinity);
    const best = Math.min(...ds);
    const who = ds.flatMap((x, s) => (x === best ? [s] : []));
    return who.length === 1 ? who[0]! : null;
  });
  return base;
}

/**
 * Walking distance in steps from a seat's Home Base over land, as the rules allow a route to run:
 * never through the CORE (it is not part of any route) and never through another player's Home
 * Base (Home Bases can't be attacked). Unreachable tiles are left undefined.
 */
export function walk(l: Pick<BoardLayout, "tiles" | "adjacency" | "coreId" | "homes">, seat: number) {
  const from = l.homes[seat]!;
  const d: (number | undefined)[] = [];
  d[from] = 0;
  const q = [from];
  for (let i = 0; i < q.length; i++) {
    const cur = q[i]!;
    for (const n of l.adjacency[cur]!) {
      if (n === l.coreId || d[n] !== undefined) continue;
      if (l.tiles[n]!.kind === "home") continue;
      d[n] = d[cur]! + 1;
      q.push(n);
    }
  }
  return d;
}

function angle(h: Hex): number {
  const x = 1.5 * h.q;
  const y = Math.sqrt(3) * (h.r + h.q / 2);
  return (Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI);
}
