import {
  BEACON_STREAK_TO_WIN,
  CORE,
  EVENT_IDS,
  MATCH_CONFIGS,
  OBJECTIVE_IDS,
  OBJECTIVE_REWARD,
  PHASE_MS,
  START_PRESENCE,
  TOTAL_PRESENCE,
  type ColorId,
  type EmblemId,
  type MatchConfig,
  type ObjectiveId,
} from "./constants.ts";
import { Rng } from "./rng.ts";
import {
  add,
  at,
  controlledNodes,
  controller,
  emptyPresence,
  isValidNode,
  nodesWithPresence,
} from "./board.ts";
import { checkAction } from "./actions.ts";
import { resolveRound } from "./resolve.ts";
import { scorePhase } from "./scoring.ts";
import { achievementMet, emptyProgress, finalStateMet, isFinalStateObjective } from "./objectives.ts";
import type {
  ActionCommand,
  MatchPlayer,
  MatchResults,
  MatchState,
  NodeId,
  Phase,
  PlayerId,
  PlayerStats,
  ResultsPlayer,
} from "./types.ts";

export type Result = { ok: true } | { ok: false; error: string };
const OK: Result = { ok: true };
const err = (error: string): Result => ({ ok: false, error });

export interface NewMatchPlayer {
  id: PlayerId;
  name: string;
  color: ColorId;
  emblem: EmblemId;
}

/**
 * D-05 balanced start: players are spaced as evenly as possible around the 8-node ring
 * (positions floor(i*8/n)), then the whole layout gets a uniformly random rotation and reflection,
 * and players are shuffled across the positions. Six players leave two opposite nodes empty;
 * seven leave one empty; eight fill the ring.
 */
export function startingNodes(n: number, rng: Rng): NodeId[] {
  const rot = rng.int(8);
  const reflect = rng.bool();
  return Array.from({ length: n }, (_, i) => {
    const base = Math.floor((i * 8) / n);
    const q = reflect ? (8 - base) % 8 : base;
    return (q + rot) % 8;
  });
}

function emptyStats(): PlayerStats {
  return {
    actions: { expand: 0, shift: 0, disrupt: 0, fortify: 0, pass: 0 },
    failedActions: 0,
    tokensRemoved: 0,
    tokensLost: 0,
    attacksBlocked: 0,
    pactsCompleted: 0,
    coreScorings: 0,
    peakNodes: 0,
    influenceByRound: [],
    nodesByRound: [],
  };
}

export function phaseDuration(phase: Phase, scale: number): number {
  if (phase === "ended") return 0;
  return Math.round(PHASE_MS[phase] * scale);
}

export function createMatch(
  input: NewMatchPlayer[],
  config: MatchConfig,
  seed: number,
  now: number,
  timeScale = 1,
): MatchState {
  const rng = new Rng(seed);
  const totalRounds = MATCH_CONFIGS[config].rounds;
  const presence = emptyPresence();
  const starts = startingNodes(input.length, rng);
  const order = rng.shuffle(input.map((_, i) => i));
  const players: MatchPlayer[] = input.map((pl, seat) => {
    const node = starts[order.indexOf(seat)]!;
    add(presence, node, pl.id, START_PRESENCE);
    const opts = rng.shuffle(OBJECTIVE_IDS).slice(0, 2) as [ObjectiveId, ObjectiveId];
    return {
      id: pl.id,
      name: pl.name,
      color: pl.color,
      emblem: pl.emblem,
      seat,
      reserve: TOTAL_PRESENCE - START_PRESENCE,
      influence: 0,
      status: "active",
      objectiveOptions: opts,
      objective: null,
      objectiveAuto: false,
      progress: emptyProgress(),
      beaconStreak: 0,
      stats: emptyStats(),
    };
  });
  const state: MatchState = {
    v: 1,
    config,
    totalRounds,
    round: 0,
    phase: "objectives",
    phaseStartedAt: now,
    phaseEndsAt: now + phaseDuration("objectives", timeScale),
    timeScale,
    presence,
    players,
    eventDeck: rng.shuffle(EVENT_IDS).slice(0, totalRounds),
    event: null,
    priorityStart: rng.int(players.length),
    priorityOrder: [],
    proposals: [],
    pacts: [],
    proposalsSent: [],
    actions: {},
    recovery: [],
    lowestAtRoundStart: [],
    lastSteps: null,
    lastScoring: null,
    history: [],
    rng: rng.state,
    pactCounter: 0,
    endReason: null,
  };
  return state;
}

