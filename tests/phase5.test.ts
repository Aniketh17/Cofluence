/**
 * Phase 5: secret missions (SPEC §11) and PACTs (SPEC §10), through the real game state machine.
 */
import { describe, expect, it } from "vitest";
import { getLayout } from "../src/domain/hex/layout.ts";
import {
  advance,
  answerPact,
  chooseMission,
  createGame as createDealtGame,
  depart,
  proposePact,
  resolveNow,
  setOrder,
  seatStats,
  RESOLUTION_MS,
  type GameState,
} from "../src/domain/conquest/game.ts";
import {
  dealMissions,
  MISSION_IDS,
  MISSIONS,
  newMissionState,
  type MissionId,
} from "../src/domain/conquest/missions.ts";
import { markedTraitors, truceInForce } from "../src/domain/conquest/pacts.ts";
import type { EventId } from "../src/domain/conquest/events.ts";
import type { Order } from "../src/domain/conquest/orders.ts";
import { walkDistances } from "../src/domain/hex/fairness.ts";
import { routeOf } from "../src/client/tutorial/lessons.ts";

const T0 = 7_000_000;
/** These scenarios test missions and PACTs under the plain rules, so their games have no events. */
const createGame = (...args: Parameters<typeof createDealtGame>) => {
  const g = createDealtGame(...args);
  g.events = Array.from({ length: 400 }, () => "calmWaters" as EventId); // no rule changes
  return g;
};
const COUNTS = [2, 3, 4, 5, 6] as const;

const put = (g: GameState, id: number, owner: number | null, troops: number) =>
  (g.territories[id] = { owner, troops });

/** Places the orders (each must be accepted), resolves the turn and moves on to the next. */
function play(g: GameState, bySeat: Record<number, Order[]>, now = T0 + g.turn * 100_000) {
  for (const [seat, list] of Object.entries(bySeat))
    list.forEach((o, i) => {
      const r = setOrder(g, Number(seat), i, o);
      if (!r.ok) throw new Error(`seat ${seat} slot ${i}: ${r.error}`);
    });
  resolveNow(g, now);
  advance(g, now + RESOLUTION_MS);
}

/** Gives a seat exactly this mission. */
function assign(g: GameState, seat: number, id: MissionId) {
  const other = MISSION_IDS.find((x) => MISSIONS[x].category !== MISSIONS[id].category)!;
  g.missions[seat] = newMissionState([id, other]);
  expect(chooseMission(g, seat, 0)).toEqual({ ok: true });
}

/** A land territory with two distinct land neighbours, away from Home Bases, Gates and the CORE. */
function strikeSpot(g: GameState) {
  const L = getLayout(g.players);
  const plain = (id: number) => L.tiles[id]!.kind === "land" && g.territories[id]!.owner === null;
  for (const t of L.tiles) {
    if (!plain(t.id)) continue;
    const ns = L.adjacency[t.id]!.filter(plain);
    if (ns.length >= 2) return { target: t.id, a: ns[0]!, b: ns[1]! };
  }
  throw new Error("no strike spot");
}

// ─── missions ─────────────────────────────────────────────────────────────────────────────────

