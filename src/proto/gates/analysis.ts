/**
 * PROTOTYPE: graph-based fairness analysis for the Contested Gates boards (docs/GATE_REDESIGN.md §D).
 * Every number is computed on the real tile adjacency, with the rules' movement limits: routes
 * never pass through the CORE or another player's Home Base.
 */
import { walk, type GateLayout } from "./boards.ts";
import { pincerPartners } from "./rules.ts";

export interface GateOption {
  /** Index into layout.gates. */
  gate: number;
  /** Original region (seat) or null for a Free Gate. */
  origin: number | null;
  /** Steps from this seat's Home Base to the Gate. */
  steps: number;
  /** Separate routes: how many paths from the Home Base to the Gate share no territory (max 3). */
  routes: number;
}

export interface SeatAnalysis {
  seat: number;
  /** Starting region size (tiles nearest this Home Base; ties not counted). */
  region: number;
  /** Natural room: tiles nearest this Home Base, a tie shared equally (as the current boards measure it). */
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
  /** Eligible Gates no more than 1 step farther than the nearest: the real choices. */
  nearOptions: number;
  /** Rivals whose starting region borders this seat's. */
  borders: number[];
  /** Tiles nearest this seat (ties included) that are shared with, or touch, a rival's. */
  borderTiles: number;
  /**
   * As a Pincer target: the fewest steps both ring neighbours need to stand on two different tiles
   * next to this seat's Gate (each from its own Home Base). Null in 2-player games.
   */
  pincerOnGate: number | null;
  /** As a Pincer target: tiles of this seat's region both ring neighbours can reach within 6 steps. */
  pincerTiles: number;
  /** Steps to the nearest eligible Gate plus its bridge: the shortest walk to the CORE. */
  coreSteps: number;
}

export interface BoardAnalysis {
  players: number;
  land: number;
  connected: boolean;
  seats: SeatAnalysis[];
}

export function analyse(l: GateLayout, opts: { routes?: boolean } = {}): BoardAnalysis {
  const n = l.players;
  const dist = l.homes.map((_, s) => walk(l, s));
  // Seats nearest to each tile: one seat, or several on a tie (a tile on the border itself).
  const claim = l.tiles.map((t) => {
    if (t.kind === "core") return [] as number[];
    const ds = dist.map((d) => d[t.id] ?? Infinity);
    const best = Math.min(...ds);
    return Number.isFinite(best) ? ds.flatMap((x, s) => (x === best ? [s] : [])) : [];
  });
  const seats: SeatAnalysis[] = [];
  for (let s = 0; s < n; s++) {
    const d = dist[s]!;
    const own = l.gates[s]!;
    const options: GateOption[] = l.gates
      .map((g, i) => ({ gate: i, origin: l.gateOrigin[i]!, steps: d[g] ?? Infinity, routes: 0, id: g }))
      .filter((o) => o.origin !== s)
      .map((o) => ({
        gate: o.gate,
        origin: o.origin,
        steps: o.steps,
        routes: opts.routes === false ? 0 : disjointRoutes(l, s, o.id),
      }))
      .sort((a, b) => a.steps - b.steps || a.gate - b.gate);
    const nearest = options[0]?.steps ?? Infinity;
    const mine = l.tiles.filter((t) => l.region[t.id] === s);
    // Borders: a tile this seat shares with a rival (a tie), or one of its tiles next to a rival's.
    const borders = new Set<number>();
    let borderTiles = 0;
    for (const t of l.tiles) {
      if (!claim[t.id]!.includes(s) || t.kind === "home") continue;
      const rivals = new Set(claim[t.id]!.filter((r) => r !== s));
      for (const x of l.adjacency[t.id]!) for (const r of claim[x]!) if (r !== s) rivals.add(r);
      rivals.forEach((r) => borders.add(r));
      if (rivals.size > 0) borderTiles++;
    }
    const partners = pincerPartners(n, s);
    let pincerOnGate: number | null = null;
    let pincerTiles = 0;
    if (partners) {
      const [a, b] = partners.map((p) => dist[p]!);
      const reach = (target: number) => {
        let best = Infinity;
        const around = l.adjacency[target]!.filter((x) => x !== l.coreId && l.tiles[x]!.kind !== "home");
        for (const x of around)
          for (const y of around)
            if (x !== y) best = Math.min(best, Math.max(a![x] ?? Infinity, b![y] ?? Infinity));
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
      nearby3: mine.filter((t) => (d[t.id] ?? 99) > 0 && (d[t.id] ?? 99) <= 3).length,
      ownGate: d[own] ?? Infinity,
      ownGateRival: Math.min(...l.homes.map((_, r) => (r === s ? Infinity : (dist[r]![own] ?? Infinity)))),
      options,
      nearOptions: options.filter((o) => o.steps <= nearest + 1).length,
      borders: [...borders].sort((x, y) => x - y),
      borderTiles,
      pincerOnGate,
      pincerTiles,
      coreSteps: nearest + 1,
    });
  }
  const reached = dist[0]!.filter((x) => x !== undefined).length;
  // Every non-home land tile plus this seat's own Home Base must be reachable.
  const walkable = l.tiles.filter(
    (t) => t.kind !== "core" && (t.kind !== "home" || t.id === l.homes[0]),
  ).length;
  return { players: n, land: l.landCount, connected: reached === walkable, seats };
}

/**
 * Vertex-disjoint routes from a seat's Home Base to a tile (unit-capacity max flow with split
 * vertices), capped at 3. Routes may not use the CORE or another Home Base.
 */
export function disjointRoutes(l: GateLayout, seat: number, target: number, cap = 3): number {
  const src = l.homes[seat]!;
  const usable = (v: number) => v !== l.coreId && (l.tiles[v]!.kind !== "home" || v === src);
  // node v -> in = 2v, out = 2v+1
  const cap2 = new Map<string, number>();
  const key = (a: number, b: number) => `${a}>${b}`;
  const add = (a: number, b: number, c: number) => cap2.set(key(a, b), (cap2.get(key(a, b)) ?? 0) + c);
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
        if (prev.has(v) || (cap2.get(key(q[i]!, v)) ?? 0) <= 0) continue;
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
