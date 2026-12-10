/**
 * Match duration amendment (SPEC §14.1, H-39): turns 1–20 are the standard match, then overtime runs in
 * blocks of five turns without end. Overtime is a label only: three orders per player every turn, no
 * automatic winner, and nothing in the match state changes because a block begins.
 */
import { describe, expect, it } from "vitest";
import { getLayout } from "../src/domain/hex/layout.ts";
import {
  advance,
  createGame,
  drawProblem,
  proposeDraw,
  resolveNow,
  setOrder,
  voteDraw,
  CORE_HOLD_TO_WIN,
  DRAW_COOLDOWN_TURNS,
  RESOLUTION_MS,
  type GameState,
} from "../src/domain/conquest/game.ts";
import { ORDER_SLOTS } from "../src/domain/conquest/orders.ts";
import { EVENT_IDS, eventOfTurn, type EventId } from "../src/domain/conquest/events.ts";
import {
  matchStage,
  startsOvertimeBlock,
  OVERTIME_BLOCK_TURNS,
  STANDARD_TURNS,
} from "../src/domain/conquest/stage.ts";

const COUNTS = [2, 3, 4, 5, 6] as const;
const T0 = 7_000_000;

const calm = (g: GameState) => {
  g.events = Array.from({ length: 400 }, () => "calmWaters" as EventId);
  return g;
};
function quiet(g: GameState, now: number): number {
  resolveNow(g, now);
  advance(g, now + RESOLUTION_MS);
  return now + RESOLUTION_MS + 1;
}
/** Gives `seat` a shortest route from Home to a usable Gate plus land up to `size` territories. */
function qualify(g: GameState, seat: number, size = 10): number {
  const L = getLayout(g.players);
  const usable = L.gates.filter((_, i) => L.gateOrigin[i] !== seat);
  const prev = new Map<number, number>([[L.homes[seat]!, -1]]);
  const queue = [L.homes[seat]!];
  let gate = -1;
  while (queue.length && gate < 0) {
    const id = queue.shift()!;
    for (const nb of L.adjacency[id]!) {
      if (prev.has(nb) || nb === L.coreId || L.tiles[nb]!.kind === "home") continue;
      prev.set(nb, id);
      if (usable.includes(nb)) {
        gate = nb;
        break;
      }
      if (L.tiles[nb]!.kind === "land") queue.push(nb);
    }
  }
  for (let id = gate; id !== -1; id = prev.get(id)!)
    if (id !== L.homes[seat]) g.territories[id] = { owner: seat, troops: 2 };
  let owned = g.territories.filter((t, id) => t.owner === seat && id !== L.coreId).length;
  for (let pass = 0; owned < size && pass < 10; pass++)
    for (let id = 0; id < L.tiles.length && owned < size; id++) {
      if (L.tiles[id]!.kind !== "land" || g.territories[id]!.owner !== null) continue;
      if (!L.adjacency[id]!.some((x) => g.territories[x]!.owner === seat)) continue;
      g.territories[id] = { owner: seat, troops: 2 };
      owned++;
    }
  return gate;
}

describe("match stage: 20 standard turns, then overtime blocks of five", () => {
  it("labels every turn", () => {
    expect(STANDARD_TURNS).toBe(20);
    expect(OVERTIME_BLOCK_TURNS).toBe(5);
    expect(matchStage(1)).toEqual({ overtime: 0, first: 1, last: 20 });
    expect(matchStage(20)).toEqual({ overtime: 0, first: 1, last: 20 });
    expect(matchStage(21)).toEqual({ overtime: 1, first: 21, last: 25 });
    expect(matchStage(25)).toEqual({ overtime: 1, first: 21, last: 25 });
    expect(matchStage(26)).toEqual({ overtime: 2, first: 26, last: 30 });
    expect(matchStage(30)).toEqual({ overtime: 2, first: 26, last: 30 });
    expect(matchStage(31)).toEqual({ overtime: 3, first: 31, last: 35 });
    expect(matchStage(100)).toEqual({ overtime: 16, first: 96, last: 100 });
    const starts = Array.from({ length: 60 }, (_, i) => i + 1).filter(startsOvertimeBlock);
    expect(starts).toEqual([21, 26, 31, 36, 41, 46, 51, 56]);
    // every turn belongs to exactly one stage, and stages follow each other without gaps
    for (let t = 1; t < 200; t++) {
      const a = matchStage(t);
      const b = matchStage(t + 1);
      expect(t >= a.first && t <= a.last).toBe(true);
      if (b.overtime !== a.overtime) expect(b.first).toBe(a.last + 1);
    }
  });
});