export const getPlayer = (s: MatchState, pid: PlayerId) => s.players.find((p) => p.id === pid);
export const activePlayers = (s: MatchState) => s.players.filter((p) => p.status === "active");
const isActive = (s: MatchState, pid: PlayerId) => getPlayer(s, pid)?.status === "active";

function withRng<T>(s: MatchState, fn: (r: Rng) => T): T {
  const r = new Rng(s.rng);
  const out = fn(r);
  s.rng = r.state;
  return out;
}

function setPhase(s: MatchState, phase: Phase, now: number) {
  s.phase = phase;
  s.phaseStartedAt = now;
  s.phaseEndsAt = now + phaseDuration(phase, s.timeScale);
}

/** D-12 rotating priority: random starting seat, advancing one seat per round; departed players skipped. */
export function priorityFor(s: MatchState, round: number): PlayerId[] {
  const n = s.players.length;
  const start = (s.priorityStart + round - 1) % n;
  const out: PlayerId[] = [];
  for (let i = 0; i < n; i++) {
    const p = s.players[(start + i) % n]!;
    if (p.status === "active") out.push(p.id);
  }
  return out;
}

function startRound(s: MatchState, round: number, now: number) {
  s.round = round;
  s.event = s.eventDeck[round - 1] ?? null;
  const active = activePlayers(s);
  const low = Math.min(...active.map((p) => p.influence));
  s.lowestAtRoundStart = active.filter((p) => p.influence === low).map((p) => p.id);
  s.priorityOrder = priorityFor(s, round);
  s.proposals = [];
  s.pacts = [];
  s.proposalsSent = [];
  s.actions = {};
  s.recovery = [];
  s.lastSteps = null;
  s.lastScoring = null;
  setPhase(s, "event", now);
}

function recordAchievements(s: MatchState) {
  for (const p of s.players) {
    if (!p.objective || p.progress.completed || isFinalStateObjective(p.objective)) continue;
    if (achievementMet(p.objective, p.progress)) {
      p.progress.completed = true;
      p.progress.completedRound = s.round;
    }
  }
}

function enterReveal(s: MatchState, now: number) {
  const priority = s.priorityOrder.filter((pid) => isActive(s, pid));
  const actions: Record<PlayerId, ActionCommand | null> = {};
  for (const pid of priority) {
    const slot = s.actions[pid];
    actions[pid] = slot && slot.locked ? slot.action : null; // D-08: unlocked = pass
  }
  const reserves: Record<PlayerId, number> = {};
  for (const p of s.players) reserves[p.id] = p.reserve;
  const out = resolveRound({
    presence: s.presence,
    reserves,
    actions,
    priority,
    event: s.event,
    recovery: new Set(s.recovery),
    pacts: s.pacts.filter((pc) => isActive(s, pc.a) && isActive(s, pc.b)),
  });
  s.presence = out.presence;
  for (const p of s.players) p.reserve = out.reserves[p.id] ?? p.reserve;
  for (const step of out.steps) {
    const p = getPlayer(s, step.playerId);
    if (!p) continue;
    if (step.kind === "pactBonus") continue;
    p.stats.actions[step.kind]++;
    if (step.outcome === "failed") p.stats.failedActions++;
    if (step.kind === "disrupt" && step.outcome === "success" && step.action?.kind === "disrupt") {
      const t = getPlayer(s, step.action.target);
      if (t) t.stats.tokensLost++;
    }
  }
  for (const [pid, n] of Object.entries(out.removals)) {
    const p = getPlayer(s, pid)!;
    p.stats.tokensRemoved += n;
    p.progress.disruptRemovals += n;
  }
  for (const [pid, n] of Object.entries(out.blocks)) getPlayer(s, pid)!.stats.attacksBlocked += n;
  for (const pid of out.pactSuccess) {
    const p = getPlayer(s, pid)!;
    p.stats.pactsCompleted++;
    p.progress.pactRounds++; // at most one PACT per player per round → distinct rounds
  }
  s.lastSteps = out.steps;
  recordAchievements(s);
  setPhase(s, "reveal", now);
}

