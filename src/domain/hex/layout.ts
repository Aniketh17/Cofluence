/**
 * CONFLUENCE board layouts for 2–6 players.
 *
 * Two board versions exist:
 *  - Version 2 (current, docs/GATE_REDESIGN.md §B): the Contested Gates boards. One island per
 *    player count (radius 3–5), the CORE at the centre, ring 1 the moat, one Gate per seat on
 *    ring 2 inside that seat's region (plus two Free Gates on the 2-player board), each Gate with
 *    one bridge to the CORE. Every new match uses these.
 *  - Version 1 (legacy): the radius-5 boards used before the redesign. Kept only so a match that
 *    was stored before the redesign keeps its board and rules until it ends (E2).
 *
 * The geometry is authored by fixed parameters and then built deterministically, so every room
 * with the same player count gets the identical, validated map (see fairness.ts).
 */
import { type Hex, ORIGIN, SYMMETRIES, hexDistance, hexKey, neighbours, ring, disc } from "./coords.ts";

/** Radius of the legacy (version 1) boards. */
export const BOARD_RADIUS = 5;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
/** Natural room per player the layouts aim for: the six-player board's exact share. */
export const TERRITORIES_PER_PLAYER = 14;

/** Board versions: 1 = legacy (own Gate opens the CORE), 2 = Contested Gates. */
export type BoardVersion = 1 | 2;
export const BOARD_VERSION: BoardVersion = 2;

export type TileKind = "land" | "home" | "gate" | "core";
export type Terrain = "meadow" | "grove" | "highland" | "shore";
export type FacilityType =
  "research" | "energy" | "residential" | "comms" | "industrial" | "defence" | "transit" | "resource";

export interface BoardTile {
  readonly id: number;
  readonly hex: Hex;
  readonly kind: TileKind;
  /** The seat whose Home Base or Gate this is (a Gate's original region); null for ordinary land,
   *  Free Gates and the CORE. */
  readonly seat: number | null;
  /** Purely visual (approved: facilities carry no gameplay effect in v1). */
  readonly terrain: Terrain;
  readonly facility: FacilityType | null;
}

export interface BoardLayout {
  readonly players: number;
  readonly tiles: readonly BoardTile[];
  /** Adjacency by tile id. Land tiles touch land; each Gate also touches the CORE by its bridge. */
  readonly adjacency: readonly (readonly number[])[];
  readonly coreId: number;
  /** Home Base tile id per seat. */
  readonly homes: readonly number[];
  /** Every Gate: index = seat for each seat's own Gate, then any Free Gates. */
  readonly gates: readonly number[];
  /** Original region of each entry in `gates` (never changes): the seat, or null for a Free Gate. */
  readonly gateOrigin: readonly (number | null)[];
  /** Starting region of each tile (nearest Home Base on foot), or null on a tie and for the CORE. */
  readonly region: readonly (number | null)[];
  /** Outer ring the Home Bases sit on. */
  readonly radius: number;
  readonly version: BoardVersion;
  /** Number of capturable territories: every tile except the CORE. */
  readonly landCount: number;
}

/**
 * Home positions as indices on the outer ring (ring 5 has 30 hexes; corners at multiples of 5),
 * with each seat's Gate as an index on ring 2 (12 hexes; corners at even indices).
 * Chosen so every seat has the same walk to its Gate (3 steps) and a symmetric neighbourhood
 * wherever the hex grid allows it. Fairness is verified by fairness.ts and the test suite.
 */
export interface SeatSlots {
  homes: number[];
  gates: number[];
  /** Hand-authored water (hex keys). When present, it replaces the automatic submerge. */
  submerged?: string[];
}

/** Legacy (version 1) seat slots. */
export const SEAT_SLOTS: Record<number, SeatSlots> = {
  2: { homes: [0, 15], gates: [0, 6] }, // opposite corners: 180° symmetry
  3: { homes: [0, 10, 20], gates: [0, 4, 8] }, // alternate corners: 120° symmetry
  4: { homes: [0, 5, 15, 20], gates: [0, 2, 6, 8] }, // two facing pairs: 180° + mirror symmetry
  // Five seats cannot be symmetric on a hex grid (one Home Base is always on a corner), so the
  // water is hand-authored: found by an offline search scored with fairness.ts, then frozen here.
  // It passes every tolerance in fairness.ts; it is the layout to watch most closely in playtests.
  5: {
    homes: [0, 6, 12, 18, 24],
    gates: [0, 2, 5, 7, 10],
    submerged: [
      "-1,-2",
      "-2,-3",
      "-4,2",
      "-4,3",
      "-5,0",
      "0,-4",
      "1,-4",
      "1,3",
      "2,2",
      "3,-2",
      "3,-4",
      "4,-4",
      "5,-3",
      "5,0",
    ],
  },
  6: { homes: [0, 5, 10, 15, 20, 25], gates: [0, 2, 4, 6, 8, 10] }, // all corners: 60° symmetry
};

