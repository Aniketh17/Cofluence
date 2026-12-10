/**
 * Which territories each command may target, per the approved rules (docs/SPEC.md §5–§9).
 * Pure functions over a start-of-turn board. The server will use the same functions to validate
 * orders, so the highlights a player sees and what the server accepts can never disagree.
 */
import { gateOriginOf, mayUseGate, type BoardLayout } from "../hex/layout.ts";
import { conquerCostFor, reinforceRangeFor, type EventId } from "./events.ts";

export const CORE_QUALIFY_TERRITORIES = 9;
export const MAX_TROOPS = 8;
export const REINFORCE_RANGE = 3;
/** The CORE cannot be attacked before this turn (OPEN-6, approved option a). */
export const CORE_OPENS_TURN = 5;

export type Command = "conquer" | "attack" | "fortify" | "reinforce";

export interface Territory {
  /** Seat that owns it, or null for neutral land (and an unheld CORE). */
  owner: number | null;
  troops: number;
}

export interface BoardState {
  layout: BoardLayout;
  territories: readonly Territory[];
  /** The match turn being planned. CORE attacks open on CORE_OPENS_TURN. */
  turn: number;
  /** This turn's public event (SPEC §12), if any. Validation and resolution both read it. */
  event?: EventId | null;
}

/** Whether the CORE can be attacked on this board's turn (OPEN-6). */
export const coreOpen = (s: BoardState): boolean => s.turn >= CORE_OPENS_TURN;

/** Troops a territory can send this turn: everything except the one that must stay behind. */
export const available = (t: Territory): number => Math.max(0, t.troops - 1);

const owns = (s: BoardState, seat: number, id: number) => s.territories[id]!.owner === seat;

/** Number of territories a seat owns. The CORE does not count towards qualification. */
export function territoryCount(s: BoardState, seat: number): number {
  return s.territories.filter((t, id) => t.owner === seat && id !== s.layout.coreId).length;
}

