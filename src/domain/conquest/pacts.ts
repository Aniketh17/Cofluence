/**
 * PACTs (SPEC §10): Joint Strike and Truce. A PACT never adds orders and never moves troops by
 * itself: Joint Strike partners still place their own ATTACK on the target, and a Truce is a
 * public promise the server does not enforce (breaking it is a public Betrayal).
 */
import type { BattleReport, JointStrike } from "./resolve.ts";
import { validTargets, type BoardState } from "./targets.ts";

export type PactKind = "joint" | "truce";

export const PARTNER_INFLUENCE = 2;
export const BETRAYAL_INFLUENCE = -2;
/** A Truce covers the turn it is accepted and the next one (2 turns, I-25). */
export const TRUCE_TURNS = 2;
/** A Betrayal marker shows for 3 turns after the betrayal (SPEC §10). */
export const BETRAYAL_MARK_TURNS = 3;
/** Pending proposals a player may have out at once (anti-spam, IMPL). */
export const MAX_PENDING = 3;

export interface PactProposal {
  id: number;
  kind: PactKind;
  from: number;
  to: number;
  /** Joint Strike target; null for a Truce. */
  target: number | null;
}

export interface Truce {
  a: number;
  b: number;
  /** First and last turn covered, inclusive. */
  from: number;
  until: number;
}

export interface Betrayal {
  seat: number;
  against: number;
  turn: number;
}

export interface PactState {
  nextId: number;
  /** Proposals waiting for an answer this turn. They expire when the turn resolves. */
  proposals: PactProposal[];
  /** Joint Strikes accepted this turn (private to the two partners until the reveal). */
  joint: JointStrike[];
  /** Truces ever accepted; one is in force while from ≤ turn ≤ until (public). */
  truces: Truce[];
  /** Turn of the last accepted Joint Strike per unordered pair, key "a-b" with a < b. */
  lastJoint: Record<string, number>;
  betrayals: Betrayal[];
  /** Joint Strikes joined as the partner that captured their target, per seat (+2 Influence each). */
  partnerWins: number[];
}

export type JointOutcome = "captured" | "failed" | "partner-missing" | "proposer-missing" | "both-missing";

export interface JointReport extends JointStrike {
  outcome: JointOutcome;
}

/** Public PACT news from a resolved turn. */
export interface PactReport {
  joint: JointReport[];
  betrayals: Betrayal[];
}

export const newPactState = (players: number): PactState => ({
  nextId: 1,
  proposals: [],
  joint: [],
  truces: [],
  lastJoint: {},
  betrayals: [],
  partnerWins: Array.from({ length: players }, () => 0),
});

const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

export const truceInForce = (p: PactState, a: number, b: number, turn: number): Truce | undefined =>
  p.truces.find(
    (t) => ((t.a === a && t.b === b) || (t.a === b && t.b === a)) && t.from <= turn && turn <= t.until,
  );

const acceptedTruceThisTurn = (p: PactState, seat: number, turn: number) =>
  p.truces.some((t) => t.from === turn && (t.a === seat || t.b === seat));

const inJointThisTurn = (p: PactState, seat: number) =>
  p.joint.some((j) => j.proposer === seat || j.partner === seat);

export interface PactContext {
  board: BoardState;
  turn: number;
  players: number;
  active: readonly boolean[];
}

/** Why a Joint Strike target can't be proposed, or null if it can. */
export function jointTargetProblem(
  ctx: PactContext,
  from: number,
  to: number,
  target: number,
): string | null {
  const { layout, territories } = ctx.board;
  if (!Number.isInteger(target) || target < 0 || target >= layout.tiles.length) return "No such territory.";
  if (target === layout.coreId) return "A Joint Strike can never target the CORE.";
  if (layout.tiles[target]!.kind === "home") return "Home Bases can never be attacked.";
  const owner = territories[target]!.owner;
  if (owner === null) return "A Joint Strike targets an enemy territory, not neutral land.";
  if (owner === from || owner === to) return "The target must belong to a third player.";
  if (!validTargets(ctx.board, from, "attack").includes(target))
    return "You must be able to attack the target yourself.";
  return null;
}

/** Why `from` can't propose this PACT now, or null if they can. */
export function proposalProblem(
  p: PactState,
  ctx: PactContext,
  from: number,
  kind: PactKind,
  to: number,
  target: number | null,
): string | null {
  if (!Number.isInteger(to) || to < 0 || to >= ctx.players || !ctx.active[to])
    return "That player is not in the match.";
  if (to === from) return "A PACT needs another player.";
  if (p.proposals.filter((x) => x.from === from).length >= MAX_PENDING)
    return `You can have at most ${MAX_PENDING} proposals waiting.`;
  if (p.proposals.some((x) => x.from === from && x.to === to && x.kind === kind))
    return "You already proposed that to this player.";
  if (kind === "truce") {
    if (truceInForce(p, from, to, ctx.turn)) return "You already have a Truce with this player.";
    if (acceptedTruceThisTurn(p, from, ctx.turn)) return "You already made a Truce this turn.";
    if (acceptedTruceThisTurn(p, to, ctx.turn)) return "That player already made a Truce this turn.";
    return null;
  }
  if (ctx.active.filter(Boolean).length < 3) return "A Joint Strike needs a third player to target.";
  if (target === null) return "Choose the enemy territory to strike.";
  if (inJointThisTurn(p, from)) return "You already have a Joint Strike this turn.";
  if (inJointThisTurn(p, to)) return "That player already has a Joint Strike this turn.";
  if (p.lastJoint[pairKey(from, to)] === ctx.turn - 1)
    return "The same pair can't make a Joint Strike two turns in a row.";
  return jointTargetProblem(ctx, from, to, target);
}

