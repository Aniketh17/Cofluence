/**
 * The match state machine for hex conquest. Pure: the room server owns time and sockets and
 * calls these functions; everything here is deterministic given the same inputs.
 *
 *   planning (30 s) ──deadline, or everyone connected has locked──▶ resolution (report shown)
 *        ▲                                                                   │
 *        └──────────────────────── next turn ◀──────────────────────────────┘ … ▶ ended
 *
 * The CORE campaign (SPEC §9) runs at the end of every resolution: Hold 3/3 wins. A match also
 * ends when only one active player remains (forfeit, H-13) or at the turn limit (Influence, §14).
 * PACTs, missions and events (Phase 5) plug into this flow later.
 */
import { getLayout, type BoardLayout } from "../hex/layout.ts";
import { checkOrders, emptySlots, ORDER_SLOTS, type Order, type OrderSlots } from "./orders.ts";
import { CORE_GUARDIAN, resolveTurn, type JointStrike, type TurnReport } from "./resolve.ts";
import { connectedGates, territoryCount, type BoardState, type Territory } from "./targets.ts";

export const CORE_HOLD_TO_WIN = 3;
export const CORE_INFLUENCE = 5;

export const START_TROOPS = 4;
export const PLANNING_MS = 30_000; // LOCKED: shared 30-second planning window
export const RESOLUTION_MS = 9_000; // IMPL: time to play the reveal animation and read the report

export type GamePhase = "planning" | "resolution" | "ended";
export type EndReason = "turns" | "core" | "forfeit" | "players";

/** The CORE's holder and Hold progress (SPEC §9). Hold counts completed turns after the capture. */
export interface CoreState {
  holder: number | null;
  hold: number;
}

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
  core: CoreState;
  /** Set when a turn's resolution decides the match; the match ends when that report has been shown. */
  pendingEnd: EndReason | null;
  endReason: EndReason | null;
  /** Seats that won: the CORE holder, the last active player, or everyone sharing first place. */
  winners: number[];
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
    core: { holder: null, hold: 0 },
    pendingEnd: null,
    endReason: null,
    winners: [],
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
  updateCore(g);
  if (g.core.hold >= CORE_HOLD_TO_WIN) g.pendingEnd = "core";
  g.phase = "resolution";
  g.phaseStartedAt = now;
  g.phaseEndsAt = now + Math.round(RESOLUTION_MS * g.timeScale);
}

/**
 * End-of-turn CORE check (SPEC §9, I-18). The capture turn ends at Hold 0. Each later turn adds 1
 * while the holder keeps the CORE, 9+ territories and a Home Base → Gate chain; otherwise Hold is 0.
 */
export function updateCore(g: GameState): void {
  const board = boardOf(g);
  const holder = g.territories[board.layout.coreId]!.owner;
  if (holder === null) g.core = { holder: null, hold: 0 };
  else if (holder !== g.core.holder) g.core = { holder, hold: 0 };
  else g.core = { holder, hold: holdsChain(board, holder) ? g.core.hold + 1 : 0 };
}

/** The holder's Hold conditions besides owning the CORE: 9+ territories and a connected Gate. */
export const holdsChain = (board: BoardState, seat: number): boolean =>
  territoryCount(board, seat) >= 9 && connectedGates(board, seat).length > 0;

/** Applies every transition that is due. Idempotent: safe to call on every alarm and message. */
export function advance(g: GameState, now: number): void {
  for (let guard = 0; guard < 4; guard++) {
    if (g.phase === "planning" && now >= g.phaseEndsAt) resolveNow(g, now);
    else if (g.phase === "resolution" && now >= g.phaseEndsAt) {
      if (g.pendingEnd) end(g, now, g.pendingEnd);
      else if (g.turn >= g.totalTurns) end(g, now, "turns");
      else {
        g.turn += 1;
        g.phase = "planning";
        g.phaseStartedAt = now;
        g.phaseEndsAt = now + Math.round(PLANNING_MS * g.timeScale);
      }
    } else return;
  }
}

function end(g: GameState, now: number, reason: EndReason) {
  g.pendingEnd = null;
  g.winners =
    reason === "core"
      ? [g.core.holder!]
      : reason === "forfeit"
        ? [g.departed.indexOf(false)]
        : reason === "turns"
          ? standings(g)
              .filter((r) => r.rank === 1 && !r.departed)
              .map((r) => r.seat)
          : [];
  g.phase = "ended";
  g.phaseStartedAt = now;
  g.phaseEndsAt = now;
  g.endReason = reason;
  g.orders = Array.from({ length: g.players }, emptySlots);
}

/**
 * A player leaves the match for good: the Leave button (after a confirmation), or the reconnection
 * grace ran out. This is a forfeit (H-13), never something play can do to a player.
 * Their ordinary territory turns neutral and empty; a CORE they held returns to its guardian.
 * Their Home Base becomes an abandoned landmark: it stays on the map but no longer grows, takes
 * orders or counts for anything. One remaining active player wins by forfeit.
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
  if (g.core.holder === seat) g.core = { holder: null, hold: 0 };
  if (g.pendingEnd === "core" && g.core.hold < CORE_HOLD_TO_WIN) g.pendingEnd = null;
  const active = g.departed.filter((d) => !d).length;
  if (active === 1) end(g, now, "forfeit");
  else if (active === 0) end(g, now, "players");
}

export interface Standing {
  seat: number;
  /** Territories owned, CORE excluded; 0 for a departed player (abandoned Home Base counts for nothing). */
  territories: number;
  troops: number;
  holdsCore: boolean;
  /** SPEC §14: +1 per territory, +5 for the CORE (mission and PACT terms arrive in Phase 5). */
  influence: number;
  departed: boolean;
  winner: boolean;
  rank: number;
}

/** Territory, troop and CORE totals for one seat. A departed seat has none. */
export function seatTotals(
  g: GameState,
  seat: number,
): { territories: number; troops: number; holdsCore: boolean } {
  if (g.departed[seat]) return { territories: 0, troops: 0, holdsCore: false };
  const board = boardOf(g);
  return {
    territories: territoryCount(board, seat),
    troops: g.territories.reduce((s, t) => s + (t.owner === seat ? t.troops : 0), 0),
    holdsCore: g.territories[board.layout.coreId]!.owner === seat,
  };
}

/**
 * Standings (SPEC §14, I-20): a CORE or forfeit winner ranks first alone; everyone else by
 * Influence, then territories, then troops; exact equals share a rank; departed players rank last.
 */
export function standings(g: GameState): Standing[] {
  const decided =
    g.endReason === "core" || g.endReason === "forfeit" ? new Set(g.winners) : new Set<number>();
  const rows: Standing[] = [...Array(g.players).keys()].map((seat) => {
    const t = seatTotals(g, seat);
    return {
      seat,
      ...t,
      influence: t.territories + (t.holdsCore ? CORE_INFLUENCE : 0),
      departed: g.departed[seat]!,
      winner: false,
      rank: 0,
    };
  });
  const key = (r: Standing) => [
    r.departed ? 1 : 0,
    decided.has(r.seat) ? 0 : 1,
    -r.influence,
    -r.territories,
    -r.troops,
  ];
  const sorted = [...rows].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i]! - kb[i]!;
    return a.seat - b.seat;
  });
  sorted.forEach((r, i) => {
    const prev = sorted[i - 1];
    r.rank = prev && key(prev).every((v, j) => v === key(r)[j]) ? prev.rank : i + 1;
  });
  for (const r of rows) r.winner = g.phase === "ended" && g.winners.includes(r.seat);
  return rows;
}
