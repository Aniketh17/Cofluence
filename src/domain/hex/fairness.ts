/**
 * Fairness analysis for the Contested Gates boards (docs/GATE_REDESIGN.md §D). A player count is
 * only enabled if its board passes `measure`.
 *
 * Every number is computed on the real tile adjacency, with the rules' movement limits: a route
 * never passes through the CORE or another player's Home Base (layout.ts `routeDistances`).
 *
 * Measured per seat:
 *  - options:        every Gate the seat may use, with steps from its Home Base and the number of
 *                    separate routes to it (paths that share no territory, up to 3)
 *  - nearOptions:    usable Gates at most 1 step farther than the nearest (the real choices)
 *  - ownGate:        steps to the seat's own Gate (which it defends), and from the nearest rival
 *  - share:          natural room (tiles nearest this Home Base, a tie shared)
 *  - homeNeighbours, nearby3: early expansion room
 *  - borders:        rivals whose starting region touches this seat's
 *  - pincerOnGate:   the fewest steps both ring neighbours need to stand on two different tiles
 *                    next to this seat's Gate (null with 2 players)
 *
 * The 5-player board can't be symmetric on a hex grid: its differences in room are reported,
 * never hidden (§D3).
 */
import { routeDistances, type BoardLayout } from "./layout.ts";

export interface GateOption {
  /** Index into layout.gates. */
  gate: number;
  /** Original region (seat) or null for a Free Gate. */
  origin: number | null;
  /** Steps from this seat's Home Base to the Gate. */
  steps: number;
  /** Separate routes from the Home Base to the Gate (max 3). */
  routes: number;
}

export interface SeatAnalysis {
  seat: number;
  /** Starting region size (tiles nearest this Home Base; ties not counted). */
  region: number;
  /** Natural room: tiles nearest this Home Base, a tie shared equally. */
  share: number;
  /** Territories touching the Home Base: turn-1 expansion options. */
  homeNeighbours: number;
  /** Own-region territories within 3 steps: early expansion room. */
  nearby3: number;
  /** Steps to the seat's own original Gate (which it can't use, but defends). */
  ownGate: number;
  /** Steps from the nearest rival Home Base to this seat's Gate. */
  ownGateRival: number;
  /** Gates this seat may use, nearest first. */
  options: GateOption[];
  /** Usable Gates no more than 1 step farther than the nearest. */
  nearOptions: number;
  /** Rivals whose starting region borders this seat's. */
  borders: number[];
  /** Tiles nearest this seat (ties included) that are shared with, or touch, a rival's. */
  borderTiles: number;
  /** As a Pincer target: steps both ring neighbours need to flank this seat's Gate. Null with 2 players. */
  pincerOnGate: number | null;
  /** As a Pincer target: tiles of this seat's region both ring neighbours can reach within 6 steps. */
  pincerTiles: number;
  /** Steps to the nearest usable Gate plus its bridge: the shortest walk to the CORE. */
  coreSteps: number;
}

export interface BoardAnalysis {
  players: number;
  land: number;
  connected: boolean;
  seats: SeatAnalysis[];
}

export interface FairnessReport extends BoardAnalysis {
  landCount: number;
  failures: string[];
  ok: boolean;
}