function enterScoring(s: MatchState, now: number) {
  const res = scorePhase(
    s.presence,
    s.event,
    s.lowestAtRoundStart.filter((pid) => isActive(s, pid)),
  );
  let beaconWinner: PlayerId | null = null;
  const streaks: Record<PlayerId, number> = {};
  for (const p of s.players) {
    if (p.status !== "active") {
      p.beaconStreak = 0;
      continue;
    }
    p.influence += res.gains[p.id] ?? 0;
    const owned = controlledNodes(s.presence, p.id);
    const core = owned.includes(CORE);
    if (core) {
      p.progress.coreScorings++;
      p.stats.coreScorings++;
    }
    p.progress.maxControlled = Math.max(p.progress.maxControlled, owned.length);
    p.stats.peakNodes = Math.max(p.stats.peakNodes, owned.length);
    p.stats.influenceByRound.push(p.influence);
    p.stats.nodesByRound.push(owned.length);
    // APPROVED Beacon: sole CORE + at least two outer nodes, three consecutive scoring phases.
    const outer = owned.filter((n) => n !== CORE).length;
    p.beaconStreak = core && outer >= 2 ? p.beaconStreak + 1 : 0;
    streaks[p.id] = p.beaconStreak;
    if (p.beaconStreak >= BEACON_STREAK_TO_WIN) beaconWinner = p.id;
  }
  recordAchievements(s);
  s.lastScoring = {
    round: s.round,
    nodes: res.nodes,
    gains: res.gains,
    underdog: res.underdog,
    beaconStreaks: streaks,
    beaconWinner,
  };
  s.history.push({
    round: s.round,
    event: s.event!,
    steps: s.lastSteps ?? [],
    scoring: s.lastScoring,
    pacts: s.pacts,
  });
  setPhase(s, "scoring", now);
}

/** Final-state objective checks run once, at the match's final scoring (D-14 processing order). */
function endMatch(s: MatchState, reason: "beacon" | "rounds" | "players", now: number) {
  for (const p of s.players) {
    if (p.status !== "active" || !p.objective || !isFinalStateObjective(p.objective)) continue;
    p.progress.finalChecked = true;
    if (finalStateMet(p.objective, s.presence, p.id)) {
      p.progress.completed = true;
      p.progress.completedRound = s.round;
    }
  }
  s.endReason = reason;
  s.phase = "ended";
  s.phaseStartedAt = now;
  s.phaseEndsAt = now;
}

