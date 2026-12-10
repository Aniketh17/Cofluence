/**
 * PROTOTYPE rules for the Contested Gates redesign (docs/GATE_REDESIGN.md §A). Nothing in the
 * production engine uses this file.
 *
 * Each function wraps the real engine's validation (src/domain/conquest), so the prototype is
 * checked against the same combat and order rules the game uses today, and only the Gate, CORE
 * and Pincer parts differ:
 *  - a player can never use the Gate in their own original region (G-1);
 *  - a CORE ATTACK must come from an eligible Gate the attacker owns and has connected to its
 *    Home Base, across that Gate's own bridge;
 *  - the same eligible, connected Gate is needed to keep the Hold counter rising;
 *  - Pincer partners must be the target owner's two neighbours in the seating ring.
 */
import {
  checkOrders,
  checkSingle,
  type Order,
  type OrderCheck,
  type OrderSlots,
} from "../../domain/conquest/orders.ts";
import {
  available,
  connectedToHome,
  coreOpen,
  CORE_QUALIFY_TERRITORIES,
  territoryCount,
  validTargets,
  type BoardState,
  type Command,
} from "../../domain/conquest/targets.ts";
import type { GateLayout } from "./boards.ts";

const gl = (s: BoardState) => s.layout as GateLayout;

/** Original region of a Gate tile (a seat), null for a Free Gate, undefined if not a Gate. */
export function gateOriginOf(s: BoardState, tile: number): number | null | undefined {
  const i = gl(s).gates.indexOf(tile);
  return i < 0 ? undefined : gl(s).gateOrigin[i]!;
}

/** Whether `seat` may ever use this Gate: any Gate except the one in its own original region. */
export const mayUseGate = (s: BoardState, seat: number, gate: number): boolean => {
  const origin = gateOriginOf(s, gate);
  return origin !== undefined && origin !== seat;
};

/** Gates `seat` can use right now: owned, eligible, and joined to its Home Base by its territory. */
export function eligibleGates(s: BoardState, seat: number): number[] {
  const linked = connectedToHome(s, seat);
  return gl(s).gates.filter((g) => linked.has(g) && mayUseGate(s, seat, g));
}

export interface GateQualification {
  territories: number;
  needed: number;
  /** Eligible Gates the seat owns and has connected. */
  gates: number[];
  qualified: boolean;
}

/** CORE qualification under the redesign: 9 territories and at least one eligible connected Gate. */
export function gateQualification(s: BoardState, seat: number): GateQualification {
  const territories = territoryCount(s, seat);
  const gates = eligibleGates(s, seat);
  return {
    territories,
    needed: CORE_QUALIFY_TERRITORIES,
    gates,
    qualified: territories >= CORE_QUALIFY_TERRITORIES && gates.length > 0,
  };
}

/** The Hold condition besides owning the CORE (§9, unchanged in spirit): 9+ and an eligible chain. */
export const holdsGateChain = (s: BoardState, seat: number): boolean => gateQualification(s, seat).qualified;

/** Gates from which `seat` may launch a CORE ATTACK this turn (each across its own bridge). */
export function coreAttackSources(s: BoardState, seat: number): number[] {
  const core = s.layout.coreId;
  if (!coreOpen(s) || s.territories[core]!.owner === seat) return [];
  const q = gateQualification(s, seat);
  if (!q.qualified) return [];
  return q.gates.filter((g) => available(s.territories[g]!) > 0);
}

/**
 * Whether a REINFORCE step between two tiles crosses the bridge of the mover's own original Gate.
 * Recommended (decision G-4): that bridge is closed to its original faction in both directions.
 */
export const crossesOwnBridge = (s: BoardState, seat: number, a: number, b: number): boolean => {
  const core = s.layout.coreId;
  if (a !== core && b !== core) return false;
  const gate = a === core ? b : a;
  return gateOriginOf(s, gate) === seat;
};

/** validTargets with the redesigned Gate rules. */
export function gateValidTargets(s: BoardState, seat: number, command: Command, from?: number): number[] {
  const core = s.layout.coreId;
  const base = validTargets(s, seat, command, from);
  if (command === "attack") {
    const rest = base.filter((id) => id !== core);
    return coreAttackSources(s, seat).length > 0 ? [...rest, core] : rest;
  }
  if (command === "reinforce" && from !== undefined) {
    // Recompute the walk without the own-Gate bridge (G-4).
    return base.filter((to) => reachableWithoutOwnBridge(s, seat, from, to));
  }
  return base;
}

function reachableWithoutOwnBridge(s: BoardState, seat: number, from: number, to: number): boolean {
  const all = validTargets(s, seat, "reinforce", from);
  if (!all.includes(to)) return false;
  // Same walk as the engine, skipping the own-Gate bridge.
  const range = s.event === "openRoads" ? 5 : s.event === "swiftCurrents" ? 1 : 3;
  const sealed = s.event === "sealedBridges";
  const core = s.layout.coreId;
  const dist = new Map<number, number>([[from, 0]]);
  const q = [from];
  for (let i = 0; i < q.length; i++) {
    const cur = q[i]!;
    const d = dist.get(cur)!;
    if (d === range) continue;
    for (const n of s.layout.adjacency[cur]!) {
      if (dist.has(n) || s.territories[n]!.owner !== seat) continue;
      const bridge = cur === core || n === core;
      if (bridge && (sealed || crossesOwnBridge(s, seat, cur, n))) continue;
      dist.set(n, d + 1);
      q.push(n);
    }
  }
  return dist.has(to);
}

