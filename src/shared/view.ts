/**
 * Per-player views. The server builds one for each connected player.
 *
 * Privacy rule: a player's orders are placed only in that player's own view (`me.orders`).
 * Other players see only whether a rival has locked. Orders become public only through the
 * turn report, after the turn has been resolved.
 */
import type { ColorId, EmblemId, MatchConfig } from "../domain/constants.ts";
import type { CoreState, EndReason, GamePhase } from "../domain/conquest/game.ts";
import type { OrderSlots } from "../domain/conquest/orders.ts";
import type { TurnReport } from "../domain/conquest/resolve.ts";
import type { Territory } from "../domain/conquest/targets.ts";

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
  /** SPEC §14 Influence so far. */
  influence: number;
}

export interface MatchView {
  /** Number of seats: selects the board layout. */
  players: number;
  turn: number;
  totalTurns: number;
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
  /** Only the viewer's own private data. */
  me: { seat: number; orders: OrderSlots; locked: boolean } | null;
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
  influence: number;
  departed: boolean;
  winner: boolean;
  rank: number;
}

export interface MatchResults {
  players: number;
  turnsPlayed: number;
  totalTurns: number;
  endReason: EndReason;
  standings: StandingView[];
  core: CoreState;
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
  config: MatchConfig;
  serverNow: number;
  members: MemberView[];
  minPlayers: number;
  maxPlayers: number;
  match: MatchView | null;
  rematch: RematchView | null;
  results: MatchResults | null;
}
