/**
 * Events (SPEC §12; the 19-event pool approved 2026-12-10, with Q1 and Q2 answered).
 * Each event's exact effect from docs/EVENT_POOL.md, the deck rules, and the rule that no event
 * touches the CORE Hold counter (H-21).
 */
import { describe, expect, it } from "vitest";
import { getLayout, type BoardLayout, routeTo, usableGatesByDistance } from "../src/domain/hex/layout.ts";
import { walkDistances } from "../src/domain/hex/fairness.ts";
import { entryRoute } from "./support.ts";
import { checkOrders, emptySlots, type Order, type OrderSlots } from "../src/domain/conquest/orders.ts";
import { fight, resolveTurn, type TurnResult } from "../src/domain/conquest/resolve.ts";
import {
  CORE_QUALIFY_TERRITORIES,
  eligibleGates,
  validTargets,
  type BoardState,
  type Territory,
} from "../src/domain/conquest/targets.ts";
import { EVENTS, EVENT_IDS, dealCycle, eventOfTurn, extendDeck, seededRandom, type EventId } from "../src/domain/conquest/events.ts";
import {
  advance,
  createGame,
  currentEvent,
  nextEvent,
  resolveNow,
  PLANNING_MS,
  RESOLUTION_MS,
  type GameState,
} from "../src/domain/conquest/game.ts";

const COUNTS = [2, 3, 4, 5, 6] as const;

type Board = BoardState & { territories: Territory[] };

function blank(n: number, event: EventId | null, turn = 6): Board {
  const layout = getLayout(n);
  const territories: Territory[] = layout.tiles.map(() => ({ owner: null, troops: 0 }));
  territories[layout.coreId] = { owner: null, troops: 6 };
  layout.homes.forEach((h, s) => (territories[h] = { owner: s, troops: 4 }));
  return { layout, territories, turn, event };
}

const put = (b: Board, id: number, owner: number | null, troops: number) =>
  (b.territories[id] = { owner, troops });

const slots = (...orders: (Order | null)[]): OrderSlots => {
  const s = emptySlots();
  orders.forEach((o, i) => (s[i] = o));
  return s;
};

function run(b: Board, bySeat: Record<number, (Order | null)[]>): TurnResult {
  const n = b.layout.players;
  for (const [seat, list] of Object.entries(bySeat)) {
    const c = checkOrders(b, Number(seat), slots(...list));
    if (!c.ok) throw new Error(`seat ${seat}: ${c.reason}`);
  }
  return resolveTurn({
    board: b,
    orders: Array.from({ length: n }, (_, s) => slots(...(bySeat[s] ?? []))),
    active: Array.from({ length: n }, () => true),
  });
}

const refused = (b: Board, seat: number, ...orders: Order[]) => {
  const c = checkOrders(b, seat, slots(...orders));
  return c.ok ? null : c.reason;
};

/** An ordinary land tile with `k` ordinary land neighbours, away from every Home Base. */
function hub(layout: BoardLayout, k = 3): { id: number; nb: number[] } {
  for (const t of layout.tiles) {
    if (t.kind !== "land") continue;
    const nb = layout.adjacency[t.id]!.filter((x) => layout.tiles[x]!.kind === "land");
    if (nb.length >= k) return { id: t.id, nb };
  }
  throw new Error("no hub");
}

/** A shortest route from a seat's Home Base to the nearest Gate it may use (Home Base first). */
function route(layout: BoardLayout, seat: number): number[] {
  return routeTo(layout, seat, usableGatesByDistance(layout, seat)[0]!);
}

/** Gives a seat 9 territories including its Home → Gate route. */
function qualify(territories: Territory[], layout: BoardLayout, seat: number, troops = 2) {
  for (const id of entryRoute(layout, territories, seat))
    if (layout.tiles[id]!.kind !== "home") territories[id] = { owner: seat, troops };
  const d = walkDistances(layout, layout.homes[seat]!);
  const extra = layout.tiles
    .filter((t) => t.kind === "land" && territories[t.id]!.owner === null)
    .sort((x, y) => d[x.id]! - d[y.id]! || x.id - y.id);
  for (const t of extra) {
    if (
      territories.filter((x, i) => x.owner === seat && i !== layout.coreId).length >= CORE_QUALIFY_TERRITORIES
    )
      break;
    territories[t.id] = { owner: seat, troops };
  }
}

