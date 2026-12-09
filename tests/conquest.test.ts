import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { getLayout, type BoardLayout } from "../src/domain/hex/layout.ts";
import { walkDistances } from "../src/domain/hex/fairness.ts";
import {
  checkOrders,
  emptySlots,
  maxCount,
  parseOrder,
  type Order,
  type OrderSlots,
} from "../src/domain/conquest/orders.ts";
import { EVENT_IDS } from "../src/domain/conquest/events.ts";
import { resolveTurn, type JointStrike, type TurnResult } from "../src/domain/conquest/resolve.ts";
import {
  advance,
  createGame,
  depart,
  maybeResolveEarly,
  setLocked,
  setOrder,
  standings,
  PLANNING_MS,
  RESOLUTION_MS,
} from "../src/domain/conquest/game.ts";
import {
  CORE_OPENS_TURN,
  CORE_QUALIFY_TERRITORIES,
  MAX_TROOPS,
  validTargets,
  type BoardState,
  type Territory,
} from "../src/domain/conquest/targets.ts";

const COUNTS = [2, 3, 4, 5, 6] as const;

// ─── helpers ──────────────────────────────────────────────────────────────────────────────────

type Board = BoardState & { territories: Territory[] };

function blank(n: number): Board {
  const layout = getLayout(n);
  const territories: Territory[] = layout.tiles.map(() => ({ owner: null, troops: 0 }));
  territories[layout.coreId] = { owner: null, troops: 6 };
  layout.homes.forEach((h, s) => (territories[h] = { owner: s, troops: 4 }));
  // Unit boards plan on the first turn the CORE is open; the turn limit has its own tests.
  return { layout, territories, turn: CORE_OPENS_TURN };
}

const put = (b: Board, id: number, owner: number | null, troops: number) =>
  (b.territories[id] = { owner, troops });

const slots = (...orders: (Order | null)[]): OrderSlots => {
  const s = emptySlots();
  orders.forEach((o, i) => (s[i] = o));
  return s;
};

function run(b: Board, bySeat: Record<number, OrderSlots>, jointStrikes?: JointStrike[]): TurnResult {
  const n = b.layout.players;
  return resolveTurn({
    board: b,
    orders: Array.from({ length: n }, (_, s) => bySeat[s] ?? emptySlots()),
    active: Array.from({ length: n }, () => true),
    jointStrikes,
  });
}

/** An ordinary land tile with at least `k` ordinary land neighbours, away from Home Bases. */
function hub(layout: BoardLayout, k = 3): { id: number; nb: number[] } {
  for (const t of layout.tiles) {
    if (t.kind !== "land") continue;
    const nb = layout.adjacency[t.id]!.filter((x) => layout.tiles[x]!.kind === "land");
    if (nb.length >= k) return { id: t.id, nb };
  }
  throw new Error("no hub");
}

/** A shortest walk from a seat's Home Base to its Gate (Home Base first). */
function route(layout: BoardLayout, seat: number): number[] {
  const d = walkDistances(layout, layout.homes[seat]!);
  const path = [layout.gates[seat]!];
  while (path[path.length - 1] !== layout.homes[seat]) {
    const cur = path[path.length - 1]!;
    path.push(layout.adjacency[cur]!.find((x) => x !== layout.coreId && d[x] === d[cur]! - 1)!);
  }
  return path.reverse();
}

/** Gives a seat a qualified empire: its Home→Gate route plus nearby land up to 9 territories. */
function qualify(b: Board, seat: number, troops = 2): number[] {
  const { layout } = b;
  const path = route(layout, seat);
  for (const id of path) if (layout.tiles[id]!.kind !== "home") put(b, id, seat, troops);
  const d = walkDistances(layout, layout.homes[seat]!);
  const extra = layout.tiles
    .filter((t) => t.kind === "land" && b.territories[t.id]!.owner === null)
    .sort((x, y) => d[x.id]! - d[y.id]! || x.id - y.id);
  for (const t of extra) {
    if (
      b.territories.filter((x, i) => x.owner === seat && i !== layout.coreId).length >=
      CORE_QUALIFY_TERRITORIES
    )
      break;
    put(b, t.id, seat, troops);
  }
  return path;
}

// ─── CONQUER ─────────────────────────────────────────────────────────────────────────────────

