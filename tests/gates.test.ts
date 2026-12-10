/**
 * Contested Gates and the Pincer PACT in the production engine (docs/GATE_REDESIGN.md §A),
 * through the real game state machine on all five boards.
 */
import { describe, expect, it } from "vitest";
import {
  getLayout,
  mayUseGate,
  routeTo,
  usableGatesByDistance,
  type BoardLayout,
} from "../src/domain/hex/layout.ts";
import {
  advance,
  answerPact,
  createGame as createDealtGame,
  depart,
  GATE_START_TROOPS,
  proposePact,
  resolveNow,
  setOrder,
  seatStats,
  PINCER_SUPPORT_TROOPS,
  RESOLUTION_MS,
  START_TROOPS,
  type GameState,
} from "../src/domain/conquest/game.ts";
import {
  CORE_OPENS_TURN,
  coreAttackSources,
  eligibleGates,
  gateAccess,
  qualification,
  validTargets,
  type BoardState,
} from "../src/domain/conquest/targets.ts";
import { checkSingle, type Order } from "../src/domain/conquest/orders.ts";
import { pincerPartners } from "../src/domain/conquest/pacts.ts";
import { walkDistances } from "../src/domain/hex/fairness.ts";
import type { EventId } from "../src/domain/conquest/events.ts";

const COUNTS = [2, 3, 4, 5, 6] as const;
const T0 = 9_000_000;

const createGame = (n: number) => {
  const g = createDealtGame(n, T0, 1, () => 0.42);
  g.events = Array.from({ length: 400 }, () => "calmWaters" as EventId); // no rule changes
  return g;
};
const bs = (g: GameState): BoardState => ({
  layout: getLayout(g.players),
  territories: g.territories,
  turn: g.turn,
  event: g.events[g.turn - 2] ?? null,
});
const put = (g: GameState, id: number, owner: number | null, troops: number) =>
  (g.territories[id] = { owner, troops });
const atk = (from: number, to: number, count: number): Order => ({ kind: "attack", from, to, count });

function play(g: GameState, bySeat: Record<number, Order[]>) {
  const now = T0 + g.turn * 100_000;
  for (const [seat, list] of Object.entries(bySeat))
    list.forEach((o, i) => {
      const r = setOrder(g, Number(seat), i, o);
      if (!r.ok) throw new Error(`seat ${seat} slot ${i}: ${r.error}`);
    });
  resolveNow(g, now);
  advance(g, now + RESOLUTION_MS);
}

/** Seat owns a route to `gate` plus nearby land, up to 9 territories. */
function holdRoute(g: GameState, seat: number, gate: number, troops = 2) {
  const L = getLayout(g.players);
  const path = routeTo(L, seat, gate);
  for (const id of path.slice(1)) put(g, id, seat, troops);
  const d = walkDistances(L, L.homes[seat]!);
  const extra = L.tiles
    .filter((t) => t.kind === "land" && g.territories[t.id]!.owner === null)
    .sort((a, b) => d[a.id]! - d[b.id]! || a.id - b.id);
  for (const t of extra) {
    if (qualification(bs(g), seat).territories >= 9) break;
    put(g, t.id, seat, troops);
  }
  return path;
}

describe("starting position (G-3)", () => {
  for (const n of COUNTS)
    it(`${n}P: each player starts with its Home Base and its own Gate; Free Gates are neutral`, () => {
      const g = createGame(n);
      const L = getLayout(n);
      expect(g.boardVersion).toBe(2);
      L.homes.forEach((h, s) => expect(g.territories[h]).toEqual({ owner: s, troops: START_TROOPS }));
      L.gates.forEach((gate, i) => {
        const o = L.gateOrigin[i];
        expect(g.territories[gate]).toEqual(
          o === null ? { owner: null, troops: 0 } : { owner: o, troops: GATE_START_TROOPS },
        );
      });
      // the own Gate is never a way in, so nobody starts qualified or able to use it
      for (let s = 0; s < n; s++) expect(eligibleGates(bs(g), s)).toEqual([]);
    });
});

