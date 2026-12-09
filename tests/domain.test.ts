import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { CORE, MAX_PRESENCE_PER_NODE, TOTAL_PRESENCE } from "../src/domain/constants.ts";
import { controlOf, distance, emptyPresence, neighbors, totalOnBoard } from "../src/domain/board.ts";
import { checkDisrupt, checkExpand, checkShift, expandTargets } from "../src/domain/actions.ts";
import { resolveRound } from "../src/domain/resolve.ts";
import { scorePhase } from "../src/domain/scoring.ts";
import { Rng } from "../src/domain/rng.ts";
import {
  advance,
  chooseObjective,
  computeResults,
  createMatch,
  departPlayer,
  maybeEarlyAdvance,
  priorityFor,
  proposePact,
  respondPact,
  setAction,
  setLock,
  startingNodes,
} from "../src/domain/match.ts";
import { simulateMatch } from "../src/domain/sim.ts";
import { STRATEGIES } from "../src/domain/bots.ts";
import type { MatchState, Presence } from "../src/domain/types.ts";

const board = (cells: Record<number, Record<string, number>>): Presence => {
  const p = emptyPresence();
  for (const [n, c] of Object.entries(cells)) p[Number(n)] = { ...c };
  return p;
};
const ctx = { event: null, recovery: false } as const;

describe("board topology", () => {
  it("ring + spokes", () => {
    expect(neighbors(0).sort()).toEqual([1, 7, CORE].sort());
    expect(neighbors(CORE)).toHaveLength(8);
    expect(distance(0, 4)).toBe(2);
    expect(distance(0, 1)).toBe(1);
    expect(distance(0, CORE)).toBe(1);
  });
  it("control / contest / neutral", () => {
    const p = board({ 0: { a: 2, b: 1 }, 1: { a: 2, b: 2 }, 2: {} });
    expect(controlOf(p, 0)).toMatchObject({ kind: "controlled", by: "a" });
    expect(controlOf(p, 1)).toMatchObject({ kind: "contested", tied: ["a", "b"] });
    expect(controlOf(p, 2)).toEqual({ kind: "neutral" });
  });
});

describe("EXPAND", () => {
  it("needs a controlled node adjacent to the destination", () => {
    const p = board({ 0: { a: 2 } });
    expect(checkExpand(p, "a", 10, 1, ctx).ok).toBe(true);
    expect(checkExpand(p, "a", 10, CORE, ctx).ok).toBe(true);
    expect(checkExpand(p, "a", 10, 2, ctx).ok).toBe(false);
    expect(checkExpand(p, "a", 10, 0, ctx).ok).toBe(false); // not adjacent to itself
  });
  it("needs reserve and respects the per-player cap", () => {
    const p = board({ 0: { a: 2 }, 1: { a: 3 } });
    expect(checkExpand(p, "a", 1, 7, ctx).ok).toBe(false);
    expect(checkExpand(p, "a", 10, 1, ctx).ok).toBe(false); // 3+2 > 4
  });
  it("cap is per player, not shared", () => {
    const p = board({ 0: { a: 2 }, 1: { b: 4 } });
    expect(checkExpand(p, "a", 10, 1, ctx).ok).toBe(true);
  });
  it("Surge places 3 and costs 3", () => {
    const p = board({ 0: { a: 2 } });
    expect(checkExpand(p, "a", 2, 1, { event: "surge", recovery: false }).ok).toBe(false);
    const out = resolveRound({
      presence: p,
      reserves: { a: 10 },
      actions: { a: { kind: "expand", to: 1 } },
      priority: ["a"],
      event: "surge",
      recovery: new Set(),
      pacts: [],
    });
    expect(out.presence[1]!.a).toBe(3);
    expect(out.reserves.a).toBe(7);
  });
  it("Open Network reaches two links away", () => {
    const p = board({ 0: { a: 2 } });
    expect(checkExpand(p, "a", 10, 4, ctx).ok).toBe(false);
    expect(checkExpand(p, "a", 10, 4, { event: "openNetwork", recovery: false }).ok).toBe(true);
  });
  it("recovery lets a player with no control expand from any node with Presence", () => {
    const p = board({ 0: { a: 1, b: 1 } });
    expect(checkExpand(p, "a", 10, 1, ctx).ok).toBe(false);
    expect(checkExpand(p, "a", 10, 1, { event: null, recovery: true }).ok).toBe(true);
  });
});

