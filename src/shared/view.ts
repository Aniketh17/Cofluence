/**
 * Per-player views. The server builds one of these for each connected player.
 * Private data (secret objective, own pending action, own PACT proposals) is only ever placed
 * in the view of the player it belongs to.
 */
import type { ColorId, EmblemId, EventId, MatchConfig, ObjectiveId } from "../domain/constants.ts";
import type {
  AcceptedPact,
  ActionSlot,
  MatchResults,
  ObjectiveProgress,
  PactProposal,
  Phase,
  PlayerId,
  Presence,
  ResolutionStep,
  ScoringSummary,
} from "../domain/types.ts";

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

export interface PublicPlayerView {
  id: PlayerId;
  name: string;
  color: ColorId;
  emblem: EmblemId;
  seat: number;
  reserve: number;
  influence: number;
  status: "active" | "departed";
  beaconStreak: number;
  locked: boolean;
  hasObjective: boolean;
  connected: boolean;
  graceUntil: number | null;
}

export interface PrivateMatchView {
  objectiveOptions: [ObjectiveId, ObjectiveId];
  objective: ObjectiveId | null;
  objectiveAuto: boolean;
  progress: ObjectiveProgress;
  progressText: string | null;
  recovery: boolean;
  action: ActionSlot | null;
  proposalSent: boolean;
}

export interface MatchView {
  round: number;
  totalRounds: number;
  phase: Phase;
  phaseStartedAt: number;
  phaseEndsAt: number;
  event: EventId | null;
  pastEvents: EventId[];
  presence: Presence;
  players: PublicPlayerView[];
  priorityOrder: PlayerId[];
  pacts: AcceptedPact[];
  /** only proposals the viewer sent or received */
  proposals: PactProposal[];
  lowestAtRoundStart: PlayerId[];
  lastSteps: ResolutionStep[] | null;
  lastScoring: ScoringSummary | null;
  me: PrivateMatchView | null;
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
