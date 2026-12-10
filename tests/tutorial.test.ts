/**
 * The tutorial's fixed lessons (SPEC §15) must teach legal moves and the outcomes they describe.
 */
import { describe, expect, it } from "vitest";
import { getLayout } from "../src/domain/hex/layout.ts";
import { checkOrders, emptySlots, type Order, type OrderSlots } from "../src/domain/conquest/orders.ts";
import { resolveTurn } from "../src/domain/conquest/resolve.ts";
import { validTargets, type BoardState, gateAccess } from "../src/domain/conquest/targets.ts";
import { advance, createGame, resolveNow, setOrder, RESOLUTION_MS } from "../src/domain/conquest/game.ts";
import { ALLY, buildLessons, RIVAL, TUTORIAL_PLAYERS, YOU } from "../src/client/tutorial/lessons.ts";

const L = getLayout(TUTORIAL_PLAYERS);
const lessons = buildLessons();
const one = (o: Order): OrderSlots => {
  const s = emptySlots();
  s[0] = o;
  return s;
};
const target = (o: Order) => (o.kind === "fortify" ? o.at : o.to);

describe("tutorial lessons", () => {
  it("covers every command, a PACT and the CORE, in order", () => {
    expect(lessons.map((l) => l.id)).toEqual([
      "board",
      "conquer",
      "reinforce",
      "attack",
      "fortify",
      "gate",
      "pact",
      "core",
      "done",
    ]);
  });

  for (const l of lessons.filter((x) => x.order)) {
    it(`${l.id}: the taught order and the example moves are legal, and the target is highlighted`, () => {
      const board: BoardState = { layout: L, territories: l.board, turn: l.turn };
      expect(checkOrders(board, YOU, one(l.order!))).toEqual({ ok: true });
      for (const e of l.example) expect(checkOrders(board, e.seat, one(e.order))).toEqual({ ok: true });
      const o = l.order!;
      const lit =
        o.kind === "reinforce"
          ? validTargets(board, YOU, "reinforce", o.from)
          : validTargets(board, YOU, o.kind);
      expect(lit).toContain(target(o));
    });
  }

  const play = (id: string) => {
    const l = lessons.find((x) => x.id === id)!;
    const orders = [emptySlots(), emptySlots(), emptySlots()];
    orders[YOU] = one(l.order!);
    for (const e of l.example) orders[e.seat] = one(e.order);
    return {
      l,
      r: resolveTurn({
        board: { layout: L, territories: l.board, turn: l.turn },
        orders,
        active: [true, true, true],
        jointStrikes: l.joint ? [l.joint] : [],
      }),
    };
  };

  it("conquer: the territory becomes yours", () => {
    const { l, r } = play("conquer");
    expect(r.territories[target(l.order!)]!.owner).toBe(YOU);
  });

  it("reinforce: 5 troops arrive two steps away", () => {
    const { l, r } = play("reinforce");
    expect(r.report.reinforcements).toEqual([
      { seat: YOU, from: l.order!.kind === "reinforce" && l.order!.from, to: target(l.order!), count: 5 },
    ]);
    expect(r.territories[target(l.order!)]!.troops).toBe(6);
  });

  it("attack: 5 against 3 captures with 2 survivors", () => {
    const { l, r } = play("attack");
    expect(r.report.battles[0]).toMatchObject({ captor: YOU, after: 2, defender: RIVAL });
    expect(r.territories[target(l.order!)]!.owner).toBe(YOU);
  });

  it("fortify: 3 + 2 holds against 4; without it the territory falls", () => {
    const { l, r } = play("fortify");
    expect(r.report.battles[0]).toMatchObject({ captor: null, defence: 5, fortified: true });
    expect(r.territories[target(l.order!)]!.owner).toBe(YOU);
    const unfortified = resolveTurn({
      board: { layout: L, territories: l.board, turn: l.turn },
      orders: [emptySlots(), emptySlots(), one(l.example[0]!.order)],
      active: [true, true, true],
    });
    expect(unfortified.report.battles[0]!.captor).toBe(RIVAL);
  });

  it("board: you start with your own region's Gate, which is closed to you", () => {
    const l = lessons.find((x) => x.id === "board")!;
    const own = L.gates[L.gateOrigin.indexOf(YOU)]!;
    expect(l.board[own]).toEqual({ owner: YOU, troops: 2 });
    expect(gateAccess({ layout: L, territories: l.board, turn: 1 }, YOU).get(own)).toBe("closed");
    expect(l.spotlight).toContain(own);
  });

  it("gate: capturing Rival's Gate makes it OPEN for you, and its plaque still names Rival", () => {
    const { l, r } = play("gate");
    const gate = (l.order as { to: number }).to;
    expect(L.tiles[gate]!.kind).toBe("gate");
    expect(L.gateOrigin[L.gates.indexOf(gate)]).toBe(RIVAL);
    expect(r.territories[gate]!.owner).toBe(YOU);
    expect(gateAccess({ layout: L, territories: r.territories, turn: l.turn }, YOU).get(gate)).toBe("open");
  });

  it("pact: the Pincer combines 5 + 4 against 6; the lead takes it", () => {
    const { l, r } = play("pact");
    const b = r.report.battles[0]!;
    expect(b.captor).toBe(YOU);
    expect(b.sides[0]).toMatchObject({ seats: [YOU, ALLY], strength: 9 });
    expect(r.territories[l.joint!.target]!.owner).toBe(YOU);
    // alone, 5 against 6 would fail
    const alone = resolveTurn({
      board: { layout: L, territories: l.board, turn: l.turn },
      orders: [one(l.order!), emptySlots(), emptySlots()],
      active: [true, true, true],
    });
    expect(alone.report.battles[0]!.captor).toBeNull();
  });

  it("core: the assault captures the CORE and three quiet turns win the match", () => {
    const l = lessons.find((x) => x.id === "core")!;
    const g = createGame(TUTORIAL_PLAYERS, 20, 0);
    g.turn = l.turn;
    g.territories = l.board.map((t) => ({ ...t }));
    expect(setOrder(g, YOU, 0, l.order!)).toEqual({ ok: true });
    let now = 1;
    resolveNow(g, now);
    expect(g.core).toEqual({ holder: YOU, hold: 0 });
    for (let i = 1; i <= 3; i++) {
      advance(g, (now += RESOLUTION_MS));
      resolveNow(g, ++now);
      expect(g.core.hold).toBe(i);
    }
    advance(g, now + RESOLUTION_MS);
    expect(g.endReason).toBe("core");
    expect(g.winners).toEqual([YOU]);
  });
});
