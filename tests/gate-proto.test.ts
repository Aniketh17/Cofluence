/**
 * PROTOTYPE: the Contested Gates redesign (docs/GATE_REDESIGN.md), checked on all five prototype
 * boards with the real engine's order validation and combat resolution. Only the Gate, CORE and
 * Pincer rules come from src/proto/gates; the production game is untouched.
 */
import { describe, expect, it } from "vitest";
import { getGateLayout, walk, type GateLayout } from "../src/proto/gates/boards.ts";
import { analyse } from "../src/proto/gates/analysis.ts";
import {
  coreAttackSources,
  eligibleGates,
  gateCheckOrders,
  gateCheckSingle,
  gateQualification,
  gateValidTargets,
  holdsGateChain,
  pincerPartners,
  pincerProblem,
} from "../src/proto/gates/rules.ts";
import { resolveTurn, CORE_GUARDIAN, type JointStrike } from "../src/domain/conquest/resolve.ts";
import { newPactState, settleTurn, truceInForce } from "../src/domain/conquest/pacts.ts";
import type { BoardState, Territory } from "../src/domain/conquest/targets.ts";
import type { Order, OrderSlots } from "../src/domain/conquest/orders.ts";
import type { EventId } from "../src/domain/conquest/events.ts";
import { SCENARIO_LIST, buildScenario } from "../src/proto/gates/scenarios.ts";

const COUNTS = [2, 3, 4, 5, 6] as const;
/** Proposed starting garrison of each player's own Gate (decision G-3). */
const GATE_START = 2;

interface World {
  l: GateLayout;
  t: Territory[];
}

function start(n: number): World {
  const l = getGateLayout(n);
  const t: Territory[] = l.tiles.map(() => ({ owner: null, troops: 0 }));
  t[l.coreId] = { owner: null, troops: CORE_GUARDIAN };
  l.homes.forEach((h, s) => (t[h] = { owner: s, troops: 4 }));
  l.gates.forEach((g, i) => {
    const o = l.gateOrigin[i]!;
    if (o !== null) t[g] = { owner: o, troops: GATE_START };
  });
  return { l, t };
}

const board = (w: World, turn: number, event: EventId | null = null): BoardState => ({
  layout: w.l,
  territories: w.t,
  turn,
  event,
});

/** Shortest walk from a seat's Home Base to `to` (Home Base excluded, `to` included). */
function pathTo(w: World, seat: number, to: number, avoid: ReadonlySet<number> = new Set()): number[] {
  const { l } = w;
  const from = l.homes[seat]!;
  const prev = new Map<number, number>([[from, -1]]);
  const q = [from];
  for (let i = 0; i < q.length && !prev.has(to); i++)
    for (const x of l.adjacency[q[i]!]!) {
      if (prev.has(x) || x === l.coreId || avoid.has(x)) continue;
      if (l.tiles[x]!.kind === "home") continue;
      prev.set(x, q[i]!);
      q.push(x);
    }
  if (!prev.has(to)) throw new Error(`no path for seat ${seat} to ${to}`);
  const out: number[] = [];
  for (let v = to; v !== from; v = prev.get(v)!) out.unshift(v);
  return out;
}

/** Gives a seat these tiles with this many troops. */
function give(w: World, seat: number, tiles: readonly number[], troops: number) {
  for (const id of tiles) w.t[id] = { owner: seat, troops };
}

/** Adds neutral land next to the seat's connected territory until it owns `count` territories. */
function padTo(w: World, seat: number, count: number, avoid: ReadonlySet<number> = new Set()) {
  const { l } = w;
  const d = walk(l, seat);
  const own = () => w.t.filter((x, id) => x.owner === seat && id !== l.coreId).length;
  while (own() < count) {
    const next = l.tiles
      .filter(
        (x) =>
          x.kind === "land" &&
          w.t[x.id]!.owner === null &&
          !avoid.has(x.id) &&
          l.adjacency[x.id]!.some((y) => w.t[y]!.owner === seat),
      )
      .sort((a, b) => (d[a.id] ?? 99) - (d[b.id] ?? 99) || a.id - b.id)[0];
    if (!next) throw new Error("no room to pad");
    give(w, seat, [next.id], 1);
  }
}

