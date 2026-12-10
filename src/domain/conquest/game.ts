/**
 * The match state machine for hex conquest. Pure: the room server owns time and sockets and
 * calls these functions; everything here is deterministic given the same inputs.
 *
 *   planning (60 s) ──deadline, or everyone connected has locked──▶ resolution (report shown)
 *        ▲                                                                   │
 *        └──────────────────────── next turn ◀──────────────────────────────┘ … ▶ ended
 *
 * Matches have no turn limit (FINAL LOCK §1). The only competitive win is the CORE (§2): it runs at
 * the end of every resolution, and Hold 3/3 wins. A match also ends when only one active player
 * remains (forfeit, H-13), when every active player accepts a draw (§4), or when everyone has left.
 * Secret missions (§11) and PACTs (§10) settle after the CORE check, in the SPEC §8 order.
 * Events (§12, FINAL LOCK §8): the deck is dealt in cycles of all 19 from the match's seed and
 * extended as the match goes on; each turn's event is part of the start-of-turn board, and the next
 * one is revealed with the turn report (§8 step 9). The deck itself stays private.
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
  MISSION_TROOPS,
  type MissionState,
} from "./missions.ts";
import {
  dropSeat,
  leadOf,
  newPactState,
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
import { CORE_TREMOR_GUARDIAN, eventOfTurn, extendDeck, seededRandom, type EventId } from "./events.ts";

export const CORE_HOLD_TO_WIN = 3;
/** Troops a successful Pincer's supporter gains on their Home Base, up to MAX_TROOPS (FINAL LOCK §6). */
export const PINCER_SUPPORT_TROOPS = 1;
/** Turns a player waits after their draw proposal is rejected or expires before proposing again (§4). */
export const DRAW_COOLDOWN_TURNS = 3;
/** Most timeline entries kept per match (storage bound). */
export const LOG_LIMIT = 400;

export const START_TROOPS = 4;
/** Troops on each player's own Gate at the start (G-3). Free Gates start neutral and empty. */
export const GATE_START_TROOPS = 2;
export const PLANNING_MS = 60_000; // shared 60-second planning window (H-44; was 30 s)
export const RESOLUTION_MS = 9_000; // IMPL: time to play the reveal animation and read the report

export type GamePhase = "planning" | "resolution" | "ended";
/**
 * core: Hold 3/3 at the CORE. forfeit: one active player left. draw: every active player agreed.
 * players: everyone left (abandoned, no winner).
 */
export type EndReason = "core" | "forfeit" | "draw" | "players";

/** A draw vote in progress (§4). It lasts until the end of the planning phase it was proposed in. */
export interface DrawVote {
  by: number;
  turn: number;
  /** Per seat: true accepted, false declined, null not answered (departed seats are ignored). */
  votes: (boolean | null)[];
}

/** One line of the public match timeline shown on the Results screen. */
export type MatchEvent =
  | { turn: number; kind: "event"; event: EventId }
  | { turn: number; kind: "gate"; seat: number; from: number | null; tile: number }
  | { turn: number; kind: "core-capture"; seat: number; from: number | null }
  | { turn: number; kind: "core-hold"; seat: number; hold: number }
  | { turn: number; kind: "core-reset"; seat: number }
  | { turn: number; kind: "pincer"; lead: number; supporter: number; tile: number }
  | { turn: number; kind: "betrayal"; seat: number; against: number }
  | { turn: number; kind: "mission"; seat: number }
  | { turn: number; kind: "depart"; seat: number }
  | { turn: number; kind: "draw-rejected"; seat: number };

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
  /** Seed of the event deck's cycles (absent in older stored matches: 0). */
  eventSeed?: number;
  /** The draw vote in progress, if any. */
  draw?: DrawVote | null;
  /** Per seat: the first turn on which they may propose a draw again. */
  drawAllowedFrom?: number[];
  /** Public match timeline (missions are hidden from it until the results). */
  log?: MatchEvent[];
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
  if (g.phase !== "resolution" || g.pendingEnd) return null;
  return eventOfTurn(g.events ?? [], g.turn + 1);
}

/** Start-of-turn effects that are visible on the board: Core Tremor's guardian of 4. */
function applyTurnStart(g: GameState) {
  const core = layoutOf(g).coreId;
  if (currentEvent(g) === "coreTremor" && g.territories[core]!.owner === null)
    g.territories[core] = { owner: null, troops: CORE_TREMOR_GUARDIAN };
}