describe("SHIFT", () => {
  it("moves 1-2 from a controlled source, leaving at least 1", () => {
    const p = board({ 0: { a: 3 } });
    expect(checkShift(p, "a", 0, 1, 2, ctx).ok).toBe(true);
    expect(checkShift(p, "a", 0, 1, 3, ctx).ok).toBe(false);
    const q = board({ 0: { a: 2 } });
    expect(checkShift(q, "a", 0, 1, 2, ctx).ok).toBe(false);
  });
  it("Transit allows 3", () => {
    const p = board({ 0: { a: 4 } });
    expect(checkShift(p, "a", 0, 1, 3, { event: "transit", recovery: false }).ok).toBe(true);
  });
  it("must be adjacent and under cap", () => {
    const p = board({ 0: { a: 3 }, 1: { a: 3 } });
    expect(checkShift(p, "a", 0, 2, 1, ctx).ok).toBe(false);
    expect(checkShift(p, "a", 0, 1, 2, ctx).ok).toBe(false);
  });
});

describe("DISRUPT and FORTIFY", () => {
  it("global last-Presence safeguard", () => {
    const p = board({ 0: { a: 2, b: 1 } });
    expect(checkDisrupt(p, "a", 0, "b").ok).toBe(false);
    const q = board({ 0: { a: 2, b: 1 }, 3: { b: 1 } });
    expect(checkDisrupt(q, "a", 0, "b").ok).toBe(true);
  });
  it("FORTIFY blocks the first DISRUPT only; others succeed in priority order", () => {
    const p = board({ 0: { a: 1, b: 3, c: 1 }, 5: { a: 2, c: 2 } });
    const out = resolveRound({
      presence: p,
      reserves: { a: 9, b: 9, c: 9 },
      actions: {
        a: { kind: "disrupt", node: 0, target: "b" },
        b: { kind: "fortify", node: 0 },
        c: { kind: "disrupt", node: 0, target: "b" },
      },
      priority: ["a", "b", "c"],
      event: null,
      recovery: new Set(),
      pacts: [],
    });
    const dis = out.steps.filter((s) => s.kind === "disrupt");
    expect(dis.map((d) => d.outcome)).toEqual(["blocked", "success"]);
    expect(out.presence[0]!.b).toBe(2);
    expect(out.reserves.b).toBe(10);
  });
  it("Reinforced Grid blocks two", () => {
    const p = board({ 0: { a: 1, b: 3, c: 1 }, 5: { a: 2, c: 2 } });
    const out = resolveRound({
      presence: p,
      reserves: { a: 9, b: 9, c: 9 },
      actions: {
        a: { kind: "disrupt", node: 0, target: "b" },
        b: { kind: "fortify", node: 0 },
        c: { kind: "disrupt", node: 0, target: "b" },
      },
      priority: ["c", "a", "b"],
      event: "reinforcedGrid",
      recovery: new Set(),
      pacts: [],
    });
    expect(out.presence[0]!.b).toBe(3);
    expect(out.blocks.b).toBe(2);
  });
  it("FORTIFY protects only the fortifying player", () => {
    const p = board({ 0: { a: 2, b: 2, c: 2 }, 1: { b: 1, c: 1 } });
    const out = resolveRound({
      presence: p,
      reserves: { a: 10, b: 9, c: 9 },
      actions: { a: { kind: "fortify", node: 0 }, b: { kind: "disrupt", node: 0, target: "c" } },
      priority: ["a", "b"],
      event: null,
      recovery: new Set(),
      pacts: [],
    });
    expect(out.presence[0]!.c).toBe(1);
  });
  it("DISRUPT resolves before EXPAND and can invalidate it", () => {
    // b controls 1 with 2 vs a's 1; a disrupts b at 1 → contested 1-1 → b's expand from 1 fails
    const p = board({ 1: { b: 2, a: 1 }, 0: { a: 2 } });
    const out = resolveRound({
      presence: p,
      reserves: { a: 9, b: 10 },
      actions: { b: { kind: "expand", to: 2 }, a: { kind: "disrupt", node: 1, target: "b" } },
      priority: ["b", "a"],
      event: null,
      recovery: new Set(),
      pacts: [],
    });
    expect(out.steps.find((s) => s.playerId === "b")!.outcome).toBe("failed");
    expect(out.reserves.b).toBe(11);
  });
});

describe("PACT bonus", () => {
  const p = board({ 0: { a: 2 }, 2: { b: 2 } });
  const base = {
    presence: p,
    reserves: { a: 10, b: 10 },
    priority: ["a", "b"],
    recovery: new Set<string>(),
    pacts: [{ id: "x", a: "a", b: "b", node: 1 }],
  };
  it("both into the node → +1 each", () => {
    const out = resolveRound({
      ...base,
      event: null,
      actions: { a: { kind: "expand", to: 1 }, b: { kind: "expand", to: 1 } },
    });
    expect(out.presence[1]).toEqual({ a: 3, b: 3 });
    expect(out.pactSuccess.sort()).toEqual(["a", "b"]);
  });
  it("Treaty → +2 each, capped all-or-nothing", () => {
    const out = resolveRound({
      ...base,
      event: "treaty",
      actions: { a: { kind: "expand", to: 1 }, b: { kind: "expand", to: 1 } },
    });
    expect(out.presence[1]).toEqual({ a: 4, b: 4 });
  });
  it("one partner fails → no bonus, other base action stands", () => {
    const out = resolveRound({
      ...base,
      event: null,
      actions: { a: { kind: "expand", to: 1 }, b: { kind: "fortify", node: 2 } },
    });
    expect(out.presence[1]).toEqual({ a: 2 });
    expect(out.pactSuccess).toEqual([]);
  });
});

