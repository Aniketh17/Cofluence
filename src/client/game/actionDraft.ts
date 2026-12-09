import {
  checkAction,
  disruptNodes,
  disruptTargets,
  expandAmount,
  expandTargets,
  fortifyNodes,
  maxShiftCount,
  shiftDestinations,
  shiftSources,
  type ActionContext,
} from "../../domain/actions.ts";
import type { ActionCommand, ActionKind, NodeId, PlayerId, Presence } from "../../domain/types.ts";
import { nodeName } from "./describe.ts";

export type Draft =
  | { kind: null }
  | { kind: "expand"; to?: NodeId }
  | { kind: "shift"; from?: NodeId; to?: NodeId; count: number }
  | { kind: "disrupt"; node?: NodeId; target?: PlayerId }
  | { kind: "fortify"; node?: NodeId };

export interface DraftEnv {
  presence: Presence;
  me: PlayerId;
  reserve: number;
  ctx: ActionContext;
  active: ReadonlySet<PlayerId>;
}

/** Can this action be used at all right now? Returns a reason when not. */
export function availability(kind: ActionKind, e: DraftEnv): string | null {
  const { presence: p, me, reserve, ctx } = e;
  switch (kind) {
    case "expand":
      if (reserve < expandAmount(ctx.event)) return `Needs ${expandAmount(ctx.event)} in reserve`;
      return expandTargets(p, me, reserve, ctx).length ? null : "No node in reach";
    case "shift":
      return shiftSources(p, me, ctx).length ? null : "Nothing you can move";
    case "disrupt":
      return disruptNodes(p, me).filter((n) => disruptTargets(p, me, n).some((t) => e.active.has(t))).length
        ? null
        : "You share no node with a rival";
    case "fortify":
      return fortifyNodes(p, me).length ? null : "No Presence on the board";
  }
}

/** Nodes to highlight for the current draft step. */
export function targetsFor(d: Draft, e: DraftEnv): NodeId[] {
  const { presence: p, me, reserve, ctx } = e;
  switch (d.kind) {
    case null:
      return [];
    case "expand":
      return expandTargets(p, me, reserve, ctx);
    case "shift":
      return d.from === undefined ? shiftSources(p, me, ctx) : shiftDestinations(p, me, d.from, ctx);
    case "disrupt":
      return disruptNodes(p, me).filter((n) => disruptTargets(p, me, n).some((t) => e.active.has(t)));
    case "fortify":
      return fortifyNodes(p, me);
  }
}

/** Advance the draft with a node click. */
export function clickNode(d: Draft, n: NodeId, e: DraftEnv): Draft {
  const valid = targetsFor(d, e).includes(n);
  switch (d.kind) {
    case null:
      return d;
    case "expand":
      return valid ? { kind: "expand", to: n } : d;
    case "shift":
      if (d.from !== undefined && d.to === undefined && valid) {
        const max = maxShiftCount(e.presence, e.me, d.from, n, e.ctx);
        return { ...d, to: n, count: Math.min(max, Math.max(1, Math.min(2, max))) };
      }
      if (d.from !== undefined && n === d.from) return { kind: "shift", count: 1 };
      if (targetsFor({ kind: "shift", count: 1 }, e).includes(n)) return { kind: "shift", from: n, count: 1 };
      return d;
    case "disrupt": {
      if (!valid) return d;
      const ts = disruptTargets(e.presence, e.me, n).filter((t) => e.active.has(t));
      return { kind: "disrupt", node: n, target: ts.length === 1 ? ts[0] : undefined };
    }
    case "fortify":
      return valid ? { kind: "fortify", node: n } : d;
  }
}

export function toCommand(d: Draft): ActionCommand | null {
  switch (d.kind) {
    case "expand":
      return d.to !== undefined ? { kind: "expand", to: d.to } : null;
    case "shift":
      return d.from !== undefined && d.to !== undefined
        ? { kind: "shift", from: d.from, to: d.to, count: d.count }
        : null;
    case "disrupt":
      return d.node !== undefined && d.target ? { kind: "disrupt", node: d.node, target: d.target } : null;
    case "fortify":
      return d.node !== undefined ? { kind: "fortify", node: d.node } : null;
    default:
      return null;
  }
}

export function fromCommand(a: ActionCommand): Draft {
  switch (a.kind) {
    case "expand":
      return { kind: "expand", to: a.to };
    case "shift":
      return { kind: "shift", from: a.from, to: a.to, count: a.count };
    case "disrupt":
      return { kind: "disrupt", node: a.node, target: a.target };
    case "fortify":
      return { kind: "fortify", node: a.node };
  }
}

/** Instruction for the next step of the guided flow. */
export function prompt(d: Draft): string {
  switch (d.kind) {
    case null:
      return "Choose one action for this round.";
    case "expand":
      return d.to === undefined ? "Tap a glowing node to expand into." : "Ready to lock in.";
    case "shift":
      if (d.from === undefined) return "Tap a node to move Presence from.";
      if (d.to === undefined) return "Now tap where to move it.";
      return "Choose how many, then lock in.";
    case "disrupt":
      if (d.node === undefined) return "Tap a node you share with a rival.";
      if (!d.target) return "Choose whose Presence to knock out.";
      return "Ready to lock in.";
    case "fortify":
      return d.node === undefined ? "Tap a node to shield your Presence there." : "Ready to lock in.";
  }
}

export function preview(
  a: ActionCommand,
  e: DraftEnv,
  nameOf: (id: string) => string,
): { text: string; warn: string | null } {
  const c = checkAction(e.presence, e.me, e.reserve, a, e.ctx);
  const warn = c.ok ? null : c.reason;
  switch (a.kind) {
    case "expand": {
      const n = expandAmount(e.ctx.event);
      return {
        text: `Place ${n} Presence on ${nodeName(a.to)} · reserve ${e.reserve} → ${e.reserve - n}`,
        warn,
      };
    }
    case "shift":
      return { text: `Move ${a.count} from ${nodeName(a.from)} to ${nodeName(a.to)}`, warn };
    case "disrupt":
      return { text: `Remove 1 of ${nameOf(a.target)}'s Presence at ${nodeName(a.node)}`, warn };
    case "fortify":
      return { text: `Shield your Presence at ${nodeName(a.node)} from the first DISRUPT`, warn };
  }
}