const TERRAINS: Terrain[] = ["meadow", "grove", "meadow", "highland", "meadow", "shore", "grove"];
const FACILITIES: FacilityType[] = [
  "residential",
  "research",
  "energy",
  "comms",
  "industrial",
  "defence",
  "transit",
  "resource",
];

const cache = new Map<string, BoardLayout>();

export function isSupportedPlayerCount(n: number): boolean {
  return Number.isInteger(n) && n >= MIN_PLAYERS && n <= MAX_PLAYERS;
}

/** The validated board for a player count (current version). Memoised: layouts are immutable. */
export function getLayout(players: number, version: BoardVersion = BOARD_VERSION): BoardLayout {
  if (!isSupportedPlayerCount(players)) throw new Error(`Unsupported player count: ${players}`);
  const key = `${version}:${players}`;
  let layout = cache.get(key);
  if (!layout) {
    layout = version === 1 ? buildLayout(players) : buildGateLayout(GATE_BOARDS[players]!);
    cache.set(key, layout);
  }
  return layout;
}

/** Number of ways the map can be drawn: six rotations, each optionally mirrored. */
export const ORIENTATIONS = SYMMETRIES.length;

const oriented = new Map<string, BoardLayout>();

/**
 * The same board drawn in one of the 12 orientations (SPEC §2.2, H-22). Presentation only:
 * tile ids, kinds, seats and adjacency are unchanged, so every rule and fairness check holds;
 * only the hex coordinates the map is drawn from are rotated or mirrored about the CORE.
 */
export function orientLayout(layout: BoardLayout, orientation: number): BoardLayout {
  const o = Number.isInteger(orientation) && orientation > 0 && orientation < ORIENTATIONS ? orientation : 0;
  if (o === 0) return layout;
  const key = `${layout.version}:${layout.players}:${o}`;
  let out = oriented.get(key);
  if (!out) {
    const f = SYMMETRIES[o]!;
    out = { ...layout, tiles: layout.tiles.map((t) => ({ ...t, hex: f(t.hex) })) };
    oriented.set(key, out);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------

interface Draft {
  land: Map<string, Hex>; // every non-CORE tile still above water
  homes: Hex[];
  gates: Hex[];
}

function buildLayout(players: number): BoardLayout {
  return buildLayoutFrom(players, SEAT_SLOTS[players]!);
}

/** Builds a layout from explicit slots. Exported for the authoring and fairness tools. */
export function buildLayoutFrom(players: number, slots: SeatSlots): BoardLayout {
  const outer = ring(BOARD_RADIUS);
  const inner = ring(2);
  const homes = slots.homes.map((i) => outer[i]!);
  const gates = slots.gates.map((i) => inner[i]!);

  const land = new Map<string, Hex>();
  for (const h of disc(BOARD_RADIUS)) {
    const d = hexDistance(h, ORIGIN);
    if (d >= 2) land.set(hexKey(h), h);
  }
  const draft: Draft = { land, homes, gates };
  if (slots.submerged) for (const k of slots.submerged) land.delete(k);
  else submerge(draft, players * TERRITORIES_PER_PLAYER);
  return freeze(players, draft);
}

/** Symmetries that map the Home set onto itself and each seat's Gate to the image seat's Gate. */
function preservingSymmetries(d: Draft): ((h: Hex) => Hex)[] {
  const homeKeys = d.homes.map(hexKey);
  return SYMMETRIES.filter((op) =>
    d.homes.every((h, seat) => {
      const j = homeKeys.indexOf(hexKey(op(h)));
      return j >= 0 && hexKey(op(d.gates[seat]!)) === hexKey(d.gates[j]!);
    }),
  );
}

/** Graph distances from `from` over current land (the CORE is excluded: it is not walkable land). */
function bfs(land: Map<string, Hex>, from: Hex): Map<string, number> {
  const dist = new Map<string, number>([[hexKey(from), 0]]);
  const queue: Hex[] = [from];
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i]!;
    const dc = dist.get(hexKey(cur))!;
    for (const n of neighbours(cur)) {
      const k = hexKey(n);
      if (land.has(k) && !dist.has(k)) {
        dist.set(k, dc + 1);
        queue.push(n);
      }
    }
  }
  return dist;
}