describe("CONQUER", () => {
  for (const n of COUNTS) {
    it(`${n}P: turn 1, a Home Base takes all 3 neighbours (C.1)`, () => {
      const b = blank(n);
      const home = b.layout.homes[0]!;
      const [a, c, d] = b.layout.adjacency[home]!;
      const r = run(b, {
        0: slots(
          { kind: "conquer", from: home, to: a! },
          { kind: "conquer", from: home, to: c! },
          { kind: "conquer", from: home, to: d! },
        ),
      });
      expect(r.territories[home]).toEqual({ owner: 0, troops: 3 }); // 4 − 3 = 1, then +2 growth
      for (const id of [a, c, d]) expect(r.territories[id!]).toEqual({ owner: 0, troops: 2 }); // 1, then +1
    });
  }

  it("standoff: two players conquering the same tile both bounce, and get their troop back", () => {
    const b = blank(6);
    const { id, nb } = hub(b.layout);
    put(b, nb[0]!, 0, 3);
    put(b, nb[1]!, 1, 3);
    const r = run(b, {
      0: slots({ kind: "conquer", from: nb[0]!, to: id }),
      1: slots({ kind: "conquer", from: nb[1]!, to: id }),
    });
    expect(r.territories[id]).toEqual({ owner: null, troops: 0 });
    expect(r.territories[nb[0]!]!.troops).toBe(3);
    expect(r.territories[nb[1]!]!.troops).toBe(3);
    expect(r.report.conquests).toEqual([{ target: id, seats: [0, 1], winner: null }]);
  });

  it("no chains: a tile conquered this turn can't be a source this turn", () => {
    const b = blank(6);
    const home = b.layout.homes[0]!;
    const first = b.layout.adjacency[home]![0]!;
    const beyond = b.layout.adjacency[first]!.find((x) => x !== home && b.layout.tiles[x]!.kind === "land")!;
    const c = checkOrders(
      b,
      0,
      slots({ kind: "conquer", from: home, to: first }, { kind: "conquer", from: first, to: beyond }),
    );
    expect(c.ok).toBe(false);
    if (!c.ok) expect(c.slot).toBe(1);
  });

  it("rejects: non-neighbour, owned, Home Base, CORE, and a duplicate target", () => {
    const b = blank(6);
    const home = b.layout.homes[0]!;
    const nb = b.layout.adjacency[home]![0]!;
    const far = b.layout.tiles.find(
      (t) => t.kind === "land" && !b.layout.adjacency[home]!.includes(t.id),
    )!.id;
    expect(checkOrders(b, 0, slots({ kind: "conquer", from: home, to: far })).ok).toBe(false);
    expect(checkOrders(b, 0, slots({ kind: "conquer", from: home, to: home })).ok).toBe(false);
    expect(checkOrders(b, 0, slots({ kind: "conquer", from: home, to: b.layout.homes[1]! })).ok).toBe(false);
    const gate = b.layout.gates[0]!;
    put(b, gate, 0, 5);
    expect(checkOrders(b, 0, slots({ kind: "conquer", from: gate, to: b.layout.coreId })).ok).toBe(false);
    expect(
      checkOrders(
        b,
        0,
        slots({ kind: "conquer", from: home, to: nb }, { kind: "conquer", from: home, to: nb }),
      ).ok,
    ).toBe(false);
    put(b, nb, 1, 2);
    expect(checkOrders(b, 0, slots({ kind: "conquer", from: home, to: nb })).ok).toBe(false);
  });

  it("insufficient troops: a source with 1 troop can't conquer", () => {
    const b = blank(6);
    put(b, b.layout.homes[0]!, 0, 1);
    const nb = b.layout.adjacency[b.layout.homes[0]!]![0]!;
    expect(checkOrders(b, 0, slots({ kind: "conquer", from: b.layout.homes[0]!, to: nb })).ok).toBe(false);
  });
});

// ─── ATTACK and combat ───────────────────────────────────────────────────────────────────────

