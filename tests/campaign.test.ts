/**
 * Phase 4 and the Phase 2 review decisions:
 *   the CORE campaign (SPEC §9, C.7), Influence and victory (§14), recovery growth (H-17),
 *   leaving as a forfeit with an abandoned Home Base (H-13), and the planner's troop budget (H-14).
 */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { getLayout, type BoardLayout, routeTo, usableGatesByDistance } from "../src/domain/hex/layout.ts";
import { walkDistances } from "../src/domain/hex/fairness.ts";
import { entryRoute } from "./support.ts";
import {
  checkOrders,
  checkSingle,
  emptySlots,
  maxCount,
  sourceBudget,
  type Order,
  type OrderSlots,
} from "../src/domain/conquest/orders.ts";
import {
  RECOVERY_CAP,
  RECOVERY_GROWTH,
  RECOVERY_THRESHOLD,
  resolveTurn,
  type TurnResult,
} from "../src/domain/conquest/resolve.ts";
import {
  advance,
  CORE_HOLD_TO_WIN,
  createGame,
  depart,
  resolveNow,
  setOrder,
  seatStats,
  RESOLUTION_MS,
  type GameState,
} from "../src/domain/conquest/game.ts";
import {
  CORE_OPENS_TURN,
  MAX_TROOPS,
  connectedGates,
  qualification,
  territoryCount,
  validTargets,
  type BoardState,
  type Territory,
} from "../src/domain/conquest/targets.ts";

const COUNTS = [2, 3, 4, 5, 6] as const;
const T0 = 5_000_000;

type Board = BoardState & { territories: Territory[] };

function blank(n: number): Board {
  const layout = getLayout(n);
  const territories: Territory[] = layout.tiles.map(() => ({ owner: null, troops: 0 }));
  territories[layout.coreId] = { owner: null, troops: 6 };
  layout.homes.forEach((h, s) => (territories[h] = { owner: s, troops: 4 }));
  // Unit boards plan on the first turn the CORE is open; the turn limit has its own tests.
  return { layout, territories, turn: CORE_OPENS_TURN };
}
const put = (b: { territories: Territory[] }, id: number, owner: number | null, troops: number) =>
  (b.territories[id] = { owner, troops });
const slots = (...orders: (Order | null)[]): OrderSlots => {
  const s = emptySlots();
  orders.forEach((o, i) => (s[i] = o));
  return s;
};
function run(b: Board, bySeat: Record<number, OrderSlots>, active?: boolean[]): TurnResult {
  const n = b.layout.players;
  return resolveTurn({
    board: b,
    orders: Array.from({ length: n }, (_, s) => bySeat[s] ?? emptySlots()),
    active: active ?? Array.from({ length: n }, () => true),
  });
}
/** A shortest route from a seat's Home Base to the nearest Gate it may use (Home Base first). */
function route(layout: BoardLayout, seat: number): number[] {
  return routeTo(layout, seat, usableGatesByDistance(layout, seat)[0]!);
}
/** Every seat gets Breaker, which none of these set-ups complete, so the mission term stays 0. */
const quietMissions = (g: GameState) =>
  g.missions.forEach((m) => {
    m.offered = ["breaker", "bulwark"];
    m.chosen = "breaker";
  });
/** A game's board as a mutable BoardState. */
const gb = (g: GameState) => ({ layout: getLayout(g.players), territories: g.territories, turn: g.turn });

/** Gives a seat its Home→Gate route plus the nearest free land, up to `total` territories. */
function qualify(b: Board, seat: number, total = 9, troops = 2) {
  const { layout } = b;
  const path = entryRoute(layout, b.territories, seat);
  for (const id of path) if (layout.tiles[id]!.kind !== "home") put(b, id, seat, troops);
  const d = walkDistances(layout, layout.homes[seat]!);
  const extra = layout.tiles
    .filter((t) => t.kind === "land" && b.territories[t.id]!.owner === null)
    .sort((x, y) => d[x.id]! - d[y.id]! || x.id - y.id);
  for (const t of extra) {
    if (territoryCount(b, seat) >= total) break;
    put(b, t.id, seat, troops);
  }
  return path;
}

// ─── recovery growth (H-17) ───────────────────────────────────────────────────────────────────