/** Natural-region size per seat: land tiles nearer that Home Base than any other (ties shared). */
export function regionShares(land: Map<string, Hex>, homes: Hex[]): number[] {
  const maps = homes.map((h) => bfs(land, h));
  const share = homes.map(() => 0);
  for (const k of land.keys()) {
    const ds = maps.map((m) => m.get(k) ?? Infinity);
    const best = Math.min(...ds);
    if (!Number.isFinite(best)) continue;
    const winners = ds.flatMap((x, i) => (x === best ? [i] : []));
    for (const w of winners) share[w]! += 1 / winners.length;
  }
  return share;
}

function journeys(d: Draft): number[] {
  return d.homes.map((h, seat) => bfs(d.land, h).get(hexKey(d.gates[seat]!)) ?? Infinity);
}

function submerge(d: Draft, target: number): void {
  const ops = preservingSymmetries(d);
  // Homes, Gates and the whole ring around the CORE island (ring 2) always stay above water,
  // so every seat keeps the same approach to the CORE and its neighbours' Gates.
  const fixed = new Set([...d.homes, ...d.gates, ...ring(2)].map(hexKey));
  const baseJourney = journeys(d);

  // Orbits of removable tiles under the layout's symmetry group.
  const orbits: string[][] = [];
  const seen = new Set<string>();
  for (const [k, h] of d.land) {
    if (fixed.has(k) || seen.has(k)) continue;
    const orbit = [...new Set(ops.map((op) => hexKey(op(h))))].filter((x) => d.land.has(x));
    orbit.forEach((x) => seen.add(x));
    orbits.push(orbit.sort());
  }

  while (d.land.size > target) {
    const homeDist = d.homes.map((h) => bfs(d.land, h));
    const nearestHome = (k: string) => Math.min(...homeDist.map((m) => m.get(k) ?? Infinity));

    let best: { orbit: string[]; farness: number; spread: number; coreDist: number } | null = null;
    for (const orbit of orbits) {
      if (!orbit.every((k) => d.land.has(k))) continue;
      if (d.land.size - orbit.length < target - 1) continue;
      const removed = orbit.map((k) => d.land.get(k)!);
      orbit.forEach((k) => d.land.delete(k));
      const ok = isConnected(d.land) && journeys(d).every((j, i) => j === baseJourney[i]);
      const shares = ok ? regionShares(d.land, d.homes) : [];
      removed.forEach((h) => d.land.set(hexKey(h), h));
      if (!ok) continue;

      const farness = Math.min(...orbit.map(nearestHome));
      const spread = Math.max(...shares) - Math.min(...shares);
      const coreDist = hexDistance(d.land.get(orbit[0]!)!, ORIGIN);
      const better =
        !best ||
        farness > best.farness ||
        (farness === best.farness &&
          (spread < best.spread - 1e-9 ||
            (Math.abs(spread - best.spread) < 1e-9 && coreDist > best.coreDist)));
      if (better) best = { orbit, farness, spread, coreDist };
    }
    if (!best) break;
    best.orbit.forEach((k) => d.land.delete(k));
  }
}

function isConnected(land: Map<string, Hex>): boolean {
  const first = land.values().next().value;
  if (!first) return true;
  return bfs(land, first).size === land.size;
}

/** Canonical key of a hex's symmetry orbit, so decoration is symmetric wherever the map is. */
function orbitKey(h: Hex, ops: ((h: Hex) => Hex)[]): string {
  return ops.map((op) => hexKey(op(h))).sort()[0]!;
}

function hashString(s: string): number {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) {
    x ^= s.charCodeAt(i);
    x = Math.imul(x, 16777619);
  }
  return x >>> 0;
}

