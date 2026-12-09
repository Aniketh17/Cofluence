import { MAX_PRESENCE_PER_NODE, NODE_COUNT, type EventId } from "./constants.ts";
import {
  at,
  controlledNodes,
  distance,
  isAdjacent,
  isValidNode,
  nodesWithPresence,
  totalOnBoard,
} from "./board.ts";
import type { ActionCommand, NodeId, PlayerId, Presence } from "./types.ts";

export interface ActionContext {
  event: EventId | null;
  /** D-01: player controlled no node at the start of action selection → recovery exception applies. */
  recovery: boolean;
}

export type Check = { ok: true } | { ok: false; reason: string };
const OK: Check = { ok: true };
const fail = (reason: string): Check => ({ ok: false, reason });

/** D-03 Surge: EXPAND places 3 instead of 2 (costs 3). */
export const expandAmount = (event: EventId | null) => (event === "surge" ? 3 : 2);
/** D-03 Transit: SHIFT may move 1–3 instead of 1–2. */
export const shiftMax = (event: EventId | null) => (event === "transit" ? 3 : 2);
/** D-03 Open Network: EXPAND reaches up to 2 links from a source. */
export const expandReach = (event: EventId | null) => (event === "openNetwork" ? 2 : 1);
/** D-03 Treaty: PACT bonus +2 each instead of +1. */
export const pactBonus = (event: EventId | null) => (event === "treaty" ? 2 : 1);
/** D-03 Reinforced Grid: FORTIFY blocks the first two DISRUPTs. */
export const fortifyBlocks = (event: EventId | null) => (event === "reinforcedGrid" ? 2 : 1);

/** Nodes that may serve as an EXPAND/SHIFT source for this player right now. */
export function sourceNodes(p: Presence, pid: PlayerId, ctx: ActionContext): NodeId[] {
  // APPROVED: source must be controlled. D-01 recovery: any node holding the player's Presence.
  return ctx.recovery ? nodesWithPresence(p, pid) : controlledNodes(p, pid);
}

export function checkExpand(
  p: Presence,
  pid: PlayerId,
  reserve: number,
  to: NodeId,
  ctx: ActionContext,
): Check {
  if (!isValidNode(to)) return fail("Unknown node.");
  const amount = expandAmount(ctx.event);
  const reach = expandReach(ctx.event);
  const sources = sourceNodes(p, pid, ctx);
  if (sources.length === 0)
    return fail(ctx.recovery ? "You have no Presence to expand from." : "You no longer control any node.");
  const reachable = sources.some((s) => {
    const d = distance(s, to);
    return d >= 1 && d <= reach;
  });
  if (!reachable)
    return fail(
      ctx.recovery
        ? "Not next to any node holding your Presence."
        : reach === 2
          ? "Not within two links of a node you control."
          : "Not next to a node you control.",
    );
  if (reserve < amount) return fail(`Needs ${amount} Presence in reserve.`);
  if (at(p, to, pid) + amount > MAX_PRESENCE_PER_NODE)
    return fail(`Would put more than ${MAX_PRESENCE_PER_NODE} of your Presence there.`);
  return OK;
}

export function checkShift(
  p: Presence,
  pid: PlayerId,
  from: NodeId,
  to: NodeId,
  count: number,
  ctx: ActionContext,
): Check {
  if (!isValidNode(from) || !isValidNode(to)) return fail("Unknown node.");
  const max = shiftMax(ctx.event);
  if (!Number.isInteger(count) || count < 1 || count > max) return fail(`You can move 1 to ${max}.`);
  if (!isAdjacent(from, to)) return fail("Destination must be next to the source.");
  if (!sourceNodes(p, pid, ctx).includes(from))
    return fail(ctx.recovery ? "You have no Presence at the source." : "You no longer control the source.");
  if (at(p, from, pid) - count < 1) return fail("At least 1 Presence must stay at the source.");
  if (at(p, to, pid) + count > MAX_PRESENCE_PER_NODE)
    return fail(`Would put more than ${MAX_PRESENCE_PER_NODE} of your Presence there.`);
  return OK;
}

export function checkDisrupt(p: Presence, pid: PlayerId, node: NodeId, target: PlayerId): Check {
  if (!isValidNode(node)) return fail("Unknown node.");
  if (target === pid) return fail("You can't disrupt yourself.");
  if (at(p, node, pid) < 1) return fail("You need Presence at that node.");
  if (at(p, node, target) < 1) return fail("Target has no Presence there.");
  // D-01 global final-Presence safeguard: never reduce a player's board total to zero.
  if (totalOnBoard(p, target) <= 1) return fail("That is the target's last Presence on the board.");
  return OK;
}

export function checkFortify(p: Presence, pid: PlayerId, node: NodeId): Check {
  if (!isValidNode(node)) return fail("Unknown node.");
  if (at(p, node, pid) < 1) return fail("You need Presence at that node.");
  return OK;
}

export function checkAction(
  p: Presence,
  pid: PlayerId,
  reserve: number,
  a: ActionCommand,
  ctx: ActionContext,
): Check {
  switch (a.kind) {
    case "expand":
      return checkExpand(p, pid, reserve, a.to, ctx);
    case "shift":
      return checkShift(p, pid, a.from, a.to, a.count, ctx);
    case "disrupt":
      return checkDisrupt(p, pid, a.node, a.target);
    case "fortify":
      return checkFortify(p, pid, a.node);
  }
}

/** UI helper: every node that is currently a legal EXPAND destination. */
export function expandTargets(p: Presence, pid: PlayerId, reserve: number, ctx: ActionContext): NodeId[] {
  const out: NodeId[] = [];
  for (let n = 0; n < NODE_COUNT; n++) if (checkExpand(p, pid, reserve, n, ctx).ok) out.push(n);
  return out;
}

/** UI helper: legal SHIFT sources (at least one destination and one movable token). */
export function shiftSources(p: Presence, pid: PlayerId, ctx: ActionContext): NodeId[] {
  return sourceNodes(p, pid, ctx).filter((s) => shiftDestinations(p, pid, s, ctx).length > 0);
}

export function shiftDestinations(p: Presence, pid: PlayerId, from: NodeId, ctx: ActionContext): NodeId[] {
  const out: NodeId[] = [];
  for (let n = 0; n < NODE_COUNT; n++) if (checkShift(p, pid, from, n, 1, ctx).ok) out.push(n);
  return out;
}

export function maxShiftCount(
  p: Presence,
  pid: PlayerId,
  from: NodeId,
  to: NodeId,
  ctx: ActionContext,
): number {
  let best = 0;
  for (let c = 1; c <= shiftMax(ctx.event); c++) if (checkShift(p, pid, from, to, c, ctx).ok) best = c;
  return best;
}

export function disruptNodes(p: Presence, pid: PlayerId): NodeId[] {
  const out: NodeId[] = [];
  for (let n = 0; n < NODE_COUNT; n++) {
    if (at(p, n, pid) < 1) continue;
    if (Object.keys(p[n]!).some((t) => checkDisrupt(p, pid, n, t).ok)) out.push(n);
  }
  return out;
}

export function disruptTargets(p: Presence, pid: PlayerId, node: NodeId): PlayerId[] {
  return Object.keys(p[node] ?? {}).filter((t) => checkDisrupt(p, pid, node, t).ok);
}

export function fortifyNodes(p: Presence, pid: PlayerId): NodeId[] {
  return nodesWithPresence(p, pid);
}