describe("Gate eligibility and CORE attacks (§A2–A3)", () => {
  for (const n of COUNTS) {
    it(`${n}P: the own Gate never opens the CORE, even with 9 territories and a connected route`, () => {
      const g = createGame(n);
      g.turn = CORE_OPENS_TURN;
      const L = getLayout(n);
      const own = L.gates[0]!;
      holdRoute(g, 0, own);
      put(g, own, 0, 8);
      expect(qualification(bs(g), 0).territories).toBeGreaterThanOrEqual(9);
      expect(qualification(bs(g), 0).qualified).toBe(false);
      expect(validTargets(bs(g), 0, "attack")).not.toContain(L.coreId);
      expect(checkSingle(bs(g), 0, atk(own, L.coreId, 7))).toBe(
        "You can't enter the CORE through the Gate of your own region: capture another Gate.",
      );
    });

    it(`${n}P: a captured rival Gate, joined to the Home Base, opens the CORE across its own bridge`, () => {
      const g = createGame(n);
      const L = getLayout(n);
      const gate = usableGatesByDistance(L, 0)[0]!;
      const path = holdRoute(g, 0, gate);
      put(g, gate, 0, 8);
      for (let turn = 1; turn < CORE_OPENS_TURN; turn++) {
        g.turn = turn;
        expect(checkSingle(bs(g), 0, atk(gate, L.coreId, 7))).toBe(
          "The CORE can't be attacked before turn 5.",
        );
      }
      g.turn = CORE_OPENS_TURN;
      expect(coreAttackSources(bs(g), 0)).toEqual([gate]);
      play(g, { 0: [atk(gate, L.coreId, 7)] });
      expect(g.territories[L.coreId]!.owner).toBe(0);
      expect(g.core).toEqual({ holder: 0, hold: 0 });

      // cut the route (every owned neighbour of the Gate goes to a rival): Hold resets to 0
      g.territories[L.coreId]!.troops = 3;
      play(g, {});
      expect(g.core.hold).toBe(1);
      for (const x of L.adjacency[gate]!) if (x !== L.coreId && L.tiles[x]!.kind !== "home") put(g, x, 1, 1);
      expect(eligibleGates(bs(g), 0)).toEqual([]);
      play(g, {});
      expect(g.core).toEqual({ holder: 0, hold: 0 });
      expect(path[0]).toBe(L.homes[0]);
    });

    it(`${n}P: a Gate cut from the Home Base is refused with its own message`, () => {
      const g = createGame(n);
      g.turn = CORE_OPENS_TURN;
      const L = getLayout(n);
      const gate = usableGatesByDistance(L, 0)[0]!;
      holdRoute(g, 0, gate);
      put(g, gate, 0, 8);
      // a second usable Gate, owned but not connected
      const far = usableGatesByDistance(L, 0).find((x) => x !== gate)!;
      put(g, far, 0, 8);
      const linked = eligibleGates(bs(g), 0);
      if (!linked.includes(far))
        expect(checkSingle(bs(g), 0, atk(far, L.coreId, 7))).toBe(
          "That Gate isn't joined to your Home Base by an unbroken route of your territory.",
        );
      expect(checkSingle(bs(g), 0, atk(gate, L.coreId, 7))).toBeNull();
    });

    it(`${n}P: recapturing your own Gate never makes it usable to you`, () => {
      const g = createGame(n);
      const L = getLayout(n);
      const own = L.gates[0]!;
      const nb = routeTo(L, 0, own).at(-2)!;
      put(g, nb, 0, 8);
      put(g, own, n === 2 ? 1 : 1, 2); // a rival takes it
      play(g, { 0: [atk(nb, own, 7)] });
      expect(g.territories[own]!.owner).toBe(0);
      expect(mayUseGate(L, 0, own)).toBe(false);
      expect(eligibleGates(bs(g), 0)).not.toContain(own);
    });

    it(`${n}P: the own bridge is closed to REINFORCE (G-4); a usable Gate's bridge is open`, () => {
      const g = createGame(n);
      g.turn = CORE_OPENS_TURN;
      const L = getLayout(n);
      const own = L.gates[0]!;
      put(g, own, 0, 6);
      put(g, L.coreId, 0, 2);
      expect(validTargets(bs(g), 0, "reinforce", own)).not.toContain(L.coreId);
      expect(checkSingle(bs(g), 0, { kind: "reinforce", from: own, to: L.coreId, count: 2 })).toBe(
        "Your own region's bridge is closed to you: troops can't cross it.",
      );
      const gate = usableGatesByDistance(L, 0)[0]!;
      put(g, gate, 0, 6);
      expect(validTargets(bs(g), 0, "reinforce", gate)).toContain(L.coreId);
    });
  }

  it("2P: both players may use either Free Gate; only its controller can", () => {
    const g = createGame(2);
    g.turn = CORE_OPENS_TURN;
    const L = getLayout(2);
    const [f1, f2] = L.gates.slice(2) as [number, number];
    for (const s of [0, 1]) for (const f of [f1, f2]) expect(mayUseGate(L, s, f)).toBe(true);
    holdRoute(g, 0, f1);
    put(g, f1, 0, 8);
    expect(eligibleGates(bs(g), 0)).toEqual([f1]);
    expect(eligibleGates(bs(g), 1)).toEqual([]);
    // the opponent's original Gate is another way in, if captured and connected
    expect(mayUseGate(L, 0, L.gates[1]!)).toBe(true);
  });

  it("a legacy match keeps its board and its own-Gate rule until it ends", () => {
    const g = createGame(3);
    delete g.boardVersion;
    const L1 = getLayout(3, 1);
    g.territories = L1.tiles.map(() => ({ owner: null, troops: 0 }));
    g.territories[L1.coreId] = { owner: null, troops: 6 };
    L1.homes.forEach((h, s) => (g.territories[h] = { owner: s, troops: 4 }));
    g.turn = CORE_OPENS_TURN;
    const b: BoardState = { layout: L1, territories: g.territories, turn: g.turn };
    for (const id of routeTo(L1, 0, L1.gates[0]!).slice(1)) put(g, id, 0, 2);
    const d = walkDistances(L1, L1.homes[0]!);
    for (const t of L1.tiles
      .filter((t) => t.kind === "land" && g.territories[t.id]!.owner === null)
      .sort((x, y) => d[x.id]! - d[y.id]!)) {
      if (qualification(b, 0).territories >= 9) break;
      put(g, t.id, 0, 2);
    }
    put(g, L1.gates[0]!, 0, 8);
    expect(qualification(b, 0).qualified).toBe(true);
    expect(setOrder(g, 0, 0, atk(L1.gates[0]!, L1.coreId, 7))).toEqual({ ok: true });
  });
});