function freeze(players: number, d: Draft): BoardLayout {
  const ops = preservingSymmetries(d);
  const homeSeat = new Map(d.homes.map((h, s) => [hexKey(h), s]));
  const gateSeat = new Map(d.gates.map((h, s) => [hexKey(h), s]));

  // Stable order: by ring distance from the centre, then angle, so ids read naturally.
  const hexes = [ORIGIN, ...d.land.values()].sort((a, b) => {
    const da = hexDistance(a, ORIGIN);
    const db = hexDistance(b, ORIGIN);
    if (da !== db) return da - db;
    return angle(a) - angle(b);
  });

  const tiles: BoardTile[] = hexes.map((hex, id) => {
    const k = hexKey(hex);
    const isCore = id === 0;
    const kind: TileKind = isCore ? "core" : homeSeat.has(k) ? "home" : gateSeat.has(k) ? "gate" : "land";
    const seed = hashString(orbitKey(hex, ops));
    return {
      id,
      hex,
      kind,
      seat: homeSeat.get(k) ?? gateSeat.get(k) ?? null,
      terrain: kind === "land" ? TERRAINS[seed % TERRAINS.length]! : "meadow",
      facility: kind === "land" ? FACILITIES[(seed >>> 8) % FACILITIES.length]! : null,
    };
  });

  const idByKey = new Map(tiles.map((t) => [hexKey(t.hex), t.id]));
  const adjacency: number[][] = tiles.map((t) => {
    if (t.kind === "core") return d.gates.map((g) => idByKey.get(hexKey(g))!);
    const list = neighbours(t.hex)
      .map((n) => idByKey.get(hexKey(n)))
      .filter((x): x is number => x !== undefined && x !== 0);
    if (t.kind === "gate") list.push(0);
    return list;
  });

  return {
    players,
    tiles,
    adjacency,
    coreId: 0,
    homes: d.homes.map((h) => idByKey.get(hexKey(h))!),
    gates: d.gates.map((h) => idByKey.get(hexKey(h))!),
    gateOrigin: d.gates.map((_, s) => s),
    region: regionsOf(
      tiles,
      adjacency,
      d.homes.map((h) => idByKey.get(hexKey(h))!),
    ),
    radius: BOARD_RADIUS,
    version: 1,
    landCount: tiles.length - 1,
  };
}

function angle(h: Hex): number {
  const x = 1.5 * h.q;
  const y = Math.sqrt(3) * (h.r + h.q / 2);
  return (Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI);
}

// ─── Version 2: Contested Gates boards ────────────────────────────────────────────────────────

export interface GateBoardSpec {
  players: number;
  /** Board radius: the Home Bases sit on this outer ring. */
  radius: number;
  /** Home Base per seat, as an index on the outer ring (corners at multiples of the radius). */
  homes: number[];
  /** The Gate in each seat's starting region, as an index on ring 2 (corners at even indices). */
  gates: number[];
  /** Free Gates (no original region), as indices on ring 2. */
  freeGates: number[];
  /** Land turned to water (hex keys), besides the moat. */
  water: string[];
}

/**
 * The approved boards (GATE_REDESIGN.md §B, G-8). Seats are numbered in order around the board,
 * so a seat's seating-ring neighbours are seat − 1 and seat + 1 (wrapping).
 */
