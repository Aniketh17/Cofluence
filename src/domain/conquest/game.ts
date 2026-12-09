/**
 * The match state machine for hex conquest. Pure: the room server owns time and sockets and
 * calls these functions; everything here is deterministic given the same inputs.
 *
 *   planning (30 s) ──deadline, or everyone connected has locked──▶ resolution (report shown)
 *        ▲                                                                   │
 *        └──────────────────────── next turn ◀──────────────────────────────┘ … ▶ ended
 *
 * Phase 4 adds the CORE hold and victory, PACTs, missions and events on top of this flow.
 */
import { getLayout, type BoardLayout } from "../hex/layout.ts";
import { checkOrders, emptySlots, ORDER_SLOTS, type Order, type OrderSlots } from "./orders.ts";
import { CORE_GUARDIAN, resolveTurn, type JointStrike, type TurnReport } from "./resolve.ts";
import type { BoardState, Territory } from "./targets.ts";

export const START_TROOPS = 4;
export const PLANNING_MS = 30_000; // LOCKED: shared 30-second planning window
export const RESOLUTION_MS = 9_000; // IMPL: time to play the reveal animation and read the report

export type GamePhase = "planning" | "resolution" | "ended";

export interface GameState {
  players: number;
  totalTurns: number;
  timeScale: number;
  turn: number;
  phase: GamePhase;
  phaseStartedAt: number;
  phaseEndsAt: number;
  territories: Territory[];
  /** Private until resolution. Index = seat. */
  orders: OrderSlots[];
  locked: boolean[];
  departed: boolean[];
  /** Report of the most recently resolved turn (public once resolved). */
  lastReport: TurnReport | null;
  /** Board at the start of the most recently resolved turn, so clients can animate from it. */
  lastBoard: Territory[] | null;
  endReason: "turns" | "players" | null;
}

export type Result = { ok: true } | { ok: false; error: string };

export const layoutOf = (g: GameState): BoardLayout => getLayout(g.players);
export const boardOf = (g: GameState): BoardState => ({ layout: layoutOf(g), territories: g.territories });

export function createGame(players: number, totalTurns: number, now: number, timeScale = 1): GameState {
  const layout = getLayout(players);
  const territories: Territory[] = layout.tiles.map(() => ({ owner: null, troops: 0 }));
  territories[layout.coreId] = { owner: null, troops: CORE_GUARDIAN };
  layout.homes.forEach((h, seat) => (territories[h] = { owner: seat, troops: START_TROOPS }));
  return {
    players,
    totalTurns,
    timeScale,
    turn: 1,
    phase: "planning",
    phaseStartedAt: now,
    phaseEndsAt: now + Math.round(PLANNING_MS * timeScale),
    territories,
    orders: Array.from({ length: players }, emptySlots),
    locked: Array.from({ length: players }, () => false),
    departed: Array.from({ length: players }, () => false),
    lastReport: null,
    lastBoard: null,
    endReason: null,
  };
}

const canPlan = (g: GameState, seat: number): Result => {
  if (g.phase !== "planning") return { ok: false, error: "Orders can only be changed during planning." };
  if (!Number.isInteger(seat) || seat < 0 || seat >= g.players || g.departed[seat])
    return { ok: false, error: "You are not playing in this match." };
  return { ok: true };
};

/** Place, replace or clear (order = null) one of a player's three slots. */
export function setOrder(g: GameState, seat: number, slot: number, order: Order | null): Result {
  const can = canPlan(g, seat);
  if (!can.ok) return can;
  if (!Number.isInteger(slot) || slot < 0 || slot >= ORDER_SLOTS)
    return { ok: false, error: "No such order slot." };
  if (g.locked[seat]) return { ok: false, error: "Unlock your orders to change them." };
  const next = g.orders[seat]!.slice();
  next[slot] = order;
  const check = checkOrders(boardOf(g), seat, next);
  if (!check.ok) return { ok: false, error: check.reason };
  g.orders[seat] = next;
  return { ok: true };
}

export function setLocked(g: GameState, seat: number, locked: boolean): Result {
  const can = canPlan(g, seat);
  if (!can.ok) return can;
  g.locked[seat] = locked;
  return { ok: true };
}

/**
 * Resolves early once every connected, active player has locked (and at least one is connected).
 * Players who are disconnected don't hold the table up: their placed orders still count.
 */
