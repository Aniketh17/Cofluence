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
 * Secret missions (§11) and PACTs (§10) settle after the CORE check, in the SPEC §8 order.
 * Events (§12): the deck is dealt at the start; each turn's event is part of the start-of-turn board,
 * and the next one is revealed with the turn report (§8 step 9). The deck itself stays private.
 */
import { BOARD_VERSION, getLayout, type BoardLayout, type BoardVersion } from "../hex/layout.ts";
import { checkOrders, emptySlots, ORDER_SLOTS, type Order, type OrderSlots } from "./orders.ts";
import { CORE_GUARDIAN, resolveTurn, type JointStrike, type TurnReport } from "./resolve.ts";
import { qualification, territoryCount, type BoardState, type Territory } from "./targets.ts";
import {
  dealMissions,
  missionComplete,
  newMissionState,
  recordTurn,
  MISSION_INFLUENCE,
  MISSION_TROOPS,
  type MissionState,
} from "./missions.ts";
import {
  dropSeat,
  newPactState,
  pactInfluence,
  propose,
  respond,
  settleTurn,
  withdraw,
  type PactContext,
  type PactKind,
  type PactReport,
  type PactState,
} from "./pacts.ts";
import { MAX_TROOPS } from "./targets.ts";
import { CORE_TREMOR_GUARDIAN, dealEvents, eventOfTurn, type EventId } from "./events.ts";

export const CORE_HOLD_TO_WIN = 3;
export const CORE_INFLUENCE = 5;

export const START_TROOPS = 4;
/** Troops on each player's own Gate at the start (G-3). Free Gates start neutral and empty. */
export const GATE_START_TROOPS = 2;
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
  /**
   * Board and rules version (layout.ts). Absent in a match stored before the Contested Gates
   * redesign: that match keeps the legacy board and rules until it ends.
   */
  boardVersion?: BoardVersion;
  /**
   * Seats active at the start of the current turn: the seating ring for Pincer eligibility, fixed
   * for the whole turn (§A7). Absent in older stored matches (then: everyone not departed).
   */
  turnActive?: boolean[];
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
  /** Secret missions per seat (private until the results). */
  missions: MissionState[];
  pacts: PactState;
  /** Public PACT news from the most recently resolved turn. */
  lastPacts: PactReport | null;
  /** Seats that completed their mission in the most recently resolved turn (each sees only their own). */
  lastMissionDone: number[];
  /** The event deck: entry i is turn i + 2's event. Private: only the current and next are shown. */
  events: EventId[];
}

export type Result = { ok: true } | { ok: false; error: string };

export const versionOf = (g: GameState): BoardVersion => g.boardVersion ?? 1;
export const layoutOf = (g: GameState): BoardLayout => getLayout(g.players, versionOf(g));
export const boardOf = (g: GameState): BoardState => ({
  layout: layoutOf(g),
  territories: g.territories,
  turn: g.turn,
  event: currentEvent(g),
});

/** This turn's public event, or null (turn 1, or a game stored before events existed). */
export const currentEvent = (g: GameState): EventId | null => eventOfTurn(g.events ?? [], g.turn);

/**
 * The event revealed with the turn report (§8 step 9): next turn's, once this turn has resolved
 * and another turn follows. Null otherwise, so the deck is never shown early.
 */
export function nextEvent(g: GameState): EventId | null {
  if (g.phase !== "resolution" || g.pendingEnd || g.turn >= g.totalTurns) return null;
  return eventOfTurn(g.events ?? [], g.turn + 1);
}

/** Start-of-turn effects that are visible on the board: Core Tremor's guardian of 4. */
function applyTurnStart(g: GameState) {
  const core = layoutOf(g).coreId;
  if (currentEvent(g) === "coreTremor" && g.territories[core]!.owner === null)
    g.territories[core] = { owner: null, troops: CORE_TREMOR_GUARDIAN };
}