describe("secret missions (§11)", () => {
  it("deals 2 missions from different categories; Diplomat never in 2-player games; every mission is dealt", () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (const n of COUNTS) {
      const seen = new Set<MissionId>();
      for (let i = 0; i < 300; i++)
        for (const [a, b] of dealMissions(n, rand)) {
          expect(MISSIONS[a!].category).not.toBe(MISSIONS[b!].category);
          if (n === 2) expect([a, b]).not.toContain("diplomat");
          seen.add(a!).add(b!);
        }
      expect(seen.size).toBe(n === 2 ? 7 : 8);
    }
  });

  it("the choice is final, and whoever hasn't chosen by the end of turn 1 keeps the first mission", () => {
    const g = createGame(3, T0);
    expect(chooseMission(g, 0, 1)).toEqual({ ok: true });
    expect(chooseMission(g, 0, 0).ok).toBe(false);
    expect(chooseMission(g, 1, 2).ok).toBe(false);
    play(g, {});
    expect(g.missions[0]!.chosen).toBe(g.missions[0]!.offered[1]);
    expect(g.missions[1]!.chosen).toBe(g.missions[1]!.offered[0]);
    expect(g.missions[2]!.chosen).toBe(g.missions[2]!.offered[0]);
  });

  it("Pathfinder: 5 neutral conquests complete it once, with +3 troops (8 maximum) and +3 Influence", () => {
    for (const n of COUNTS) {
      const g = createGame(n, T0);
      assign(g, 0, "pathfinder");
      const L = getLayout(n);
      let guard = 0;
      while (g.missions[0]!.completedTurn === null && guard++ < 10) {
        const orders: Order[] = [];
        const used = new Set<number>();
        for (const id of g.territories.keys()) {
          if (orders.length === 3) break;
          if (g.territories[id]!.owner !== 0 || g.territories[id]!.troops < 2) continue;
          const to = L.adjacency[id]!.find(
            (x) =>
              !used.has(x) &&
              x !== L.coreId &&
              L.tiles[x]!.kind !== "home" &&
              g.territories[x]!.owner === null,
          );
          if (to === undefined) continue;
          used.add(to);
          orders.push({ kind: "conquer", from: id, to });
        }
        const before = g.territories[L.homes[0]!]!.troops;
        play(g, { 0: orders });
        if (g.missions[0]!.completedTurn !== null) {
          expect(g.lastMissionDone).toEqual([0]);
          // growth happens first, then the reward, capped at 8
          expect(g.territories[L.homes[0]!]!.troops).toBeLessThanOrEqual(8);
          expect(g.territories[L.homes[0]!]!.troops).toBeGreaterThan(before);
        }
      }
      expect(g.missions[0]!.stats.conquered).toBeGreaterThanOrEqual(5);
      expect(g.missions[0]!.completedTurn).not.toBeNull();
      const row = seatStats(g).find((r) => r.seat === 0)!;
      expect(row).not.toHaveProperty("influence");
      expect(row.winner).toBe(false); // a mission never wins the match
      // rewarded once only
      const done = g.missions[0]!.completedTurn;
      play(g, {});
      expect(g.missions[0]!.completedTurn).toBe(done);
      expect(g.lastMissionDone).toEqual([]);
    }
  });

  it("the reward is capped at 8 troops on the Home Base", () => {
    const g = createGame(2, T0);
    const L = getLayout(2);
    assign(g, 0, "vanguard");
    put(g, L.homes[0]!, 0, 7);
    // Vanguard: give seat 0 a qualified position directly.
    g.missions[0]!.stats.qualified = true;
    play(g, {});
    expect(g.missions[0]!.completedTurn).toBe(1);
    expect(g.territories[L.homes[0]!]!.troops).toBe(8);
  });

  it("Raider, Breaker, Bulwark and Avenger count captures, fortified wins, repels and recaptures", () => {
    const g = createGame(3, T0);
    const { target, a, b } = strikeSpot(g);
    assign(g, 0, "raider");
    assign(g, 1, "bulwark");
    // Turn 1: seat 0 attacks seat 1's fortified territory with 5 against 2+2: captured (Breaker stat).
    put(g, a, 0, 8);
    put(g, target, 1, 2);
    put(g, b, 1, 8);
    play(g, {
      0: [{ kind: "attack", from: a, to: target, count: 5 }],
      1: [{ kind: "fortify", at: target }],
    });
    expect(g.territories[target]!.owner).toBe(0);
    expect(g.missions[0]!.stats).toMatchObject({ captured: 1, breaks: 1 });
    expect(g.missions[1]!.lost).toContain(target);
    // Turn 2: seat 1 takes it back (Avenger), seat 0's counter-attack on b is repelled (Bulwark).
    put(g, a, 0, 3);
    put(g, b, 1, 8);
    play(g, {
      1: [{ kind: "attack", from: b, to: target, count: 7 }],
    });
    expect(g.territories[target]!.owner).toBe(1);
    expect(g.missions[1]!.stats.recaptured).toBe(1);
    expect(g.missions[1]!.lost).not.toContain(target);
    put(g, a, 0, 4);
    put(g, target, 1, 4);
    play(g, { 0: [{ kind: "attack", from: a, to: target, count: 3 }] });
    put(g, a, 0, 4);
    put(g, target, 1, 4);
    play(g, { 0: [{ kind: "attack", from: a, to: target, count: 3 }] });
    expect(g.missions[1]!.stats.repelled).toBe(2);
    expect(g.missions[1]!.completedTurn).not.toBeNull();
  });

  it("Heartland and Vanguard are checked on the end-of-turn board", () => {
    const g = createGame(2, T0);
    const L = getLayout(2);
    assign(g, 1, "heartland");
    for (const id of L.gates) put(g, id, null, 0); // count only the group built here
    // seat 1: a connected group of 9, then 10, including the Home Base
    const group = [L.homes[1]!];
    for (let i = 0; group.length < 10; i++) {
      const next = L.adjacency[group[i]!]!.filter(
        (x) =>
          !group.includes(x) &&
          (L.tiles[x]!.kind === "land" || L.tiles[x]!.kind === "gate") &&
          g.territories[x]!.owner === null,
      );
      for (const x of next) if (group.length < 10) group.push(x);
    }
    for (const id of group.slice(1, 9)) put(g, id, 1, 1);
    play(g, {});
    expect(g.missions[1]!.stats.heartland).toBe(9);
    expect(g.missions[1]!.completedTurn).toBeNull();
    put(g, group[9]!, 1, 1);
    play(g, {});
    expect(g.missions[1]!.stats.heartland).toBe(10);
    expect(g.missions[1]!.completedTurn).toBe(2);
  });

  // SPEC §11: every mission must be completable at every player count (Diplomat: 3+ players, I-08).
  // The scripted simulation rarely trades land in 2-player games, so this proves it by construction.
  for (const n of COUNTS)
    it(`${n}P: every mission can be completed, and is rewarded once`, () => {
      for (const id of MISSION_IDS) {
        if (n === 2 && id === "diplomat") continue;
        const g = createGame(n, T0);
        const L = getLayout(n);
        assign(g, 0, id);
        const { target, a, b } = strikeSpot(g);
        const home = L.homes[0]!;
        const atk = (from: number, to: number, count: number): Order => ({ kind: "attack", from, to, count });
        switch (id) {
          case "pathfinder": {
            const land = L.tiles.filter((t) => t.kind === "land" && g.territories[t.id]!.owner === null);
            const d = walkDistances(L, home);
            land.sort((x, y) => d[x.id]! - d[y.id]!);
            // seven CONQUERs, one per turn, each from a stocked neighbour
            const picks = land.slice(0, 7).map((t) => t.id);
            for (const t of picks) {
              const src = L.adjacency[t]!.find(
                (x) =>
                  g.territories[x]!.owner === 0 ||
                  (!picks.includes(x) && L.tiles[x]!.kind === "land" && g.territories[x]!.owner === null),
              )!;
              put(g, src, 0, 3);
              play(g, { 0: [{ kind: "conquer", from: src, to: t }] });
            }
            break;
          }
          case "heartland": {
            const group = [home];
            for (let i = 0; group.length < 10; i++)
              for (const x of L.adjacency[group[i]!]!)
                // through the Gate where needed: on the 2-player board only 8 land tiles reach a Home Base
                // without one (the CORE never counts)
                if (group.length < 10 && !group.includes(x) && ["land", "gate"].includes(L.tiles[x]!.kind))
                  group.push(x);
            for (const x of group.slice(1)) put(g, x, 0, 1);
            play(g, {});
            break;
          }
          case "vanguard": {
            const path = routeOf(L, 0);
            for (const x of path.slice(1)) put(g, x, 0, 2);
            const d = walkDistances(L, home);
            const extra = L.tiles
              .filter((t) => t.kind === "land" && g.territories[t.id]!.owner === null)
              .sort((x, y) => d[x.id]! - d[y.id]!);
            for (const t of extra.slice(0, 9 - path.length)) put(g, t.id, 0, 2);
            play(g, {});
            break;
          }
          case "raider":
            put(g, a, 0, 8);
            put(g, target, 1, 2);
            play(g, { 0: [atk(a, target, 5)] });
            break;
          case "breaker":
            put(g, a, 0, 8);
            put(g, target, 1, 2);
            put(g, b, 1, 3);
            play(g, { 0: [atk(a, target, 5)], 1: [{ kind: "fortify", at: target }] });
            break;
          case "bulwark":
            put(g, target, 0, 4);
            put(g, a, 1, 4);
            play(g, { 1: [atk(a, target, 3)] });
            break;
          case "avenger":
            put(g, target, 0, 2);
            put(g, a, 1, 8);
            play(g, { 1: [atk(a, target, 5)] });
            expect(g.territories[target]!.owner).toBe(1);
            put(g, b, 0, 8);
            put(g, target, 1, 2);
            play(g, { 0: [atk(b, target, 5)] });
            break;
          case "diplomat":
            // a Pincer on seat 1's land by its two seating-ring neighbours, seats 0 and 2
            put(g, target, 1, 6);
            put(g, a, 0, 6);
            put(g, b, 2, 6);
            expect(proposePact(g, 0, "joint", 2, target)).toEqual({ ok: true });
            expect(answerPact(g, 2, g.pacts.proposals.at(-1)!.id, true)).toEqual({ ok: true });
            play(g, { 0: [atk(a, target, 4)], 2: [atk(b, target, 4)] });
            break;
        }
        const m = g.missions[0]!;
        expect(m.completedTurn, `${MISSIONS[id].name} at ${n}P`).not.toBeNull();
        const done = m.completedTurn;
        play(g, {});
        expect(m.completedTurn).toBe(done);
        expect(g.log!.some((e) => e.kind === "mission" && e.seat === 0)).toBe(true);
      }
    });

  it("missions stay private: the public statistics carry no mission and no score", () => {
    const g = createGame(2, T0);
    assign(g, 0, "vanguard");
    g.missions[0]!.stats.qualified = true;
    play(g, {});
    const row = seatStats(g).find((r) => r.seat === 0)!;
    expect(row).not.toHaveProperty("mission");
    expect(row).not.toHaveProperty("influence");
  });

  it("the mission reward is +3 troops on the Home Base, capped at 8", () => {
    const g = createGame(2, T0);
    const L = getLayout(2);
    assign(g, 0, "vanguard");
    g.missions[0]!.stats.qualified = true;
    put(g, L.homes[0]!, 0, 7);
    play(g, {});
    expect(g.missions[0]!.completedTurn).not.toBeNull();
    expect(g.territories[L.homes[0]!]!.troops).toBe(8);
  });
});