function exitPhase(s: MatchState, now: number) {
  switch (s.phase) {
    case "objectives":
      withRng(s, (r) => {
        for (const p of s.players) {
          if (!p.objective) {
            // D-09: no choice in time → random one of the two offered options.
            p.objective = r.pick(p.objectiveOptions);
            p.objectiveAuto = true;
          }
        }
      });
      setPhase(s, "briefing", now);
      return;
    case "briefing":
      startRound(s, 1, now);
      return;
    case "event":
      setPhase(s, "negotiation", now);
      return;
    case "negotiation":
      for (const pr of s.proposals) if (pr.status === "pending") pr.status = "expired";
      // D-01: recovery status is fixed at the start of action selection.
      s.recovery = activePlayers(s)
        .filter((p) => controlledNodes(s.presence, p.id).length === 0)
        .map((p) => p.id);
      setPhase(s, "actions", now);
      return;
    case "actions":
      enterReveal(s, now);
      return;
    case "reveal":
      enterScoring(s, now);
      return;
    case "scoring":
      if (s.lastScoring?.beaconWinner) endMatch(s, "beacon", now);
      else if (s.round >= s.totalRounds) endMatch(s, "rounds", now);
      else if (activePlayers(s).length < 2) endMatch(s, "players", now);
      else startRound(s, s.round + 1, now);
      return;
    case "ended":
      return;
  }
}

/**
 * Advance through every phase whose deadline has passed. Idempotent: calling it again with the
 * same `now` does nothing, so a retried alarm can never score a phase twice.
 */
export function advance(s: MatchState, now: number): Phase[] {
  const entered: Phase[] = [];
  let guard = 0;
  while (s.phase !== "ended" && now >= s.phaseEndsAt && guard++ < 64) {
    exitPhase(s, now);
    entered.push(s.phase);
  }
  return entered;
}

/** End a phase early when nobody is left to act (objective picks all made / all connected players locked). */
export function maybeEarlyAdvance(s: MatchState, now: number, connected: ReadonlySet<PlayerId>): boolean {
  const active = activePlayers(s);
  let done = false;
  if (s.phase === "objectives") done = active.every((p) => p.objective !== null);
  else if (s.phase === "actions") {
    const waiting = active.filter((p) => connected.has(p.id));
    done = waiting.length > 0 && waiting.every((p) => s.actions[p.id]?.locked);
  }
  if (done && now < s.phaseEndsAt) {
    s.phaseEndsAt = now;
    return true;
  }
  return false;
}

// ───────────────────────────── Commands ─────────────────────────────

export function chooseObjective(s: MatchState, pid: PlayerId, obj: ObjectiveId): Result {
  const p = getPlayer(s, pid);
  if (!p || p.status !== "active") return err("You are not in this match.");
  if (s.phase !== "objectives") return err("Objective selection has closed.");
  if (!p.objectiveOptions.includes(obj)) return err("That objective was not offered to you.");
  p.objective = obj;
  p.objectiveAuto = false;
  return OK;
}

const inAcceptedPact = (s: MatchState, pid: PlayerId) => s.pacts.some((pc) => pc.a === pid || pc.b === pid);

export function proposePact(s: MatchState, pid: PlayerId, to: PlayerId, node: NodeId): Result {
  if (s.phase !== "negotiation") return err("PACTs can only be proposed during negotiation.");
  if (!isActive(s, pid)) return err("You are not in this match.");
  if (!isActive(s, to) || to === pid) return err("Choose another active player.");
  if (!isValidNode(node)) return err("Choose a node.");
  if (s.proposalsSent.includes(pid)) return err("You have already sent your PACT proposal this round.");
  if (inAcceptedPact(s, pid)) return err("You are already in a PACT this round.");
  if (inAcceptedPact(s, to)) return err("That player is already in a PACT this round.");
  s.pactCounter++;
  s.proposals.push({ id: `pact-${s.round}-${s.pactCounter}`, from: pid, to, node, status: "pending" });
  s.proposalsSent.push(pid);
  return OK;
}

