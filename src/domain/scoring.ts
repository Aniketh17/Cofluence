import { CORE, NODE_COUNT, type EventId } from "./constants.ts";
import { controlOf } from "./board.ts";
import type { NodeId, NodeScore, PlayerId, Presence } from "./types.ts";

/** APPROVED: outer = 1, CORE = 2. Core Pulse → CORE 3. Outer Pulse → outer 2. */
export function nodeValue(node: NodeId, event: EventId | null): number {
  if (node === CORE) return event === "corePulse" ? 3 : 2;
  return event === "outerPulse" ? 2 : 1;
}

export interface ScoreResult {
  nodes: NodeScore[];
  gains: Record<PlayerId, number>;
  underdog: PlayerId[];
}

/**
 * Score one phase.
 * - Unique controller scores the node value.
 * - Contested nodes score nothing, except Deadlock: each tied-highest player scores exactly 1 (D-03).
 * - Underdog Signal: each player in `lowestAtStart` who scored at least one node this phase
 *   (Deadlock awards count, D-03) receives +1.
 */
export function scorePhase(
  p: Presence,
  event: EventId | null,
  lowestAtStart: readonly PlayerId[],
): ScoreResult {
  const nodes: NodeScore[] = [];
  const gains: Record<PlayerId, number> = {};
  const scoredANode = new Set<PlayerId>();
  for (let n = 0; n < NODE_COUNT; n++) {
    const c = controlOf(p, n);
    const value = nodeValue(n, event);
    const awards: Record<PlayerId, number> = {};
    if (c.kind === "controlled") {
      awards[c.by] = value;
    } else if (c.kind === "contested" && event === "deadlock") {
      for (const pid of c.tied) awards[pid] = 1;
    }
    for (const [pid, v] of Object.entries(awards)) {
      gains[pid] = (gains[pid] ?? 0) + v;
      scoredANode.add(pid);
    }
    nodes.push({
      node: n,
      controller: c.kind === "controlled" ? c.by : null,
      tied: c.kind === "contested" ? c.tied : [],
      value,
      awards,
    });
  }
  const underdog: PlayerId[] = [];
  if (event === "underdog") {
    for (const pid of lowestAtStart) {
      if (scoredANode.has(pid)) {
        underdog.push(pid);
        gains[pid] = (gains[pid] ?? 0) + 1;
      }
    }
  }
  return { nodes, gains, underdog };
}