/** What "fair" means, written down so the test suite can enforce it. */
export const TOLERANCE = {
  /** Every seat has at least this many usable Gates within 1 step of its nearest. */
  nearOptions: 2,
  /** Separate routes to every near option. */
  routes: 3,
  /** Natural room per seat: the CORE needs 9 territories, so leave room to qualify. */
  minShare: 12,
  /** Natural room may differ by this much between seats (the 5-player board's known limit). */
  shareSpread: 2.5,
  homeNeighbours: 3,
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

/** A seat's two seating-ring neighbours with every seat present, or null with fewer than 3 players. */
function ringNeighbours(players: number, seat: number): [number, number] | null {
  if (players < 3) return null;
  return [(seat - 1 + players) % players, (seat + 1) % players];
}

export function analyse(l: BoardLayout, opts: { routes?: boolean } = {}): BoardAnalysis {
  const n = l.players;
  const dist = l.homes.map((_, s) => routeDistances(l, s));
  // Seats nearest to each tile: one seat, or several on a tie (a tile on the border itself).
  const claim = l.tiles.map((t) => {
    if (t.kind === "core") return [] as number[];
    const ds = dist.map((d) => d[t.id]!);
    const best = Math.min(...ds);
    return Number.isFinite(best) ? ds.flatMap((x, s) => (x === best ? [s] : [])) : [];
  });
  const seats: SeatAnalysis[] = [];
  for (let s = 0; s < n; s++) {
    const d = dist[s]!;
    const own = l.gates[s]!;
    const options: GateOption[] = l.gates
      .map((g, i) => ({ gate: i, origin: l.gateOrigin[i]!, steps: d[g]!, id: g }))
      .filter((o) => (l.version === 1 ? o.origin === s : o.origin !== s))
      .map((o) => ({
        gate: o.gate,
        origin: o.origin,
        steps: o.steps,
        routes: opts.routes === false ? 0 : disjointRoutes(l, s, o.id),
      }))
      .sort((a, b) => a.steps - b.steps || a.gate - b.gate);
    const nearest = options[0]?.steps ?? Infinity;
    const mine = l.tiles.filter((t) => l.region[t.id] === s);
    const borders = new Set<number>();
    let borderTiles = 0;
    for (const t of l.tiles) {
      if (!claim[t.id]!.includes(s) || t.kind === "home") continue;
      const rivals = new Set(claim[t.id]!.filter((r) => r !== s));
      for (const x of l.adjacency[t.id]!) for (const r of claim[x]!) if (r !== s) rivals.add(r);
      rivals.forEach((r) => borders.add(r));
      if (rivals.size > 0) borderTiles++;
    }
    const partners = ringNeighbours(n, s);
    let pincerOnGate: number | null = null;
    let pincerTiles = 0;
    if (partners) {
      const [a, b] = partners.map((p) => dist[p]!);
      const reach = (target: number) => {
        let best = Infinity;
        const around = l.adjacency[target]!.filter((x) => x !== l.coreId && l.tiles[x]!.kind !== "home");
        for (const x of around)
          for (const y of around) if (x !== y) best = Math.min(best, Math.max(a![x]!, b![y]!));
        return best;
      };
      pincerOnGate = reach(own);
      pincerTiles = mine.filter((t) => t.kind !== "home" && reach(t.id) <= 6).length;
    }
    seats.push({
      seat: s,
      region: mine.length,
      share: claim.reduce((sum, c) => sum + (c.includes(s) ? 1 / c.length : 0), 0),
      homeNeighbours: l.adjacency[l.homes[s]!]!.length,
      nearby3: mine.filter((t) => d[t.id]! > 0 && d[t.id]! <= 3).length,
      ownGate: d[own]!,
      ownGateRival: Math.min(...l.homes.map((_, r) => (r === s ? Infinity : dist[r]![own]!))),
      options,
      nearOptions: options.filter((o) => o.steps <= nearest + 1).length,
      borders: [...borders].sort((x, y) => x - y),
      borderTiles,
      pincerOnGate,
      pincerTiles,
      coreSteps: nearest + 1,
    });
  }
  const reached = dist[0]!.filter((x) => Number.isFinite(x)).length;
  // Every non-home land tile plus this seat's own Home Base must be reachable.
  const walkable = l.tiles.filter(
    (t) => t.kind !== "core" && (t.kind !== "home" || t.id === l.homes[0]),
  ).length;
  return { players: n, land: l.landCount, connected: reached === walkable, seats };
}

/** The checks a board must pass (§D2). Failures are written for people, not machines. */
export function measure(layout: BoardLayout): FairnessReport {
  const a = analyse(layout);
  const failures: string[] = [];
  const same = (name: string, values: (number | null)[]) => {
    if (new Set(values).size > 1) failures.push(`${name} differs between seats (${values.join(", ")})`);
  };
  if (!a.connected) failures.push("not every territory can be reached on foot");
  for (const s of a.seats) {
    const p = `P${s.seat + 1}`;
    if (layout.version !== 1 && s.nearOptions < TOLERANCE.nearOptions)
      failures.push(`${p} has only ${s.nearOptions} near usable Gate`);
    for (const o of s.options.filter((x) => x.steps <= s.options[0]!.steps + 1))
      if (o.routes < TOLERANCE.routes)
        failures.push(`${p} has only ${o.routes} separate routes to Gate ${o.gate + 1}`);
    if (layout.version !== 1 && s.ownGate >= s.ownGateRival)
      failures.push(`${p} doesn't reach its own Gate first`);
    if (s.share < TOLERANCE.minShare) failures.push(`${p} has only ${s.share} territories of room`);
    if (s.homeNeighbours < TOLERANCE.homeNeighbours) failures.push(`${p}'s Home Base has too few neighbours`);
  }
  same(
    "Nearest usable Gate",
    a.seats.map((s) => s.options[0]?.steps ?? null),
  );
  same(
    "Second usable Gate",
    a.seats.map((s) => s.options[1]?.steps ?? null),
  );
  same(
    "Own-Gate lead",
    a.seats.map((s) => s.ownGateRival - s.ownGate),
  );
  same(
    "Pincer reach on the own Gate",
    a.seats.map((s) => s.pincerOnGate),
  );
  const shares = a.seats.map((s) => s.share);
  if (Math.max(...shares) - Math.min(...shares) > TOLERANCE.shareSpread)
    failures.push(`natural room differs too much (${shares.join(", ")})`);
  return { ...a, landCount: layout.landCount, failures, ok: failures.length === 0 };
}

/**
 * Vertex-disjoint routes from a seat's Home Base to a tile (unit-capacity max flow with split
 * vertices), capped at 3. Routes may not use the CORE or another Home Base.
 */
export function disjointRoutes(l: BoardLayout, seat: number, target: number, cap = 3): number {
  const src = l.homes[seat]!;
  const usable = (v: number) => v !== l.coreId && (l.tiles[v]!.kind !== "home" || v === src);
  // node v -> in = 2v, out = 2v+1
  const capacity = new Map<string, number>();
  const key = (a: number, b: number) => `${a}>${b}`;
  const add = (a: number, b: number, c: number) =>
    capacity.set(key(a, b), (capacity.get(key(a, b)) ?? 0) + c);
  const adj = new Map<number, Set<number>>();
  const link = (a: number, b: number) => {
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a)!.add(b);
    adj.get(b)!.add(a);
  };
  for (const t of l.tiles) {
    if (!usable(t.id)) continue;
    const big = t.id === src || t.id === target ? cap : 1;
    add(2 * t.id, 2 * t.id + 1, big);
    link(2 * t.id, 2 * t.id + 1);
    for (const x of l.adjacency[t.id]!) {
      if (!usable(x)) continue;
      add(2 * t.id + 1, 2 * x, 1);
      link(2 * t.id + 1, 2 * x);
    }
  }
  const s = 2 * src + 1;
  const t = 2 * target;
  let flow = 0;
  while (flow < cap) {
    const prev = new Map<number, number>([[s, -1]]);
    const q = [s];
    for (let i = 0; i < q.length && !prev.has(t); i++) {
      for (const v of adj.get(q[i]!) ?? []) {
        if (prev.has(v) || (capacity.get(key(q[i]!, v)) ?? 0) <= 0) continue;
        prev.set(v, q[i]!);
        q.push(v);
      }
    }
    if (!prev.has(t)) break;
    for (let v = t; v !== s; v = prev.get(v)!) {
      const u = prev.get(v)!;
      add(u, v, -1);
      add(v, u, 1);
    }
    flow++;
  }
  return flow;
}