/** Validates each seat's orders under the redesigned rules, then resolves the turn for real. */
function play(
  w: World,
  turn: number,
  bySeat: Record<number, Order[]>,
  joint: JointStrike[] = [],
  event: EventId | null = null,
) {
  const b = board(w, turn, event);
  const orders: OrderSlots[] = w.l.homes.map(() => [null, null, null]);
  for (const [seat, list] of Object.entries(bySeat)) {
    const slots: OrderSlots = [list[0] ?? null, list[1] ?? null, list[2] ?? null];
    const check = gateCheckOrders(b, Number(seat), slots);
    if (!check.ok) throw new Error(`seat ${seat}: ${check.reason}`);
    orders[Number(seat)] = slots;
  }
  const r = resolveTurn({ board: b, orders, active: w.l.homes.map(() => true), jointStrikes: joint });
  w.t = r.territories;
  return r.report;
}

const atk = (from: number, to: number, count: number): Order => ({ kind: "attack", from, to, count });
const owner = (w: World, id: number) => w.t[id]!.owner;

/** The seat's nearest eligible Gates, by the board analysis. */
const nearGates = (w: World, seat: number) =>
  analyse(w.l, { routes: false }).seats[seat]!.options.map((o) => ({
    id: w.l.gates[o.gate]!,
    origin: o.origin,
  }));

/** C1 setup: seat 0 walks to `gate`, captures or conquers it, and is padded to 9 territories. */
function takeGate(w: World, seat: number, gate: number, turn: number) {
  const path = pathTo(w, seat, gate).slice(0, -1);
  const mine = path.filter((id) => owner(w, id) === null || owner(w, id) === seat);
  give(w, seat, mine, 2);
  const last = path.at(-1)!;
  give(w, seat, [last], 6);
  const neutral = owner(w, gate) === null;
  const order: Order = neutral ? { kind: "conquer", from: last, to: gate } : atk(last, gate, 5);
  play(w, turn, { [seat]: [order] });
  expect(owner(w, gate)).toBe(seat);
}

// ─── the boards ───────────────────────────────────────────────────────────────────────────────

describe("prototype boards (§B, §D)", () => {
  for (const n of COUNTS)
    it(`${n}P: connected; every seat has two equally near eligible Gates, each by 3 separate routes`, () => {
      const a = analyse(getGateLayout(n));
      expect(a.connected).toBe(true);
      const first = a.seats.map((s) => s.options[0]!.steps);
      const second = a.seats.map((s) => s.options[1]!.steps);
      expect(new Set(first).size, "nearest option equal for every seat").toBe(1);
      expect(new Set(second).size, "second option equal for every seat").toBe(1);
      for (const s of a.seats) {
        expect(s.nearOptions).toBeGreaterThanOrEqual(2);
        expect(s.options[0]!.routes).toBe(3);
        expect(s.options[1]!.routes).toBe(3);
        // Every Gate is reachable, and the own Gate is nearer to its owner than to any rival.
        expect(s.options.every((o) => Number.isFinite(o.steps))).toBe(true);
        expect(s.ownGate).toBeLessThan(s.ownGateRival);
        expect(s.borders.length).toBeGreaterThanOrEqual(1);
      }
    });

  for (const n of [3, 4, 5, 6])
    it(`${n}P: every seat's Gate can be reached from both sides by its two ring neighbours`, () => {
      const a = analyse(getGateLayout(n));
      for (const s of a.seats) expect(Number.isFinite(s.pincerOnGate!)).toBe(true);
      expect(new Set(a.seats.map((s) => s.pincerOnGate)).size).toBe(1);
    });

  it("each board has one Gate per seat in its own region; the 2-player board adds two Free Gates", () => {
    for (const n of COUNTS) {
      const l = getGateLayout(n);
      expect(l.gateOrigin.filter((o) => o !== null)).toEqual(l.homes.map((_, s) => s));
      expect(l.gateOrigin.filter((o) => o === null)).toHaveLength(n === 2 ? 2 : 0);
      l.homes.forEach((_, s) => expect(l.region[l.gates[s]!]).toBe(s));
      // Every Gate has exactly one bridge, to the CORE.
      for (const g of l.gates) expect(l.adjacency[g]!.filter((x) => x === l.coreId)).toHaveLength(1);
      expect(l.adjacency[l.coreId]).toEqual(l.gates);
    }
  });
});