/** Own territories connected to the seat's Home Base through own territory (CORE excluded). */
export function connectedToHome(s: BoardState, seat: number): Set<number> {
  const home = s.layout.homes[seat]!;
  const seen = new Set<number>([home]);
  const queue = [home];
  for (let i = 0; i < queue.length; i++) {
    for (const n of s.layout.adjacency[queue[i]!]!) {
      if (n === s.layout.coreId || seen.has(n) || !owns(s, seat, n)) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  return seen;
}

/** A shortest route from the seat's Home Base to `target` through its own territory (Home Base first); [] if none. */
export function routeWithin(s: BoardState, seat: number, target: number): number[] {
  const home = s.layout.homes[seat]!;
  const prev = new Map<number, number>([[home, -1]]);
  const queue = [home];
  for (let i = 0; i < queue.length && !prev.has(target); i++) {
    for (const n of s.layout.adjacency[queue[i]!]!) {
      if (n === s.layout.coreId || prev.has(n) || !owns(s, seat, n)) continue;
      prev.set(n, queue[i]!);
      queue.push(n);
    }
  }
  if (!prev.has(target)) return [];
  const path = [target];
  while (path[path.length - 1] !== home) path.push(prev.get(path[path.length - 1]!)!);
  return path.reverse();
}

/**
 * Eligible Gates (GATE_REDESIGN.md §A2): Gates this seat owns, may use (never the Gate of its own
 * original region; a Free Gate is usable by its controller), and has joined to its Home Base by
 * an unbroken route of its own territory. On a legacy board, only the seat's own Gate qualifies.
 */
export function eligibleGates(s: BoardState, seat: number): number[] {
  const linked = connectedToHome(s, seat);
  return s.layout.gates.filter((g) => linked.has(g) && mayUseGate(s.layout, seat, g));
}

/**
 * How one Gate stands for a seat, for the board's Gate markers (shown without a tooltip):
 * - "open": owned, usable and joined to the Home Base: a CORE assault may start there;
 * - "cut": owned and usable, but the route to the Home Base is broken;
 * - "closed": the Gate of the seat's own original region, never usable by it (G-2);
 * - "reach": not owned, but next to the seat's connected territory, so it can be taken;
 * - "none": none of the above.
 */
export type GateAccess = "open" | "cut" | "closed" | "reach" | "none";

/** GateAccess for every Gate tile, keyed by tile id. */
export function gateAccess(s: BoardState, seat: number): Map<number, GateAccess> {
  const linked = connectedToHome(s, seat);
  const out = new Map<number, GateAccess>();
  for (const g of s.layout.gates) {
    const usable = mayUseGate(s.layout, seat, g);
    let a: GateAccess = "none";
    if (!usable && s.layout.version !== 1) a = "closed";
    else if (owns(s, seat, g)) a = !usable ? "none" : linked.has(g) ? "open" : "cut";
    else if (s.layout.adjacency[g]!.some((n) => linked.has(n))) a = "reach";
    out.set(g, a);
  }
  return out;
}

/** Former name of eligibleGates. */
export const connectedGates = eligibleGates;

export interface Qualification {
  territories: number;
  needed: number;
  /** At least one eligible Gate (owned, usable, connected to the Home Base). */
  routeConnected: boolean;
  /** The eligible Gates. */
  gates: number[];
  qualified: boolean;
}

/** CORE qualification (§A3): 9+ territories (Gates count, the CORE doesn't) and an eligible Gate. */
export function qualification(s: BoardState, seat: number): Qualification {
  const territories = territoryCount(s, seat);
  const gates = eligibleGates(s, seat);
  return {
    territories,
    needed: CORE_QUALIFY_TERRITORIES,
    routeConnected: gates.length > 0,
    gates,
    qualified: gates.length > 0 && territories >= CORE_QUALIFY_TERRITORIES,
  };
}

/**
 * Where a CORE ATTACK may start this turn (§A3): an eligible Gate with troops to send, across its
 * own bridge. Empty before turn 5, without qualification, or when the seat already holds the CORE.
 */
export function coreAttackSources(s: BoardState, seat: number): number[] {
  const core = s.layout.coreId;
  if (!coreOpen(s) || s.territories[core]!.owner === seat) return [];
  const q = qualification(s, seat);
  if (!q.qualified) return [];
  // Legacy boards: any own Gate next to the CORE with troops (the rule before the redesign).
  if (s.layout.version === 1) return sourcesFor(s, seat, core);
  return q.gates.filter((g) => available(s.territories[g]!) > 0);
}

/** Sources an ATTACK on `target` may come from: own neighbours with troops, or for the CORE, coreAttackSources. */
export const attackSources = (s: BoardState, seat: number, target: number): number[] =>
  target === s.layout.coreId ? coreAttackSources(s, seat) : sourcesFor(s, seat, target);

/**
 * Whether a step between two tiles crosses the bridge of the mover's own original Gate. That bridge
 * is closed to its original faction in both directions (G-4). Never on a legacy board.
 */
export function crossesOwnBridge(s: BoardState, seat: number, a: number, b: number): boolean {
  const core = s.layout.coreId;
  if (s.layout.version === 1 || (a !== core && b !== core)) return false;
  return gateOriginOf(s.layout, a === core ? b : a) === seat;
}

/** Own territories next to `target` that can pay for a CONQUER (any own neighbour under Land Rush). */
export function conquerSources(s: BoardState, seat: number, target: number): number[] {
  const cost = conquerCostFor(s.event);
  return s.layout.adjacency[target]!.filter((n) => owns(s, seat, n) && available(s.territories[n]!) >= cost);
}

/** Whether a REINFORCE step crosses a bridge (every edge touching the CORE is a bridge). */
export const isBridge = (s: BoardState, a: number, b: number): boolean =>
  a === s.layout.coreId || b === s.layout.coreId;

/** Own territories next to `target` that still have troops to send. */
export function sourcesFor(s: BoardState, seat: number, target: number): number[] {
  return s.layout.adjacency[target]!.filter((n) => owns(s, seat, n) && available(s.territories[n]!) > 0);
}

/**
 * Valid targets for a command, for a seat, on the start-of-turn board.
 * For REINFORCE, `from` selects the source; without it the valid *sources* are returned.
 */
export function validTargets(s: BoardState, seat: number, command: Command, from?: number): number[] {
  const { layout } = s;
  const ids = layout.tiles.map((t) => t.id);
  switch (command) {
    case "conquer":
      return ids.filter(
        (id) =>
          id !== layout.coreId &&
          s.territories[id]!.owner === null &&
          layout.tiles[id]!.kind !== "home" &&
          conquerSources(s, seat, id).length > 0,
      );
    case "attack": {
      return ids.filter((id) => {
        const t = s.territories[id]!;
        if (layout.tiles[id]!.kind === "home") return false; // Home Bases can never be attacked
        if (s.event === "lull" && layout.tiles[id]!.kind === "land") return false; // Lull: Gates and the CORE only
        // The CORE is reached only across the bridge of an eligible Gate (§A3).
        if (id === layout.coreId) return coreAttackSources(s, seat).length > 0;
        return t.owner !== null && t.owner !== seat && sourcesFor(s, seat, id).length > 0;
      });
    }
    case "fortify":
      // Home Bases cannot be attacked, so fortifying one would waste an order: not offered.
      // Core Tremor: a held CORE cannot be fortified.
      return ids.filter(
        (id) =>
          owns(s, seat, id) &&
          layout.tiles[id]!.kind !== "home" &&
          !(s.event === "coreTremor" && id === layout.coreId),
      );
    case "reinforce": {
      if (from === undefined) {
        return ids.filter((id) => owns(s, seat, id) && available(s.territories[id]!) > 0);
      }
      if (!owns(s, seat, from)) return [];
      // Walk through own territory up to the range limit. Bridges count as steps, unless sealed;
      // the bridge of the mover's own original Gate is always closed to them (G-4).
      const range = reinforceRangeFor(s.event, REINFORCE_RANGE);
      const sealed = s.event === "sealedBridges";
      const dist = new Map<number, number>([[from, 0]]);
      const queue = [from];
      for (let i = 0; i < queue.length; i++) {
        const cur = queue[i]!;
        const d = dist.get(cur)!;
        if (d === range) continue;
        for (const n of layout.adjacency[cur]!) {
          if (dist.has(n) || !owns(s, seat, n)) continue;
          if (isBridge(s, cur, n) && (sealed || crossesOwnBridge(s, seat, cur, n))) continue;
          dist.set(n, d + 1);
          queue.push(n);
        }
      }
      return [...dist.keys()].filter((id) => id !== from && s.territories[id]!.troops < MAX_TROOPS);
    }
  }
}