describe("ATTACK and combat", () => {
  /** Defender seat 0 on the hub; attackers on distinct neighbours. */
  function arena(
    defTroops: number,
    fortify: boolean,
    attackers: { seat: number; send: number }[],
    joint?: JointStrike,
  ) {
    const b = blank(6);
    const { id, nb } = hub(b.layout, attackers.length + 1);
    put(b, id, 0, defTroops);
    const orders: Record<number, OrderSlots> = {};
    if (fortify) orders[0] = slots({ kind: "fortify", at: id });
    attackers.forEach((a, i) => {
      put(b, nb[i]!, a.seat, Math.min(MAX_TROOPS, a.send + 1));
      const o: Order = { kind: "attack", from: nb[i]!, to: id, count: a.send };
      orders[a.seat] = orders[a.seat] ? slots(...orders[a.seat]!.filter(Boolean), o) : slots(o);
    });
    const r = run(b, orders, joint ? [{ ...joint, target: id }] : undefined);
    const battle = r.report.battles.find((x) => x.target === id)!;
    return { r, id, battle, nb };
  }

  // SPEC §7 worked examples (garrison numbers are before growth)
  const cases: [string, number, boolean, { seat: number; send: number }[], number | null, number][] = [
    ["1: 5 vs 3 → captured, 2 move in", 3, false, [{ seat: 1, send: 5 }], 1, 2],
    ["2: 5 vs 3 fortified → holds, defender floored to 1", 3, true, [{ seat: 1, send: 5 }], null, 1],
    ["3: 7 vs 3 fortified → captured with 2", 3, true, [{ seat: 1, send: 7 }], 1, 2],
    ["4: 4 vs 6 → holds, defender keeps 2", 6, false, [{ seat: 1, send: 4 }], null, 2],
    ["5: 3 vs 1 fortified → holds, keeps 1", 1, true, [{ seat: 1, send: 3 }], null, 1],
    [
      "6: rivals 4 and 3 vs 2 → the 4 captures with 1",
      2,
      false,
      [
        { seat: 1, send: 4 },
        { seat: 2, send: 3 },
      ],
      1,
      1,
    ],
    [
      "7: rivals 4 and 4 vs 2 → tie at the top, defender holds with 1",
      2,
      false,
      [
        { seat: 1, send: 4 },
        { seat: 2, send: 4 },
      ],
      null,
      1,
    ],
    [
      "8: rivals 6 and 2 vs 3 fortified → 6 captures with 1",
      3,
      true,
      [
        { seat: 1, send: 6 },
        { seat: 2, send: 2 },
      ],
      1,
      1,
    ],
  ];
  for (const [name, def, fort, atk, captor, after] of cases) {
    it(`SPEC example ${name}`, () => {
      const { battle } = arena(def, fort, atk);
      expect(battle.captor).toBe(captor);
      expect(battle.after).toBe(after);
    });
  }

  it("SPEC example 9: departures happen before battles", () => {
    const b = blank(6);
    const { id: x, nb } = hub(b.layout, 3);
    const p = nb[0]!;
    const q = b.layout.adjacency[p]!.find((t) => t !== x && b.layout.tiles[t]!.kind === "land")!;
    put(b, x, 2, 3); // X belongs to seat 2
    put(b, p, 0, 6); // A attacks X from P with 5
    put(b, q, 1, 4); // B attacks P with 3
    const r = run(b, {
      0: slots({ kind: "attack", from: p, to: x, count: 5 }),
      1: slots({ kind: "attack", from: q, to: p, count: 3 }),
    });
    expect(r.report.battles.find((t) => t.target === x)!.captor).toBe(0); // 5 > 3
    const atP = r.report.battles.find((t) => t.target === p)!;
    expect(atP.garrison).toBe(1); // only the one left behind
    expect(atP.captor).toBe(1); // 3 > 1
    expect(atP.after).toBe(2);
  });

  it("SPEC example 10: Joint Strike combines and the proposer takes it", () => {
    const { battle, r, id } = arena(
      3,
      true,
      [
        { seat: 1, send: 3 },
        { seat: 2, send: 3 },
      ],
      { proposer: 1, partner: 2, target: -1 },
    );
    expect(battle.sides[0]!.seats).toEqual([1, 2]);
    expect(battle.captor).toBe(1);
    expect(battle.after).toBe(1);
    expect(r.territories[id]!.owner).toBe(1);
  });

  it("Joint Strike: the partner can be first in id order and the proposer still leads", () => {
    const { battle } = arena(
      3,
      true,
      [
        { seat: 1, send: 3 },
        { seat: 2, send: 3 },
      ],
      { proposer: 2, partner: 1, target: -1 },
    );
    expect(battle.sides[0]!.seats).toEqual([2, 1]);
    expect(battle.captor).toBe(2);
  });

  it("independent rival attacks never combine", () => {
    const { battle } = arena(3, true, [
      { seat: 1, send: 3 },
      { seat: 2, send: 3 },
    ]);
    expect(battle.sides).toHaveLength(2);
    expect(battle.captor).toBeNull();
  });

  it("a Joint Strike where only one partner attacks does not combine", () => {
    const { battle } = arena(3, false, [{ seat: 2, send: 3 }], { proposer: 1, partner: 2, target: -1 });
    expect(battle.sides).toEqual([{ seats: [2], strength: 3, sent: 3, from: battle.sides[0]!.from }]);
    expect(battle.captor).toBeNull(); // 3 vs 3: tie
  });

  it("a player's attacks on one target from several territories combine", () => {
    const b = blank(6);
    const { id, nb } = hub(b.layout, 2);
    put(b, id, 0, 3);
    put(b, nb[0]!, 1, 3);
    put(b, nb[1]!, 1, 3);
    const r = run(b, {
      0: slots({ kind: "fortify", at: id }),
      1: slots(
        { kind: "attack", from: nb[0]!, to: id, count: 2 },
        { kind: "attack", from: nb[1]!, to: id, count: 2 },
      ),
    });
    const battle = r.report.battles[0]!;
    expect(battle.sides).toHaveLength(1);
    expect(battle.sides[0]!.strength).toBe(4);
    expect(battle.captor).toBeNull(); // 4 vs 5
  });

  it("a failed attack costs exactly the troops sent", () => {
    const { r, nb } = arena(6, false, [{ seat: 1, send: 4 }]);
    expect(r.territories[nb[0]!]).toEqual({ owner: 1, troops: 2 }); // 5 − 4 = 1, then +1 growth
  });

  it("captured territories change owner and the survivors grow next", () => {
    const { r, id } = arena(3, false, [{ seat: 1, send: 5 }]);
    expect(r.territories[id]).toEqual({ owner: 1, troops: 3 }); // 2 survivors + 1
  });

  it("rejects: Home Base, neutral, own, non-neighbour, unqualified CORE, bad counts", () => {
    const b = blank(6);
    const enemyHome = b.layout.homes[1]!;
    const next = b.layout.adjacency[enemyHome]![0]!;
    put(b, next, 0, 6);
    expect(checkOrders(b, 0, slots({ kind: "attack", from: next, to: enemyHome, count: 3 })).ok).toBe(false);
    const neutral = b.layout.adjacency[next]!.find(
      (x) => b.territories[x]!.owner === null && x !== b.layout.coreId,
    )!;
    expect(checkOrders(b, 0, slots({ kind: "attack", from: next, to: neutral, count: 3 })).ok).toBe(false);
    const own = b.layout.adjacency[next]!.find((x) => x !== enemyHome && b.layout.tiles[x]!.kind !== "core")!;
    put(b, own, 0, 2);
    expect(checkOrders(b, 0, slots({ kind: "attack", from: next, to: own, count: 3 })).ok).toBe(false);
    const far = b.layout.tiles.find(
      (t) => t.kind === "land" && !b.layout.adjacency[next]!.includes(t.id) && t.id !== next,
    )!.id;
    put(b, far, 2, 1);
    expect(checkOrders(b, 0, slots({ kind: "attack", from: next, to: far, count: 3 })).ok).toBe(false);
    const gate = b.layout.gates[0]!;
    put(b, gate, 0, 8);
    expect(checkOrders(b, 0, slots({ kind: "attack", from: gate, to: b.layout.coreId, count: 7 })).ok).toBe(
      false,
    );
    const enemy = b.layout.adjacency[next]!.find(
      (x) => b.territories[x]!.owner === null && x !== b.layout.coreId,
    )!;
    put(b, enemy, 2, 2);
    expect(checkOrders(b, 0, slots({ kind: "attack", from: next, to: enemy, count: 6 })).ok).toBe(false); // only 5 spare
    expect(checkOrders(b, 0, slots({ kind: "attack", from: next, to: enemy, count: 5 })).ok).toBe(true);
    expect(parseOrder({ kind: "attack", from: next, to: enemy, count: 0 })).toBeUndefined();
    expect(parseOrder({ kind: "attack", from: next, to: enemy, count: 9 })).toBeUndefined();
    expect(parseOrder({ kind: "attack", from: -1, to: enemy, count: 2 })).toBeUndefined();
    expect(parseOrder({ kind: "nuke", at: 1 })).toBeUndefined();
  });
});

