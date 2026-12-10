/**
 * Orders and their validation (docs/SPEC.md §5–§6).
 *
 * Every order is checked against the START-OF-TURN board. The board never changes during
 * planning, so an order set that is valid when placed is still valid at the deadline, and no
 * player can gain anything by submitting earlier or later.
 *
 * Troop accounting, per territory T the player owns (I-10 in DECISIONS.md):
 *   reinforceOut(T)                       ≤ troops(T) − 1            REINFORCE uses only troops that were there
 *   reinforceOut(T) + attackOut(T)        ≤ troops(T) + reinforceIn(T) − 1
 *   troops(T) − reinforceOut(T) + reinforceIn(T) ≤ 8                  the troop maximum
 * where attackOut counts ATTACK troops and 1 per CONQUER. Own reinforcements may therefore feed an
 * attack in the same turn (SPEC §7.1), but can never be passed on by another REINFORCE, so troops
 * can't be chained further than one 3-step move per turn.
 */
import {
  CORE_OPENS_TURN,
  CORE_QUALIFY_TERRITORIES,
  MAX_TROOPS,
  coreOpen,
  crossesOwnBridge,
  qualification,
  validTargets,
  type BoardState,
} from "./targets.ts";
import { gateOriginOf } from "../hex/layout.ts";
import { EVENTS, attackLimitFor, conquerCostFor, reinforceRangeFor } from "./events.ts";

export const ORDER_SLOTS = 3;

export type Order =
  | { kind: "conquer"; from: number; to: number }
  | { kind: "attack"; from: number; to: number; count: number }
  | { kind: "fortify"; at: number }
  | { kind: "reinforce"; from: number; to: number; count: number };

export type OrderKind = Order["kind"];
export type OrderSlots = (Order | null)[];

export const emptySlots = (): OrderSlots => Array.from({ length: ORDER_SLOTS }, () => null);

export type OrderCheck = { ok: true } | { ok: false; slot: number; reason: string };

const isCount = (n: unknown): n is number =>
  Number.isInteger(n) && (n as number) >= 1 && (n as number) <= MAX_TROOPS;

