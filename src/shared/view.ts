/**
 * Per-player views. The server builds one for each connected player.
 *
 * Privacy rule: a player's orders are placed only in that player's own view (`me.orders`).
 * Other players see only whether a rival has locked. Orders become public only through the
 * turn report, after the turn has been resolved.
 *
 * Also private: a player's secret mission (revealed on the results screen),
 * and PACT proposals and accepted Joint Strikes (only the two players involved see them; the
 * outcome is public at the reveal). Truces and Betrayal markers are public.
 */
import type { ColorId, EmblemId } from "../domain/constants.ts";
import type { CoreState, EndReason, GamePhase, MatchEvent } from "../domain/conquest/game.ts";
import type { OrderSlots } from "../domain/conquest/orders.ts";
import type { JointStrike, TurnReport } from "../domain/conquest/resolve.ts";
import type { MissionId } from "../domain/conquest/missions.ts";
import type { PactProposal, PactReport, Truce } from "../domain/conquest/pacts.ts";
import type { Territory } from "../domain/conquest/targets.ts";
import type { BoardVersion } from "../domain/hex/layout.ts";
import type { EventId } from "../domain/conquest/events.ts";

export type PlayerId = string;

export interface MemberView {
  id: PlayerId;
  name: string;
  color: ColorId;
  emblem: EmblemId;
  ready: boolean;
  connected: boolean;
  graceUntil: number | null;
  isHost: boolean;
  joinedAt: number;
}

export interface SeatView {
  seat: number;
  id: PlayerId;
  name: string;
  color: ColorId;
  emblem: EmblemId;
  status: "active" | "departed";
  /** Public: whether this player has locked their orders this turn (never what they are). */
  locked: boolean;
  connected: boolean;
  graceUntil: number | null;
  /** CORE excluded; 0 once departed (the abandoned Home Base counts for nothing). */
  territories: number;
  troops: number;
  /** Public Betrayal marker: shown for 3 turns after breaking a Truce. */
  traitor: boolean;
}

/** The viewer's own secret mission. */
export interface MyMission {
  offered: MissionId[];
  chosen: MissionId | null;
  /** Progress toward the chosen (or each offered) mission, capped at its target. */
  progress: Record<string, number>;
  completedTurn: number | null;
}

/** The viewer's own PACT business this turn. */
export interface MyPacts {
  /** Proposals the viewer sent or received that are still open. */
  proposals: PactProposal[];
  /** The viewer's accepted Pincer this turn, if any (its `lead` takes the target). */
  joint: JointStrike | null;
  /**
   * Pincer readiness, shared only between the two partners (§A7): whether each has a valid ATTACK
   * order on the target right now. Never the troop count or any other order. Null without a Pincer.
   */
  pincerReady: { me: boolean; partner: boolean } | null;
}

export interface MatchView {
  /** Number of seats: selects the board layout. */
  players: number;
  /** Board and rules version: 2 = Contested Gates; 1 = a match started before the redesign. */
  boardVersion: BoardVersion;
  /** Seats in this turn's seating ring (active when the turn began): Pincer eligibility (§A7). */
  ring: boolean[];
  /** Which of the 12 rotations or mirrorings the map is drawn in (H-22; presentation only). */
  orientation: number;
  /** This turn's public event (SPEC §12), or null. The rest of the deck is never sent. */
  event: EventId | null;
  /** Next turn's event, revealed with the turn report (§8 step 9); null until then. */
  nextEvent: EventId | null;
  turn: number;
  phase: GamePhase;
  phaseStartedAt: number;
  phaseEndsAt: number;
  territories: Territory[];
  seats: SeatView[];
  /** Public after resolution: what happened last turn, and the board it started from. */
  lastReport: TurnReport | null;
  lastBoard: Territory[] | null;
  /** Public CORE tracker: holder and Hold progress (0–3). */
  core: CoreState;
  /** Set during the resolution that decided the match ("core" or "forfeit"); the match ends after it. */
  pendingEnd: EndReason | null;
  /** Public: Truces in force this turn. */
  truces: Truce[];
  /** Public PACT news from the last resolved turn: Pincer outcomes and betrayals. */
  lastPacts: PactReport | null;
  /** Public: the draw vote in progress (§4): who proposed it and each seat's answer so far. */
  draw: { by: number; votes: (boolean | null)[] } | null;
  /** Only the viewer's own private data. */
  me: {
    seat: number;
    orders: OrderSlots;
    locked: boolean;
    mission: MyMission;
    /** True when the viewer's mission was completed in the last resolved turn. */
    missionJustDone: boolean;
    pacts: MyPacts;
    /** First turn on which the viewer may propose a draw (after a rejected one: 3 turns later). */
    drawAllowedFrom: number;
  } | null;
}

export interface StandingView {
  seat: number;
  id: PlayerId;
  name: string;
  color: ColorId;
  emblem: EmblemId;
  territories: number;
  troops: number;
  holdsCore: boolean;
  /** Pincers supported that captured their target (+1 troop each). */
  pincerWins: number;
  /** Truces betrayed (public Betrayal markers). */
  betrayals: number;
  /** The secret mission, revealed on the results screen. */
  mission: MissionId | null;
  missionDone: boolean;
  departed: boolean;
  winner: boolean;
}

export interface MatchResults {
  players: number;
  boardVersion: BoardVersion;
  orientation: number;
  turnsPlayed: number;
  endReason: EndReason;
  /** Informational statistics per seat, in seat order. They never decide the winner. */
  standings: StandingView[];
  core: CoreState;
  /** On a CORE victory: the winner's usable Gate joined to their Home Base at the end. */
  coreGate: number | null;
  /** On a CORE victory: the unbroken route of the winner's territory, Home Base first, to that Gate. */
  coreRoute: number[];
  /** On a CORE victory: the winner's territory count at the end (9 or more). */
  coreTerritories: number | null;
  /** Public match timeline (each player's mission completion is revealed here). */
  timeline: MatchEvent[];
  board: Territory[];
}

export interface RematchView {
  endsAt: number;
  yes: number;
  no: number;
  eligible: number;
  myVote: boolean | null;
}

export interface RoomView {
  code: string;
  you: PlayerId;
  hostId: PlayerId;
  stage: "lobby" | "match" | "results";
  serverNow: number;
  members: MemberView[];
  minPlayers: number;
  maxPlayers: number;
  match: MatchView | null;
  rematch: RematchView | null;
  results: MatchResults | null;
}