/** Adds a proposal. Returns the error, or null on success. */
export function propose(
  p: PactState,
  ctx: PactContext,
  from: number,
  kind: PactKind,
  to: number,
  target: number | null,
): string | null {
  const why = proposalProblem(p, ctx, from, kind, to, kind === "joint" ? target : null);
  if (why) return why;
  p.proposals.push({ id: p.nextId++, kind, from, to, target: kind === "joint" ? target : null });
  return null;
}

/** The addressee answers. On accept, the limits are checked again: they may have changed. */
export function respond(
  p: PactState,
  ctx: PactContext,
  seat: number,
  id: number,
  accept: boolean,
): string | null {
  const prop = p.proposals.find((x) => x.id === id);
  if (!prop || prop.to !== seat) return "That proposal is no longer open.";
  p.proposals = p.proposals.filter((x) => x.id !== id);
  if (!accept) return null;
  // Re-check as if the proposer asked now (without counting this proposal as a duplicate).
  const why = proposalProblem(p, ctx, prop.from, prop.kind, prop.to, prop.target);
  if (why) return why;
  if (prop.kind === "truce") {
    p.truces.push({ a: prop.from, b: prop.to, from: ctx.turn, until: ctx.turn + TRUCE_TURNS - 1 });
    // One accepted Truce per player per turn: other Truce offers to or from either are void.
    p.proposals = p.proposals.filter(
      (x) => x.kind !== "truce" || ![x.from, x.to].some((s) => s === prop.from || s === prop.to),
    );
  } else {
    p.joint.push({ proposer: prop.from, partner: prop.to, target: prop.target! });
    p.lastJoint[pairKey(prop.from, prop.to)] = ctx.turn;
    p.proposals = p.proposals.filter(
      (x) => x.kind !== "joint" || ![x.from, x.to].some((s) => s === prop.from || s === prop.to),
    );
  }
  return null;
}

/** The proposer withdraws a proposal that has not been answered. */
export function withdraw(p: PactState, seat: number, id: number): string | null {
  const prop = p.proposals.find((x) => x.id === id);
  if (!prop || prop.from !== seat) return "That proposal is no longer open.";
  p.proposals = p.proposals.filter((x) => x.id !== id);
  return null;
}

/**
 * After a turn resolves: Joint Strike outcomes and partner credit, Truce betrayals, then clear the
 * turn's proposals and strikes. `battles` is the resolved turn's report.
 */
export function settleTurn(p: PactState, battles: readonly BattleReport[], turn: number): PactReport {
  const report: PactReport = { joint: [], betrayals: [] };
  for (const js of p.joint) {
    const b = battles.find((x) => x.target === js.target);
    const attacked = (seat: number) => !!b?.sides.some((s) => s.seats.includes(seat));
    const combined = b?.sides.find((s) => s.seats.length === 2 && s.seats[0] === js.proposer);
    let outcome: JointOutcome;
    if (combined) outcome = b!.captor === js.proposer ? "captured" : "failed";
    else if (!attacked(js.proposer) && !attacked(js.partner)) outcome = "both-missing";
    else outcome = attacked(js.proposer) ? "partner-missing" : "proposer-missing";
    if (outcome === "captured") p.partnerWins[js.partner] = (p.partnerWins[js.partner] ?? 0) + 1;
    report.joint.push({ ...js, outcome });
  }
  // Betrayal: attacking a territory owned by a Truce partner while the Truce is in force.
  for (const t of p.truces.filter((x) => x.from <= turn && turn <= x.until)) {
    for (const [seat, against] of [
      [t.a, t.b],
      [t.b, t.a],
    ] as const) {
      const betrayed = battles.some(
        (b) => b.defender === against && b.sides.some((s) => s.seats.includes(seat)),
      );
      if (betrayed) report.betrayals.push({ seat, against, turn });
    }
    // A broken Truce ends at once.
    if (report.betrayals.some((x) => x.turn === turn && [t.a, t.b].includes(x.seat))) t.until = turn;
  }
  p.betrayals.push(...report.betrayals);
  p.proposals = [];
  p.joint = [];
  return report;
}

/** A departing player's proposals and strikes are dropped and their Truces end. */
export function dropSeat(p: PactState, seat: number, turn: number): void {
  p.proposals = p.proposals.filter((x) => x.from !== seat && x.to !== seat);
  p.joint = p.joint.filter((j) => j.proposer !== seat && j.partner !== seat);
  for (const t of p.truces) if ((t.a === seat || t.b === seat) && t.until >= turn) t.until = turn - 1;
}

/** PACT terms of Influence (SPEC §14): +2 per Joint Strike won as the partner, −2 per betrayal. */
export const pactInfluence = (p: PactState, seat: number): number =>
  PARTNER_INFLUENCE * (p.partnerWins[seat] ?? 0) +
  BETRAYAL_INFLUENCE * p.betrayals.filter((b) => b.seat === seat).length;

/** Seats wearing a Betrayal marker on this turn. */
export const markedTraitors = (p: PactState, turn: number): number[] => [
  ...new Set(
    p.betrayals.filter((b) => turn > b.turn && turn <= b.turn + BETRAYAL_MARK_TURNS).map((b) => b.seat),
  ),
];