/** Checks one order on its own against the start-of-turn board. */
export function checkSingle(board: BoardState, seat: number, order: Order): string | null {
  const { layout, territories } = board;
  const n = layout.tiles.length;
  const inRange = (id: number) => Number.isInteger(id) && id >= 0 && id < n;
  const owns = (id: number) => inRange(id) && territories[id]!.owner === seat;
  const adjacent = (a: number, b: number) => layout.adjacency[a]!.includes(b);

  switch (order.kind) {
    case "fortify": {
      if (!owns(order.at)) return "You can only fortify your own territory.";
      if (layout.tiles[order.at]!.kind === "home")
        return "Home Bases can't be attacked, so they can't be fortified.";
      if (board.event === "coreTremor" && order.at === layout.coreId)
        return `${EVENTS.coreTremor.name}: a held CORE can't be fortified this turn.`;
      return null;
    }
    case "conquer": {
      if (!inRange(order.to) || !owns(order.from)) return "CONQUER must start from your own territory.";
      if (!adjacent(order.from, order.to)) return "CONQUER only reaches a neighbouring territory.";
      const t = layout.tiles[order.to]!;
      if (order.to === layout.coreId) return "The CORE can only be taken by ATTACK.";
      if (t.kind === "home") return "Home Bases can't be conquered.";
      if (territories[order.to]!.owner !== null) return "Only empty, neutral territory can be conquered.";
      return null; // troop availability is checked with the whole set (checkOrders)
    }
    case "attack": {
      if (!isCount(order.count)) return "Choose how many troops to send.";
      if (!inRange(order.to) || !owns(order.from)) return "ATTACK must start from your own territory.";
      if (!adjacent(order.from, order.to)) return "ATTACK only reaches a neighbouring territory.";
      const tile = layout.tiles[order.to]!;
      const owner = territories[order.to]!.owner;
      if (tile.kind === "home") return "Home Bases can never be attacked.";
      if (order.to === layout.coreId) {
        if (owner === seat) return "You already hold the CORE.";
        if (!coreOpen(board)) return `The CORE can't be attacked before turn ${CORE_OPENS_TURN}.`;
        const q = qualification(board, seat);
        if (layout.version === 1) {
          if (!q.qualified)
            return "You must qualify first: 9 territories and an unbroken route from your Home Base to a Gate.";
          return null;
        }
        // Contested Gates (§A3): 9 territories, and the attack crosses an eligible Gate's bridge.
        if (q.territories < CORE_QUALIFY_TERRITORIES)
          return `You need ${CORE_QUALIFY_TERRITORIES} territories to attack the CORE (you have ${q.territories}).`;
        if (gateOriginOf(layout, order.from) === seat)
          return "You can't enter the CORE through the Gate of your own region: capture another Gate.";
        if (!q.gates.includes(order.from))
          return "That Gate isn't joined to your Home Base by an unbroken route of your territory.";
        return null;
      }
      if (owner === null) return "That territory is neutral: use CONQUER.";
      if (owner === seat) return "You already own that territory.";
      if (board.event === "lull" && tile.kind === "land")
        return `${EVENTS.lull.name}: only Gates and the CORE can be attacked this turn.`;
      return null;
    }
    case "reinforce": {
      if (!isCount(order.count)) return "Choose how many troops to move.";
      if (!owns(order.from)) return "REINFORCE must start from your own territory.";
      if (order.from === order.to) return "Pick a different destination.";
      if (!validTargets(board, seat, "reinforce", order.from).includes(order.to)) {
        if (adjacent(order.from, order.to) && crossesOwnBridge(board, seat, order.from, order.to))
          return "Your own region's bridge is closed to you: troops can't cross it.";
        const range = reinforceRangeFor(board.event, 3);
        const steps = range === 1 ? "1 step" : `${range} steps`;
        const bridges = board.event === "sealedBridges" ? ", not across a bridge" : "";
        return `Troops can only move up to ${steps} through your own territory${bridges}, to a territory below 8 troops.`;
      }
      return null;
    }
  }
}

interface Flow {
  rIn: number;
  rOut: number;
  aOut: number;
  /** ATTACK troops sent to anything but the CORE (Mud Season's limit). */
  mud: number;
}

/** Validates a whole slot set: each order alone, then duplicates, then troop accounting. */
export function checkOrders(board: BoardState, seat: number, slots: OrderSlots): OrderCheck {
  if (slots.length !== ORDER_SLOTS) return { ok: false, slot: 0, reason: "Exactly three order slots." };
  const flows = new Map<number, Flow>();
  const flow = (id: number) => {
    let f = flows.get(id);
    if (!f) flows.set(id, (f = { rIn: 0, rOut: 0, aOut: 0, mud: 0 }));
    return f;
  };
  const fortified = new Set<number>();
  const conquered = new Set<number>();
  const conquerCost = conquerCostFor(board.event);
  const mudLimit = attackLimitFor(board.event);

  for (let i = 0; i < slots.length; i++) {
    const o = slots[i];
    if (!o) continue;
    const why = checkSingle(board, seat, o);
    if (why) return { ok: false, slot: i, reason: why };
    switch (o.kind) {
      case "fortify":
        if (fortified.has(o.at))
          return { ok: false, slot: i, reason: "That territory is already fortified this turn." };
        fortified.add(o.at);
        break;
      case "conquer":
        if (conquered.has(o.to))
          return { ok: false, slot: i, reason: "You already have a CONQUER order on that territory." };
        conquered.add(o.to);
        flow(o.from).aOut += conquerCost;
        break;
      case "attack":
        flow(o.from).aOut += o.count;
        if (o.to !== board.layout.coreId) flow(o.from).mud += o.count;
        break;
      case "reinforce":
        flow(o.from).rOut += o.count;
        flow(o.to).rIn += o.count;
        break;
    }
    // Accounting is checked after every slot so the error points at the order that broke it.
    for (const [id, f] of flows) {
      const troops = board.territories[id]!.troops;
      if (f.rOut > troops - 1)
        return {
          ok: false,
          slot: i,
          reason: `#${id} can only move ${Math.max(0, troops - 1)} of the troops it starts with.`,
        };
      if (f.rOut + f.aOut > troops + f.rIn - 1)
        return { ok: false, slot: i, reason: `Not enough troops on #${id}: one must always stay behind.` };
      if (mudLimit !== null && f.mud > mudLimit)
        return {
          ok: false,
          slot: i,
          reason: `${EVENTS.mudSeason.name}: at most ${mudLimit} troops can attack from #${id} this turn (CORE attacks are exempt).`,
        };
      if (troops - f.rOut + f.rIn > MAX_TROOPS)
        return { ok: false, slot: i, reason: `#${id} would hold more than ${MAX_TROOPS} troops.` };
    }
  }
  return { ok: true };
}

