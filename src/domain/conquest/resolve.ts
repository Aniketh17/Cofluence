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
 * The turn's public event (board.event, SPEC §12) only changes numbers these steps already use:
 * see events.ts. Events never touch the CORE Hold counter, which game.ts computes afterwards.
 *
 * Nothing here depends on seat number, slot timing or who locked first: every collection is keyed
 * and iterated by territory id, and every tie has a rule-based answer.
 */
import type { EventId } from "./events.ts";
import { ORDER_SLOTS, checkOrders, type Order, type OrderSlots } from "./orders.ts";
import { MAX_TROOPS, type BoardState, type Territory } from "./targets.ts";
import {
  CORE_TREMOR_GUARDIAN,
  conquerCostFor,
  conquerTroopsFor,
  fortifyBonusFor,
  sideModifierFor,
} from "./events.ts";

export const FORTIFY_BONUS = 2;
export const GROWTH_CAP = 3;
export const HOME_GROWTH = 2;
export const HOME_CAP = 6;
export const CORE_GUARDIAN = 6;
/** H-17 recovery: at or below this many territories (Home Base included, CORE not), the Home Base grows faster. */
export const RECOVERY_THRESHOLD = 3;
export const RECOVERY_GROWTH = 3;
export const RECOVERY_CAP = 8;
/** Rally Call event: Home Base troops gained, and the cap. */
export const RALLY_TROOPS = 3;
export const RALLY_CAP = 8;

/** An accepted Pincer PACT (formerly the Joint Strike). */
export interface JointStrike {
  proposer: number;
  partner: number;
  target: number;
  /** Who takes the territory: proposer or partner (G-7). Absent in older matches = the proposer. */
  lead?: number;
}

export interface TurnInput {
  board: BoardState;
  /** Orders per seat (index = seat). */
  orders: readonly OrderSlots[];
  /** Seats still in the match. Departed seats' orders are ignored. */
  active: readonly boolean[];
  /** Accepted Pincers. */
  jointStrikes?: readonly JointStrike[];
}

export interface BattleSide {
  /** Seats on this side: one seat, or a Pincer pair (its lead first). */
  seats: number[];
  /** Battle strength: the troops sent, plus or minus this turn's event modifier (never below 0). */
  strength: number;
  /** Troops sent (equal to strength unless an event changed it). */
  sent: number;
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
  /** This turn's event (SPEC §12), or null. */
  event: EventId | null;
  /** Rally Call: seats with the fewest territories, and the troops their Home Base gained. */
  rally: { seat: number; gain: number }[];
}

export interface TurnResult {
  territories: Territory[];
  report: TurnReport;
}

/**
 * One battle (SPEC §7, with this turn's event), from the strongest attacking side's strength, the
 * next attacking side's strength (0 if alone), the garrison and the defence bonus. Shared by the
 * engine and the planner's preview, so the forecast and the result can never disagree.
 *  - Capture: the top side is strictly larger than every other side and the defence; survivors =
 *    top − next largest. Blitz (Q2): a tie with the defence alone also captures, with 1 survivor.
 *  - Otherwise the defender holds and loses (top − bonus), keeping at least 1; Hard Ground caps the
 *    loss at 1. A territory is never owned with 0 troops.
 */