/** Small deterministic generator, so a game created without a random source is reproducible. */
const seeded = seededRandom;

/**
 * `rand` deals the secret missions and then seeds the event deck; the server passes a real random
 * source. There is no turn limit: the match runs until the CORE is won, a forfeit, a draw or
 * everyone leaving.
 */
export function createGame(
  players: number,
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
  const eventSeed = Math.floor(rand() * 2 ** 32) >>> 0;
  const events: EventId[] = [];
  extendDeck(events, eventSeed, 2);
  return {
    players,
    boardVersion: BOARD_VERSION,
    turnActive: Array.from({ length: players }, () => true),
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
    events,
    eventSeed,
    draw: null,
    drawAllowedFrom: Array.from({ length: players }, () => 1),
    log: [],
  };
}

const logEvent = (g: GameState, e: MatchEvent) => {
  const log = (g.log ??= []);
  log.push(e);
  if (log.length > LOG_LIMIT) log.splice(0, log.length - LOG_LIMIT);
};

// --- Draw vote (FINAL LOCK §4) ----------------------------------------------------------------

const activeSeats = (g: GameState) => [...Array(g.players).keys()].filter((s) => !g.departed[s]);

/** Whether a seat may propose a draw now, or why not. */
export function drawProblem(g: GameState, seat: number): string | null {
  if (g.phase !== "planning") return "A draw can only be proposed during planning.";
  if (!Number.isInteger(seat) || seat < 0 || seat >= g.players || g.departed[seat])
    return "You are not playing in this match.";
  if (g.draw) return "A draw vote is already open.";
  const from = g.drawAllowedFrom?.[seat] ?? 1;
  if (g.turn < from) return `You can propose a draw again on turn ${from}.`;
  return null;
}

/** Propose a draw. The proposer's own vote is yes; every other active player must accept. */
export function proposeDraw(g: GameState, seat: number, now: number): Result {
  const p = drawProblem(g, seat);
  if (p) return { ok: false, error: p };
  g.draw = { by: seat, turn: g.turn, votes: Array.from({ length: g.players }, (_, s) => (s === seat ? true : null)) };
  settleDraw(g, now);
  return { ok: true };
}

/** Accept or decline the open draw vote. One decline ends the vote; the match continues. */
export function voteDraw(g: GameState, seat: number, accept: boolean, now: number): Result {
  if (!g.draw || g.phase !== "planning") return { ok: false, error: "There is no draw vote open." };
  if (!Number.isInteger(seat) || seat < 0 || seat >= g.players || g.departed[seat])
    return { ok: false, error: "You are not playing in this match." };
  if (g.draw.votes[seat] !== null) return { ok: false, error: "You have already answered." };
  g.draw.votes[seat] = accept;
  settleDraw(g, now);
  return { ok: true };
}

