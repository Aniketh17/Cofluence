import type { EventId } from "./constants.ts";
import { MAX_PRESENCE_PER_NODE } from "./constants.ts";
import { add, at, clonePresence } from "./board.ts";
import { checkAction, expandAmount, fortifyBlocks, pactBonus, type ActionContext } from "./actions.ts";
import type { AcceptedPact, ActionCommand, NodeId, PlayerId, Presence, ResolutionStep } from "./types.ts";

export interface ResolveInput {
  presence: Presence;
  reserves: Record<PlayerId, number>;
  /** Locked actions only. Missing / null = pass (D-08). */
  actions: Record<PlayerId, ActionCommand | null>;
  /** Rotating priority order for this round (D-12). Only active players. */
  priority: PlayerId[];
  event: EventId | null;
  recovery: ReadonlySet<PlayerId>;
  pacts: AcceptedPact[];
}

export interface ResolveOutput {
  presence: Presence;
  reserves: Record<PlayerId, number>;
  steps: ResolutionStep[];
  /** attacker -> tokens they removed this round */
  removals: Record<PlayerId, number>;
  /** players whose PACT completed with a bonus this round */
  pactSuccess: PlayerId[];
  /** shield owner -> attacks blocked */
  blocks: Record<PlayerId, number>;
  failed: PlayerId[];
}

/**
 * Resolution order (APPROVED + D-12):
 *  1. FORTIFY shields are raised.
 *  2. DISRUPT actions, in rotating priority order. Each is revalidated against the live board,
 *     then a shield on the target's Presence at that node absorbs it if any blocks remain.
 *  3. EXPAND and SHIFT, in rotating priority order, each revalidated against the live board.
 *  4. PACT bonuses (all-or-nothing for both partners).
 *  5. Passes are listed for completeness.
 * Every action is all-or-nothing; a failed action consumes nothing and is not replaced.
 */
export function resolveRound(input: ResolveInput): ResolveOutput {
  const p = clonePresence(input.presence);
  const reserves = { ...input.reserves };
  const steps: ResolutionStep[] = [];
  const removals: Record<PlayerId, number> = {};
  const blocks: Record<PlayerId, number> = {};
  const failed: PlayerId[] = [];
  const shields = new Map<string, number>();
  const succeededInto = new Map<PlayerId, NodeId>();

  const ctxFor = (pid: PlayerId): ActionContext => ({
    event: input.event,
    recovery: input.recovery.has(pid),
  });
  const push = (s: Omit<ResolutionStep, "presenceAfter">) =>
    steps.push({ ...s, presenceAfter: clonePresence(p) });

  const byKind = (kind: ActionCommand["kind"]) =>
    input.priority.filter((pid) => input.actions[pid]?.kind === kind);

  // 1. FORTIFY
  for (const pid of byKind("fortify")) {
    const a = input.actions[pid] as Extract<ActionCommand, { kind: "fortify" }>;
    const c = checkAction(p, pid, reserves[pid] ?? 0, a, ctxFor(pid));
    if (c.ok) {
      shields.set(`${pid}@${a.node}`, fortifyBlocks(input.event));
      push({ playerId: pid, kind: "fortify", action: a, outcome: "success" });
    } else {
      failed.push(pid);
      push({ playerId: pid, kind: "fortify", action: a, outcome: "failed", reason: c.reason });
    }
  }

  // 2. DISRUPT
  for (const pid of byKind("disrupt")) {
    const a = input.actions[pid] as Extract<ActionCommand, { kind: "disrupt" }>;
    const c = checkAction(p, pid, reserves[pid] ?? 0, a, ctxFor(pid));
    if (!c.ok) {
      failed.push(pid);
      push({ playerId: pid, kind: "disrupt", action: a, outcome: "failed", reason: c.reason });
      continue;
    }
    const key = `${a.target}@${a.node}`;
    const left = shields.get(key) ?? 0;
    if (left > 0) {
      shields.set(key, left - 1);
      blocks[a.target] = (blocks[a.target] ?? 0) + 1;
      push({ playerId: pid, kind: "disrupt", action: a, outcome: "blocked", shieldOwner: a.target });
      continue;
    }
    add(p, a.node, a.target, -1);
    reserves[a.target] = (reserves[a.target] ?? 0) + 1;
    removals[pid] = (removals[pid] ?? 0) + 1;
    push({ playerId: pid, kind: "disrupt", action: a, outcome: "success", amount: 1 });
  }

  // 3. EXPAND / SHIFT, interleaved in priority order
  for (const pid of input.priority) {
    const a = input.actions[pid];
    if (!a || (a.kind !== "expand" && a.kind !== "shift")) continue;
    const c = checkAction(p, pid, reserves[pid] ?? 0, a, ctxFor(pid));
    if (!c.ok) {
      failed.push(pid);
      push({ playerId: pid, kind: a.kind, action: a, outcome: "failed", reason: c.reason });
      continue;
    }
    if (a.kind === "expand") {
      const amount = expandAmount(input.event);
      add(p, a.to, pid, amount);
      reserves[pid] = (reserves[pid] ?? 0) - amount;
      succeededInto.set(pid, a.to);
      push({ playerId: pid, kind: "expand", action: a, outcome: "success", amount });
    } else {
      add(p, a.from, pid, -a.count);
      add(p, a.to, pid, a.count);
      succeededInto.set(pid, a.to);
      push({ playerId: pid, kind: "shift", action: a, outcome: "success", amount: a.count });
    }
  }

  // 4. PACT bonuses
  const pactSuccess: PlayerId[] = [];
  const pactOrder = [...input.pacts].sort(
    (x, y) =>
      Math.min(input.priority.indexOf(x.a), input.priority.indexOf(x.b)) -
      Math.min(input.priority.indexOf(y.a), input.priority.indexOf(y.b)),
  );
  for (const pact of pactOrder) {
    const bonus = pactBonus(input.event);
    const both = [pact.a, pact.b];
    const baseOk = both.every((pid) => succeededInto.get(pid) === pact.node);
    let reason: string | undefined;
    if (!baseOk) reason = "Both partners must successfully move into the PACT node.";
    else if (!both.every((pid) => (reserves[pid] ?? 0) >= bonus))
      reason = "A partner lacked reserve for the bonus.";
    else if (!both.every((pid) => at(p, pact.node, pid) + bonus <= MAX_PRESENCE_PER_NODE))
      reason = `A partner would exceed ${MAX_PRESENCE_PER_NODE} Presence at the PACT node.`;
    if (reason) {
      push({
        playerId: pact.a,
        partner: pact.b,
        kind: "pactBonus",
        action: null,
        outcome: "failed",
        reason,
        bonus,
      });
      continue;
    }
    for (const pid of both) {
      add(p, pact.node, pid, bonus);
      reserves[pid] = (reserves[pid] ?? 0) - bonus;
      pactSuccess.push(pid);
    }
    push({ playerId: pact.a, partner: pact.b, kind: "pactBonus", action: null, outcome: "success", bonus });
  }

  // 5. Passes
  for (const pid of input.priority) {
    if (!input.actions[pid]) push({ playerId: pid, kind: "pass", action: null, outcome: "pass" });
  }

  return { presence: p, reserves, steps, removals, pactSuccess, blocks, failed };
}