/** The eligible Gate seat 0 entered through (set up by qualify). */
const entry = (b: BoardState) => eligibleGates(b, 0)[0]!;

const atk = (from: number, to: number, count: number): Order => ({ kind: "attack", from, to, count });

// ─── the deck ────────────────────────────────────────────────────────────────────────────────

describe("the event deck", () => {
  it("has 19 events, matching docs/EVENT_POOL.md", () => {
    expect(EVENT_IDS).toHaveLength(19);
    expect(EVENT_IDS.map((id) => EVENTS[id].name)).toEqual([
      "Bountiful Harvest",
      "Iron Walls",
      "Blitz",
      "Open Roads",
      "Land Rush",
      "Rally Call",
      "Core Tremor",
      "Calm Waters",
      "Supply Lines",
      "Scorched Earth",
      "Mud Season",
      "Frontier Fever",
      "Hard Ground",
      "War Drums",
      "Exhaustion",
      "Lull",
      "Swift Currents",
      "Sealed Bridges",
      "Prosperity",
    ]);
    const late = EVENT_IDS.filter((id) => EVENTS[id].earliest > 2);
    expect(late.sort()).toEqual(["coreTremor", "sealedBridges"]);
    for (const id of late) expect(EVENTS[id].earliest).toBe(5);
  });

  it("deals all 19 per cycle without replacement, reshuffles, never repeats across a boundary, late events from turn 5", () => {
    const seen = new Map<EventId, Set<number>>();
    for (let seed = 1; seed <= 600; seed++) {
      const deck: EventId[] = [];
      extendDeck(deck, seed * 2654435761, 100);
      expect(deck.length).toBeGreaterThanOrEqual(99); // turns 2..100
      expect(eventOfTurn(deck, 1)).toBeNull(); // never on turn 1
      for (let c = 0; c * 19 < deck.length; c++) {
        const cycle = deck.slice(c * 19, c * 19 + 19);
        expect([...cycle].sort()).toEqual([...EVENT_IDS].sort()); // each cycle: all 19 once
        if (c > 0) expect(cycle[0]).not.toBe(deck[c * 19 - 1]); // no repeat at the boundary
      }
      for (let turn = 2; turn <= 100; turn++) {
        const e = eventOfTurn(deck, turn)!;
        expect(turn).toBeGreaterThanOrEqual(EVENTS[e].earliest);
        if (!seen.has(e)) seen.set(e, new Set());
        seen.get(e)!.add(turn);
      }
    }
    expect(seen.size).toBe(19);
    expect(seen.get("coreTremor")!.has(5)).toBe(true);
    expect(seen.get("sealedBridges")!.has(5)).toBe(true);
    expect(seen.get("blitz")!.has(2)).toBe(true);
  });

  it("is deterministic per seed, however the deck is extended", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const once: EventId[] = [];
      extendDeck(once, seed, 80);
      const stepwise: EventId[] = [];
      for (let t = 2; t <= 80; t++) extendDeck(stepwise, seed, t);
      expect(stepwise).toEqual(once);
      const again: EventId[] = [];
      extendDeck(again, seed, 80);
      expect(again).toEqual(once);
    }
    const a: EventId[] = [];
    const b: EventId[] = [];
    extendDeck(a, 1, 60);
    extendDeck(b, 2, 60);
    expect(a).not.toEqual(b);
  });

  it("dealCycle keeps late events off turns 2–4 and avoids the previous card first", () => {
    for (let seed = 1; seed <= 500; seed++) {
      const rand = seededRandom(seed);
      const first = dealCycle(2, rand);
      for (let i = 0; i < 3; i++) expect(EVENTS[first[i]!].earliest).toBeLessThanOrEqual(2 + i);
      const next = dealCycle(21, rand, first[18]!);
      expect(next[0]).not.toBe(first[18]);
    }
  });

  it("is revealed one turn at a time, and keeps coming in long matches", () => {
    for (const n of COUNTS) {
      const g = createGame(n, 1_000, 1, () => 0.42);
      expect(currentEvent(g)).toBeNull(); // turn 1
      expect(nextEvent(g)).toBeNull(); // not revealed while planning
      let now = 1_000;
      while (g.turn < 45) {
        now += PLANNING_MS;
        advance(g, now); // resolves the turn
        expect(g.phase).toBe("resolution");
        // §8 step 9: the next event is revealed with the report, never earlier
        const coming = nextEvent(g);
        expect(coming).toBe(eventOfTurn(g.events, g.turn + 1));
        expect(coming).not.toBeNull();
        now += RESOLUTION_MS;
        advance(g, now);
        expect(g.phase).toBe("planning");
        expect(currentEvent(g)).toBe(coming);
      }
      // cycles 1 and 2 each hold all 19
      expect([...g.events.slice(19, 38)].sort()).toEqual([...EVENT_IDS].sort());
    }
  });
});