/** Small deterministic generator, so a game created without a random source is reproducible. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `rand` deals the secret missions and then the event deck; the server passes a real random source. */
export function createGame(
  players: number,
  totalTurns: number,
  now: number,
  timeScale = 1,
  rand: () => number = seeded(now),
): GameState {
  const layout = getLayout(players, BOARD_VERSION);
  const territories: Territory[] = layout.tiles.map(() => ({ owner: null, troops: 0 }));
  territories[layout.coreId] = { owner: null, troops: CORE_GUARDIAN };
  layout.homes.forEach((h, seat) => (territories[h] = { owner: seat, troops: START_TROOPS }));
  // G-3: each player starts holding the Gate of their own region (Free Gates stay neutral).
  layout.gates.forEach((gate, i) => {
    const origin = layout.gateOrigin[i];
    if (origin !== null && origin !== undefined)
      territories[gate] = { owner: origin, troops: GATE_START_TROOPS };
  });
  const missions = dealMissions(players, rand).map((offered) => newMissionState(offered));
  return {
    players,
    boardVersion: BOARD_VERSION,
    turnActive: Array.from({ length: players }, () => true),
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
    missions,
    pacts: newPactState(players),
    lastPacts: null,
    lastMissionDone: [],
    events: dealEvents(totalTurns, rand),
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

/**
 * A player picks one of their two dealt missions. The choice is private and final. It is open from
 * the start of the match; anyone who hasn't chosen when turn 1 resolves keeps the first (I-23).
 */
export function chooseMission(g: GameState, seat: number, index: number): Result {
  if (g.phase === "ended" || !Number.isInteger(seat) || seat < 0 || seat >= g.players || g.departed[seat])
    return { ok: false, error: "You are not playing in this match." };
  const m = g.missions[seat]!;
  if (m.chosen !== null) return { ok: false, error: "Your mission is already chosen." };
  const id = m.offered[index];
  if (index !== 0 && index !== 1) return { ok: false, error: "Choose one of your two missions." };
  if (!id) return { ok: false, error: "Choose one of your two missions." };
  m.chosen = id;
  return { ok: true };
}

/** The seating ring for Pincer eligibility this turn (§A7): fixed at the start of the turn. */
export const turnRing = (g: GameState): boolean[] => g.turnActive ?? g.departed.map((d) => !d);

const pactCtx = (g: GameState): PactContext => ({
  board: boardOf(g),
  turn: g.turn,
  players: g.players,
  active: g.departed.map((d) => !d),
  ring: turnRing(g),
});
const toResult = (err: string | null): Result => (err ? { ok: false, error: err } : { ok: true });

/**
 * Propose a Pincer (with a target and a lead, §A7) or a Truce to another player, during planning.
 * The lead defaults to the proposer (G-7).
 */
export function proposePact(
  g: GameState,
  seat: number,
  kind: PactKind,
  to: number,
  target: number | null,
  lead?: number,
): Result {
  const can = canPlan(g, seat);
  if (!can.ok) return can;
  return toResult(propose(g.pacts, pactCtx(g), seat, kind, to, target, lead));
}

/**
 * Whether each partner of `seat`'s Pincer has a valid ATTACK on its target right now (§A7). Orders
 * are checked when placed and the board doesn't change during planning, so a placed ATTACK on the
 * target is a valid one. Shared only between the two partners; null without a Pincer.
 */
export function pincerReadiness(g: GameState, seat: number): { me: boolean; partner: boolean } | null {
  const js = g.pacts.joint.find((j) => j.proposer === seat || j.partner === seat);
  if (!js) return null;
  const partner = js.proposer === seat ? js.partner : js.proposer;
  const ready = (s: number) =>
    !g.departed[s] && (g.orders[s] ?? []).some((o) => o?.kind === "attack" && o.to === js.target);
  return { me: ready(seat), partner: ready(partner) };
}

/** Accept or decline a proposal addressed to this player, during planning. */
export function answerPact(g: GameState, seat: number, id: number, accept: boolean): Result {
  const can = canPlan(g, seat);
  if (!can.ok) return can;
  return toResult(respond(g.pacts, pactCtx(g), seat, id, accept));
}

/** Withdraw an unanswered proposal. */
export function withdrawPact(g: GameState, seat: number, id: number): Result {
  const can = canPlan(g, seat);
  if (!can.ok) return can;
  return toResult(withdraw(g.pacts, seat, id));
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
  const active = g.departed.map((d) => !d);
  const result = resolveTurn({
    board,
    orders: g.orders,
    active,
    jointStrikes: jointStrikes ?? g.pacts.joint,
  });
  g.lastBoard = g.territories.map((t) => ({ ...t }));
  g.territories = result.territories;
  g.lastReport = result.report;
  g.orders = Array.from({ length: g.players }, emptySlots);
  g.locked = g.locked.map(() => false);
  // §8 step 7: the CORE.
  updateCore(g);
  if (g.core.hold >= CORE_HOLD_TO_WIN) g.pendingEnd = "core";
  // §8 step 8: missions. Anyone who has not chosen by the end of turn 1 keeps the first (I-23).
  for (const m of g.missions) if (m.chosen === null && m.offered[0]) m.chosen = m.offered[0];
  recordTurn(g.missions, result.report, g.lastBoard, boardOf(g), active);
  g.lastMissionDone = [];
  g.missions.forEach((m, seat) => {
    if (!active[seat] || !m.chosen || m.completedTurn !== null || !missionComplete(m.chosen, m.stats)) return;
    m.completedTurn = g.turn;
    const home = g.territories[layoutOf(g).homes[seat]!]!;
    home.troops = Math.min(MAX_TROOPS, home.troops + MISSION_TROOPS);
    g.lastMissionDone.push(seat);
  });
  // §8 step 9: PACT outcomes and timers.
  g.lastPacts = settleTurn(g.pacts, result.report.battles, g.turn);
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

/**
 * The holder's Hold conditions besides owning the CORE (§A3, G-9): 9+ territories and an eligible
 * Gate (owned, usable, connected to the Home Base). A failed condition resets Hold to 0.
 */
export const holdsChain = (board: BoardState, seat: number): boolean => qualification(board, seat).qualified;

/** Applies every transition that is due. Idempotent: safe to call on every alarm and message. */
export function advance(g: GameState, now: number): void {
  for (let guard = 0; guard < 4; guard++) {
    if (g.phase === "planning" && now >= g.phaseEndsAt) resolveNow(g, now);
    else if (g.phase === "resolution" && now >= g.phaseEndsAt) {
      if (g.pendingEnd) end(g, now, g.pendingEnd);
      else if (g.turn >= g.totalTurns) end(g, now, "turns");
      else {
        g.turn += 1;
        g.turnActive = g.departed.map((d) => !d);
        applyTurnStart(g);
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
      id === layout.coreId
        ? {
            owner: null,
            troops:
              currentEvent(g) === "coreTremor" && g.phase === "planning"
                ? CORE_TREMOR_GUARDIAN
                : CORE_GUARDIAN,
          }
        : { owner: null, troops: 0 };
  });
  if (g.core.holder === seat) g.core = { holder: null, hold: 0 };
  dropSeat(g.pacts, seat, g.turn);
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
  /** SPEC §14: +1 per territory, +5 for the CORE, +3 for the mission, +2 per Pincer supporter win, −2 per betrayal. */
  influence: number;
  /** The mission term alone (secret until the results, I-24). */
  missionInfluence: number;
  /** The PACT terms alone (public). */
  pactInfluence: number;
  /** Pincers this seat supported that captured their target (+2 each). */
  pincerWins: number;
  /** Truces this seat betrayed (−2 each). */
  betrayals: number;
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
    const departed = g.departed[seat]!;
    const missionInf = !departed && g.missions[seat]?.completedTurn != null ? MISSION_INFLUENCE : 0;
    const pactInf = departed ? 0 : pactInfluence(g.pacts, seat);
    return {
      seat,
      ...t,
      influence: t.territories + (t.holdsCore ? CORE_INFLUENCE : 0) + missionInf + pactInf,
      missionInfluence: missionInf,
      pactInfluence: pactInf,
      pincerWins: departed ? 0 : (g.pacts.partnerWins[seat] ?? 0),
      betrayals: departed ? 0 : g.pacts.betrayals.filter((b) => b.seat === seat).length,
      departed,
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
