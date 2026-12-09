import { CORE, type ObjectiveId } from "./constants.ts";
import { ADJACENT_PAIRS, controlledNodes, controller, nodesWithPresence } from "./board.ts";
import type { ObjectiveProgress, PlayerId, Presence } from "./types.ts";

export function emptyProgress(): ObjectiveProgress {
  return {
    pactRounds: 0,
    disruptRemovals: 0,
    coreScorings: 0,
    maxControlled: 0,
    completedRound: null,
    finalChecked: false,
    completed: false,
  };
}

/** Achievement objectives are recorded the moment their condition is met. */
export function achievementMet(obj: ObjectiveId, pr: ObjectiveProgress): boolean {
  switch (obj) {
    case "diplomat":
      return pr.pactRounds >= 2;
    case "disruptor":
      return pr.disruptRemovals >= 2;
    case "centralist":
      return pr.coreScorings >= 2;
    case "conqueror":
      return pr.maxControlled >= 3;
    default:
      return false;
  }
}

export const isFinalStateObjective = (obj: ObjectiveId) => obj === "networker" || obj === "stronghold";

/** Final-state objectives, checked at the match's final scoring (Beacon or round limit). */
export function finalStateMet(obj: ObjectiveId, p: Presence, pid: PlayerId): boolean {
  if (obj === "networker") return nodesWithPresence(p, pid).length >= 4;
  if (obj === "stronghold")
    return ADJACENT_PAIRS.some(([a, b]) => controller(p, a) === pid && controller(p, b) === pid);
  return false;
}

/** Private progress text shown on the owner's mission card. */
export function progressText(obj: ObjectiveId, pr: ObjectiveProgress, p: Presence, pid: PlayerId): string {
  switch (obj) {
    case "diplomat":
      return `${Math.min(pr.pactRounds, 2)} / 2 PACTs completed`;
    case "disruptor":
      return `${Math.min(pr.disruptRemovals, 2)} / 2 tokens removed`;
    case "centralist":
      return `${Math.min(pr.coreScorings, 2)} / 2 CORE scorings`;
    case "conqueror":
      return `Best so far: ${pr.maxControlled} / 3 nodes at once`;
    case "networker":
      return `Present on ${nodesWithPresence(p, pid).length} / 4 nodes right now`;
    case "stronghold": {
      const ok = ADJACENT_PAIRS.some(([a, b]) => controller(p, a) === pid && controller(p, b) === pid);
      return ok ? "You hold an adjacent pair right now" : "No adjacent pair held right now";
    }
  }
}

export function coreControlledBy(p: Presence, pid: PlayerId): boolean {
  return controller(p, CORE) === pid;
}

export function controlledCount(p: Presence, pid: PlayerId): number {
  return controlledNodes(p, pid).length;
}