// ─── approved mission conditions (H-28) ──────────────────────────────────────────────────────

describe("approved mission conditions (H-28)", () => {
  const atk = (from: number, to: number, count: number): Order => ({ kind: "attack", from, to, count });
  /** Gives a seat this many extra neutral land territories, far from the strike spot. */
  function pad(g: GameState, seat: number, count: number, avoid: number[]) {
    const L = getLayout(g.players);
    const free = L.tiles.filter(
      (t) => t.kind === "land" && g.territories[t.id]!.owner === null && !avoid.includes(t.id),
    );
    for (const t of free.slice(-count)) put(g, t.id, seat, 1);
  }

  it("targets: Pathfinder 7, Heartland 10, one of each other mission", () => {
    expect(Object.fromEntries(MISSION_IDS.map((id) => [id, MISSIONS[id].target]))).toEqual({
      pathfinder: 7,
      heartland: 10,
      raider: 1,
      breaker: 1,
      bulwark: 1,
      avenger: 1,
      vanguard: 1,
      diplomat: 1,
    });
  });

  it("Raider completes with a single capture", () => {
    const g = createGame(3, T0);
    const { target, a } = strikeSpot(g);
    assign(g, 0, "raider");
    put(g, a, 0, 8);
    put(g, target, 1, 2);
    play(g, { 0: [atk(a, target, 5)] });
    expect(g.missions[0]!.completedTurn).toBe(1);
  });

  it("Bulwark: a repelled attack of 1 or 2 troops doesn't count; one of 3 does", () => {
    const g = createGame(3, T0);
    const { target, a } = strikeSpot(g);
    assign(g, 1, "bulwark");
    put(g, target, 1, 4);
    put(g, a, 0, 4);
    play(g, { 0: [atk(a, target, 2)] });
    expect(g.territories[target]!.owner).toBe(1);
    expect(g.missions[1]!.stats.repelled).toBe(0);
    expect(g.missions[1]!.completedTurn).toBeNull();
    put(g, target, 1, 4);
    put(g, a, 0, 4);
    play(g, { 0: [atk(a, target, 3)] });
    expect(g.territories[target]!.owner).toBe(1);
    expect(g.missions[1]!.completedTurn).toBe(2);
  });

  it("Breaker: a fortified capture counts, and so does an unfortified garrison of 4", () => {
    const g = createGame(3, T0);
    const { target, a } = strikeSpot(g);
    assign(g, 0, "breaker");
    put(g, a, 0, 8);
    put(g, target, 1, 4);
    play(g, { 0: [atk(a, target, 7)] });
    expect(g.territories[target]!.owner).toBe(0);
    expect(g.missions[0]!.completedTurn).toBe(1);
  });

  it("Breaker: an unfortified garrison of 3 doesn't count", () => {
    const g = createGame(3, T0);
    const { target, a } = strikeSpot(g);
    assign(g, 0, "breaker");
    put(g, a, 0, 8);
    put(g, target, 1, 3);
    play(g, { 0: [atk(a, target, 7)] });
    expect(g.territories[target]!.owner).toBe(0);
    expect(g.missions[0]!.stats.breaks).toBe(0);
    expect(g.missions[0]!.completedTurn).toBeNull();
  });

  it("Breaker: capturing the CORE never counts, fortified or held by 4+", () => {
    const g = createGame(2, T0);
    const L = getLayout(2);
    assign(g, 0, "breaker");
    // turn 5: the CORE is open to attack (H-20); seat 0 is qualified (9 territories and the chain)
    for (let k = 0; k < 4; k++) play(g, {});
    const path = routeOf(L, 0);
    const gate = path.at(-1)!;
    for (const x of path.slice(1)) put(g, x, 0, 2);
    const d = walkDistances(L, L.homes[0]!);
    const extra = L.tiles
      .filter((t) => t.kind === "land" && g.territories[t.id]!.owner === null)
      .sort((x, y) => d[x.id]! - d[y.id]!);
    for (const t of extra.slice(0, 9 - path.length)) put(g, t.id, 0, 2);
    put(g, gate, 0, 8);
    put(g, L.coreId, 1, 4);
    g.core = { holder: 1, hold: 0 };
    // a held CORE with 4 troops (and fortified by its holder) falls to 7 sent
    play(g, { 0: [atk(gate, L.coreId, 7)], 1: [{ kind: "fortify", at: L.coreId }] });
    const battle = g.lastReport!.battles.find((b) => b.target === L.coreId)!;
    expect(battle.captor).toBe(0);
    expect(battle.fortified).toBe(true);
    expect(g.missions[0]!.stats.breaks).toBe(0);
    expect(g.missions[0]!.completedTurn).toBeNull();
  });

  it("Avenger: capturing from a player who owned more territories at the start of the turn counts", () => {
    const g = createGame(3, T0);
    const { target, a, b } = strikeSpot(g);
    assign(g, 0, "avenger");
    put(g, a, 0, 8);
    put(g, target, 1, 2);
    put(g, b, 1, 2);
    pad(g, 1, 2, [target, a, b]);
    play(g, { 0: [atk(a, target, 5)] });
    expect(g.missions[0]!.stats.upsets).toBe(1);
    expect(g.missions[0]!.completedTurn).toBe(1);
  });

  it("Avenger: capturing from a player with the same or fewer territories doesn't count", () => {
    const g = createGame(3, T0);
    const { target, a } = strikeSpot(g);
    assign(g, 0, "avenger");
    put(g, a, 0, 8);
    put(g, target, 1, 2);
    // seat 0: Home + a = 2; seat 1: Home + target = 2
    play(g, { 0: [atk(a, target, 5)] });
    expect(g.territories[target]!.owner).toBe(0);
    expect(g.missions[0]!.stats.upsets).toBe(0);
    expect(g.missions[0]!.completedTurn).toBeNull();
  });

  it("Avenger: a recapture counts even when the captor is the larger player", () => {
    const g = createGame(3, T0);
    const { target, a, b } = strikeSpot(g);
    assign(g, 0, "avenger");
    put(g, target, 0, 2);
    put(g, b, 1, 8);
    play(g, { 1: [atk(b, target, 5)] });
    expect(g.territories[target]!.owner).toBe(1);
    pad(g, 0, 4, [target, a, b]);
    put(g, a, 0, 8);
    put(g, target, 1, 2);
    play(g, { 0: [atk(a, target, 5)] });
    expect(g.missions[0]!.stats).toMatchObject({ recaptured: 1, upsets: 0 });
    expect(g.missions[0]!.completedTurn).toBe(2);
  });

  it("Diplomat completes with one successful Joint Strike, for both partners", () => {
    const g = createGame(3, T0);
    const { target, a, b } = strikeSpot(g);
    assign(g, 0, "diplomat");
    assign(g, 1, "diplomat");
    put(g, target, 2, 6);
    put(g, a, 0, 6);
    put(g, b, 1, 6);
    expect(proposePact(g, 0, "joint", 1, target)).toEqual({ ok: true });
    expect(answerPact(g, 1, g.pacts.proposals[0]!.id, true)).toEqual({ ok: true });
    play(g, { 0: [atk(a, target, 4)], 1: [atk(b, target, 4)] });
    expect(g.missions[0]!.completedTurn).toBe(1);
    expect(g.missions[1]!.completedTurn).toBe(1);
  });

  it("Pathfinder: 6 CONQUERs are not enough, the 7th completes it", () => {
    const g = createGame(2, T0);
    assign(g, 0, "pathfinder");
    g.missions[0]!.stats.conquered = 6;
    play(g, {});
    expect(g.missions[0]!.completedTurn).toBeNull();
    g.missions[0]!.stats.conquered = 7;
    play(g, {});
    expect(g.missions[0]!.completedTurn).toBe(2);
  });
});