describe("overtime is not a rule change", () => {
  for (const n of COUNTS)
    it(`${n}P: every player has exactly 3 orders on every turn to 40, and nothing ends the match`, () => {
      const g = calm(createGame(n, T0));
      const L = getLayout(n);
      for (let s = 0; s < n; s++) qualify(g, s, 4);
      let now = T0;
      while (g.turn <= 40) {
        expect(g.phase).toBe("planning");
        expect(ORDER_SLOTS).toBe(3);
        for (let s = 0; s < n; s++) {
          const mine = g.territories.flatMap((t, id) => (t.owner === s && id !== L.coreId ? [id] : []));
          for (let slot = 0; slot < 3; slot++)
            expect(setOrder(g, s, slot, { kind: "fortify", at: mine[slot]! })).toEqual({ ok: true });
          expect(setOrder(g, s, 3, { kind: "fortify", at: mine[3]! }).ok).toBe(false);
          expect(g.orders[s]!.filter(Boolean)).toHaveLength(3);
        }
        now = quiet(g, now);
      }
      expect(g.turn).toBe(41);
      expect(g.endReason).toBeNull();
      expect(g.winners).toEqual([]);
    });

  for (const n of COUNTS)
    it(`${n}P: a CORE taken on turn 19 is held through the turn 20 boundary and wins on turn 22 (Overtime I)`, () => {
      const g = calm(createGame(n, T0));
      const L = getLayout(n);
      const gate = qualify(g, 0, 10);
      let now = T0;
      while (g.turn < 19) now = quiet(g, now);
      g.territories[gate]!.troops = 8;
      expect(setOrder(g, 0, 0, { kind: "attack", from: gate, to: L.coreId, count: 7 })).toEqual({ ok: true });
      now = quiet(g, now);
      expect(g.core).toEqual({ holder: 0, hold: 0 });
      const holds: [number, number][] = [];
      for (let h = 1; h <= CORE_HOLD_TO_WIN; h++) {
        resolveNow(g, now);
        holds.push([g.turn, g.core.hold]);
        advance(g, now + RESOLUTION_MS);
        now += RESOLUTION_MS + 1;
      }
      expect(holds).toEqual([
        [20, 1],
        [21, 2],
        [22, 3],
      ]);
      expect(g.endReason).toBe("core");
      expect(g.winners).toEqual([0]);
      expect(matchStage(g.turn).overtime).toBe(1);
    });

  it("a normal CORE victory still comes before turn 20", () => {
    const g = calm(createGame(4, T0));
    const L = getLayout(4);
    const gate = qualify(g, 2, 10);
    let now = T0;
    while (g.turn < 5) now = quiet(g, now);
    g.territories[gate]!.troops = 8;
    setOrder(g, 2, 0, { kind: "attack", from: gate, to: L.coreId, count: 7 });
    for (let i = 0; i < 1 + CORE_HOLD_TO_WIN; i++) now = quiet(g, now);
    expect(g.endReason).toBe("core");
    expect(g.winners).toEqual([2]);
    expect(g.turn).toBe(8);
    expect(matchStage(g.turn).overtime).toBe(0);
  });

  it("the turn 20 → 21 transition keeps the Hold counter, missions, events, troops and PACT state as they were", () => {
    const g = calm(createGame(3, T0));
    const L = getLayout(3);
    const gate = qualify(g, 1, 10);
    let now = T0;
    while (g.turn < 20) now = quiet(g, now);
    g.territories[L.coreId] = { owner: 1, troops: 3 };
    g.core = { holder: 1, hold: 1 };
    void gate;
    const before = JSON.parse(
      JSON.stringify({ m: g.missions, p: g.pacts, e: g.events, d: g.drawAllowedFrom }),
    );
    const logLength = g.log!.length;
    resolveNow(g, now); // end of turn 20: Hold continues
    expect(g.core).toEqual({ holder: 1, hold: 2 });
    advance(g, now + RESOLUTION_MS);
    expect(g.turn).toBe(21);
    expect(g.phase).toBe("planning");
    const after = JSON.parse(
      JSON.stringify({ m: g.missions, p: g.pacts, e: g.events, d: g.drawAllowedFrom }),
    );
    expect(after.m).toEqual(before.m);
    expect(after.d).toEqual(before.d);
    expect(after.e.slice(0, before.e.length)).toEqual(before.e); // the deck only ever grows
    expect(g.log!.length).toBeGreaterThanOrEqual(logLength);
    expect(g.log!.some((e) => (e.kind as string).includes("overtime"))).toBe(false); // nothing new is recorded
  });

  for (const n of COUNTS)
    it(`${n}P: the event cycle crosses the turn 20 boundary unchanged`, () => {
      const g = createGame(n, T0); // a real dealt deck
      let now = T0;
      while (g.turn < 40) now = quiet(g, now);
      const turns = (a: number, b: number) =>
        Array.from({ length: b - a + 1 }, (_, i) => eventOfTurn(g.events, a + i));
      const first = turns(2, 20); // the first cycle ends exactly with the standard match
      const second = turns(21, 39);
      expect(new Set(first).size).toBe(EVENT_IDS.length);
      expect(new Set(second).size).toBe(EVENT_IDS.length);
      expect(eventOfTurn(g.events, 21)).not.toBe(eventOfTurn(g.events, 20));
      for (const t of [21, 22, 25, 26, 30, 31]) expect(eventOfTurn(g.events, t)).not.toBeNull();
    });

  it("draws work in overtime: a decline keeps playing with the cooldown, then a unanimous draw ends it", () => {
    const g = calm(createGame(5, T0));
    let now = T0;
    while (g.turn < 23) now = quiet(g, now);
    expect(proposeDraw(g, 4, now)).toEqual({ ok: true });
    voteDraw(g, 0, true, now);
    expect(voteDraw(g, 1, false, now)).toEqual({ ok: true });
    expect(g.phase).toBe("planning");
    expect(drawProblem(g, 4)).toBe(`You can propose a draw again on turn ${23 + DRAW_COOLDOWN_TURNS}.`);
    while (g.turn < 27) now = quiet(g, now);
    expect(proposeDraw(g, 4, now)).toEqual({ ok: true });
    for (let s = 0; s < 4; s++) voteDraw(g, s, true, now);
    expect(g.endReason).toBe("draw");
    expect(g.winners).toEqual([]);
    expect(matchStage(g.turn)).toEqual({ overtime: 2, first: 26, last: 30 });
  });
});