// ─── the Gate rules ───────────────────────────────────────────────────────────────────────────

describe("universal contested Gates (§A)", () => {
  for (const n of COUNTS)
    it(`${n}P: your own Gate never opens the CORE, even connected and with 9 territories`, () => {
      const w = start(n);
      give(w, 0, pathTo(w, 0, w.l.gates[0]!), 3);
      padTo(w, 0, 9);
      const b = board(w, 5);
      expect(eligibleGates(b, 0)).toEqual([]);
      expect(gateQualification(b, 0).qualified).toBe(false);
      expect(gateValidTargets(b, 0, "attack")).not.toContain(w.l.coreId);
      expect(gateCheckSingle(b, 0, atk(w.l.gates[0]!, w.l.coreId, 2))).toMatch(/own region/);
    });

  it("a captured Gate is usable only if connected; the CORE attack must come from that Gate", () => {
    const w = start(6);
    const [g1, g2] = nearGates(w, 0);
    takeGate(w, 0, g1!.id, 2);
    padTo(w, 0, 9);
    // a second rival Gate, owned but cut off from the Home Base
    give(w, 0, [g2!.id], 4);
    const b = board(w, 5);
    expect(eligibleGates(b, 0)).toEqual([g1!.id]);
    w.t[g1!.id] = { owner: 0, troops: 8 };
    expect(coreAttackSources(board(w, 5), 0)).toEqual([g1!.id]);
    expect(gateCheckSingle(board(w, 5), 0, atk(g2!.id, w.l.coreId, 3))).toMatch(/unbroken route/);
    expect(gateCheckSingle(board(w, 5), 0, atk(g1!.id, w.l.coreId, 7))).toBeNull();
    // before turn 5 the CORE stays closed, as today
    expect(gateCheckSingle(board(w, 4), 0, atk(g1!.id, w.l.coreId, 7))).toMatch(/turn 5/);
  });

  it("a Free Gate (2-player board) is usable by both players", () => {
    const w = start(2);
    const free = w.l.gates.filter((_, i) => w.l.gateOrigin[i] === null);
    for (const seat of [0, 1]) {
      const v = start(2);
      takeGate(v, seat, free[seat]!, 2);
      padTo(v, seat, 9);
      expect(gateQualification(board(v, 5), seat).gates).toEqual([free[seat]]);
    }
    expect(free).toHaveLength(2);
  });

  it("G-4: your own region's bridge is closed to your REINFORCE; an eligible Gate's bridge is open", () => {
    const w = start(6);
    const [g1] = nearGates(w, 0);
    takeGate(w, 0, g1!.id, 2);
    padTo(w, 0, 9);
    give(w, 0, pathTo(w, 0, w.l.gates[0]!), 3);
    w.t[w.l.coreId] = { owner: 0, troops: 2 };
    const b = board(w, 6);
    expect(gateValidTargets(b, 0, "reinforce", g1!.id)).toContain(w.l.coreId);
    expect(gateValidTargets(b, 0, "reinforce", w.l.gates[0]!)).not.toContain(w.l.coreId);
    expect(
      gateCheckSingle(b, 0, { kind: "reinforce", from: w.l.gates[0]!, to: w.l.coreId, count: 2 }),
    ).toMatch(/bridge is closed/);
  });
});