// ─── PACTs ────────────────────────────────────────────────────────────────────────────────────

describe("PACTs (§10)", () => {
  function jointSetup() {
    const g = createGame(3, T0);
    const { target, a, b } = strikeSpot(g);
    put(g, target, 2, 6);
    put(g, a, 0, 6);
    put(g, b, 1, 6);
    return { g, target, a, b };
  }

  it("a Joint Strike combines both partners' ATTACKs; the proposer takes it, the partner gains +1 troop at Home", () => {
    const { g, target, a, b } = jointSetup();
    expect(proposePact(g, 0, "joint", 1, target)).toEqual({ ok: true });
    const id = g.pacts.proposals[0]!.id;
    expect(answerPact(g, 1, id, true)).toEqual({ ok: true });
    play(g, {
      0: [{ kind: "attack", from: a, to: target, count: 4 }],
      1: [{ kind: "attack", from: b, to: target, count: 4 }],
    });
    // 4 + 4 = 8 against 6: captured by the proposer with 2 survivors
    expect(g.territories[target]).toEqual({ owner: 0, troops: 2 + 1 /* growth */ });
    expect(g.lastPacts!.joint).toEqual([{ proposer: 0, partner: 1, target, lead: 0, outcome: "captured" }]);
    const st = seatStats(g);
    expect(st.find((r) => r.seat === 1)!.pincerWins).toBe(1);
    expect(st.find((r) => r.seat === 0)!.pincerWins).toBe(0);
    expect(g.missions[0]!.stats.jointWins).toBe(1);
    expect(g.missions[1]!.stats.jointWins).toBe(1);
  });

  it("if the partner doesn't attack, nothing combines and the failure is public", () => {
    const { g, target, a } = jointSetup();
    proposePact(g, 0, "joint", 1, target);
    answerPact(g, 1, g.pacts.proposals[0]!.id, true);
    play(g, { 0: [{ kind: "attack", from: a, to: target, count: 5 }] });
    expect(g.territories[target]!.owner).toBe(2);
    expect(g.lastPacts!.joint[0]!.outcome).toBe("partner-missing");
    expect(seatStats(g).find((r) => r.seat === 1)!.pincerWins).toBe(0);
  });

  it("rejects the CORE, Home Bases, neutral land, a partner's own land and 2-player games", () => {
    const { g, target, a } = jointSetup();
    const L = getLayout(3);
    expect(proposePact(g, 0, "joint", 1, L.coreId).ok).toBe(false);
    expect(proposePact(g, 0, "joint", 1, L.homes[2]!).ok).toBe(false);
    put(g, target, null, 0);
    expect(proposePact(g, 0, "joint", 1, target).ok).toBe(false);
    put(g, target, 1, 3);
    expect(proposePact(g, 0, "joint", 1, target).ok).toBe(false);
    put(g, target, 2, 3);
    put(g, a, 2, 3); // the proposer can no longer reach it
    expect(proposePact(g, 0, "joint", 1, target)).toEqual({
      ok: false,
      error: "You need your own territory next to the target, with troops to send.",
    });
    const two = createGame(2, T0);
    expect(proposePact(two, 0, "joint", 1, getLayout(2).homes[1]!).ok).toBe(false);
  });

  it("one accepted Joint Strike per player per turn, and never the same pair two turns in a row", () => {
    const { g, target } = jointSetup();
    proposePact(g, 0, "joint", 1, target);
    expect(proposePact(g, 2, "truce", 0, null).ok).toBe(true);
    answerPact(g, 1, g.pacts.proposals.find((x) => x.kind === "joint")!.id, true);
    // seat 1 is now in a Joint Strike: a second one is refused
    expect(proposePact(g, 1, "joint", 0, target).ok).toBe(false);
    play(g, {});
    expect(g.pacts.proposals).toEqual([]); // proposals expire at resolution
    put(g, target, 2, 6);
    expect(proposePact(g, 0, "joint", 1, target)).toEqual({
      ok: false,
      error: "The same pair can't make a Pincer two turns in a row.",
    });
    play(g, {});
    put(g, target, 2, 6);
    expect(proposePact(g, 0, "joint", 1, target)).toEqual({ ok: true });
  });

  it("a Truce lasts 2 turns; attacking the partner is a public Betrayal: 3-turn marker, Truce over", () => {
    const { g, target, a } = jointSetup();
    put(g, target, 1, 2);
    expect(proposePact(g, 0, "truce", 1, null)).toEqual({ ok: true });
    expect(answerPact(g, 1, g.pacts.proposals[0]!.id, true)).toEqual({ ok: true });
    expect(truceInForce(g.pacts, 0, 1, 1)).toBeTruthy();
    expect(proposePact(g, 0, "truce", 2, null).ok).toBe(false); // one Truce per player per turn
    play(g, {});
    expect(truceInForce(g.pacts, 0, 1, 2)).toBeTruthy();
    play(g, { 0: [{ kind: "attack", from: a, to: target, count: 4 }] });
    expect(g.lastPacts!.betrayals).toEqual([{ seat: 0, against: 1, turn: 2 }]);
    expect(seatStats(g).find((r) => r.seat === 0)!.betrayals).toBe(1);
    expect(truceInForce(g.pacts, 0, 1, 3)).toBeUndefined();
    for (const turn of [3, 4, 5]) expect(markedTraitors(g.pacts, turn)).toEqual([0]);
    expect(markedTraitors(g.pacts, 6)).toEqual([]);
  });

  it("a Truce expires after 2 turns; attacking afterwards is no betrayal", () => {
    const { g, target, a } = jointSetup();
    put(g, target, 1, 2);
    proposePact(g, 0, "truce", 1, null);
    answerPact(g, 1, g.pacts.proposals[0]!.id, true);
    play(g, {});
    play(g, {});
    expect(truceInForce(g.pacts, 0, 1, 3)).toBeUndefined();
    put(g, a, 0, 6);
    play(g, { 0: [{ kind: "attack", from: a, to: target, count: 4 }] });
    expect(g.lastPacts!.betrayals).toEqual([]);
  });

  it("a departing player's proposals, strikes and Truces end", () => {
    const g = createGame(4, T0);
    proposePact(g, 0, "truce", 1, null);
    answerPact(g, 1, g.pacts.proposals[0]!.id, true);
    proposePact(g, 2, "truce", 1, null);
    depart(g, 1, T0 + 1);
    expect(g.pacts.proposals).toEqual([]);
    expect(truceInForce(g.pacts, 0, 1, g.turn)).toBeUndefined();
    expect(proposePact(g, 0, "truce", 1, null).ok).toBe(false);
  });

  it("a PACT never adds orders or moves troops", () => {
    const { g, target } = jointSetup();
    const before = g.territories.map((t) => ({ ...t }));
    proposePact(g, 0, "joint", 1, target);
    answerPact(g, 1, g.pacts.proposals[0]!.id, true);
    proposePact(g, 0, "truce", 2, null);
    expect(g.territories).toEqual(before);
    expect(g.orders.flat().every((o) => o === null)).toBe(true);
  });
});