export function respondPact(s: MatchState, pid: PlayerId, proposalId: string, accept: boolean): Result {
  if (s.phase !== "negotiation") return err("Negotiation is over.");
  const pr = s.proposals.find((x) => x.id === proposalId);
  if (!pr || pr.to !== pid) return err("Proposal not found.");
  if (pr.status !== "pending") return err("That proposal is no longer open.");
  if (!accept) {
    pr.status = "rejected";
    return OK;
  }
  if (!isActive(s, pr.from)) {
    pr.status = "cancelled";
    return err("That player has left.");
  }
  if (inAcceptedPact(s, pid) || inAcceptedPact(s, pr.from)) {
    pr.status = "cancelled";
    return err("One of you is already in a PACT.");
  }
  pr.status = "accepted";
  s.pacts.push({ id: pr.id, a: pr.from, b: pr.to, node: pr.node });
  // D-12: one accepted PACT per player per round → close every other open proposal involving either partner.
  for (const other of s.proposals) {
    if (other.status !== "pending") continue;
    if ([other.from, other.to].some((x) => x === pr.from || x === pr.to)) other.status = "cancelled";
  }
  return OK;
}

export function cancelPact(s: MatchState, pid: PlayerId, proposalId: string): Result {
  const pr = s.proposals.find((x) => x.id === proposalId);
  if (!pr || pr.from !== pid) return err("Proposal not found.");
  if (pr.status !== "pending") return err("That proposal is no longer open.");
  pr.status = "cancelled";
  return OK;
}

export function setAction(s: MatchState, pid: PlayerId, action: ActionCommand | null): Result {
  if (s.phase !== "actions") return err("Actions can only be chosen during the action phase.");
  const p = getPlayer(s, pid);
  if (!p || p.status !== "active") return err("You are not in this match.");
  if (action === null) {
    delete s.actions[pid];
    return OK;
  }
  if (action.kind === "disrupt" && !isActive(s, action.target)) return err("Choose an active opponent.");
  const c = checkAction(s.presence, pid, p.reserve, action, {
    event: s.event,
    recovery: s.recovery.includes(pid),
  });
  if (!c.ok) return err(c.reason);
  s.actions[pid] = { action, locked: false };
  return OK;
}

export function setLock(s: MatchState, pid: PlayerId, locked: boolean): Result {
  if (s.phase !== "actions") return err("The action phase is over.");
  const slot = s.actions[pid];
  if (!slot) return err("Choose an action first.");
  slot.locked = locked;
  return OK;
}

/** APPROVED departure: Presence removed (returned to reserve), score kept, not eligible to win. */
export function departPlayer(s: MatchState, pid: PlayerId, now: number): Result {
  const p = getPlayer(s, pid);
  if (!p || p.status === "departed") return err("Not an active player.");
  p.status = "departed";
  p.beaconStreak = 0;
  for (let n = 0; n < s.presence.length; n++) {
    const k = at(s.presence, n, pid);
    if (k > 0) {
      add(s.presence, n, pid, -k);
      p.reserve += k;
    }
  }
  delete s.actions[pid];
  for (const pr of s.proposals)
    if (pr.status === "pending" && (pr.from === pid || pr.to === pid)) pr.status = "cancelled";
  if (s.phase !== "ended" && activePlayers(s).length < 2) endMatch(s, "players", now);
  return OK;
}

// ───────────────────────────── Results ─────────────────────────────