// ─── Pincer PACT (§A7) ───────────────────────────────────────────────────────────────────────

/** A tile of `owner`'s that both its ring neighbours can flank from two different land tiles. */
function pincerSpot(L: BoardLayout, owner: number) {
  const [p, q] = pincerPartners(
    owner,
    Array.from({ length: L.players }, () => true),
  )!;
  for (const t of L.tiles) {
    if (t.kind !== "land") continue;
    const around = L.adjacency[t.id]!.filter((x) => L.tiles[x]!.kind === "land");
    if (around.length >= 2) return { target: t.id, a: around[0]!, b: around[1]!, p, q };
  }
  throw new Error("no pincer spot");
}

function pincerSetup(n: number, owner = 1) {
  const g = createGame(n);
  const L = getLayout(n);
  const s = pincerSpot(L, owner);
  for (const gate of L.gates) put(g, gate, null, 0); // only the tiles set up here can be sources
  put(g, s.target, owner, 6);
  put(g, s.a, s.p, 6);
  put(g, s.b, s.q, 6);
  return { g, L, ...s };
}

describe("Gate markers for the viewer (gateAccess)", () => {
  it.each(COUNTS)("%iP: own Gate closed, a captured linked Gate open, a cut one cut, a neighbour in reach", (n) => {
    const g = createGame(n);
    const l = getLayout(n);
    const access = gateAccess(bs(g), 0);
    // At the start a seat holds only its own region's Gate (Free Gates are neutral).
    for (const gate of l.gates) {
      const origin = l.gateOrigin[l.gates.indexOf(gate)];
      if (origin === 0) expect(access.get(gate)).toBe("closed");
      else expect(access.get(gate)).not.toBe("open");
    }
    const target = usableGatesByDistance(l, 0)[0]!;
    const route = routeTo(l, 0, target);
    // Own everything on the route except the Gate: the Gate is now in reach.
    for (const id of route.slice(1, -1)) put(g, id, 0, 2);
    expect(gateAccess(bs(g), 0).get(target)).toBe("reach");
    // Take the Gate: open.
    put(g, target, 0, 3);
    expect(gateAccess(bs(g), 0).get(target)).toBe("open");
    // Break the route: cut off.
    if (route.length > 2) {
      put(g, route[1]!, null, 1);
      expect(gateAccess(bs(g), 0).get(target)).toBe("cut");
    }
  });
});

