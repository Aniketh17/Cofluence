/**
 * Which territories each command may target, per the approved rules (docs/SPEC.md §5–§9).
 * Pure functions over a start-of-turn board. The server will use the same functions to validate
 * orders, so the highlights a player sees and what the server accepts can never disagree.
 */
import type { BoardLayout } from "../hex/layout.ts";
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

/** Gates this seat owns that are joined to its Home Base by an unbroken chain of its territory. */
export function connectedGates(s: BoardState, seat: number): number[] {
  const linked = connectedToHome(s, seat);
  return s.layout.gates.filter((g) => linked.has(g));
}

export interface Qualification {
  territories: number;
  needed: number;
  routeConnected: boolean;
  qualified: boolean;
}

export function qualification(s: BoardState, seat: number): Qualification {
  const territories = territoryCount(s, seat);
  const routeConnected = connectedGates(s, seat).length > 0;
  return {
    territories,
    needed: CORE_QUALIFY_TERRITORIES,
    routeConnected,
    qualified: routeConnected && territories >= CORE_QUALIFY_TERRITORIES,
  };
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
      const qualified = qualification(s, seat).qualified;
      return ids.filter((id) => {
        const t = s.territories[id]!;
        if (layout.tiles[id]!.kind === "home") return false; // Home Bases can never be attacked
        if (s.event === "lull" && layout.tiles[id]!.kind === "land") return false; // Lull: Gates and the CORE only
        if (id === layout.coreId) {
          if (!coreOpen(s) || !qualified || t.owner === seat) return false;
          // The CORE is reached only across a bridge from a Gate the attacker owns.
          return sourcesFor(s, seat, id).length > 0;
        }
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
      // Walk through own territory (bridges included, unless sealed) up to the range limit.
      const range = reinforceRangeFor(s.event, REINFORCE_RANGE);
      const sealed = s.event === "sealedBridges";
      const dist = new Map<number, number>([[from, 0]]);
      const queue = [from];
      for (let i = 0; i < queue.length; i++) {
        const cur = queue[i]!;
        const d = dist.get(cur)!;
        if (d === range) continue;
        for (const n of layout.adjacency[cur]!) {
          if (dist.has(n) || !owns(s, seat, n) || (sealed && isBridge(s, cur, n))) continue;
          dist.set(n, d + 1);
          queue.push(n);
        }
      }
      return [...dist.keys()].filter((id) => id !== from && s.territories[id]!.troops < MAX_TROOPS);
    }
  }
}