// ─── strategic examples (§C), on every board ──────────────────────────────────────────────────

describe("strategic examples (§C)", () => {
  for (const n of COUNTS)
    it(`${n}P C1: a player captures a rival's Gate alone, qualifies and storms the CORE from it`, () => {
      const w = start(n);
      const rival = nearGates(w, 0).find((g) => g.origin !== null)!;
      takeGate(w, 0, rival.id, 2);
      padTo(w, 0, 9);
      w.t[rival.id] = { owner: 0, troops: 8 };
      const report = play(w, 5, { 0: [atk(rival.id, w.l.coreId, 7)] });
      expect(report.battles.find((x) => x.target === w.l.coreId)!.captor).toBe(0);
      expect(holdsGateChain(board(w, 6), 0)).toBe(true);
    });

  for (const n of [3, 4, 5, 6])
    it(`${n}P C2/C3: ring neighbours take a fortified Gate together; apart, the same attacks fail`, () => {
      for (const lead of [0, 1] as const)
        for (const pact of [true, false]) {
          const w = start(n);
          const target = 1;
          const [L, R] = pincerPartners(n, target)!;
          const gate = w.l.gates[target]!;
          // two different tiles next to the Gate, one from each side
          const dL = walk(w.l, L);
          const dR = walk(w.l, R);
          const around = w.l.adjacency[gate]!.filter(
            (x) => x !== w.l.coreId && w.l.tiles[x]!.kind === "land",
          );
          const a = around.sort((x, y) => dL[x]! - dL[y]!)[0]!;
          const b = around.filter((x) => x !== a).sort((x, y) => dR[x]! - dR[y]!)[0]!;
          const pathA = pathTo(w, L, a, new Set([gate]));
          const pathB = pathTo(w, R, b, new Set([gate, ...pathA]));
          give(w, L, pathA, 2);
          give(w, R, pathB, 2);
          give(w, L, [a], 5);
          give(w, R, [b], 5);
          w.t[gate] = { owner: target, troops: 5 };
          const leader = lead === 0 ? L : R;
          const support = lead === 0 ? R : L;
          const b5 = board(w, 3);
          expect(pincerProblem(b5, { proposer: L, partner: R, target: gate, lead: leader })).toBeNull();
          const report = play(
            w,
            3,
            { [L]: [atk(a, gate, 4)], [R]: [atk(b, gate, 4)], [target]: [{ kind: "fortify", at: gate }] },
            pact ? [{ proposer: leader, partner: support, target: gate }] : [],
          );
          const battle = report.battles.find((x) => x.target === gate)!;
          if (pact) {
            // one side of 8 against 5 + 2: the lead takes the Gate with 1 troop
            expect(battle.sides).toHaveLength(1);
            expect(battle.captor).toBe(leader);
            expect(battle.after).toBe(1); // before end-of-turn growth
            expect(owner(w, gate)).toBe(leader);
          } else {
            // two sides of 4: a standoff between attackers, and the Gate holds
            expect(battle.sides).toHaveLength(2);
            expect(battle.captor).toBeNull();
            expect(owner(w, gate)).toBe(target);
          }
        }
    });

  for (const n of COUNTS)
    it(`${n}P C4/C5: losing the Gate ends CORE access; capturing a second Gate restores it`, () => {
      const w = start(n);
      const [g1, g2] = nearGates(w, 0);
      takeGate(w, 0, g1!.id, 2);
      padTo(w, 0, 10, new Set(pathTo(w, 0, g2!.id)));
      expect(gateQualification(board(w, 5), 0).qualified).toBe(true);
      // C4: a rival takes it back (its original owner, or player 2 on a Free Gate)
      const taker = g1!.origin ?? 1;
      const from = w.l.adjacency[g1!.id]!.find(
        (x) => x !== w.l.coreId && w.t[x]!.owner === null && w.l.tiles[x]!.kind === "land",
      )!;
      give(w, taker, [from], 8);
      w.t[g1!.id] = { owner: 0, troops: 2 };
      play(w, 5, { [taker]: [atk(from, g1!.id, 7)] });
      expect(owner(w, g1!.id)).toBe(taker);
      const after = board(w, 6);
      expect(gateQualification(after, 0).qualified).toBe(false);
      expect(gateValidTargets(after, 0, "attack")).not.toContain(w.l.coreId);
      expect(holdsGateChain(after, 0)).toBe(false);
      // C5: a second eligible Gate restores access
      takeGate(w, 0, g2!.id, 6);
      expect(gateQualification(board(w, 7), 0).gates).toEqual([g2!.id]);
    });

  for (const n of [4, 5, 6])
    it(`${n}P C6: a Truce between players racing for separate Gates gives neither the other's Gate`, () => {
      const w = start(n);
      const A = 0;
      const B = 2;
      const gA = nearGates(w, A).find((g) => g.origin !== null && g.origin !== B)!;
      const gB = nearGates(w, B).find((g) => g.origin !== null && g.origin !== A && g.origin !== gA.origin)!;
      const p = newPactState(n);
      p.truces.push({ a: A, b: B, from: 2, until: 3 });
      takeGate(w, A, gA.id, 2);
      takeGate(w, B, gB.id, 2);
      expect(truceInForce(p, A, B, 3)).toBeTruthy();
      padTo(w, A, 9);
      padTo(w, B, 9);
      expect(gateQualification(board(w, 5), A).gates).toEqual([gA.id]);
      expect(gateQualification(board(w, 5), B).gates).toEqual([gB.id]);
      // The Truce doesn't stop either of them forming a Pincer against a third player (seat 1).
      expect(pincerPartners(n, 1)).toEqual([A, B]);
      // Breaking it is still a public Betrayal (−2 Influence), exactly as today.
      const free = (id: number) => w.t[id]!.owner === null && w.l.tiles[id]!.kind === "land";
      const victim = w.l.tiles.find((x) => free(x.id) && w.l.adjacency[x.id]!.some(free))!.id;
      const src = w.l.adjacency[victim]!.find(free)!;
      give(w, B, [victim], 2);
      give(w, A, [src], 6);
      const report = play(w, 3, { [A]: [atk(src, victim, 5)] });
      expect(settleTurn(p, report.battles, 3).betrayals).toEqual([{ seat: A, against: B, turn: 3 }]);
    });
});