describe("Pincer PACT", () => {
  it("partners are the target owner's two ring neighbours, skipping departed seats", () => {
    const all = (n: number) => Array.from({ length: n }, () => true);
    expect(pincerPartners(0, all(2))).toBeNull();
    expect(pincerPartners(1, all(3))).toEqual([0, 2]);
    expect(pincerPartners(0, all(6))).toEqual([5, 1]);
    expect(pincerPartners(2, [true, true, true, false, true, true])).toEqual([1, 4]);
    expect(pincerPartners(0, [true, false, true, false])).toBeNull();
  });

  for (const n of [3, 4, 5, 6] as const) {
    it(`${n}P: the lead takes the target, the supporter gains +1 troop at Home (cap 8)`, () => {
      for (const leadIsPartner of [false, true]) {
        const { g, L, target, a, b, p, q } = pincerSetup(n);
        const lead = leadIsPartner ? q : p;
        const sup = lead === p ? q : p;
        g.missions.forEach((m) => {
          m.offered = ["breaker", "bulwark"];
          m.chosen = "breaker"; // completes in none of these set-ups
        });
        put(g, L.homes[sup]!, sup, 2);
        put(g, L.homes[lead]!, lead, 2);
        expect(proposePact(g, p, "joint", q, target, lead)).toEqual({ ok: true });
        expect(answerPact(g, q, g.pacts.proposals[0]!.id, true)).toEqual({ ok: true });
        play(g, { [p]: [atk(a, target, 4)], [q]: [atk(b, target, 4)] });
        const battle = g.lastReport!.battles.find((x) => x.target === target)!;
        expect(battle.sides).toHaveLength(1);
        expect(battle.sides[0]!.seats).toEqual([lead, lead === p ? q : p]);
        expect(g.territories[target]!.owner).toBe(lead);
        const homeGain = (seat: number) => {
          const r = g.lastReport!;
          const grow = r.growth.find((x) => x.id === L.homes[seat])?.gain ?? 0;
          // growth includes recovery growth; a mission completed this turn adds +3, up to 8
          return Math.min(8, 2 + grow + (g.lastMissionDone.includes(seat) ? 3 : 0));
        };
        expect(g.territories[L.homes[sup]!]!.troops).toBe(Math.min(8, homeGain(sup) + PINCER_SUPPORT_TROOPS));
        expect(g.territories[L.homes[lead]!]!.troops).toBe(homeGain(lead));
        expect(seatStats(g).find((r) => r.seat === sup)!.pincerWins).toBe(1);
        expect(seatStats(g).find((r) => r.seat === lead)!.pincerWins).toBe(0);
        expect(g.log!.some((e) => e.kind === "pincer" && e.lead === lead && e.supporter === sup)).toBe(true);
        expect(g.lastPacts!.joint[0]).toMatchObject({ lead, outcome: "captured" });
        expect(g.missions[p]!.stats.jointWins).toBe(1);
        expect(g.missions[q]!.stats.jointWins).toBe(1);
      }
    });

    it(`${n}P: the supporter's Pincer troop never lifts a Home Base above 8`, () => {
      const { g, L, target, a, b, p, q } = pincerSetup(n);
      put(g, L.homes[q]!, q, 8);
      expect(proposePact(g, p, "joint", q, target, p)).toEqual({ ok: true });
      expect(answerPact(g, q, g.pacts.proposals[0]!.id, true)).toEqual({ ok: true });
      play(g, { [p]: [atk(a, target, 4)], [q]: [atk(b, target, 4)] });
      expect(g.territories[target]!.owner).toBe(p);
      expect(g.territories[L.homes[q]!]!.troops).toBe(8);
    });

    it(`${n}P: only the ring neighbours qualify; both need their own source; no Home, CORE or neutral`, () => {
      const { g, L, target, a, b, p, q } = pincerSetup(n);
      if (n >= 4) {
        const outsider = [...Array(n).keys()].find((x) => ![p, q, 1].includes(x))!;
        expect(proposePact(g, p, "joint", outsider, target).ok).toBe(false);
        expect(proposePact(g, p, "joint", outsider, target)).toEqual({
          ok: false,
          error: "Only the target owner's two neighbours in the seating ring can form a Pincer against it.",
        });
      }
      put(g, b, null, 0); // the partner has no source next to the target
      expect(proposePact(g, p, "joint", q, target)).toEqual({
        ok: false,
        error: "Your partner needs their own territory next to the target, with troops to send.",
      });
      put(g, b, q, 6);
      put(g, a, null, 0);
      expect(proposePact(g, p, "joint", q, target)).toEqual({
        ok: false,
        error: "You need your own territory next to the target, with troops to send.",
      });
      put(g, a, p, 6);
      expect(proposePact(g, p, "joint", q, L.coreId).ok).toBe(false);
      expect(proposePact(g, p, "joint", q, L.homes[1]!).ok).toBe(false);
      expect(proposePact(g, p, "joint", q, target, 1).ok).toBe(false); // the lead must be a partner
      put(g, target, null, 0);
      expect(proposePact(g, p, "joint", q, target).ok).toBe(false);
    });

    it(`${n}P: atomic: a missing or invalid half resolves alone, with no bonus and no credit`, () => {
      // missing
      let s = pincerSetup(n);
      proposePact(s.g, s.p, "joint", s.q, s.target);
      answerPact(s.g, s.q, s.g.pacts.proposals[0]!.id, true);
      play(s.g, { [s.p]: [atk(s.a, s.target, 5)] });
      expect(s.g.territories[s.target]!.owner).toBe(1);
      expect(s.g.lastPacts!.joint[0]!.outcome).toBe("partner-missing");
      expect(seatStats(s.g).every((r) => r.pincerWins === 0)).toBe(true);
      expect(s.g.missions[s.p]!.stats.jointWins).toBe(0);
      // disconnect: the partner leaves before resolution; its orders are gone
      s = pincerSetup(n);
      proposePact(s.g, s.p, "joint", s.q, s.target);
      answerPact(s.g, s.q, s.g.pacts.proposals[0]!.id, true);
      setOrder(s.g, s.q, 0, atk(s.b, s.target, 4));
      depart(s.g, s.q, T0 + 1);
      play(s.g, { [s.p]: [atk(s.a, s.target, 4)] });
      expect(s.g.territories[s.target]!.owner).toBe(1);
      // cancel: a declined proposal forms nothing
      s = pincerSetup(n);
      proposePact(s.g, s.p, "joint", s.q, s.target);
      answerPact(s.g, s.q, s.g.pacts.proposals[0]!.id, false);
      expect(s.g.pacts.joint).toEqual([]);
      play(s.g, { [s.p]: [atk(s.a, s.target, 4)], [s.q]: [atk(s.b, s.target, 4)] });
      expect(s.g.lastReport!.battles[0]!.sides).toHaveLength(2); // two separate sides: a standoff
      expect(s.g.territories[s.target]!.owner).toBe(1);
    });

    it(`${n}P: a target that changes hands before resolution gets no Pincer bonus`, () => {
      const s = pincerSetup(n);
      proposePact(s.g, s.p, "joint", s.q, s.target);
      answerPact(s.g, s.q, s.g.pacts.proposals[0]!.id, true);
      // the partner's source is lost before resolution: its order is dropped, the other fights alone
      setOrder(s.g, s.q, 0, atk(s.b, s.target, 4));
      put(s.g, s.b, 1, 2);
      play(s.g, { [s.p]: [atk(s.a, s.target, 4)] });
      expect(s.g.lastReport!.dropped.some((d) => d.seat === s.q)).toBe(true);
      expect(s.g.lastPacts!.joint[0]!.outcome).toBe("partner-missing");
    });

    it(`${n}P: the seating ring is fixed for the turn`, () => {
      const s = pincerSetup(n);
      if (n === 3) {
        // a departure in a 3-player match leaves 2 active players: no Pincer this turn or after
        depart(s.g, s.q, T0 + 1);
        expect(proposePact(s.g, s.p, "joint", s.q, s.target).ok).toBe(false);
        return;
      }
      // seat 1's neighbours are p and q. If q leaves mid-turn, the ring for this turn is unchanged:
      // q is gone, and the next seat over can't step in until the next turn.
      const next = (s.q + 1) % n;
      depart(s.g, s.q, T0 + 1);
      expect(proposePact(s.g, s.p, "joint", next, s.target).ok).toBe(false);
    });
  }

  it("2P: no Pincer", () => {
    const g = createGame(2);
    const L = getLayout(2);
    const land = L.tiles.find((t) => t.kind === "land")!.id;
    put(g, land, 1, 3);
    expect(proposePact(g, 0, "joint", 1, land)).toEqual({
      ok: false,
      error: "A Pincer needs at least three players in the match.",
    });
  });

  it("event modifiers apply once to the combined side", () => {
    for (const [event, strength] of [
      ["warDrums", 9],
      ["exhaustion", 7],
    ] as [EventId, number][]) {
      const s = pincerSetup(4);
      s.g.turn = 3;
      s.g.events = [event, event, event];
      proposePact(s.g, s.p, "joint", s.q, s.target);
      answerPact(s.g, s.q, s.g.pacts.proposals[0]!.id, true);
      play(s.g, { [s.p]: [atk(s.a, s.target, 4)], [s.q]: [atk(s.b, s.target, 4)] });
      const side = s.g.lastReport!.battles.find((x) => x.target === s.target)!.sides[0]!;
      expect(side.sent).toBe(8);
      expect(side.strength).toBe(strength);
    }
  });
});