// ─── FORTIFY ─────────────────────────────────────────────────────────────────────────────────

describe("FORTIFY", () => {
  it("adds 2 defence; several FORTIFY orders protect several borders (C.5)", () => {
    const b = blank(6);
    const { id, nb } = hub(b.layout, 3);
    const t2 = nb[2]!;
    put(b, id, 0, 3);
    put(b, t2, 0, 3);
    put(b, nb[0]!, 1, 5); // attacks the hub with 4
    const t2enemy = b.layout.adjacency[t2]!.find(
      (x) => x !== id && b.layout.tiles[x]!.kind === "land" && b.territories[x]!.owner === null,
    )!;
    put(b, t2enemy, 2, 4); // attacks t2 with 3
    const r = run(b, {
      0: slots({ kind: "fortify", at: id }, { kind: "fortify", at: t2 }),
      1: slots({ kind: "attack", from: nb[0]!, to: id, count: 4 }),
      2: slots({ kind: "attack", from: t2enemy, to: t2, count: 3 }),
    });
    expect(r.report.fortified).toEqual([id, t2].sort((a, c) => a - c));
    expect(r.territories[id]).toEqual({ owner: 0, troops: 2 }); // 3 − (4−2) = 1, +1
    expect(r.territories[t2]).toEqual({ owner: 0, troops: 3 }); // 3 − (3−2) = 2, +1
  });

  it("is once per territory, own territory only, and never on a Home Base", () => {
    const b = blank(6);
    const home = b.layout.homes[0]!;
    const nb = b.layout.adjacency[home]![0]!;
    put(b, nb, 0, 2);
    expect(checkOrders(b, 0, slots({ kind: "fortify", at: nb }, { kind: "fortify", at: nb })).ok).toBe(false);
    expect(checkOrders(b, 0, slots({ kind: "fortify", at: home })).ok).toBe(false);
    expect(checkOrders(b, 1, slots({ kind: "fortify", at: nb })).ok).toBe(false);
    expect(checkOrders(b, 0, slots({ kind: "fortify", at: nb })).ok).toBe(true);
  });

  it("a fortified territory nobody attacks just keeps its troops", () => {
    const b = blank(6);
    const nb = b.layout.adjacency[b.layout.homes[0]!]![0]!;
    put(b, nb, 0, 3);
    const r = run(b, { 0: slots({ kind: "fortify", at: nb }) });
    expect(r.territories[nb]).toEqual({ owner: 0, troops: 3 });
    expect(r.report.battles).toEqual([]);
  });
});

