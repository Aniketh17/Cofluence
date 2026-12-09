/**
 * Strategy profiles for the balance simulation (spec §17). These are NOT part of the product
 * (owner decision D-04: no bots in the live game); they exist only to exercise the rules engine.
 */
import { CORE, NODE_COUNT } from "./constants.ts";
import { at, controlOf, controlledNodes, controller, neighbors } from "./board.ts";
import {
  disruptNodes,
  disruptTargets,
  expandTargets,
  fortifyNodes,
  maxShiftCount,
  shiftDestinations,
  shiftSources,
  type ActionContext,
} from "./actions.ts";
import type { Rng } from "./rng.ts";
import type { ActionCommand, MatchState, NodeId, PlayerId } from "./types.ts";

export type Strategy =
  "aggressive" | "expansion" | "coreRush" | "defensive" | "diplomatic" | "objective" | "balanced";

export const STRATEGIES: Strategy[] = [
  "aggressive",
  "expansion",
  "coreRush",
  "defensive",
  "diplomatic",
  "objective",
  "balanced",
];

interface Candidate {
  action: ActionCommand;
  score: number;
}

function nodeWorth(n: NodeId) {
  return n === CORE ? 2 : 1;
}

/** Enumerate every currently-legal action with a heuristic score for the given strategy. */
export function chooseAction(s: MatchState, pid: PlayerId, strat: Strategy, rng: Rng): ActionCommand | null {
  const me = s.players.find((p) => p.id === pid)!;
  const ctx: ActionContext = { event: s.event, recovery: s.recovery.includes(pid) };
  const p = s.presence;
  const cands: Candidate[] = [];
  const myPact = s.pacts.find((pc) => pc.a === pid || pc.b === pid);
  // the leading rival; ties are broken at random so no seat is singled out
  const rivals = s.players.filter((x) => x.id !== pid && x.status === "active");
  const top = rivals.reduce((m, x) => Math.max(m, x.influence), -1);
  const leaders = rivals.filter((x) => x.influence === top);
  const leader = top > 0 && leaders.length ? rng.pick(leaders) : undefined;
  const w = weights(strat, s, pid);

  for (const to of expandTargets(p, pid, me.reserve, ctx)) {
    const c = controlOf(p, to);
    const mine = at(p, to, pid);
    let score = 1;
    if (c.kind === "neutral") score += 3 * w.grab;
    else if (c.kind === "contested") score += 2.5 * w.grab;
    else if (c.by !== pid) score += (c.level < mine + 2 ? 3 : 1) * w.attack;
    else score += 0.4;
    score *= nodeWorth(to) === 2 ? w.core : 1;
    if (myPact && myPact.node === to) score += 4 * w.pact;
    cands.push({ action: { kind: "expand", to }, score });
  }
  for (const from of shiftSources(p, pid, ctx)) {
    for (const to of shiftDestinations(p, pid, from, ctx)) {
      const max = maxShiftCount(p, pid, from, to, ctx);
      for (let count = 1; count <= max; count++) {
        const c = controlOf(p, to);
        const after = at(p, to, pid) + count;
        let score = 0.5;
        if (c.kind === "neutral") score += 2 * w.grab;
        else if (c.kind === "contested" || (c.kind === "controlled" && c.by !== pid && after > c.level))
          score += 2.5 * w.attack;
        // keep source safe
        const left = at(p, from, pid) - count;
        const srcRival = Math.max(
          0,
          ...Object.entries(p[from]!)
            .filter(([k]) => k !== pid)
            .map(([, v]) => v),
        );
        if (left <= srcRival) score -= 2;
        score *= to === CORE ? w.core : 1;
        if (myPact && myPact.node === to) score += 4 * w.pact;
        cands.push({ action: { kind: "shift", from, to, count }, score });
      }
    }
  }
  for (const node of disruptNodes(p, pid)) {
    for (const target of disruptTargets(p, pid, node)) {
      const ctl = controller(p, node);
      let score = 1.5 * w.disrupt;
      if (ctl === target) score += 1.5;
      if (leader && target === leader.id) score += 1 * w.disrupt;
      if (node === CORE) score += 1;
      cands.push({ action: { kind: "disrupt", node, target }, score });
    }
  }
  for (const node of fortifyNodes(p, pid)) {
    const threatened = Object.keys(p[node]!).some((k) => k !== pid);
    let score = 0.3 + (threatened ? 2 * w.defend : 0.2 * w.defend);
    if (controller(p, node) === pid) score += nodeWorth(node) * 0.5 * w.defend;
    cands.push({ action: { kind: "fortify", node }, score });
  }
  if (cands.length === 0) return null;
  for (const c of cands) c.score += rng.next() * 1.2; // noise for variety
  cands.sort((a, b) => b.score - a.score);
  return cands[0]!.action;
}

function weights(strat: Strategy, s: MatchState, pid: PlayerId) {
  const base = { grab: 1, attack: 1, disrupt: 1, defend: 1, core: 1, pact: 1 };
  const me = s.players.find((p) => p.id === pid)!;
  switch (strat) {
    case "aggressive":
      return { ...base, disrupt: 2.4, attack: 1.6, defend: 0.4 };
    case "expansion":
      return { ...base, grab: 1.8, disrupt: 0.5, core: 0.7 };
    case "coreRush":
      return { ...base, core: 2.6, attack: 1.3 };
    case "defensive":
      return { ...base, defend: 2.2, disrupt: 0.6 };
    case "diplomatic":
      return { ...base, pact: 2.5 };
    case "objective": {
      const o = me.objective;
      if (o === "disruptor") return { ...base, disrupt: 2.6 };
      if (o === "centralist") return { ...base, core: 2.6 };
      if (o === "networker") return { ...base, grab: 2.2, attack: 0.8 };
      if (o === "diplomat") return { ...base, pact: 3 };
      if (o === "conqueror" || o === "stronghold") return { ...base, grab: 1.6, defend: 1.4 };
      return base;
    }
    case "balanced": {
      const lead = Math.max(...s.players.map((p) => p.influence));
      return me.influence >= lead ? { ...base, defend: 1.6 } : { ...base, attack: 1.5, disrupt: 1.4 };
    }
  }
}

/** Diplomatic decision: who to propose to, and which node. */
export function choosePactProposal(
  s: MatchState,
  pid: PlayerId,
  strat: Strategy,
  rng: Rng,
): { to: PlayerId; node: NodeId } | null {
  const chance = strat === "diplomatic" ? 0.9 : strat === "objective" ? 0.5 : 0.25;
  if (rng.next() > chance) return null;
  const others = s.players.filter((p) => p.id !== pid && p.status === "active");
  if (!others.length) return null;
  const partner = rng.pick(others);
  // a neutral or weakly held node next to both players' controlled territory, else any neighbour of mine
  const mine = new Set(controlledNodes(s.presence, pid).flatMap(neighbors));
  const theirs = new Set(controlledNodes(s.presence, partner.id).flatMap(neighbors));
  const shared = [...Array(NODE_COUNT).keys()].filter((n) => mine.has(n) && theirs.has(n));
  const pool = shared.length ? shared : [...mine];
  if (!pool.length) return null;
  return { to: partner.id, node: rng.pick(pool) };
}

export function acceptPact(strat: Strategy, rng: Rng): boolean {
  const chance = strat === "diplomatic" ? 0.95 : strat === "aggressive" ? 0.3 : 0.6;
  return rng.next() < chance;
}