describe("recovery growth (H-17)", () => {
  for (const n of COUNTS) {
    it(`${n}P: +3 up to 8 at 3 or fewer territories; +2 up to 6 from 4`, () => {
      const b = blank(n);
      const home = b.layout.homes[0]!;
      const [a, c, d] = b.layout.adjacency[home]!.filter((x) => b.layout.tiles[x]!.kind !== "home");
      put(b, a!, 0, 3);
      put(b, c!, 0, 3);
      // 3 territories (Home Base included): recovery, +3 in total
      let r = run(b, {});
      expect(r.territories[home]).toEqual({ owner: 0, troops: 4 + RECOVERY_GROWTH });
      expect(r.report.recovery).toContain(0);
      // capped at 8, never above
      put(b, home, 0, 7);
      expect(run(b, {}).territories[home]!.troops).toBe(RECOVERY_CAP);
      put(b, home, 0, 8);
      expect(run(b, {}).territories[home]!.troops).toBe(8);
      // a 4th territory switches it off: normal +2 up to 6
      put(b, home, 0, 4);
      put(b, d!, 0, 3);
      r = run(b, {});
      expect(r.territories[home]!.troops).toBe(6);
      expect(r.report.recovery).not.toContain(0);
    });

    it(`${n}P: eligibility is counted after battles and conquests, before growth`, () => {
      const b = blank(n);
      const home = b.layout.homes[0]!;
      const nb = b.layout.adjacency[home]!.filter((x) => b.layout.tiles[x]!.kind !== "home");
      // 4 territories at the start of the turn, but one is lost in battle → 3 → recovery this turn
      put(b, nb[0]!, 0, 1);
      put(b, nb[1]!, 0, 3);
      put(b, nb[2]!, 0, 3);
      const enemy = b.layout.adjacency[nb[0]!]!.find(
        (x) => b.territories[x]!.owner === null && b.layout.tiles[x]!.kind === "land",
      )!;
      put(b, enemy, 1, 5);
      let r = run(b, { 1: slots({ kind: "attack", from: enemy, to: nb[0]!, count: 4 }) });
      expect(r.territories[nb[0]!]!.owner).toBe(1);
      expect(r.territories[home]!.troops).toBe(7);
      // 3 territories at the start, but a CONQUER makes 4 → no recovery
      put(b, nb[0]!, null, 0);
      put(b, enemy, null, 0);
      put(b, home, 0, 4);
      r = run(b, { 0: slots({ kind: "conquer", from: nb[1]!, to: nb[0]! }) });
      expect(r.territories[nb[0]!]!.owner).toBe(0);
      expect(r.territories[home]!.troops).toBe(6);
      expect(r.report.recovery).not.toContain(0);
    });

    it(`${n}P: a player walled in on 1 territory breaks out and recovers to 4+`, () => {
      // Seat 0 owns only its Home Base. Every neighbour belongs to seat 1 with 3 troops,
      // and seat 1 fortifies the wall seat 0 attacks every single turn (worst case).
      const b = blank(n);
      const home = b.layout.homes[0]!;
      const walls = b.layout.adjacency[home]!;
      for (const w of walls) put(b, w, 1, 3);
      let turns = 0;
      while (territoryCount(b, 0) < 4 && turns < 12) {
        turns++;
        const target = walls.find((w) => b.territories[w]!.owner !== 0)!;
        const mine: (Order | null)[] = [];
        const h = b.territories[home]!.troops;
        if (h >= 6) mine.push({ kind: "attack", from: home, to: target, count: h - 1 });
        else {
          const free = walls.find((w) => b.territories[w]!.owner === null);
          if (free !== undefined) mine.push({ kind: "conquer", from: home, to: free });
        }
        for (const w of walls)
          if (b.territories[w]!.owner === 0 && b.territories[w]!.troops >= 2) {
            const empty = b.layout.adjacency[w]!.find(
              (x) => b.territories[x]!.owner === null && b.layout.tiles[x]!.kind === "land",
            );
            if (empty !== undefined && mine.length < 3) mine.push({ kind: "conquer", from: w, to: empty });
          }
        const theirs: (Order | null)[] =
          b.territories[target]!.owner === 1 ? [{ kind: "fortify", at: target }] : [];
        const set = slots(...mine);
        expect(checkOrders(b, 0, set).ok).toBe(true);
        const r = run(b, { 0: set, 1: slots(...theirs) });
        b.territories.splice(0, b.territories.length, ...r.territories);
      }
      expect(territoryCount(b, 0)).toBeGreaterThanOrEqual(4);
      expect(turns).toBeLessThanOrEqual(8);
    });
  }

  it("never applies at 4+ territories, never exceeds +3 or 8, and a small player's growth stays small", () => {
    // Random boards: recovery is exactly the post-battle "3 or fewer" set; the Home Base never
    // gains more than 3 or passes 8; and a player on ≤3 territories gains at most 3 + 1 + 1 troops
    // a turn, so staying small can never out-produce expanding (a 9-territory player can gain 10).
    fc.assert(
      fc.property(
        fc.constantFrom(...COUNTS),
        fc.array(fc.tuple(fc.nat(90), fc.integer({ min: -1, max: 5 }), fc.integer({ min: 1, max: 8 })), {
          maxLength: 40,
        }),
        (n, cells) => {
          const b = blank(n);
          for (const [id0, owner, troops] of cells) {
            const id = id0 % b.layout.tiles.length;
            const t = b.layout.tiles[id]!;
            if (t.kind === "home" || id === b.layout.coreId || owner >= n) continue;
            put(b, id, owner < 0 ? null : owner, owner < 0 ? 0 : troops);
          }
          for (const h of b.layout.homes) b.territories[h]!.troops = 1 + (h % 8);
          const r = run(b, {});
          for (let s = 0; s < n; s++) {
            const after = territoryCount({ layout: b.layout, territories: r.territories, turn: b.turn }, s);
            expect(r.report.recovery.includes(s)).toBe(after <= RECOVERY_THRESHOLD);
            const home = b.layout.homes[s]!;
            const gain = r.territories[home]!.troops - b.territories[home]!.troops;
            expect(gain).toBeGreaterThanOrEqual(0);
            expect(gain).toBeLessThanOrEqual(3);
            expect(r.territories[home]!.troops).toBeLessThanOrEqual(MAX_TROOPS);
            if (after <= RECOVERY_THRESHOLD) {
              const total = (ts: readonly Territory[]) =>
                ts.reduce((a, t) => a + (t.owner === s ? t.troops : 0), 0);
              expect(total(r.territories) - total(b.territories)).toBeLessThanOrEqual(5);
            }
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});

// ─── troop budget shown by the planner (H-14) ────────────────────────────────────────────────

describe("source budget (H-14)", () => {
  it("matches the largest count the server accepts, accounting for the other orders", () => {
    fc.assert(
      fc.property(fc.constantFrom(...COUNTS), fc.integer({ min: 2, max: 8 }), fc.nat(), (n, troops, pick) => {
        const b = blank(n);
        const home = b.layout.homes[0]!;
        put(b, home, 0, troops);
        const nb = b.layout.adjacency[home]!.filter((x) => b.layout.tiles[x]!.kind === "land");
        const [a, c] = [nb[pick % nb.length]!, nb[(pick + 1) % nb.length]!];
        put(b, a, 1, 1);
        const others = slots(a !== c ? { kind: "conquer", from: home, to: c } : null);
        const budget = sourceBudget(b, 0, others, 1, home);
        const max = maxCount(b, 0, others, 1, { kind: "attack", from: home, to: a, count: 1 });
        expect(budget.freeToAttack).toBe(max);
        expect(budget.committed).toBe(a !== c ? 1 : 0);
      }),
      { numRuns: 200 },
    );
  });

  it("troops reinforced in may attack, but are never offered to move on", () => {
    const b = blank(6);
    const [home, x, y] = route(b.layout, 0);
    put(b, x!, 0, 1);
    put(b, y!, 0, 1);
    const set = slots({ kind: "reinforce", from: home!, to: x!, count: 3 });
    const bx = sourceBudget(b, 0, set, 1, x!);
    expect(bx).toMatchObject({ troops: 1, incoming: 3, freeToAttack: 3, freeToMove: 0 });
    expect(checkOrders(b, 0, slots(set[0]!, { kind: "reinforce", from: x!, to: y!, count: 1 })).ok).toBe(
      false,
    );
  });
});

// ─── the CORE campaign (SPEC §9) ─────────────────────────────────────────────────────────────

/** Plays one turn on a game: place orders (each must be accepted), resolve, and move to the next turn. */
function playTurn(g: GameState, bySeat: Record<number, Order[]>, now: number): number {
  for (const [seat, list] of Object.entries(bySeat))
    list.forEach((o, i) => {
      const r = setOrder(g, Number(seat), i, o);
      if (!r.ok) throw new Error(`seat ${seat} order ${i}: ${r.error}`);
    });
  resolveNow(g, now);
  advance(g, now + RESOLUTION_MS);
  return now + RESOLUTION_MS + 1;
}

describe("CORE campaign", () => {
  it("C.7 end to end: capture at Hold 0, repel, Gate taken resets Hold, retaken, then Hold 3/3 wins", () => {
    const g = createGame(3, T0);
    g.events = Array.from({ length: 400 }, () => "calmWaters" as const); // the worked example has no event
    g.turn = CORE_OPENS_TURN; // the example is set later in the match, when the CORE is open
    const L = getLayout(3);
    const blue = qualify(gb(g), 0, 10);
    const crimson = qualify(gb(g), 1, 9);
    const gateB = blue[blue.length - 1]!; // the rival Gate Blue entered through
    const gateC = crimson[crimson.length - 1]!;
    expect(qualification({ layout: L, territories: g.territories, turn: g.turn }, 0).qualified).toBe(true);
    let now = T0;

    // First turn played (C.7 turn 10): Blue's Gate at 8 attacks with 7 against the guardian's 6.
    g.territories[gateB]!.troops = 8;
    now = playTurn(g, { 0: [{ kind: "attack", from: gateB, to: L.coreId, count: 7 }] }, now);
    expect(g.territories[L.coreId]!.owner).toBe(0);
    expect(g.lastReport!.battles[0]!.after).toBe(1);
    expect(g.core).toEqual({ holder: 0, hold: 0 });

    // Next turn (turn 11): Blue reinforces and fortifies the CORE; Crimson storms with 7 and is repelled.
    g.territories[gateB]!.troops = 8;
    g.territories[gateC]!.troops = 8;
    now = playTurn(
      g,
      {
        0: [
          { kind: "reinforce", from: gateB, to: L.coreId, count: 4 },
          { kind: "fortify", at: L.coreId },
        ],
        1: [{ kind: "attack", from: gateC, to: L.coreId, count: 7 }],
      },
      now,
    );
    const storm = g.lastReport!.battles.find((x) => x.target === L.coreId)!;
    expect(storm).toMatchObject({ defence: 8, captor: null });
    expect(g.core).toEqual({ holder: 0, hold: 1 });

    // Next turn (turn 12): Emerald, not qualified, takes Blue's Gate. The chain is cut: Hold back to 0.
    const nextToGate = L.adjacency[gateB]!.find(
      (x) => x !== L.coreId && g.territories[x]!.owner !== 0 && L.tiles[x]!.kind === "land",
    );
    const em = nextToGate ?? L.adjacency[gateB]!.find((x) => x !== L.coreId && x !== blue[blue.length - 2])!;
    put(g, em, 2, 8);
    g.territories[gateB]!.troops = 2;
    expect(qualification({ layout: L, territories: g.territories, turn: g.turn }, 2).qualified).toBe(false);
    now = playTurn(g, { 2: [{ kind: "attack", from: em, to: gateB, count: 7 }] }, now);
    expect(g.territories[gateB]!.owner).toBe(2);
    expect(g.territories[L.coreId]!.owner).toBe(0);
    expect(g.core).toEqual({ holder: 0, hold: 0 });

    // Next turn (turn 13): Blue retakes the Gate from its route; the chain is whole: Hold 1/3.
    const before = blue[blue.length - 2]!;
    g.territories[before]!.troops = 8;
    now = playTurn(g, { 0: [{ kind: "attack", from: before, to: gateB, count: 7 }] }, now);
    expect(g.territories[gateB]!.owner).toBe(0);
    expect(connectedGates({ layout: L, territories: g.territories, turn: g.turn }, 0)).toContain(gateB);
    expect(g.core).toEqual({ holder: 0, hold: 1 });

    // Two clean turns: Hold 2/3, then 3/3, which decides the match after its report is shown.
    now = playTurn(g, {}, now);
    expect(g.core.hold).toBe(2);
    expect(g.phase).toBe("planning");
    for (const s of [0, 1, 2]) setOrder(g, s, 0, null);
    resolveNow(g, now);
    expect(g.core.hold).toBe(3);
    expect(g.pendingEnd).toBe("core");
    expect(g.phase).toBe("resolution");
    advance(g, now + RESOLUTION_MS);
    expect(g.phase).toBe("ended");
    expect(g.endReason).toBe("core");
    expect(g.winners).toEqual([0]);
    const st = seatStats(g);
    expect(st.find((r) => r.seat === 0)).toMatchObject({ winner: true, holdsCore: true });
    expect(st.filter((r) => r.winner)).toHaveLength(1);
  });

  it("Hold resets when the holder drops below 9 territories, even while keeping the CORE", () => {
    const g = createGame(2, T0);
    const L = getLayout(2);
    const path = qualify(gb(g), 0, 9);
    g.territories[L.coreId] = { owner: 0, troops: 3 };
    g.core = { holder: 0, hold: 1 };
    // Seat 1 takes one of seat 0's non-route territories: 8 territories left.
    const neutralNext = (id: number) =>
      L.adjacency[id]!.find((x) => g.territories[x]!.owner === null && L.tiles[x]!.kind === "land");
    const spare = g.territories.findIndex(
      (t, id) =>
        t.owner === 0 && !path.includes(id) && L.tiles[id]!.kind === "land" && neutralNext(id) !== undefined,
    );
    const from = neutralNext(spare)!;
    put(g, from, 1, 8);
    g.territories[spare]!.troops = 1;
    playTurn(g, { 1: [{ kind: "attack", from, to: spare, count: 5 }] }, T0);
    expect(territoryCount({ layout: L, territories: g.territories, turn: g.turn }, 0)).toBe(8);
    expect(g.core).toEqual({ holder: 0, hold: 0 });
  });

  it("a capture by a new holder restarts Hold at 0; a departing holder releases the CORE", () => {
    const g = createGame(3, T0);
    g.turn = CORE_OPENS_TURN;
    const L = getLayout(3);
    qualify(gb(g), 0, 9);
    const gate1 = qualify(gb(g), 1, 9).at(-1)!;
    g.territories[L.coreId] = { owner: 0, troops: 1 };
    g.core = { holder: 0, hold: 2 };
    g.territories[gate1]!.troops = 8;
    playTurn(g, { 1: [{ kind: "attack", from: gate1, to: L.coreId, count: 7 }] }, T0);
    expect(g.core).toEqual({ holder: 1, hold: 0 });
    depart(g, 1, T0 + 99_999);
    expect(g.territories[L.coreId]).toEqual({ owner: null, troops: 6 });
    expect(g.core).toEqual({ holder: null, hold: 0 });
    expect(g.phase).not.toBe("ended");
  });

  it("OPEN-6: a CORE attack before turn 5 is rejected on every board, by highlights and by the server", () => {
    for (const n of COUNTS) {
      const g = createGame(n, T0);
      qualify(gb(g), 0, 9);
      const gate = connectedGates(gb(g), 0)[0]!;
      g.territories[gate]!.troops = 8;
      const L = getLayout(n);
      const strike: Order = { kind: "attack", from: gate, to: L.coreId, count: 7 };
      for (let turn = 1; turn < CORE_OPENS_TURN; turn++) {
        g.turn = turn;
        expect(validTargets(gb(g), 0, "attack")).not.toContain(L.coreId);
        expect(checkSingle(gb(g), 0, strike)).toBe("The CORE can't be attacked before turn 5.");
        const r = setOrder(g, 0, 0, strike);
        expect(r).toEqual({ ok: false, error: "The CORE can't be attacked before turn 5." });
        expect(g.orders[0]![0]).toBeNull();
      }
      g.turn = CORE_OPENS_TURN;
      expect(validTargets(gb(g), 0, "attack")).toContain(L.coreId);
      expect(setOrder(g, 0, 0, strike)).toEqual({ ok: true });
    }
  });

  it("OPEN-6: the earliest possible CORE victory is turn 8, on all 5 boards", () => {
    // Best case for the attacker, stronger than any real opening: qualified with a full Gate from
    // turn 1, nobody else moving, and the CORE assault attempted every single turn.
    for (const n of COUNTS) {
        const g = createGame(n, T0);
        const L = getLayout(n);
        qualify(gb(g), 0, 12, 3);
        const gate = connectedGates(gb(g), 0)[0]!;
        let now = T0;
        let captured = 0;
        while (g.phase !== "ended") {
          g.territories[gate]!.troops = 8;
          const strike: Order = { kind: "attack", from: gate, to: L.coreId, count: 7 };
          const turn = g.turn;
          const placed = g.territories[L.coreId]!.owner === 0 ? { ok: false } : setOrder(g, 0, 0, strike);
          expect(placed.ok).toBe(turn >= CORE_OPENS_TURN && g.territories[L.coreId]!.owner !== 0);
          resolveNow(g, now);
          if (!captured && g.territories[L.coreId]!.owner === 0) captured = turn;
          advance(g, now + RESOLUTION_MS);
          now += RESOLUTION_MS + 1;
          expect(turn).toBeLessThanOrEqual(CORE_OPENS_TURN + CORE_HOLD_TO_WIN);
        }
        expect(captured).toBe(CORE_OPENS_TURN);
        expect(g.endReason).toBe("core");
        expect(g.turn).toBe(CORE_OPENS_TURN + CORE_HOLD_TO_WIN); // turn 8
        expect(g.winners).toEqual([0]);
      }
  });

  it("only a qualified player may attack the CORE, and only from a Gate", () => {
    for (const n of COUNTS) {
      const b = blank(n);
      qualify(b, 0, 8);
      expect(validTargets(b, 0, "attack")).not.toContain(b.layout.coreId);
      qualify(b, 0, 9);
      b.territories[b.layout.gates[0]!]!.troops = 8;
      expect(validTargets(b, 0, "attack")).toContain(b.layout.coreId);
      expect(b.layout.adjacency[b.layout.coreId]!.every((x) => b.layout.tiles[x]!.kind === "gate")).toBe(
        true,
      );
    }
  });
});

// ─── No turn limit, the CORE as the only win, and forfeit (FINAL LOCK Part A) ─────────────────

describe("the end of the match", () => {
  for (const n of COUNTS)
    it(`${n}P: there is no turn limit: play continues past turns 12, 16, 20 and 40 with no winner`, () => {
      const g = createGame(n, T0);
      quietMissions(g);
      const L = getLayout(n);
      qualify(gb(g), 1, 14); // the biggest territory never wins on its own
      let now = T0;
      while (g.turn <= 40) {
        expect(g.phase).toBe("planning");
        resolveNow(g, now);
        advance(g, now + RESOLUTION_MS);
        now += RESOLUTION_MS + 1;
      }
      expect(g.phase).toBe("planning");
      expect(g.turn).toBe(41);
      expect(g.endReason).toBeNull();
      expect(g.winners).toEqual([]);
      expect(territoryCount({ layout: L, territories: g.territories, turn: g.turn }, 1)).toBeGreaterThanOrEqual(14);
      // every turn from 2 on still deals an event
      expect(g.events.length).toBeGreaterThanOrEqual(41);
    });

  it("holding the CORE without qualifying never wins, however long it is held", () => {
    const g = createGame(3, T0);
    quietMissions(g);
    const L = getLayout(3);
    g.territories[L.coreId] = { owner: 0, troops: 8 };
    g.core = { holder: 0, hold: 0 };
    let now = T0;
    for (let i = 0; i < 25; i++) {
      resolveNow(g, now);
      advance(g, now + RESOLUTION_MS);
      now += RESOLUTION_MS + 1;
    }
    expect(g.phase).toBe("planning");
    expect(g.core.hold).toBe(0);
    expect(seatStats(g).every((r) => !r.winner)).toBe(true);
  });

  for (const n of COUNTS) {
    it(`${n}P: leaving is a forfeit: land neutral, Home Base abandoned; play continues with 2+`, () => {
      const g = createGame(n, T0);
      const L = getLayout(n);
      const leaver = n - 1;
      const land = L.adjacency[L.homes[leaver]!]!.find((x) => L.tiles[x]!.kind === "land")!;
      put(g, land, leaver, 3);
      depart(g, leaver, T0 + 1);
      expect(g.territories[land]).toEqual({ owner: null, troops: 0 });
      // the abandoned Home Base: still on the map, never grows, counts for nothing
      const home = L.homes[leaver]!;
      expect(g.territories[home]!.owner).toBe(leaver);
      const st = seatStats(g).find((r) => r.seat === leaver)!;
      expect(st).toMatchObject({ territories: 0, troops: 0, departed: true, winner: false });
      expect(setOrder(g, leaver, 0, { kind: "fortify", at: home }).ok).toBe(false);
      if (n === 2) {
        expect(g.phase).toBe("ended");
        expect(g.endReason).toBe("forfeit");
        expect(g.winners).toEqual([0]);
        expect(seatStats(g).find((r) => r.seat === 0)).toMatchObject({ winner: true });
      } else {
        expect(g.phase).toBe("planning");
        const troops = g.territories[home]!.troops;
        resolveNow(g, T0 + 2);
        expect(g.territories[home]!.troops).toBe(troops);
        expect(g.lastReport!.recovery).not.toContain(leaver);
        expect(
          validTargets({ layout: L, territories: g.territories, turn: g.turn }, 0, "attack"),
        ).not.toContain(home);
      }
    });
  }
});