// ─── REINFORCE ───────────────────────────────────────────────────────────────────────────────

describe("REINFORCE", () => {
  it("arrives before battles: Gate 4 + 4 reinforced, then 7 storms the CORE guardian of 6 (SPEC §7.1)", () => {
    for (const n of COUNTS) {
      const b = blank(n);
      const path = qualify(b, 0, 3);
      const gate = path[path.length - 1]!;
      const behind = path[path.length - 2]!;
      put(b, gate, 0, 4);
      put(b, behind, 0, 5);
      const orders = slots(
        { kind: "reinforce", from: behind, to: gate, count: 4 },
        { kind: "attack", from: gate, to: b.layout.coreId, count: 7 },
      );
      expect(checkOrders(b, 0, orders)).toEqual({ ok: true });
      const r = run(b, { 0: orders });
      const battle = r.report.battles.find((x) => x.target === b.layout.coreId)!;
      expect(battle.defender).toBeNull();
      expect(battle.defence).toBe(6);
      expect(battle.captor).toBe(0);
      expect(r.territories[b.layout.coreId]).toEqual({ owner: 0, troops: 2 }); // 1 survivor, +1 growth
    }
  });

  it("an attack of only 6 on the CORE fails, and the guardian resets to 6", () => {
    const b = blank(6);
    const path = qualify(b, 0, 3);
    const gate = path[path.length - 1]!;
    put(b, gate, 0, 7);
    const r = run(b, { 0: slots({ kind: "attack", from: gate, to: b.layout.coreId, count: 6 }) });
    expect(r.report.battles[0]!.captor).toBeNull();
    expect(r.territories[b.layout.coreId]).toEqual({ owner: null, troops: 6 });
  });

  it("moves at most 3 steps, only through own territory", () => {
    const b = blank(6);
    const path = route(b.layout, 0); // home → … → gate (4 tiles)
    for (const id of path) put(b, id, 0, 2);
    put(b, path[0]!, 0, 6);
    expect(checkOrders(b, 0, slots({ kind: "reinforce", from: path[0]!, to: path[3]!, count: 2 })).ok).toBe(
      true,
    );
    put(b, path[2]!, 1, 2); // break the chain
    expect(checkOrders(b, 0, slots({ kind: "reinforce", from: path[0]!, to: path[3]!, count: 2 })).ok).toBe(
      false,
    );
  });

  it("can't exceed 8 on the destination, or empty the source", () => {
    const b = blank(6);
    const home = b.layout.homes[0]!;
    const nb = b.layout.adjacency[home]![0]!;
    put(b, home, 0, 6);
    put(b, nb, 0, 6);
    expect(checkOrders(b, 0, slots({ kind: "reinforce", from: home, to: nb, count: 3 })).ok).toBe(false); // 9
    expect(checkOrders(b, 0, slots({ kind: "reinforce", from: home, to: nb, count: 2 })).ok).toBe(true); // 8
    put(b, nb, 0, 1);
    expect(checkOrders(b, 0, slots({ kind: "reinforce", from: home, to: nb, count: 6 })).ok).toBe(false); // empties home
    expect(maxCount(b, 0, emptySlots(), 0, { kind: "reinforce", from: home, to: nb, count: 1 })).toBe(5);
  });

  it("troops can't be passed on by a second REINFORCE in the same turn", () => {
    const b = blank(6);
    const path = route(b.layout, 0);
    put(b, path[0]!, 0, 6);
    put(b, path[1]!, 0, 1);
    put(b, path[2]!, 0, 1);
    const chain = slots(
      { kind: "reinforce", from: path[0]!, to: path[1]!, count: 4 },
      { kind: "reinforce", from: path[1]!, to: path[2]!, count: 3 },
    );
    expect(checkOrders(b, 0, chain).ok).toBe(false);
  });

  it("can be repeated: three REINFORCE orders resolve together", () => {
    const b = blank(6);
    const path = route(b.layout, 0);
    for (const id of path) put(b, id, 0, 3);
    put(b, path[0]!, 0, 6);
    const r = run(b, {
      0: slots(
        { kind: "reinforce", from: path[0]!, to: path[3]!, count: 2 },
        { kind: "reinforce", from: path[1]!, to: path[3]!, count: 2 },
        { kind: "reinforce", from: path[2]!, to: path[3]!, count: 1 },
      ),
    });
    expect(r.territories[path[3]!]!.troops).toBe(8);
    expect(r.report.reinforcements.map((m) => m.count)).toEqual([2, 2, 1]);
  });
});

// ─── order sets, duplicates and exploits ─────────────────────────────────────────────────────