export function maybeResolveEarly(
  g: GameState,
  connected: ReadonlySet<number>,
  now: number,
  jointStrikes?: JointStrike[],
): boolean {
  if (g.phase !== "planning") return false;
  const waiting = [...Array(g.players).keys()].filter((s) => !g.departed[s] && connected.has(s));
  if (waiting.length === 0 || !waiting.every((s) => g.locked[s])) return false;
  resolveNow(g, now, jointStrikes);
  return true;
}

export function resolveNow(g: GameState, now: number, jointStrikes?: JointStrike[]): void {
  if (g.phase !== "planning") return;
  const board = boardOf(g);
  const result = resolveTurn({
    board,
    orders: g.orders,
    active: g.departed.map((d) => !d),
    jointStrikes,
  });
  g.lastBoard = g.territories.map((t) => ({ ...t }));
  g.territories = result.territories;
  g.lastReport = result.report;
  g.orders = Array.from({ length: g.players }, emptySlots);
  g.locked = g.locked.map(() => false);
  g.phase = "resolution";
  g.phaseStartedAt = now;
  g.phaseEndsAt = now + Math.round(RESOLUTION_MS * g.timeScale);
}

/** Applies every transition that is due. Idempotent: safe to call on every alarm and message. */
export function advance(g: GameState, now: number): void {
  for (let guard = 0; guard < 4; guard++) {
    if (g.phase === "planning" && now >= g.phaseEndsAt) resolveNow(g, now);
    else if (g.phase === "resolution" && now >= g.phaseEndsAt) {
      if (g.turn >= g.totalTurns) end(g, now, "turns");
      else {
        g.turn += 1;
        g.phase = "planning";
        g.phaseStartedAt = now;
        g.phaseEndsAt = now + Math.round(PLANNING_MS * g.timeScale);
      }
    } else return;
  }
}

function end(g: GameState, now: number, reason: GameState["endReason"]) {
  g.phase = "ended";
  g.phaseStartedAt = now;
  g.phaseEndsAt = now;
  g.endReason = reason;
  g.orders = Array.from({ length: g.players }, emptySlots);
}

/**
 * A player leaves the match for good (Leave button, or the reconnection grace ran out).
 * IMPL (OPEN-4): their territory except the Home Base turns neutral and empty; a CORE they held
 * returns to its guardian. Their Home Base stays theirs and inert. The match ends if fewer than
 * two players remain.
 */
export function depart(g: GameState, seat: number, now: number): void {
  if (seat < 0 || seat >= g.players || g.departed[seat] || g.phase === "ended") return;
  g.departed[seat] = true;
  g.orders[seat] = emptySlots();
  g.locked[seat] = false;
  const layout = layoutOf(g);
  g.territories.forEach((t, id) => {
    if (t.owner !== seat || layout.tiles[id]!.kind === "home") return;
    g.territories[id] =
      id === layout.coreId ? { owner: null, troops: CORE_GUARDIAN } : { owner: null, troops: 0 };
  });
  if (g.departed.filter((d) => !d).length < 2) end(g, now, "players");
}

export interface Standing {
  seat: number;
  territories: number;
  troops: number;
  holdsCore: boolean;
  departed: boolean;
  rank: number;
}

/**
 * Provisional standings: territories (CORE excluded), then total troops (SPEC §14 tie-breaks).
 * Phase 4 replaces the ranking key with Influence and adds the CORE victory.
 */
export function standings(g: GameState): Standing[] {
  const layout = layoutOf(g);
  const rows: Standing[] = [...Array(g.players).keys()].map((seat) => ({
    seat,
    territories: g.territories.filter((t, id) => t.owner === seat && id !== layout.coreId).length,
    troops: g.territories.reduce((s, t) => s + (t.owner === seat ? t.troops : 0), 0),
    holdsCore: g.territories[layout.coreId]!.owner === seat,
    departed: g.departed[seat]!,
    rank: 0,
  }));
  const key = (r: Standing) => [r.departed ? 1 : 0, -r.territories, -r.troops];
  const sorted = [...rows].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    return ka[0]! - kb[0]! || ka[1]! - kb[1]! || ka[2]! - kb[2]!;
  });
  sorted.forEach((r, i) => {
    const prev = sorted[i - 1];
    r.rank = prev && key(prev).every((v, j) => v === key(r)[j]) ? prev.rank : i + 1;
  });
  return rows;
}