/** Rejected (or expired) draws put the proposer on cooldown; a unanimous one ends the match. */
function settleDraw(g: GameState, now: number, expired = false) {
  const d = g.draw;
  if (!d) return;
  const seats = activeSeats(g);
  if (seats.some((s) => d.votes[s] === false) || expired) {
    g.draw = null;
    (g.drawAllowedFrom ??= Array.from({ length: g.players }, () => 1))[d.by] = g.turn + DRAW_COOLDOWN_TURNS;
    logEvent(g, { turn: g.turn, kind: "draw-rejected", seat: d.by });
    return;
  }
  if (seats.length >= 2 && seats.every((s) => d.votes[s] === true)) {
    g.draw = null;
    end(g, now, "draw");
  }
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
  // An unanswered draw vote expires with the planning phase (§4).
  if (g.draw) settleDraw(g, now, true);
  const board = boardOf(g);
  const coreBefore = { ...g.core };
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
  // Timeline: Gates and the CORE changing hands.
  const layout = layoutOf(g);
  for (const b of result.report.battles) {
    if (b.captor === null) continue;
    const kind = layout.tiles[b.target]!.kind;
    if (kind === "gate") logEvent(g, { turn: g.turn, kind: "gate", seat: b.captor, from: b.defender, tile: b.target });
    if (kind === "core") logEvent(g, { turn: g.turn, kind: "core-capture", seat: b.captor, from: b.defender });
  }
  for (const c of result.report.conquests)
    if (c.winner !== null && layout.tiles[c.target]!.kind === "gate")
      logEvent(g, { turn: g.turn, kind: "gate", seat: c.winner, from: null, tile: c.target });
  // §8 step 7: the CORE.
  updateCore(g);
  if (g.core.holder !== null && g.core.holder === coreBefore.holder) {
    if (g.core.hold > 0) logEvent(g, { turn: g.turn, kind: "core-hold", seat: g.core.holder, hold: g.core.hold });
    else if (coreBefore.hold > 0) logEvent(g, { turn: g.turn, kind: "core-reset", seat: g.core.holder });
  }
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
    logEvent(g, { turn: g.turn, kind: "mission", seat });
  });
  // §8 step 9: PACT outcomes and timers. A successful Pincer's supporter gains +1 troop at home.
  g.lastPacts = settleTurn(g.pacts, result.report.battles, g.turn);
  for (const j of g.lastPacts.joint) {
    if (j.outcome !== "captured") continue;
    const lead = leadOf(j);
    const supporter = lead === j.proposer ? j.partner : j.proposer;
    logEvent(g, { turn: g.turn, kind: "pincer", lead, supporter, tile: j.target });
    if (g.departed[supporter]) continue;
    const home = g.territories[layout.homes[supporter]!]!;
    if (home.owner === supporter) home.troops = Math.min(MAX_TROOPS, home.troops + PINCER_SUPPORT_TROOPS);
  }
  for (const b of g.lastPacts.betrayals) logEvent(g, { turn: g.turn, kind: "betrayal", seat: b.seat, against: b.against });
  // The deck always covers the next turn, so it can be revealed with this report.
  extendDeck(g.events, g.eventSeed ?? 0, g.turn + 1);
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
      else {
        g.turn += 1;
        g.turnActive = g.departed.map((d) => !d);
        extendDeck(g.events, g.eventSeed ?? 0, g.turn + 1);
        applyTurnStart(g);
        const ev = currentEvent(g);
        if (ev) logEvent(g, { turn: g.turn, kind: "event", event: ev });
        g.phase = "planning";
        g.phaseStartedAt = now;
        g.phaseEndsAt = now + Math.round(PLANNING_MS * g.timeScale);
      }
    } else return;
  }
}

function end(g: GameState, now: number, reason: EndReason) {
  g.pendingEnd = null;
  // The CORE is the only competitive win; a forfeit leaves the last player standing (§2, §4).
  g.winners = reason === "core" ? [g.core.holder!] : reason === "forfeit" ? [g.departed.indexOf(false)] : [];
  g.draw = null;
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
  logEvent(g, { turn: g.turn, kind: "depart", seat });
  const active = g.departed.filter((d) => !d).length;
  if (active === 1) return end(g, now, "forfeit");
  if (active === 0) return end(g, now, "players");
  // A draw vote: the proposer leaving cancels it; otherwise the remaining players may now all agree.
  if (g.draw?.by === seat) g.draw = null;
  else if (g.draw) settleDraw(g, now);
}

/** Informational per-seat statistics for the results (FINAL LOCK §3: never decide a winner). */
export interface SeatStats {
  seat: number;
  /** Territories owned, CORE excluded; 0 for a departed player (abandoned Home Base counts for nothing). */
  territories: number;
  troops: number;
  holdsCore: boolean;
  /** Pincers this seat supported that captured their target (+1 troop each). */
  pincerWins: number;
  /** Truces this seat betrayed. */
  betrayals: number;
  departed: boolean;
  winner: boolean;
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

/** Per-seat statistics, in seat order. There is no ranking: only the CORE (or a forfeit) wins. */
export function seatStats(g: GameState): SeatStats[] {
  return [...Array(g.players).keys()].map((seat) => {
    const departed = g.departed[seat]!;
    return {
      seat,
      ...seatTotals(g, seat),
      pincerWins: departed ? 0 : (g.pacts.partnerWins[seat] ?? 0),
      betrayals: g.pacts.betrayals.filter((b) => b.seat === seat).length,
      departed,
      winner: g.phase === "ended" && g.winners.includes(seat),
    };
  });
}