describe("scoring", () => {
  it("normal values, contested zero", () => {
    const p = board({ 0: { a: 2 }, [CORE]: { b: 3 }, 1: { a: 1, b: 1 } });
    const r = scorePhase(p, null, []);
    expect(r.gains).toEqual({ a: 1, b: 2 });
  });
  it("Core Pulse / Outer Pulse", () => {
    const p = board({ 0: { a: 2 }, [CORE]: { b: 3 } });
    expect(scorePhase(p, "corePulse", []).gains).toEqual({ a: 1, b: 3 });
    expect(scorePhase(p, "outerPulse", []).gains).toEqual({ a: 2, b: 2 });
  });
  it("Deadlock gives tied leaders 1 each and counts for Underdog", () => {
    const p = board({ 1: { a: 1, b: 1, c: 0 } });
    expect(scorePhase(p, "deadlock", ["a"]).gains).toEqual({ a: 1, b: 1 });
    const q = board({ 1: { a: 1, b: 1 }, 2: { c: 1 } });
    // underdog event: no deadlock, contested = 0, c scores node 2 → +1 bonus
    expect(scorePhase(q, "underdog", ["a", "c"]).gains).toEqual({ c: 2 });
  });
});

describe("starting layout", () => {
  it("6 players leave two opposite nodes empty; all distinct", () => {
    for (let seed = 1; seed < 50; seed++) {
      const nodes = startingNodes(6, new Rng(seed));
      expect(new Set(nodes).size).toBe(6);
      const empty = [0, 1, 2, 3, 4, 5, 6, 7].filter((n) => !nodes.includes(n));
      expect(empty).toHaveLength(2);
      expect(Math.abs(empty[0]! - empty[1]!)).toBe(4);
    }
  });
  it("2..8 players always get distinct outer nodes", () => {
    for (let n = 2; n <= 8; n++) {
      const nodes = startingNodes(n, new Rng(n * 7));
      expect(new Set(nodes).size).toBe(n);
      expect(nodes.every((x) => x >= 0 && x < 8)).toBe(true);
    }
  });
});

function freshMatch(n = 4, config: "quick" | "standard" | "extended" = "quick"): MatchState {
  const ids = Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    color: "coral" as const,
    emblem: "star" as const,
  }));
  return createMatch(ids, config, 42, 0);
}