// ─── the 19 effects ──────────────────────────────────────────────────────────────────────────

describe("event effects", () => {
  it("Bountiful Harvest doubles growth; a recovering Home Base gets +6 up to 8 (Q1)", () => {
    const b = blank(3, "harvest");
    const { layout } = b;
    const [a, c, d] = layout.adjacency[layout.homes[0]!]!.filter((x) => layout.tiles[x]!.kind === "land");
    for (const x of [a!, c!, d!]) put(b, x, 0, 1);
    put(b, layout.homes[0]!, 0, 2); // seat 0 owns 4 territories: normal growth, doubled
    put(b, layout.homes[1]!, 1, 1); // seat 1 owns 1: recovery growth, doubled to +6 up to 8
    put(b, layout.homes[2]!, 2, 4); // seat 2 owns 1: recovery, 4 + 6 capped at 8
    const r = run(b, {});
    expect(r.territories[a!]!.troops).toBe(3); // +2 up to 3
    expect(r.territories[layout.homes[0]!]!.troops).toBe(6); // +4 up to 6
    expect(r.territories[layout.homes[1]!]!.troops).toBe(7); // +6
    expect(r.territories[layout.homes[2]!]!.troops).toBe(8); // capped, not 4 + 3 + 6
    expect(r.report.recovery.sort()).toEqual([1, 2]);
    // a held CORE grows +2 up to 3
    const h = blank(3, "harvest");
    put(h, h.layout.coreId, 0, 1);
    expect(run(h, {}).territories[h.layout.coreId]!.troops).toBe(3);
  });

  it("Iron Walls: FORTIFY gives +3", () => {
    const b = blank(3, "ironWalls");
    const { id, nb } = hub(b.layout);
    put(b, id, 1, 3);
    put(b, nb[0]!, 0, 7);
    const r = run(b, { 0: [atk(nb[0]!, id, 6)], 1: [{ kind: "fortify", at: id }] });
    expect(r.report.battles[0]!.defence).toBe(6);
    expect(r.report.battles[0]!.captor).toBeNull(); // 6 vs 6: holds (it would fall to 6 vs 5 normally)
  });

  it("Blitz: a tie with the defence goes to the attacker with exactly 1 troop (Q2); attacker ties are still standoffs", () => {
    const b = blank(3, "blitz");
    const { id, nb } = hub(b.layout);
    put(b, id, 2, 5);
    put(b, nb[0]!, 0, 8);
    put(b, nb[1]!, 1, 8);
    // lone attacker ties the defence: captures with 1
    const won = (r: TurnResult) => [r.report.battles[0]!.captor, r.report.battles[0]!.after];
    let r = run(b, { 0: [atk(nb[0]!, id, 5)] });
    expect(won(r)).toEqual([0, 1]);
    // a tie with a fortified defence: 5 vs 3 + 2
    put(b, id, 2, 3);
    r = run(b, { 0: [atk(nb[0]!, id, 5)], 2: [{ kind: "fortify", at: id }] });
    expect(won(r)).toEqual([0, 1]);
    // two attackers tie each other (and the defence): a standoff, the defender holds
    put(b, id, 2, 5);
    r = run(b, { 0: [atk(nb[0]!, id, 5)], 1: [atk(nb[1]!, id, 5)] });
    expect(won(r)).toEqual([null, 1]);
    expect(r.territories[id]!.owner).toBe(2);
    // the top side ties the defence and beats the rival: captures with 1, never 0
    r = run(b, { 0: [atk(nb[0]!, id, 5)], 1: [atk(nb[1]!, id, 4)] });
    expect(won(r)).toEqual([0, 1]);
    // still a strict win counts normally
    r = run(b, { 0: [atk(nb[0]!, id, 7)] });
    expect(won(r)).toEqual([0, 2]);
    // deterministic: the same input always gives the same result
    expect(run(b, { 0: [atk(nb[0]!, id, 5)], 1: [atk(nb[1]!, id, 4)] })).toEqual(
      run(b, { 0: [atk(nb[0]!, id, 5)], 1: [atk(nb[1]!, id, 4)] }),
    );
    // the CORE: 6 sent beat the guardian's 6 under Blitz
    const c = blank(3, "blitz");
    qualify(c.territories, c.layout, 0);
    put(c, entry(c), 0, 7);
    const rc = run(c, { 0: [atk(entry(c), c.layout.coreId, 6)] });
    expect([rc.report.battles[0]!.captor, rc.report.battles[0]!.after]).toEqual([0, 1]);
  });

  it("the shared battle function never leaves an owned territory with 0 troops", () => {
    for (const e of [null, ...EVENT_IDS])
      for (let top = 0; top <= 9; top++)
        for (let rival = 0; rival <= top; rival++)
          for (let garrison = 1; garrison <= 8; garrison++)
            for (const bonus of [0, 2, 3]) {
              const r = fight(top, rival, garrison, bonus, e);
              expect(r.after).toBeGreaterThanOrEqual(1);
              if (r.captured) expect(top).toBeGreaterThan(rival);
            }
  });

  it("Open Roads (5 steps) and Swift Currents (1 step) change REINFORCE reach", () => {
    for (const [event, reach] of [
      [null, 3],
      ["openRoads", 5],
      ["swiftCurrents", 1],
    ] as const) {
      const b = blank(2, event);
      const path = route(b.layout, 0); // Home … Gate
      for (const x of path.slice(1)) put(b, x, 0, 1);
      // extend the chain with more own land so 5 steps exist
      const d = walkDistances(b.layout, b.layout.homes[0]!);
      for (const t of b.layout.tiles)
        if (t.kind === "land" && b.territories[t.id]!.owner === null && d[t.id]! <= 6) put(b, t.id, 0, 1);
      put(b, b.layout.homes[0]!, 0, 6);
      const dist = walkDistances(b.layout, b.layout.homes[0]!);
      const reachable = validTargets(b, 0, "reinforce", b.layout.homes[0]!);
      expect(Math.max(...reachable.map((x) => dist[x]!))).toBe(reach);
    }
  });

  it("Land Rush: CONQUER costs no troop (even from a 1-troop territory); the new territory starts with 1", () => {
    const b = blank(3, "landRush");
    const { id, nb } = hub(b.layout);
    put(b, nb[0]!, 0, 1);
    const r = run(b, { 0: [{ kind: "conquer", from: nb[0]!, to: id }] });
    expect(r.territories[id]).toEqual({ owner: 0, troops: 2 }); // starts with 1, then growth +1
    expect(r.territories[nb[0]!]!.troops).toBe(2); // kept its 1, then grew
    // a standoff costs nothing either
    put(b, nb[1]!, 1, 1);
    const s = run(b, {
      0: [{ kind: "conquer", from: nb[0]!, to: id }],
      1: [{ kind: "conquer", from: nb[1]!, to: id }],
    });
    expect(s.territories[id]!.owner).toBeNull();
    expect(s.territories[nb[0]!]!.troops).toBe(2);
    // without the event a 1-troop territory cannot conquer
    const plain = blank(3, null);
    put(plain, nb[0]!, 0, 1);
    expect(refused(plain, 0, { kind: "conquer", from: nb[0]!, to: id })).not.toBeNull();
  });

  it("Rally Call: the player(s) with the fewest territories gain +3 on the Home Base, up to 8, on top of growth", () => {
    const b = blank(3, "rallyCall");
    const { layout } = b;
    const near = (s: number) =>
      layout.adjacency[layout.homes[s]!]!.filter((x) => layout.tiles[x]!.kind === "land");
    for (const x of near(0).slice(0, 4)) put(b, x, 0, 3); // seat 0: 5 territories
    for (const x of near(1).slice(0, 4)) put(b, x, 1, 3); // seat 1: 5
    put(b, near(2)[0]!, 2, 3); // seat 2: 2 territories, the fewest
    put(b, layout.homes[2]!, 2, 1);
    const r = run(b, {});
    // recovery (+3 up to 8) and Rally Call (+3 up to 8) stack: 1 → 4 → 7
    expect(r.territories[layout.homes[2]!]!.troops).toBe(7);
    expect(r.territories[layout.homes[0]!]!.troops).toBe(6); // normal +2 only
    expect(r.report.rally).toEqual([{ seat: 2, gain: 3 }]);
    // ties: everyone with the fewest gains, capped at 8
    const t = blank(2, "rallyCall");
    put(t, t.layout.homes[0]!, 0, 7);
    const rt = run(t, {});
    expect(rt.territories[t.layout.homes[0]!]!.troops).toBe(8);
    expect(rt.report.rally.map((x) => x.seat)).toEqual([0, 1]);
  });

  it("Core Tremor: an unheld CORE's guardian is 4; a held CORE can't be fortified", () => {
    const b = blank(3, "coreTremor");
    qualify(b.territories, b.layout, 0);
    put(b, entry(b), 0, 6);
    const r = run(b, { 0: [atk(entry(b), b.layout.coreId, 5)] });
    expect(r.report.battles[0]!.garrison).toBe(4);
    expect(r.territories[b.layout.coreId]).toEqual({ owner: 0, troops: 2 }); // grew 1 → 2
    // an unheld CORE is back to 6 after the turn
    const quiet = run(blank(3, "coreTremor"), {});
    expect(quiet.territories[b.layout.coreId]!.troops).toBe(6);
    // held CORE: no FORTIFY
    const h = blank(3, "coreTremor");
    put(h, h.layout.coreId, 0, 3);
    expect(validTargets(h, 0, "fortify")).not.toContain(h.layout.coreId);
    expect(refused(h, 0, { kind: "fortify", at: h.layout.coreId })).toMatch(/Core Tremor/);
    expect(refused({ ...h, event: null }, 0, { kind: "fortify", at: h.layout.coreId })).toBeNull();
  });

  it("Core Tremor shows the guardian of 4 on the board during that turn", () => {
    const g = createGame(3, 0, 1, () => 0.5);
    g.events = Array.from({ length: 11 }, () => "calmWaters" as EventId);
    g.events[4] = "coreTremor"; // turn 6
    let now = 0;
    while (g.turn < 6 || g.phase !== "planning") {
      now += PLANNING_MS + RESOLUTION_MS;
      advance(g, now);
    }
    expect(currentEvent(g)).toBe("coreTremor");
    expect(g.territories[getLayout(3).coreId]!.troops).toBe(4);
    now += PLANNING_MS + RESOLUTION_MS;
    advance(g, now);
    expect(g.territories[getLayout(3).coreId]!.troops).toBe(6);
  });

  it("Calm Waters changes nothing", () => {
    const b = blank(4, "calmWaters");
    const { id, nb } = hub(b.layout);
    put(b, id, 1, 3);
    put(b, nb[0]!, 0, 6);
    const orders = { 0: [atk(nb[0]!, id, 4)] };
    expect(run(b, orders).territories).toEqual(run({ ...b, event: null }, orders).territories);
  });

  it("Supply Lines: each REINFORCE delivers 1 extra troop; the source loses only the chosen amount; cap 8", () => {
    const b = blank(2, "supplyLines");
    const home = b.layout.homes[0]!;
    const n1 = b.layout.adjacency[home]!.find((x) => b.layout.tiles[x]!.kind === "land")!;
    put(b, home, 0, 6);
    put(b, n1, 0, 3);
    let r = run(b, { 0: [{ kind: "reinforce", from: home, to: n1, count: 3 }] });
    expect(r.report.reinforcements[0]!.count).toBe(4);
    expect(r.territories[n1]!.troops).toBe(7); // 3 + 3 + 1, no growth above 3
    expect(r.territories[home]!.troops).toBe(6); // 6 − 3, then recovery +3 (it owns 2 territories)
    // destination full: the extra troop is lost, never returned to the source
    put(b, n1, 0, 5);
    r = run(b, { 0: [{ kind: "reinforce", from: home, to: n1, count: 3 }] });
    expect(r.territories[n1]!.troops).toBe(8);
    expect(r.territories[home]!.troops).toBe(6); // still only 3 left, never the lost extra
  });

  it("Supply Lines never makes the result depend on the order of a player's moves", () => {
    // Two moves into one territory from two sources: the real troops fill it, so a bonus troop added
    // between them would push a real troop back to whichever source came second. The sources keep
    // more than 3 troops, so growth cannot hide a difference.
    const b = blank(2, "supplyLines");
    const { layout } = b;
    const land = (x: number) => layout.tiles[x]!.kind === "land";
    const dest = layout.tiles.find((t) => land(t.id) && layout.adjacency[t.id]!.filter(land).length >= 2)!.id;
    const [p, q] = layout.adjacency[dest]!.filter(land);
    put(b, dest, 0, 2);
    put(b, p!, 0, 7);
    put(b, q!, 0, 7);
    const m1: Order = { kind: "reinforce", from: p!, to: dest, count: 3 };
    const m2: Order = { kind: "reinforce", from: q!, to: dest, count: 3 };
    const a1 = run(b, { 0: [m1, m2] });
    const a2 = run(b, { 0: [m2, m1] });
    expect(a2.territories).toEqual(a1.territories);
    expect(a1.territories[dest]!.troops).toBe(8);
    expect([a1.territories[p!]!.troops, a1.territories[q!]!.troops]).toEqual([4, 4]); // nothing pushed back
  });

  it("Scorched Earth: only Home Bases grow; a held CORE does not; an unheld guardian still resets to 6", () => {
    const b = blank(2, "scorchedEarth");
    const { id } = hub(b.layout);
    put(b, id, 0, 1);
    put(b, b.layout.coreId, 1, 1);
    const r = run(b, {});
    expect(r.territories[id]!.troops).toBe(1);
    expect(r.territories[b.layout.coreId]!.troops).toBe(1);
    expect(r.territories[b.layout.homes[0]!]!.troops).toBe(7); // Home Bases grow as usual (here: recovery +3)
    expect(run(blank(2, "scorchedEarth"), {}).territories[b.layout.coreId]!.troops).toBe(6);
  });

  it("Mud Season: at most 4 troops can attack from one territory; CORE attacks are exempt", () => {
    const b = blank(3, "mudSeason");
    const { id, nb } = hub(b.layout);
    put(b, id, 1, 3);
    put(b, nb[1]!, 1, 3);
    put(b, nb[0]!, 0, 8);
    expect(refused(b, 0, atk(nb[0]!, id, 5))).toMatch(/Mud Season/);
    expect(refused(b, 0, atk(nb[0]!, id, 4))).toBeNull();
    // the limit is per source territory, across orders
    const other = b.layout.adjacency[nb[0]!]!.find(
      (x) => x !== id && b.territories[x]!.owner === null && b.layout.tiles[x]!.kind === "land",
    );
    if (other !== undefined) {
      put(b, other, 1, 2);
      expect(refused(b, 0, atk(nb[0]!, id, 3), atk(nb[0]!, other, 2))).toMatch(/Mud Season/);
    }
    // the CORE is exempt
    const c = blank(3, "mudSeason");
    qualify(c.territories, c.layout, 0);
    put(c, entry(c), 0, 8);
    expect(refused(c, 0, atk(entry(c), c.layout.coreId, 7))).toBeNull();
  });

  it("Frontier Fever: a successful CONQUER leaves 2 troops and still costs 1", () => {
    const b = blank(3, "frontierFever");
    const { id, nb } = hub(b.layout);
    put(b, nb[0]!, 0, 3);
    const r = run(b, { 0: [{ kind: "conquer", from: nb[0]!, to: id }] });
    expect(r.report.conquests[0]!.winner).toBe(0);
    expect(r.territories[id]).toEqual({ owner: 0, troops: 3 }); // 2 left there, then growth +1 (plain rules: 1 → 2)
    expect(r.territories[nb[0]!]!.troops).toBe(3); // 3 − 1, then +1
  });

  it("Hard Ground: a defender that holds loses at most 1 troop", () => {
    const b = blank(3, "hardGround");
    const { id, nb } = hub(b.layout);
    put(b, id, 1, 6);
    put(b, nb[0]!, 0, 5);
    const r = run(b, { 0: [atk(nb[0]!, id, 4)] });
    expect(r.report.battles[0]!.after).toBe(5); // normally 6 − 4 = 2
  });

  it("War Drums: +1 strength for every attacking side, the CORE included", () => {
    const b = blank(3, "warDrums");
    const { id, nb } = hub(b.layout);
    put(b, id, 1, 3);
    put(b, nb[0]!, 0, 4);
    const r = run(b, { 0: [atk(nb[0]!, id, 3)] });
    expect(r.report.battles[0]!.sides[0]).toMatchObject({ sent: 3, strength: 4 });
    expect(r.territories[id]!.owner).toBe(0);
    const c = blank(3, "warDrums");
    qualify(c.territories, c.layout, 0);
    put(c, entry(c), 0, 7);
    expect(run(c, { 0: [atk(entry(c), c.layout.coreId, 6)] }).territories[c.layout.coreId]!.owner).toBe(0);
  });

  it("Exhaustion: −1 strength for every attacking side; the troops still leave; the CORE is exempt", () => {
    const b = blank(3, "exhaustion");
    const { id, nb } = hub(b.layout);
    put(b, id, 1, 3);
    put(b, nb[0]!, 0, 5);
    const r = run(b, { 0: [atk(nb[0]!, id, 4)] });
    expect(r.report.battles[0]!.sides[0]).toMatchObject({ sent: 4, strength: 3 });
    expect(r.report.battles[0]!.captor).toBeNull(); // 3 vs 3
    expect(r.territories[nb[0]!]!.troops).toBe(2); // 5 − 4 left, then +1
    const c = blank(3, "exhaustion");
    qualify(c.territories, c.layout, 0);
    put(c, entry(c), 0, 8);
    expect(run(c, { 0: [atk(entry(c), c.layout.coreId, 7)] }).territories[c.layout.coreId]!.owner).toBe(0);
  });

  it("Lull: no ATTACK on ordinary territory; Gates and the CORE can still be attacked", () => {
    const b = blank(3, "lull");
    const { id, nb } = hub(b.layout);
    put(b, id, 1, 2);
    put(b, nb[0]!, 0, 5);
    expect(refused(b, 0, atk(nb[0]!, id, 3))).toMatch(/Lull/);
    expect(validTargets(b, 0, "attack")).not.toContain(id);
    // a rival Gate next to own land is still a target
    const gate = b.layout.gates[1]!;
    const next = b.layout.adjacency[gate]!.find((x) => b.layout.tiles[x]!.kind === "land")!;
    put(b, gate, 1, 2);
    put(b, next, 0, 5);
    expect(refused(b, 0, atk(next, gate, 4))).toBeNull();
    // the CORE too
    const c = blank(3, "lull");
    qualify(c.territories, c.layout, 0);
    put(c, entry(c), 0, 8);
    expect(refused(c, 0, atk(entry(c), c.layout.coreId, 7))).toBeNull();
    // CONQUER, FORTIFY and REINFORCE work as usual
    const free = b.layout.adjacency[nb[0]!]!.find(
      (x) => b.territories[x]!.owner === null && b.layout.tiles[x]!.kind === "land",
    );
    if (free !== undefined) expect(refused(b, 0, { kind: "conquer", from: nb[0]!, to: free })).toBeNull();
    expect(refused(b, 0, { kind: "fortify", at: nb[0]! })).toBeNull();
  });

  it("Sealed Bridges: no REINFORCE across a bridge in either direction; attacks across bridges work", () => {
    const b = blank(3, "sealedBridges");
    qualify(b.territories, b.layout, 0);
    const gate = entry(b);
    put(b, gate, 0, 6);
    put(b, b.layout.coreId, 0, 3);
    expect(validTargets(b, 0, "reinforce", gate)).not.toContain(b.layout.coreId);
    expect(validTargets(b, 0, "reinforce", b.layout.coreId)).not.toContain(gate);
    expect(refused(b, 0, { kind: "reinforce", from: gate, to: b.layout.coreId, count: 2 })).toMatch(/bridge/);
    expect(validTargets({ ...b, event: null }, 0, "reinforce", gate)).toContain(b.layout.coreId);
    // attacks across a bridge are untouched
    const c = blank(3, "sealedBridges");
    qualify(c.territories, c.layout, 0);
    put(c, entry(c), 0, 8);
    expect(refused(c, 0, atk(entry(c), c.layout.coreId, 7))).toBeNull();
  });

  it("Prosperity: territories and Gates grow up to 4; Home Bases and the CORE as usual", () => {
    const b = blank(2, "prosperity");
    const { id } = hub(b.layout);
    put(b, id, 0, 3);
    put(b, b.layout.gates[0]!, 0, 3);
    put(b, b.layout.coreId, 1, 3);
    const r = run(b, {});
    expect(r.territories[id]!.troops).toBe(4);
    expect(r.territories[b.layout.gates[0]!]!.troops).toBe(4);
    expect(r.territories[b.layout.coreId]!.troops).toBe(3);
    expect(r.territories[b.layout.homes[0]!]!.troops).toBe(7); // as usual (here: recovery +3)
  });
});