export function computeResults(s: MatchState): MatchResults {
  const players: ResultsPlayer[] = s.players.map((p) => {
    const bonus = p.progress.completed ? OBJECTIVE_REWARD : 0;
    return {
      id: p.id,
      name: p.name,
      color: p.color,
      emblem: p.emblem,
      status: p.status,
      eligible: p.status === "active",
      boardInfluence: p.influence,
      objective: p.objective,
      objectiveAuto: p.objectiveAuto,
      objectiveCompleted: p.progress.completed,
      objectiveBonus: bonus,
      finalInfluence: p.influence + bonus,
      rank: 0,
      winner: false,
      beaconStreak: p.beaconStreak,
      nodesControlled: controlledNodes(s.presence, p.id).length,
      stats: p.stats,
    };
  });
  const beaconWinner = s.endReason === "beacon" ? (s.lastScoring?.beaconWinner ?? null) : null;
  const eligible = players.filter((p) => p.eligible);
  let winners: PlayerId[];
  if (beaconWinner) winners = [beaconWinner];
  else {
    const top = Math.max(...eligible.map((p) => p.finalInfluence));
    winners = eligible.filter((p) => p.finalInfluence === top).map((p) => p.id);
  }
  const sortKey = (p: ResultsPlayer) =>
    (winners.includes(p.id) ? 1e6 : 0) + (p.eligible ? 1e4 : 0) + p.finalInfluence;
  players.sort((a, b) => sortKey(b) - sortKey(a) || a.name.localeCompare(b.name));
  let rank = 0;
  let prev: number | null = null;
  players.forEach((p, i) => {
    const k = sortKey(p);
    if (k !== prev) rank = i + 1;
    prev = k;
    p.rank = rank;
    p.winner = winners.includes(p.id);
  });
  return {
    config: s.config,
    roundsPlayed: s.round,
    totalRounds: s.totalRounds,
    endReason: s.endReason ?? "rounds",
    beaconWinner,
    winners,
    players,
    finalPresence: s.presence,
    highlights: highlights(s, players),
    rounds: s.history.map((h) => ({ round: h.round, event: h.event, gains: h.scoring.gains })),
  };
}

function highlights(s: MatchState, players: ResultsPlayer[]): MatchResults["highlights"] {
  const out: MatchResults["highlights"] = [];
  const best = <T>(arr: T[], f: (x: T) => number) =>
    arr.reduce<{ x: T | null; v: number }>((acc, x) => (f(x) > acc.v ? { x, v: f(x) } : acc), {
      x: null,
      v: 0,
    });

  let big = { pid: "", round: 0, gain: 0 };
  for (const h of s.history)
    for (const [pid, g] of Object.entries(h.scoring.gains))
      if (g > big.gain) big = { pid, round: h.round, gain: g };
  const name = (pid: string) => players.find((p) => p.id === pid)?.name ?? "Someone";
  if (big.gain > 0)
    out.push({
      title: "Biggest round",
      text: `${name(big.pid)} scored +${big.gain} in Round ${big.round}.`,
      playerId: big.pid,
    });

  const core = best(players, (p) => p.stats.coreScorings);
  if (core.x)
    out.push({
      title: "CORE keeper",
      text: `${core.x.name} held the CORE for ${core.v} scoring phase${core.v === 1 ? "" : "s"}.`,
      playerId: core.x.id,
    });
  const dis = best(players, (p) => p.stats.tokensRemoved);
  if (dis.x)
    out.push({
      title: "Most disruptive",
      text: `${dis.x.name} knocked out ${dis.v} opponent Presence.`,
      playerId: dis.x.id,
    });
  const wall = best(players, (p) => p.stats.attacksBlocked);
  if (wall.x)
    out.push({
      title: "Iron wall",
      text: `${wall.x.name} blocked ${wall.v} attack${wall.v === 1 ? "" : "s"} with FORTIFY.`,
      playerId: wall.x.id,
    });
  const ally = best(players, (p) => p.stats.pactsCompleted);
  if (ally.x)
    out.push({
      title: "Best ally",
      text: `${ally.x.name} completed ${ally.v} PACT${ally.v === 1 ? "" : "s"}.`,
      playerId: ally.x.id,
    });
  const wide = best(players, (p) => p.stats.peakNodes);
  if (wide.x)
    out.push({
      title: "Widest reach",
      text: `${wide.x.name} controlled ${wide.v} nodes at once.`,
      playerId: wide.x.id,
    });
  const net = best(players, (p) => nodesWithPresence(s.presence, p.id).length);
  if (net.x && net.v >= 3)
    out.push({
      title: "Everywhere at once",
      text: `${net.x.name} finished present on ${net.v} nodes.`,
      playerId: net.x.id,
    });
  return out;
}

/** Owner of the CORE right now (for UI convenience). */
export const coreOwner = (s: MatchState) => controller(s.presence, CORE);