export function fight(
  top: number,
  rival: number,
  garrison: number,
  bonus: number,
  event: EventId | null | undefined,
): { captured: boolean; after: number } {
  const defence = garrison + bonus;
  const second = Math.max(rival, defence);
  if (top > second) return { captured: true, after: top - second };
  if (event === "blitz" && top > 0 && top === defence && top > rival) return { captured: true, after: 1 };
  const loss = Math.max(0, top - bonus);
  return {
    captured: false,
    after: Math.max(1, garrison - (event === "hardGround" ? Math.min(1, loss) : loss)),
  };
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
  const event = board.event ?? null;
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
    event,
    rally: [],
  };
  // Core Tremor: an unheld CORE's guardian is 4 for this turn.
  if (event === "coreTremor" && owner[layout.coreId] === null) troops[layout.coreId] = CORE_TREMOR_GUARDIAN;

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

  // 3. reinforcements: all departures, then all arrivals (capped; overflow stays at the source).
  // Supply Lines adds 1 troop to each delivery; that extra troop is lost if the destination is full.
  const moves = orders.filter((x) => x.order.kind === "reinforce") as {
    seat: number;
    order: Extract<Order, { kind: "reinforce" }>;
  }[];
  for (const { order } of moves) troops[order.from]! -= order.count;
  const delivered: MoveReport[] = [];
  for (const { seat, order } of moves) {
    const room = Math.max(0, MAX_TROOPS - troops[order.to]!);
    const arrive = Math.min(order.count, room);
    troops[order.to]! += arrive;
    troops[order.from]! += order.count - arrive;
    delivered.push({ seat, from: order.from, to: order.to, count: arrive });
  }
  // The extra troops are added only after every real troop has arrived, in a fixed order, so the
  // order in which a player placed their moves can never change where any troop ends up.
  if (event === "supplyLines")
    for (const d of [...delivered].sort((x, y) => x.to - y.to || x.from - y.from || x.seat - y.seat))
      if (troops[d.to]! < MAX_TROOPS) {
        troops[d.to]! += 1;
        d.count += 1;
      }
  report.reinforcements.push(...delivered);

  // 4. departures
  const joint = new Map<string, number>(); // `${seat}:${target}` -> side leader (the Pincer's lead)
  for (const js of input.jointStrikes ?? []) {
    if (!input.active[js.proposer] || !input.active[js.partner] || js.target === layout.coreId) continue;
    const lead = js.lead === js.partner ? js.partner : js.proposer;
    joint.set(`${js.partner}:${js.target}`, lead);
    joint.set(`${js.proposer}:${js.target}`, lead);
  }
  const attacks = new Map<number, Map<number, BattleSide>>(); // target -> side leader -> side
  const conquers = new Map<number, { seat: number; from: number }[]>();
  const conquerCost = conquerCostFor(event);
  for (const { seat, order } of orders) {
    if (order.kind === "attack") {
      troops[order.from]! -= order.count;
      let sides = attacks.get(order.to);
      if (!sides) attacks.set(order.to, (sides = new Map()));
      const leader = joint.get(`${seat}:${order.to}`) ?? seat;
      let side = sides.get(leader);
      if (!side) sides.set(leader, (side = { seats: [], strength: 0, sent: 0, from: [] }));
      if (!side.seats.includes(seat)) side.seats.push(seat);
      side.strength += order.count;
      side.sent += order.count;
      if (!side.from.includes(order.from)) side.from.push(order.from);
    } else if (order.kind === "conquer") {
      troops[order.from]! -= conquerCost;
      let list = conquers.get(order.to);
      if (!list) conquers.set(order.to, (list = []));
      list.push({ seat, from: order.from });
    }
  }
  // A Pincer only combines if both partners' orders survived validation (atomic, G-6): a lone
  // partner stays its own side. When both did, the lead heads the side and takes the territory.
  // Event modifiers below apply once per side, so once to the combined Pincer.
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

  // Event modifiers (War Drums +1, Exhaustion −1 except at the CORE) apply to every attacking side.
  for (const [target, sides] of attacks) {
    const mod = sideModifierFor(event, target === layout.coreId);
    for (const side of sides.values()) side.strength = Math.max(0, side.sent + mod);
  }

  // 5a. battles
  const fortifyBonus = fortifyBonusFor(event, FORTIFY_BONUS);
  for (const target of [...attacks.keys()].sort((a, b) => a - b)) {
    const sides = [...attacks.get(target)!.values()].sort(
      (a, b) => b.strength - a.strength || a.seats[0]! - b.seats[0]!,
    );
    const defender = owner[target]!;
    const garrison = troops[target]!;
    const isFortified = defender !== null && fortified.has(target);
    const bonus = isFortified ? fortifyBonus : 0;
    const defence = garrison + bonus;
    const top = sides[0]!;
    const result = fight(top.strength, sides[1]?.strength ?? 0, garrison, bonus, event);
    let captor: number | null = null;
    if (result.captured) {
      captor = top.seats[0]!;
      owner[target] = captor;
    }
    troops[target] = result.after;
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
      troops[target] = conquerTroopsFor(event);
      report.conquests.push({ target, seats, winner: seats[0]! });
    } else {
      // standoff: every troop returns home, if home is still theirs
      for (const c of list) if (owner[c.from] === c.seat) troops[c.from]! += conquerCost;
      report.conquests.push({ target, seats, winner: null });
    }
  }

  // 6. growth. Recovery eligibility is counted now: after battles and conquests, before growth.
  const grownFrom = troops.slice();
  const counts = new Map<number, number>();
  owner.forEach((o, id) => {
    if (o !== null && id !== layout.coreId) counts.set(o, (counts.get(o) ?? 0) + 1);
  });
  // Growth amounts this turn. Bountiful Harvest doubles every amount (recovery +6 up to 8, Q1);
  // Scorched Earth stops all growth except on Home Bases; Prosperity lifts land and Gates to 4.
  const harvest = event === "harvest" ? 2 : 1;
  const landGain = event === "scorchedEarth" ? 0 : harvest;
  const landCap = event === "prosperity" ? GROWTH_CAP + 1 : GROWTH_CAP;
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
      troops[t.id] = before < cap ? Math.min(cap, before + gain * harvest) : before;
      if (recovering) report.recovery.push(o);
    } else {
      // A held CORE grows like ordinary land, except that Prosperity lifts only land and Gates.
      const cap = t.id === layout.coreId ? GROWTH_CAP : landCap;
      if (before < cap) troops[t.id] = Math.min(cap, before + landGain);
    }
  }
  layout.tiles.forEach((t) => {
    const gain = troops[t.id]! - grownFrom[t.id]!;
    if (gain !== 0 && owner[t.id] !== null) report.growth.push({ id: t.id, gain });
  });
  // Rally Call: the active player(s) with the fewest territories (counted after battles, like
  // recovery) gain +3 on their Home Base, up to 8, on top of growth.
  if (event === "rallyCall") {
    const seats = [...input.active.keys()].filter((s) => input.active[s]);
    const fewest = Math.min(...seats.map((s) => counts.get(s) ?? 0));
    for (const s of seats) {
      if ((counts.get(s) ?? 0) !== fewest) continue;
      const home = layout.homes[s]!;
      if (owner[home] !== s) continue;
      const before = troops[home]!;
      troops[home] = Math.max(before, Math.min(RALLY_CAP, before + RALLY_TROOPS));
      report.rally.push({ seat: s, gain: troops[home]! - before });
    }
  }

  return {
    territories: owner.map((o, i) => ({
      owner: o,
      troops: o === null && i !== layout.coreId ? 0 : troops[i]!,
    })),
    report,
  };
}