describe("three-order combinations and exploits", () => {
  it("orders are optional: three empty slots change nothing but growth", () => {
    const b = blank(6);
    const r = run(b, {});
    // a lone Home Base is a 1-territory player, so it gets recovery growth (H-17): 4 + 3
    expect(r.territories[b.layout.homes[0]!]).toEqual({ owner: 0, troops: 7 });
    expect(r.report.battles).toEqual([]);
  });

  it("several orders can't spend the same troops twice", () => {
    const b = blank(6);
    const { id, nb } = hub(b.layout, 2);
    put(b, id, 0, 4); // 3 to spare
    put(b, nb[0]!, 1, 2);
    put(b, nb[1]!, 1, 2);
    const ok = slots(
      { kind: "attack", from: id, to: nb[0]!, count: 2 },
      { kind: "attack", from: id, to: nb[1]!, count: 1 },
    );
    const bad = slots(
      { kind: "attack", from: id, to: nb[0]!, count: 2 },
      { kind: "attack", from: id, to: nb[1]!, count: 2 },
    );
    expect(checkOrders(b, 0, ok).ok).toBe(true);
    expect(checkOrders(b, 0, bad)).toMatchObject({ ok: false, slot: 1 });
    expect(maxCount(b, 0, ok, 1, { kind: "attack", from: id, to: nb[1]!, count: 1 })).toBe(1);
  });

  it("a tampered order set is cleaned at resolution: valid orders still run, the bad one is dropped", () => {
    const b = blank(6);
    const home = b.layout.homes[0]!;
    const [a, c] = b.layout.adjacency[home]!;
    const r = run(b, {
      0: slots(
        { kind: "conquer", from: home, to: a! },
        { kind: "attack", from: home, to: b.layout.homes[1]!, count: 3 },
        { kind: "conquer", from: home, to: c! },
      ),
    });
    expect(r.report.dropped).toHaveLength(1);
    expect(r.report.dropped[0]).toMatchObject({ seat: 0, slot: 1 });
    expect(r.territories[a!]!.owner).toBe(0);
    expect(r.territories[c!]!.owner).toBe(0);
  });

  it("orders of a departed seat are ignored", () => {
    const b = blank(6);
    const home = b.layout.homes[0]!;
    const a = b.layout.adjacency[home]![0]!;
    const r = resolveTurn({
      board: b,
      orders: [slots({ kind: "conquer", from: home, to: a }), ...Array.from({ length: 5 }, emptySlots)],
      active: [false, true, true, true, true, true],
    });
    expect(r.territories[a]!.owner).toBeNull();
  });
});

// ─── growth and limits ───────────────────────────────────────────────────────────────────────

describe("growth and troop limits", () => {
  it("territories grow to 3, Home Bases by 2 to 6, nothing above its cap is reduced", () => {
    const b = blank(6);
    const home = b.layout.homes[0]!;
    const [a, c, d] = b.layout.adjacency[home]!;
    put(b, home, 0, 5);
    put(b, a!, 0, 1);
    put(b, c!, 0, 3);
    put(b, d!, 0, 8);
    const r = run(b, {});
    expect(r.territories[home]!.troops).toBe(6);
    expect(r.territories[a!]!.troops).toBe(2);
    expect(r.territories[c!]!.troops).toBe(3);
    expect(r.territories[d!]!.troops).toBe(8);
  });
});

// ─── property tests on all five boards ───────────────────────────────────────────────────────

/** Builds a random valid order set for a seat by trying random candidate orders. */
function randomOrders(b: BoardState, seat: number, pick: () => number): OrderSlots {
  const s = emptySlots();
  const kinds = ["conquer", "attack", "fortify", "reinforce"] as const;
  for (let slot = 0; slot < 3; slot++) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const kind = kinds[Math.floor(pick() * 4)]!;
      let o: Order | null = null;
      if (kind === "fortify") {
        const t = validTargets(b, seat, "fortify");
        if (t.length) o = { kind, at: t[Math.floor(pick() * t.length)]! };
      } else if (kind === "reinforce") {
        const src = validTargets(b, seat, "reinforce");
        if (src.length) {
          const from = src[Math.floor(pick() * src.length)]!;
          const dst = validTargets(b, seat, "reinforce", from);
          if (dst.length)
            o = { kind, from, to: dst[Math.floor(pick() * dst.length)]!, count: 1 + Math.floor(pick() * 7) };
        }
      } else {
        const t = validTargets(b, seat, kind);
        if (t.length) {
          const to = t[Math.floor(pick() * t.length)]!;
          const from = b.layout.adjacency[to]!.filter((x) => b.territories[x]!.owner === seat);
          if (from.length) {
            const f = from[Math.floor(pick() * from.length)]!;
            o =
              kind === "conquer"
                ? { kind, from: f, to }
                : { kind, from: f, to, count: 1 + Math.floor(pick() * 7) };
          }
        }
      }
      if (!o) continue;
      const next = s.slice();
      next[slot] = o;
      if (checkOrders(b, seat, next).ok) {
        s[slot] = o;
        break;
      }
    }
  }
  return s;
}