/**
 * Troop budget of one source, given the player's OTHER orders (every slot except `slot`), using
 * the same accounting as checkOrders (I-10). The planner shows this so a player always knows how
 * many troops an order will use and why a larger number is refused (H-14).
 */
export interface SourceBudget {
  /** Troops on the territory at the start of the turn. */
  troops: number;
  /** Troops arriving by the player's own REINFORCE orders (they may attack, never move on). */
  incoming: number;
  /** Troops already sent by the player's other orders (REINFORCE, ATTACK, 1 per CONQUER). */
  committed: number;
  /** Most troops a new ATTACK (or CONQUER, which needs 1) could still send. */
  freeToAttack: number;
  /** Most troops a new REINFORCE could still move out (before the destination's cap). */
  freeToMove: number;
}

export function sourceBudget(
  board: BoardState,
  seat: number,
  slots: OrderSlots,
  slot: number,
  from: number,
): SourceBudget {
  let rIn = 0;
  let rOut = 0;
  let aOut = 0;
  slots.forEach((o, i) => {
    if (!o || i === slot) return;
    if (o.kind === "reinforce") {
      if (o.from === from) rOut += o.count;
      if (o.to === from) rIn += o.count;
    } else if (o.kind === "attack" && o.from === from) aOut += o.count;
    else if (o.kind === "conquer" && o.from === from) aOut += conquerCostFor(board.event);
  });
  const troops = board.territories[from]!.troops;
  const freeToAttack = Math.max(0, troops + rIn - 1 - rOut - aOut);
  return {
    troops,
    incoming: rIn,
    committed: rOut + aOut,
    freeToAttack,
    freeToMove: Math.max(0, Math.min(troops - 1 - rOut, freeToAttack)),
  };
}

/** The largest count that keeps the slot set valid, for the planner's stepper. 0 if none fits. */
export function maxCount(
  board: BoardState,
  seat: number,
  slots: OrderSlots,
  slot: number,
  order: Extract<Order, { count: number }>,
): number {
  for (let c = MAX_TROOPS; c >= 1; c--) {
    const next = slots.slice();
    next[slot] = { ...order, count: c };
    if (checkOrders(board, seat, next).ok) return c;
  }
  return 0;
}

/** Runtime shape check for orders arriving over the network (no trust in the client). */
export function parseOrder(x: unknown): Order | null | undefined {
  if (x === null) return null;
  if (!x || typeof x !== "object") return undefined;
  const o = x as Record<string, unknown>;
  const id = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 512;
  switch (o.kind) {
    case "conquer":
      return id(o.from) && id(o.to)
        ? { kind: "conquer", from: o.from as number, to: o.to as number }
        : undefined;
    case "fortify":
      return id(o.at) ? { kind: "fortify", at: o.at as number } : undefined;
    case "attack":
    case "reinforce":
      return id(o.from) && id(o.to) && isCount(o.count)
        ? { kind: o.kind, from: o.from as number, to: o.to as number, count: o.count as number }
        : undefined;
    default:
      return undefined;
  }
}
