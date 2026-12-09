/**
 * Simultaneous turn resolution (docs/SPEC.md §7–§8). Pure and deterministic.
 *
 * Order of steps:
 *   1. validate every seat's orders against the start-of-turn board (invalid orders are dropped)
 *   2. FORTIFY shields go up
 *   3. all REINFORCE moves happen at once
 *   4. all ATTACK and CONQUER forces leave their sources at once
 *   5. battles and CONQUER standoffs, each territory independently
 *   6. growth (with H-17 recovery growth on small players' Home Bases); an unheld CORE's guardian resets
 *
 * Nothing here depends on seat number, slot timing or who locked first: every collection is keyed
 * and iterated by territory id, and every tie has a rule-based answer.
 */
import { ORDER_SLOTS, checkOrders, type Order, type OrderSlots } from "./orders.ts";
import { MAX_TROOPS, type BoardState, type Territory } from "./targets.ts";

export const FORTIFY_BONUS = 2;
export const GROWTH_CAP = 3;
export const HOME_GROWTH = 2;
export const HOME_CAP = 6;
export const CORE_GUARDIAN = 6;
/** H-17 recovery: at or below this many territories (Home Base included, CORE not), the Home Base grows faster. */
export const RECOVERY_THRESHOLD = 3;
export const RECOVERY_GROWTH = 3;
export const RECOVERY_CAP = 8;

export interface JointStrike {
  proposer: number;
  partner: number;
  target: number;
}

export interface TurnInput {
  board: BoardState;
  /** Orders per seat (index = seat). */
  orders: readonly OrderSlots[];
  /** Seats still in the match. Departed seats' orders are ignored. */
  active: readonly boolean[];
  /** Accepted Joint Strikes (Phase 4 supplies these; empty otherwise). */
  jointStrikes?: readonly JointStrike[];
}

export interface BattleSide {
  /** Seats on this side: one seat, or a Joint Strike pair (proposer first). */
  seats: number[];
  strength: number;
  from: number[];
}

export interface BattleReport {
  target: number;
  /** Owner at the start of the turn; null for an unheld CORE's guardian. */
  defender: number | null;
  /** Troops standing on the territory when the battle began (after its own departures). */
  garrison: number;
  fortified: boolean;
  defence: number;
  sides: BattleSide[];
  /** Seat that captured it, or null if the defender held. */
  captor: number | null;
  /** Troops on the territory after the battle. */
  after: number;
}

export interface ConquerReport {
  target: number;
  seats: number[];
  /** The single conqueror, or null on a standoff. */
  winner: number | null;
}

export interface MoveReport {
  seat: number;
  from: number;
  to: number;
  count: number;
}

export interface DroppedOrder {
  seat: number;
  slot: number;
  reason: string;
}

export interface TurnReport {
  dropped: DroppedOrder[];
  fortified: number[];
  reinforcements: MoveReport[];
  battles: BattleReport[];
  conquests: ConquerReport[];
  /** Troops gained per territory at growth (only non-zero entries). */
  growth: { id: number; gain: number }[];
  /** Seats whose Home Base got recovery growth this turn (H-17). */
  recovery: number[];
}

export interface TurnResult {
  territories: Territory[];
  report: TurnReport;
}

/** Keeps each order only while the prefix stays valid, so one bad order can't void the rest. */
export function sanitize(
  board: BoardState,
  seat: number,
  slots: OrderSlots,
): { kept: OrderSlots; dropped: DroppedOrder[] } {
  const kept: OrderSlots = Array.from({ length: ORDER_SLOTS }, () => null);
  const dropped: DroppedOrder[] = [];
  for (let i = 0; i < ORDER_SLOTS; i++) {
    const o = slots[i] ?? null;
    if (!o) continue;
    kept[i] = o;
    const c = checkOrders(board, seat, kept);
    if (!c.ok) {
      kept[i] = null;
      dropped.push({ seat, slot: i, reason: c.reason });
    }
  }
  return { kept, dropped };
}