// ─── Pincer PACT rules ────────────────────────────────────────────────────────────────────────

describe("Pincer PACT eligibility and resolution (§A)", () => {
  it("only the target owner's two ring neighbours qualify; never in 2-player games", () => {
    expect(pincerPartners(2, 0)).toBeNull();
    expect(pincerPartners(6, 1)).toEqual([0, 2]);
    expect(pincerPartners(6, 0)).toEqual([5, 1]);
    expect(pincerPartners(3, 2)).toEqual([1, 0]);
    // a departed seat is skipped: with seat 2 gone, seat 1's neighbours are 0 and 3
    expect(pincerPartners(6, 1, [true, true, false, true, true, true])).toEqual([0, 3]);
  });

  it("refuses a non-neighbour pair, the CORE, a Home Base, neutral land, and a partner with no adjacent source", () => {
    const w = start(6);
    const gate = w.l.gates[1]!;
    const around = w.l.adjacency[gate]!.filter((x) => x !== w.l.coreId);
    give(w, 0, [around[0]!], 4);
    give(w, 3, [around[1]!], 4);
    const b = board(w, 3);
    expect(pincerProblem(b, { proposer: 0, partner: 3, target: gate, lead: 0 })).toMatch(/two neighbours/);
    expect(pincerProblem(b, { proposer: 0, partner: 2, target: w.l.coreId, lead: 0 })).toMatch(/CORE/);
    expect(pincerProblem(b, { proposer: 0, partner: 2, target: w.l.homes[1]!, lead: 0 })).toMatch(
      /Home Bases/,
    );
    expect(pincerProblem(b, { proposer: 0, partner: 2, target: around[2]!, lead: 0 })).toMatch(/neutral/);
    expect(pincerProblem(b, { proposer: 0, partner: 2, target: gate, lead: 0 })).toMatch(/partner needs/);
    expect(pincerProblem(b, { proposer: 0, partner: 2, target: gate, lead: 4 })).toMatch(/lead/);
  });

  it("atomic: a partner who doesn't attack leaves the other's attack as an ordinary, uncombined one", () => {
    const w = start(6);
    const gate = w.l.gates[1]!;
    const [a, b] = w.l.adjacency[gate]!.filter((x) => x !== w.l.coreId && w.l.tiles[x]!.kind === "land");
    give(w, 0, [a!], 6);
    give(w, 2, [b!], 6);
    const report = play(w, 3, { 0: [atk(a!, gate, 5)] }, [{ proposer: 0, partner: 2, target: gate }]);
    const battle = report.battles.find((x) => x.target === gate)!;
    expect(battle.sides).toEqual([expect.objectContaining({ seats: [0], sent: 5 })]);
  });

  it("events treat the combined force as one side: War Drums +1 once, Exhaustion −1 once, Blitz ties", () => {
    const setup = () => {
      const w = start(6);
      const gate = w.l.gates[1]!;
      const [a, b] = w.l.adjacency[gate]!.filter((x) => x !== w.l.coreId && w.l.tiles[x]!.kind === "land");
      give(w, 0, [a!], 6);
      give(w, 2, [b!], 6);
      return { w, gate, a: a!, b: b! };
    };
    const strike = (event: EventId, send: number, garrison: number) => {
      const { w, gate, a, b } = setup();
      w.t[gate] = { owner: 1, troops: garrison };
      const r = play(
        w,
        3,
        { 0: [atk(a, gate, send)], 2: [atk(b, gate, send)] },
        [{ proposer: 0, partner: 2, target: gate }],
        event,
      );
      return { battle: r.battles.find((x) => x.target === gate)!, w, gate };
    };
    expect(strike("warDrums", 3, 2).battle.sides[0]!.strength).toBe(7);
    expect(strike("exhaustion", 3, 2).battle.sides[0]!.strength).toBe(5);
    // Blitz: the combined 6 ties a garrison of 6 and captures with 1
    const blitz = strike("blitz", 3, 6);
    expect(blitz.battle.captor).toBe(0);
    expect(blitz.battle.after).toBe(1);
    expect(blitz.w.t[blitz.gate]!.owner).toBe(0);
    // Mud Season limits each source territory to 4, not the combined side: 4 + 4 is allowed
    expect(strike("mudSeason", 4, 2).battle.sides[0]!.sent).toBe(8);
  });
});

// ─── the Gate Lab's step-by-step examples ─────────────────────────────────────────────────────

describe("Gate Lab examples (every board they apply to)", () => {
  for (const s of SCENARIO_LIST)
    for (const n of COUNTS.filter((x) => x >= s.min))
      it(`${s.id} on ${n}P: every order is legal under the redesigned rules and resolves as described`, () => {
        const steps = buildScenario(s.id, n);
        expect(steps.length).toBeGreaterThan(1);
        const last = steps.at(-1)!;
        const l = getGateLayout(n);
        const battles = steps.flatMap((x) => x.report?.battles ?? []);
        if (s.id === "c1") expect(last.territories[l.coreId]!.owner).toBe(0);
        if (s.id === "c2") expect(battles.at(-1)!.captor).toBe(pincerPartners(n, 1)![0]);
        if (s.id === "c3") expect(battles.at(-1)!.captor).toBeNull();
        if (s.id === "c4") {
          const b = { layout: l, territories: last.territories, turn: last.turn };
          expect(gateQualification(b, 0).qualified).toBe(true);
        }
        if (s.id === "c6") expect(battles.filter((b) => b.captor !== null)).toHaveLength(2);
      });
});
