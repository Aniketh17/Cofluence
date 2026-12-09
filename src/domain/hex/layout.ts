/**
 * CONFLUENCE board layouts for 2–6 players.
 *
 * The geometry is authored by fixed parameters and then built deterministically, so every
 * room with the same player count gets the identical, validated map (see fairness.ts).
 *
 *  - The base board is a radius-5 hexagon of flat-top hexes (91 hexes).
 *  - The CORE sits at the centre. The six hexes around it are open water.
 *  - Each seat has a Home Base on the outer ring and a Gate on ring 2; one bridge links each
 *    Gate to the CORE. The CORE is reachable only by bridge.
 *  - With fewer than six players, the land farthest from every Home Base is submerged until
 *    each player has about the same natural room as in the six-player game (≈14 territories).
 *    Removal works on whole symmetry orbits, so a symmetric layout stays exactly symmetric.
 */
import { type Hex, ORIGIN, SYMMETRIES, hexDistance, hexKey, neighbours, ring, disc } from "./coords.ts";

export const BOARD_RADIUS = 5;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
/** Natural room per player the layouts aim for: the six-player board's exact share. */
export const TERRITORIES_PER_PLAYER = 14;

export type TileKind = "land" | "home" | "gate" | "core";
export type Terrain = "meadow" | "grove" | "highland" | "shore";
export type FacilityType =
  "research" | "energy" | "residential" | "comms" | "industrial" | "defence" | "transit" | "resource";

export interface BoardTile {
  readonly id: number;
  readonly hex: Hex;
  readonly kind: TileKind;
  /** The seat whose Home Base or Gate this is; null for ordinary land and the CORE. */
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
  /** Gate tile id per seat. */
  readonly gates: readonly number[];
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

const cache = new Map<number, BoardLayout>();

export function isSupportedPlayerCount(n: number): boolean {
  return Number.isInteger(n) && n >= MIN_PLAYERS && n <= MAX_PLAYERS;
}

/** The validated board for a player count. Memoised: layouts are immutable. */
export function getLayout(players: number): BoardLayout {
  if (!isSupportedPlayerCount(players)) throw new Error(`Unsupported player count: ${players}`);
  let layout = cache.get(players);
  if (!layout) {
    layout = buildLayout(players);
    cache.set(players, layout);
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
  const key = `${layout.players}:${o}`;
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
    landCount: tiles.length - 1,
  };
}

function angle(h: Hex): number {
  const x = 1.5 * h.q;
  const y = Math.sqrt(3) * (h.r + h.q / 2);
  return (Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI);
}