function invariants(b: BoardState, active: boolean[]) {
  const { layout, territories } = b;
  territories.forEach((t, id) => {
    expect(t.troops).toBeGreaterThanOrEqual(0);
    expect(t.troops).toBeLessThanOrEqual(MAX_TROOPS);
    if (t.owner !== null) expect(t.troops).toBeGreaterThanOrEqual(1);
    else if (id !== layout.coreId) expect(t.troops).toBe(0);
    else expect(t.troops).toBe(6);
    if (layout.tiles[id]!.kind === "home") expect(t.owner).toBe(layout.tiles[id]!.seat); // no elimination
  });
  active.forEach((a, seat) => {
    if (a) expect(territories.some((t) => t.owner === seat)).toBe(true);
  });
}

describe("properties (random play on every board)", () => {
  for (const n of COUNTS) {
    it(`${n}P: invariants hold, results are deterministic and independent of slot order`, () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 2 ** 31 - 1 }),
          fc.integer({ min: 1, max: 14 }),
          (seed, turns) => {
            let x = seed;
            const pick = () => (x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 4294967296;
            let b: BoardState = blank(n);
            const active = Array.from({ length: n }, () => true);
            for (let t = 0; t < turns; t++) {
              const orders = Array.from({ length: n }, (_, s) => randomOrders(b, s, pick));
              const r1 = resolveTurn({ board: b, orders, active });
              const r2 = resolveTurn({ board: b, orders: orders.map((o) => o.slice()), active });
              expect(r2).toEqual(r1); // same input → same output
              expect(r1.report.dropped).toEqual([]); // valid orders are never dropped
              // reversing each player's slot order gives the same board (when the set stays valid)
              const reversed = orders.map((o) => o.slice().reverse());
              if (reversed.every((o, s) => checkOrders(b, s, o).ok)) {
                expect(resolveTurn({ board: b, orders: reversed, active }).territories).toEqual(
                  r1.territories,
                );
              }
              b = { layout: b.layout, territories: r1.territories, turn: b.turn };
              invariants(b, active);
            }
          },
        ),
        { numRuns: 60 },
      );
    });
  }
});

describe("properties under every event (SPEC §12)", () => {
  for (const n of COUNTS) {
    it(`${n}P: with a random event each turn, invariants, determinism and slot-order independence hold`, () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 2 ** 31 - 1 }),
          fc.integer({ min: 1, max: 14 }),
          (seed, turns) => {
            let x = seed;
            const pick = () => (x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 4294967296;
            const event = () => EVENT_IDS[Math.floor(pick() * EVENT_IDS.length)]!;
            let b: BoardState = { ...blank(n), event: event() };
            const active = Array.from({ length: n }, () => true);
            for (let t = 0; t < turns; t++) {
              const orders = Array.from({ length: n }, (_, s) => randomOrders(b, s, pick));
              const r1 = resolveTurn({ board: b, orders, active });
              expect(resolveTurn({ board: b, orders: orders.map((o) => o.slice()), active })).toEqual(r1);
              expect(r1.report.dropped).toEqual([]);
              const reversed = orders.map((o) => o.slice().reverse());
              if (reversed.every((o, s) => checkOrders(b, s, o).ok))
                expect(resolveTurn({ board: b, orders: reversed, active }).territories).toEqual(
                  r1.territories,
                );
              b = { layout: b.layout, territories: r1.territories, turn: b.turn, event: event() };
              invariants(b, active);
            }
          },
        ),
        { numRuns: 60 },
      );
    });
  }
});

// ─── the match state machine ─────────────────────────────────────────────────────────────────

