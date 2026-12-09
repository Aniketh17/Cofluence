import type { ColorId, EmblemId, EventId, MatchConfig, ObjectiveId } from "./constants.ts";

export type PlayerId = string;
export type NodeId = number; // 0..7 outer ring, 8 = CORE

/** presence[node][playerId] = tokens. Missing key = 0. */
export type Presence = Record<PlayerId, number>[];

export type ActionCommand =
  | { kind: "expand"; to: NodeId }
  | { kind: "shift"; from: NodeId; to: NodeId; count: number }
  | { kind: "disrupt"; node: NodeId; target: PlayerId }
  | { kind: "fortify"; node: NodeId };

export type ActionKind = ActionCommand["kind"];

export type Phase =
  "objectives" | "briefing" | "event" | "negotiation" | "actions" | "reveal" | "scoring" | "ended";

export interface ObjectiveProgress {
  pactRounds: number;
  disruptRemovals: number;
  coreScorings: number;
  maxControlled: number;
  /** For achievement objectives: the round in which it was completed. */
  completedRound: number | null;
  /** Final-state objectives are set at final scoring. */
  finalChecked: boolean;
  completed: boolean;
}

export interface PlayerStats {
  actions: Record<ActionKind | "pass", number>;
  failedActions: number;
  tokensRemoved: number;
  tokensLost: number;
  attacksBlocked: number;
  pactsCompleted: number;
  coreScorings: number;
  peakNodes: number;
  influenceByRound: number[];
  nodesByRound: number[];
}

export interface MatchPlayer {
  id: PlayerId;
  name: string;
  color: ColorId;
  emblem: EmblemId;
  seat: number;
  reserve: number;
  influence: number;
  status: "active" | "departed";
  objectiveOptions: [ObjectiveId, ObjectiveId];
  objective: ObjectiveId | null;
  objectiveAuto: boolean;
  progress: ObjectiveProgress;
  beaconStreak: number;
  stats: PlayerStats;
}

export interface PactProposal {
  id: string;
  from: PlayerId;
  to: PlayerId;
  node: NodeId;
  status: "pending" | "accepted" | "rejected" | "cancelled" | "expired";
}

export interface AcceptedPact {
  id: string;
  a: PlayerId;
  b: PlayerId;
  node: NodeId;
}

export interface ActionSlot {
  action: ActionCommand;
  locked: boolean;
}

export type StepOutcome = "success" | "failed" | "blocked" | "pass";

export interface ResolutionStep {
  playerId: PlayerId;
  kind: ActionKind | "pass" | "pactBonus";
  action: ActionCommand | null;
  outcome: StepOutcome;
  reason?: string;
  /** For pact bonus: tokens granted to each partner. */
  bonus?: number;
  partner?: PlayerId;
  /** For DISRUPT blocked by a shield. */
  shieldOwner?: PlayerId;
  /** Tokens placed or moved (for animation). */
  amount?: number;
  presenceAfter: Presence;
}

export interface NodeScore {
  node: NodeId;
  controller: PlayerId | null;
  tied: PlayerId[];
  value: number;
  awards: Record<PlayerId, number>;
}

export interface ScoringSummary {
  round: number;
  nodes: NodeScore[];
  gains: Record<PlayerId, number>;
  underdog: PlayerId[];
  beaconStreaks: Record<PlayerId, number>;
  beaconWinner: PlayerId | null;
}

export interface RoundRecord {
  round: number;
  event: EventId;
  steps: ResolutionStep[];
  scoring: ScoringSummary;
  pacts: AcceptedPact[];
}

export interface MatchState {
  v: 1;
  config: MatchConfig;
  totalRounds: number;
  round: number;
  phase: Phase;
  phaseStartedAt: number;
  phaseEndsAt: number;
  timeScale: number;
  presence: Presence;
  players: MatchPlayer[];
  eventDeck: EventId[];
  event: EventId | null;
  priorityStart: number;
  priorityOrder: PlayerId[];
  proposals: PactProposal[];
  pacts: AcceptedPact[];
  proposalsSent: PlayerId[];
  actions: Record<PlayerId, ActionSlot>;
  recovery: PlayerId[];
  lowestAtRoundStart: PlayerId[];
  lastSteps: ResolutionStep[] | null;
  lastScoring: ScoringSummary | null;
  history: RoundRecord[];
  rng: number;
  pactCounter: number;
  endReason: "beacon" | "rounds" | "players" | null;
}

export interface ResultsPlayer {
  id: PlayerId;
  name: string;
  color: ColorId;
  emblem: EmblemId;
  status: "active" | "departed";
  eligible: boolean;
  boardInfluence: number;
  objective: ObjectiveId | null;
  objectiveAuto: boolean;
  objectiveCompleted: boolean;
  objectiveBonus: number;
  finalInfluence: number;
  rank: number;
  winner: boolean;
  beaconStreak: number;
  nodesControlled: number;
  stats: PlayerStats;
}

export interface MatchResults {
  config: MatchConfig;
  roundsPlayed: number;
  totalRounds: number;
  endReason: "beacon" | "rounds" | "players";
  beaconWinner: PlayerId | null;
  winners: PlayerId[];
  players: ResultsPlayer[];
  finalPresence: Presence;
  highlights: { title: string; text: string; playerId: PlayerId | null }[];
  rounds: { round: number; event: EventId; gains: Record<PlayerId, number> }[];
}