// ─── no event touches the CORE Hold counter (H-21) ───────────────────────────────────────────

describe("no event pauses, freezes or changes the CORE Hold counter (H-21)", () => {
  /** A match on turn 7 where seat 0 holds the CORE at Hold 1 with its chain and 9 territories. */
  function holding(n: number, event: EventId): GameState {
    const g = createGame(n, 0, 1, () => 0.3);
    const layout = getLayout(n);
    g.turn = 7;
    g.events = Array.from({ length: 19 }, () => "calmWaters" as EventId);
    g.events[g.turn - 2] = event;
    qualify(g.territories, layout, 0, 3);
    g.territories[layout.coreId] = { owner: 0, troops: 3 };
    g.core = { holder: 0, hold: 1 };
    return g;
  }

  for (const event of EVENT_IDS)
    it(`${EVENTS[event].name}: Hold still rises by 1 while the holder keeps the CORE and the chain, and resets when the chain breaks`, () => {
      for (const n of COUNTS) {
        const g = holding(n, event);
        expect(currentEvent(g)).toBe(event);
        resolveNow(g, 1);
        expect(g.core).toEqual({ holder: 0, hold: 2 });

        // break the chain: the Gate turns neutral before the turn resolves
        const b = holding(n, event);
        const layout = getLayout(n);
        b.territories[entry({ layout, territories: b.territories, turn: b.turn })] = {
          owner: null,
          troops: 0,
        };
        resolveNow(b, 1);
        expect(b.core).toEqual({ holder: 0, hold: 0 });
      }
    });
});