describe("planning, locking and the turn clock", () => {
  const T0 = 1_000_000;

  it("orders can be placed, replaced and cleared during planning; invalid ones are refused", () => {
    const g = createGame(6, 12, T0);
    const home = getLayout(6).homes[0]!;
    const [a, c] = getLayout(6).adjacency[home]!;
    expect(setOrder(g, 0, 0, { kind: "conquer", from: home, to: a! })).toEqual({ ok: true });
    expect(setOrder(g, 0, 0, { kind: "conquer", from: home, to: c! })).toEqual({ ok: true });
    expect(g.orders[0]![0]).toEqual({ kind: "conquer", from: home, to: c });
    expect(setOrder(g, 0, 0, null)).toEqual({ ok: true });
    expect(g.orders[0]).toEqual(emptySlots());
    expect(setOrder(g, 0, 3, null).ok).toBe(false);
    expect(setOrder(g, 0, 0, { kind: "attack", from: home, to: getLayout(6).homes[1]!, count: 2 }).ok).toBe(
      false,
    );
    expect(setOrder(g, 7, 0, null).ok).toBe(false);
  });

  it("locking freezes orders until unlocked", () => {
    const g = createGame(2, 12, T0);
    const home = getLayout(2).homes[0]!;
    const a = getLayout(2).adjacency[home]![0]!;
    setLocked(g, 0, true);
    expect(setOrder(g, 0, 0, { kind: "conquer", from: home, to: a }).ok).toBe(false);
    setLocked(g, 0, false);
    expect(setOrder(g, 0, 0, { kind: "conquer", from: home, to: a }).ok).toBe(true);
  });

  it("resolves early only when every connected player has locked; disconnected players don't block", () => {
    const g = createGame(3, 12, T0);
    setLocked(g, 0, true);
    expect(maybeResolveEarly(g, new Set([0, 1, 2]), T0 + 10)).toBe(false);
    setLocked(g, 1, true);
    expect(maybeResolveEarly(g, new Set([0, 1, 2]), T0 + 10)).toBe(false);
    expect(maybeResolveEarly(g, new Set([0, 1]), T0 + 10)).toBe(true); // seat 2 is disconnected
    expect(g.phase).toBe("resolution");
    expect(g.locked).toEqual([false, false, false]);
  });

  it("nobody connected: wait for the deadline", () => {
    const g = createGame(2, 12, T0);
    expect(maybeResolveEarly(g, new Set(), T0)).toBe(false);
  });

  it("at the deadline, placed orders count even if never locked (a disconnected player's too)", () => {
    const g = createGame(2, 12, T0);
    const L = getLayout(2);
    const a = L.adjacency[L.homes[1]!]![0]!;
    setOrder(g, 1, 0, { kind: "conquer", from: L.homes[1]!, to: a });
    advance(g, T0 + PLANNING_MS - 1);
    expect(g.phase).toBe("planning");
    advance(g, T0 + PLANNING_MS);
    expect(g.phase).toBe("resolution");
    expect(g.territories[a]!.owner).toBe(1);
    expect(g.orders).toEqual([emptySlots(), emptySlots()]);
    expect(g.lastBoard![a]!.owner).toBeNull();
  });

  it("the turn after resolution is planning again; the match ends after the last turn", () => {
    const g = createGame(2, 2, T0);
    advance(g, T0 + PLANNING_MS);
    advance(g, T0 + PLANNING_MS + RESOLUTION_MS);
    expect(g.turn).toBe(2);
    expect(g.phase).toBe("planning");
    advance(g, T0 + 2 * PLANNING_MS + RESOLUTION_MS);
    advance(g, T0 + 2 * PLANNING_MS + 2 * RESOLUTION_MS);
    expect(g.phase).toBe("ended");
    expect(g.endReason).toBe("turns");
  });

  it("advance is idempotent; after a long delay it resolves the overdue turn but never skips turns", () => {
    const g = createGame(2, 12, T0);
    const late = T0 + 10 * (PLANNING_MS + RESOLUTION_MS);
    advance(g, late);
    expect(g.turn).toBe(1);
    expect(g.phase).toBe("resolution");
    expect(g.phaseEndsAt).toBe(late + RESOLUTION_MS); // players still get the full reveal
    const snap = JSON.stringify(g);
    advance(g, g.phaseEndsAt - 1);
    expect(JSON.stringify(g)).toBe(snap);
  });

  it("lock order and submission order don't change the outcome", () => {
    const L = getLayout(4);
    const play = (order: number[]) => {
      const g = createGame(4, 12, T0);
      for (const seat of order) {
        const home = L.homes[seat]!;
        L.adjacency[home]!.forEach((to, slot) =>
          setOrder(g, seat, slot, { kind: "conquer", from: home, to }),
        );
      }
      for (const seat of order) setLocked(g, seat, true);
      maybeResolveEarly(g, new Set([0, 1, 2, 3]), T0 + 5);
      return g.territories;
    };
    expect(play([0, 1, 2, 3])).toEqual(play([3, 1, 0, 2]));
  });

  it("a departed player's land turns neutral, their Home Base is abandoned, and the last player wins by forfeit", () => {
    const g = createGame(3, 12, T0);
    const L = getLayout(3);
    const a = L.adjacency[L.homes[2]!]![0]!;
    setOrder(g, 2, 0, { kind: "conquer", from: L.homes[2]!, to: a });
    advance(g, T0 + PLANNING_MS);
    depart(g, 2, T0 + PLANNING_MS + 1);
    expect(g.territories[a]).toEqual({ owner: null, troops: 0 });
    expect(g.territories[L.homes[2]!]!.owner).toBe(2);
    expect(g.phase).toBe("resolution");
    expect(setLocked(g, 2, true).ok).toBe(false);
    depart(g, 1, T0 + PLANNING_MS + 2);
    expect(g.phase).toBe("ended");
    expect(g.endReason).toBe("forfeit");
    expect(g.winners).toEqual([0]);
  });

  it("standings rank by territories, then troops, with shared ranks on ties", () => {
    const g = createGame(3, 12, T0);
    const L = getLayout(3);
    g.territories[L.adjacency[L.homes[1]!]![0]!] = { owner: 1, troops: 1 };
    const s = standings(g);
    expect(s.find((r) => r.seat === 1)!.rank).toBe(1);
    expect(s.find((r) => r.seat === 0)!.rank).toBe(2);
    expect(s.find((r) => r.seat === 2)!.rank).toBe(2);
  });
});