export const GATE_BOARDS: Record<number, GateBoardSpec> = {
  // A radius-3 island. Opposite corners; each Gate sits between its Home Base and the CORE. The
  // two Free Gates sit on the perpendicular axis, 4 steps from both players (G-2).
  2: { players: 2, radius: 3, homes: [0, 9], gates: [0, 6], freeGates: [3, 9], water: [] },
  // A radius-4 island, alternate corners, 120° symmetry: both rival Gates are 6 steps away.
  3: { players: 3, radius: 4, homes: [0, 8, 16], gates: [0, 4, 8], freeGates: [], water: [] },
  // A radius-4 island, two facing pairs (180° + mirror symmetry). Each Gate is set one step
  // outward, away from its pair partner, so every seat has two equally near rival Gates (5 and 5).
  4: { players: 4, radius: 4, homes: [0, 4, 12, 16], gates: [11, 3, 5, 9], freeGates: [], water: [] },
  // A radius-5 island. Five seats can't be symmetric on a hex grid: the water evens out the
  // distances (found by scripts/gate-boards-search.ts). Provisional: see GATE_REDESIGN.md §D3.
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

/** Builds a version-2 board from a spec. Exported for the search and analysis tools. */
export function buildGateLayout(spec: GateBoardSpec): BoardLayout {
  const outer = ring(spec.radius);
  const inner = ring(2);
  const homes = spec.homes.map((i) => outer[i]!);
  const gates = [...spec.gates, ...spec.freeGates].map((i) => inner[i]!);
  const water = new Set(spec.water);
  const land = disc(spec.radius).filter((h) => hexDistance(h, ORIGIN) >= 2 && !water.has(hexKey(h)));

  // Decoration follows the board's own symmetry, so a symmetric board also looks symmetric.
  const homeKeys = homes.map(hexKey);
  const gateKeys = gates.map(hexKey);
  const ops = SYMMETRIES.filter(
    (op) =>
      homes.every((h, seat) => {
        const j = homeKeys.indexOf(hexKey(op(h)));
        return j >= 0 && hexKey(op(gates[seat]!)) === gateKeys[j];
      }) && gates.slice(spec.players).every((g) => gateKeys.slice(spec.players).includes(hexKey(op(g)))),
  );

  const homeSeat = new Map(homes.map((h, s) => [hexKey(h), s]));
  const gateIndex = new Map(gates.map((h, i) => [hexKey(h), i]));
  const hexes = [ORIGIN, ...land].sort(
    (a, b) => hexDistance(a, ORIGIN) - hexDistance(b, ORIGIN) || angle(a) - angle(b),
  );
  const tiles: BoardTile[] = hexes.map((hex, id) => {
    const k = hexKey(hex);
    const kind: TileKind = id === 0 ? "core" : homeSeat.has(k) ? "home" : gateIndex.has(k) ? "gate" : "land";
    const gi = gateIndex.get(k);
    const seed = hashString(orbitKey(hex, ops));
    return {
      id,
      hex,
      kind,
      seat: homeSeat.get(k) ?? (gi !== undefined && gi < spec.players ? gi : null),
      terrain: kind === "land" ? TERRAINS[seed % TERRAINS.length]! : "meadow",
      facility: kind === "land" ? FACILITIES[(seed >>> 8) % FACILITIES.length]! : null,
    };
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
  return {
    players: spec.players,
    tiles,
    adjacency,
    coreId: 0,
    homes: homeIds,
    gates: gateIds,
    gateOrigin: gateIds.map((_, i) => (i < spec.players ? i : null)),
    region: regionsOf(tiles, adjacency, homeIds),
    radius: spec.radius,
    version: 2,
    landCount: tiles.length - 1,
  };
}

/**
 * Walking distance in steps from a seat's Home Base, as a route may run under the rules: never
 * through the CORE and never through another player's Home Base. Unreachable tiles are Infinity.
 */
export function routeDistances(
  l: Pick<BoardLayout, "tiles" | "adjacency" | "coreId" | "homes">,
  seat: number,
): number[] {
  const from = l.homes[seat]!;
  const d = new Array<number>(l.tiles.length).fill(Infinity);
  d[from] = 0;
  const q = [from];
  for (let i = 0; i < q.length; i++) {
    const cur = q[i]!;
    for (const n of l.adjacency[cur]!) {
      if (n === l.coreId || d[n] !== Infinity || l.tiles[n]!.kind === "home") continue;
      d[n] = d[cur]! + 1;
      q.push(n);
    }
  }
  return d;
}

function regionsOf(
  tiles: readonly BoardTile[],
  adjacency: readonly (readonly number[])[],
  homes: readonly number[],
): (number | null)[] {
  const l = { tiles, adjacency, coreId: 0, homes };
  const dist = homes.map((_, s) => routeDistances(l, s));
  return tiles.map((t) => {
    if (t.kind === "core") return null;
    const ds = dist.map((d) => d[t.id]!);
    const best = Math.min(...ds);
    const who = ds.flatMap((x, s) => (x === best ? [s] : []));
    return who.length === 1 ? who[0]! : null;
  });
}

/** Whether a Gate's original region is this seat (so the seat may never use it). */
export const isOwnGate = (l: BoardLayout, seat: number, gate: number): boolean => {
  const i = l.gates.indexOf(gate);
  return i >= 0 && l.gateOrigin[i] === seat;
};

/** Original region of a Gate tile: a seat, null for a Free Gate, undefined if it isn't a Gate. */
export function gateOriginOf(l: BoardLayout, tile: number): number | null | undefined {
  const i = l.gates.indexOf(tile);
  return i < 0 ? undefined : l.gateOrigin[i]!;
}

/**
 * Whether a seat may ever use this Gate to enter the CORE. Version 2: any Gate except the one in
 * its own original region. Version 1 (legacy): only its own Gate.
 */
export function mayUseGate(l: BoardLayout, seat: number, gate: number): boolean {
  const origin = gateOriginOf(l, gate);
  if (origin === undefined) return false;
  return l.version === 1 ? origin === seat : origin !== seat;
}

/** The usable Gates nearest a seat's Home Base on foot, nearest first (ties by tile id). */
export function usableGatesByDistance(l: BoardLayout, seat: number): number[] {
  const d = routeDistances(l, seat);
  return l.gates.filter((g) => mayUseGate(l, seat, g)).sort((a, b) => d[a]! - d[b]! || a - b);
}

/** A shortest route from a seat's Home Base to a tile (Home Base first), under routeDistances. */
export function routeTo(l: BoardLayout, seat: number, target: number): number[] {
  const d = routeDistances(l, seat);
  if (!Number.isFinite(d[target]!)) return [];
  const path = [target];
  while (path[path.length - 1] !== l.homes[seat]) {
    const cur = path[path.length - 1]!;
    path.push(
      l.adjacency[cur]!.filter((x) => x !== l.coreId && d[x] === d[cur]! - 1).sort((a, b) => a - b)[0]!,
    );
  }
  return path.reverse();
}