export function resolveTurn(input: TurnInput): TurnResult {
  const { board } = input;
  const { layout } = board;
  const start = board.territories;
  const owner = start.map((t) => t.owner);
  const troops = start.map((t) => t.troops);
  const report: TurnReport = {
    dropped: [],
    fortified: [],
    reinforcements: [],
    battles: [],
    conquests: [],
    growth: [],
    recovery: [],
  };

  // 1. validate
  const orders: { seat: number; order: Order }[] = [];
  input.orders.forEach((slots, seat) => {
    if (!input.active[seat]) return;
    const { kept, dropped } = sanitize(board, seat, slots);
    report.dropped.push(...dropped);
    for (const o of kept) if (o) orders.push({ seat, order: o });
  });

  // 2. shields
  const fortified = new Set<number>();
  for (const { order } of orders) if (order.kind === "fortify") fortified.add(order.at);
  report.fortified = [...fortified].sort((a, b) => a - b);

  // 3. reinforcements: all departures, then all arrivals (capped; overflow stays at the source)
  const moves = orders.filter((x) => x.order.kind === "reinforce") as {
    seat: number;
    order: Extract<Order, { kind: "reinforce" }>;
  }[];
  for (const { order } of moves) troops[order.from]! -= order.count;
  for (const { seat, order } of moves) {
    const room = MAX_TROOPS - troops[order.to]!;
    const arrive = Math.max(0, Math.min(order.count, room));
    troops[order.to]! += arrive;
    troops[order.from]! += order.count - arrive;
    report.reinforcements.push({ seat, from: order.from, to: order.to, count: arrive });
  }

  // 4. departures
  const joint = new Map<string, number>(); // `${seat}:${target}` -> side leader (the proposer)
  for (const js of input.jointStrikes ?? []) {
    if (!input.active[js.proposer] || !input.active[js.partner] || js.target === layout.coreId) continue;
    joint.set(`${js.partner}:${js.target}`, js.proposer);
    joint.set(`${js.proposer}:${js.target}`, js.proposer);
  }
  const attacks = new Map<number, Map<number, BattleSide>>(); // target -> side leader -> side
  const conquers = new Map<number, { seat: number; from: number }[]>();
  for (const { seat, order } of orders) {
    if (order.kind === "attack") {
      troops[order.from]! -= order.count;
      let sides = attacks.get(order.to);
      if (!sides) attacks.set(order.to, (sides = new Map()));
      const leader = joint.get(`${seat}:${order.to}`) ?? seat;
      let side = sides.get(leader);
      if (!side) sides.set(leader, (side = { seats: [], strength: 0, from: [] }));
      if (!side.seats.includes(seat)) side.seats.push(seat);
      side.strength += order.count;
      if (!side.from.includes(order.from)) side.from.push(order.from);
    } else if (order.kind === "conquer") {
      troops[order.from]! -= 1;
      let list = conquers.get(order.to);
      if (!list) conquers.set(order.to, (list = []));
      list.push({ seat, from: order.from });
    }
  }
  // A Joint Strike only combines if both partners actually attacked: a lone partner stays its own side.
  // When both did, the proposer leads the side and takes the territory.
  for (const sides of attacks.values()) {
    for (const [leader, side] of [...sides]) {
      if (side.seats.length === 1 && side.seats[0] !== leader) {
        sides.delete(leader);
        sides.set(side.seats[0]!, side);
      } else if (side.seats.length > 1) {
        side.seats.sort((a, b) => (a === leader ? -1 : b === leader ? 1 : a - b));
      }
    }
  }

  // 5a. battles
  for (const target of [...attacks.keys()].sort((a, b) => a - b)) {
    const sides = [...attacks.get(target)!.values()].sort(
      (a, b) => b.strength - a.strength || a.seats[0]! - b.seats[0]!,
    );
    const defender = owner[target]!;
    const garrison = troops[target]!;
    const isFortified = defender !== null && fortified.has(target);
    const bonus = isFortified ? FORTIFY_BONUS : 0;
    const defence = garrison + bonus;
    const top = sides[0]!;
    const second = Math.max(sides[1]?.strength ?? 0, defence);
    let captor: number | null = null;
    if (top.strength > second) {
      captor = top.seats[0]!;
      owner[target] = captor;
      troops[target] = top.strength - second;
    } else {
      troops[target] = Math.max(1, garrison - Math.max(0, top.strength - bonus));
    }
    report.battles.push({
      target,
      defender,
      garrison,
      fortified: isFortified,
      defence,
      sides,
      captor,
      after: troops[target]!,
    });
  }

  // 5b. conquests
  for (const target of [...conquers.keys()].sort((a, b) => a - b)) {
    const list = conquers.get(target)!;
    const seats = [...new Set(list.map((c) => c.seat))].sort((a, b) => a - b);
    if (seats.length === 1) {
      owner[target] = seats[0]!;
      troops[target] = 1;
      report.conquests.push({ target, seats, winner: seats[0]! });
    } else {
      // standoff: every troop returns home, if home is still theirs
      for (const c of list) if (owner[c.from] === c.seat) troops[c.from]! += 1;
      report.conquests.push({ target, seats, winner: null });
    }
  }

  // 6. growth. Recovery eligibility is counted now: after battles and conquests, before growth.
  const counts = new Map<number, number>();
  owner.forEach((o, id) => {
    if (o !== null && id !== layout.coreId) counts.set(o, (counts.get(o) ?? 0) + 1);
  });
  for (const t of layout.tiles) {
    const o = owner[t.id]!;
    if (t.id === layout.coreId && o === null) {
      troops[t.id] = CORE_GUARDIAN;
      continue;
    }
    if (o === null || !input.active[o]) continue;
    const before = troops[t.id]!;
    if (t.kind === "home") {
      const recovering = (counts.get(o) ?? 0) <= RECOVERY_THRESHOLD;
      const [gain, cap] = recovering ? [RECOVERY_GROWTH, RECOVERY_CAP] : [HOME_GROWTH, HOME_CAP];
      troops[t.id] = before < cap ? Math.min(cap, before + gain) : before;
      if (recovering) report.recovery.push(o);
    } else if (before < GROWTH_CAP) troops[t.id] = before + 1;
    if (troops[t.id] !== before) report.growth.push({ id: t.id, gain: troops[t.id]! - before });
  }

  return {
    territories: owner.map((o, i) => ({
      owner: o,
      troops: o === null && i !== layout.coreId ? 0 : troops[i]!,
    })),
    report,
  };
}