/** One order under the redesigned rules: the engine's check, then the Gate rules. */
export function gateCheckSingle(s: BoardState, seat: number, order: Order): string | null {
  const core = s.layout.coreId;
  if (order.kind === "attack" && order.to === core) {
    // The engine's own checks first (turn 5, not already held, counts), but its Gate test is replaced.
    const own = checkSingle(s, seat, order);
    if (own && !own.startsWith("You must qualify")) return own;
    const q = gateQualification(s, seat);
    if (q.territories < CORE_QUALIFY_TERRITORIES)
      return `You need ${CORE_QUALIFY_TERRITORIES} territories to attack the CORE (you have ${q.territories}).`;
    if (gateOriginOf(s, order.from) === seat)
      return "You can't enter the CORE through the Gate of your own region: capture another Gate.";
    if (!mayUseGate(s, seat, order.from))
      return "The CORE can only be attacked across a bridge, from a Gate.";
    if (!q.gates.includes(order.from))
      return "That Gate isn't joined to your Home Base by an unbroken route of your territory.";
    return null;
  }
  if (order.kind === "reinforce" && !gateValidTargets(s, seat, "reinforce", order.from).includes(order.to)) {
    const base = checkSingle(s, seat, order);
    return base ?? "Your own region's bridge is closed to you: troops can't cross it.";
  }
  return checkSingle(s, seat, order);
}

/** A full set of three orders under the redesigned rules (the engine's budget checks included). */
export function gateCheckOrders(s: BoardState, seat: number, slots: OrderSlots): OrderCheck {
  for (let i = 0; i < slots.length; i++) {
    const o = slots[i];
    if (!o) continue;
    const why = gateCheckSingle(s, seat, o);
    if (why) return { ok: false, slot: i, reason: why };
  }
  // Budgets and combinations: the engine's check, on a board where the CORE rule can't refuse
  // what the Gate rule has already accepted.
  const coreOrders = slots.some((o) => o?.kind === "attack" && o.to === s.layout.coreId);
  if (!coreOrders) return checkOrders(s, seat, slots);
  const masked = slots.map((o) => (o?.kind === "attack" && o.to === s.layout.coreId ? null : o));
  return checkOrders(s, seat, masked);
}

// ─── Pincer PACT ──────────────────────────────────────────────────────────────────────────────

/**
 * The two seats that may form a Pincer against `target`: its neighbours in the seating ring,
 * among the seats still in the match. Null when no Pincer is possible (fewer than 3 players).
 */
export function pincerPartners(
  players: number,
  target: number,
  active?: readonly boolean[],
): [number, number] | null {
  const ring = Array.from({ length: players }, (_, i) => i).filter((i) => !active || active[i]);
  if (ring.length < 3 || !ring.includes(target)) return null;
  const at = ring.indexOf(target);
  return [ring[(at - 1 + ring.length) % ring.length]!, ring[(at + 1) % ring.length]!];
}

export interface PincerProposal {
  proposer: number;
  partner: number;
  /** The territory both will ATTACK. */
  target: number;
  /** Who takes the territory: proposer or partner. Defaults to the proposer. */
  lead: number;
}

/** Why this Pincer can't be proposed or accepted on this board, or null if it can. */
export function pincerProblem(s: BoardState, p: PincerProposal, active?: readonly boolean[]): string | null {
  const { layout, territories } = s;
  if (p.proposer === p.partner) return "A Pincer needs two different players.";
  if (p.lead !== p.proposer && p.lead !== p.partner) return "The lead must be one of the two partners.";
  if (!Number.isInteger(p.target) || p.target < 0 || p.target >= layout.tiles.length)
    return "No such territory.";
  if (p.target === layout.coreId) return "A Pincer can't target the CORE.";
  if (layout.tiles[p.target]!.kind === "home") return "Home Bases can never be attacked.";
  const owner = territories[p.target]!.owner;
  if (owner === null) return "A Pincer targets a rival's territory, not neutral land.";
  if (owner === p.proposer || owner === p.partner) return "The target must belong to a third player.";
  const partners = pincerPartners(layout.players, owner, active);
  if (!partners) return "A Pincer needs at least three players.";
  const pair = new Set([p.proposer, p.partner]);
  if (!pair.has(partners[0]) || !pair.has(partners[1]))
    return "Only the target owner's two neighbours in the seating ring can form a Pincer against it.";
  for (const seat of [p.proposer, p.partner])
    if (!gateValidTargets(s, seat, "attack").includes(p.target))
      return seat === p.proposer
        ? "You need your own territory next to the target, with troops to send."
        : "Your partner needs their own territory next to the target, with troops to send.";
  return null;
}