describe("match flow", () => {
  it("objective timeout assigns one of the two options", () => {
    const s = freshMatch();
    chooseObjective(s, "p0", s.players[0]!.objectiveOptions[1]);
    advance(s, s.phaseEndsAt);
    expect(s.phase).toBe("briefing");
    expect(s.players[0]!.objectiveAuto).toBe(false);
    for (const p of s.players.slice(1)) {
      expect(p.objectiveOptions).toContain(p.objective);
      expect(p.objectiveAuto).toBe(true);
    }
  });
  it("early advance when all objectives chosen", () => {
    const s = freshMatch();
    for (const p of s.players) chooseObjective(s, p.id, p.objectiveOptions[0]);
    expect(maybeEarlyAdvance(s, 5, new Set())).toBe(true);
    advance(s, 5);
    expect(s.phase).toBe("briefing");
  });
  it("advance is idempotent (no double scoring)", () => {
    const s = freshMatch();
    let guard = 0;
    while (s.phase !== "scoring" && guard++ < 20) advance(s, s.phaseEndsAt);
    const snapshot = JSON.stringify(s);
    advance(s, s.phaseStartedAt);
    advance(s, s.phaseStartedAt);
    expect(JSON.stringify(s)).toBe(snapshot);
  });
  it("unlocked action = pass", () => {
    const s = freshMatch(2);
    while (s.phase !== "actions") advance(s, s.phaseEndsAt);
    const me = s.players[0]!;
    const target = expandTargets(s.presence, me.id, me.reserve, { event: s.event, recovery: false })[0]!;
    expect(setAction(s, me.id, { kind: "expand", to: target }).ok).toBe(true);
    advance(s, s.phaseEndsAt);
    expect(s.lastSteps!.find((x) => x.playerId === me.id)!.kind).toBe("pass");
  });
  it("pact one per player; accepting closes other proposals", () => {
    const s = freshMatch(4);
    while (s.phase !== "negotiation") advance(s, s.phaseEndsAt);
    expect(proposePact(s, "p0", "p1", 8).ok).toBe(true);
    expect(proposePact(s, "p0", "p2", 8).ok).toBe(false);
    expect(proposePact(s, "p2", "p1", 8).ok).toBe(true);
    expect(respondPact(s, "p1", s.proposals[0]!.id, true).ok).toBe(true);
    expect(s.proposals[1]!.status).toBe("cancelled");
    expect(proposePact(s, "p3", "p0", 8).ok).toBe(false);
  });
  it("priority rotates by one seat per round and skips departed", () => {
    const s = freshMatch(4);
    const r1 = priorityFor(s, 1);
    const r2 = priorityFor(s, 2);
    expect(r2[0]).toBe(r1[1]);
    departPlayer(s, r1[1]!, 0);
    expect(priorityFor(s, 2)).not.toContain(r1[1]);
  });
  it("departure removes Presence, keeps score, removes eligibility", () => {
    const s = freshMatch(3);
    s.players[1]!.influence = 99;
    departPlayer(s, "p1", 0);
    expect(totalOnBoard(s.presence, "p1")).toBe(0);
    const r = computeResults(s);
    const p1 = r.players.find((p) => p.id === "p1")!;
    expect(p1.boardInfluence).toBe(99);
    expect(p1.eligible).toBe(false);
    expect(r.winners).not.toContain("p1");
  });
  it("match ends when fewer than 2 players remain", () => {
    const s = freshMatch(2);
    departPlayer(s, "p0", 0);
    expect(s.phase).toBe("ended");
    expect(s.endReason).toBe("players");
  });
  it("locks require a chosen action", () => {
    const s = freshMatch(2);
    while (s.phase !== "actions") advance(s, s.phaseEndsAt);
    expect(setLock(s, "p0", true).ok).toBe(false);
  });
});

describe("Beacon", () => {
  it("three consecutive qualifying scorings win immediately", () => {
    const s = freshMatch(2, "extended");
    while (s.phase !== "actions") advance(s, s.phaseEndsAt);
    // hand p0 the CORE and two outer nodes; p1 gets one node
    s.presence = board({ [CORE]: { p0: 2 }, 0: { p0: 2 }, 1: { p0: 2 }, 4: { p1: 2 } });
    let scorings = 0;
    let guard = 0;
    const phase = (): string => s.phase;
    while (phase() !== "ended" && guard++ < 100) {
      advance(s, s.phaseEndsAt);
      if (phase() === "scoring") scorings++;
    }
    expect(scorings).toBe(3);
    const r = computeResults(s);
    expect(r.endReason).toBe("beacon");
    expect(r.winners).toEqual(["p0"]);
  });
});

describe("invariants under random full matches (property)", () => {
  it("token conservation, cap, no elimination", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 8 }),
        fc.constantFrom("quick", "standard", "extended" as const),
        fc.integer({ min: 1, max: 2 ** 31 - 1 }),
        fc.shuffledSubarray(STRATEGIES, { minLength: 1 }),
        (n, config, seed, strategies) => {
          simulateMatch({
            players: n,
            config: config as "quick",
            seed,
            strategies,
            onPhase: (s) => {
              for (const p of s.players) {
                const onBoard = totalOnBoard(s.presence, p.id);
                expect(onBoard + p.reserve).toBe(TOTAL_PRESENCE);
                if (p.status === "active") expect(onBoard).toBeGreaterThanOrEqual(1);
                for (const cell of s.presence)
                  expect(cell[p.id] ?? 0).toBeLessThanOrEqual(MAX_PRESENCE_PER_NODE);
              }
            },
          });
        },
      ),
      { numRuns: 150 },
    );
  });
  it("deterministic replay: same seed, same result", () => {
    const a = simulateMatch({ players: 6, config: "standard", seed: 777, strategies: STRATEGIES });
    const b = simulateMatch({ players: 6, config: "standard", seed: 777, strategies: STRATEGIES });
    expect(JSON.stringify(a.results)).toBe(JSON.stringify(b.results));
  });
  it("events are never repeated within a match", () => {
    for (let seed = 1; seed < 30; seed++) {
      const { state } = simulateMatch({ players: 5, config: "extended", seed, strategies: STRATEGIES });
      const evs = state.history.map((h) => h.event);
      expect(new Set(evs).size).toBe(evs.length);
    }
  });
  it("departure mid-match keeps the game consistent", () => {
    const { results } = simulateMatch({
      players: 4,
      config: "standard",
      seed: 9,
      strategies: STRATEGIES,
      departAt: { index: 2, round: 3 },
    });
    expect(results.players.find((p) => p.id === "p2")!.eligible).toBe(false);
  });
});
