import { describe, expect, it } from "vitest";
import { DIRECTIONS, disc, hexDistance, hexKey, ring, SYMMETRIES } from "../src/domain/hex/coords.ts";
import {
  getLayout,
  MAX_PLAYERS,
  MIN_PLAYERS,
  isSupportedPlayerCount,
  ORIENTATIONS,
  orientLayout,
} from "../src/domain/hex/layout.ts";
import { measure, walkDistances } from "../src/domain/hex/fairness.ts";
import {
  CORE_OPENS_TURN,
  CORE_QUALIFY_TERRITORIES,
  qualification,
  validTargets,
  type BoardState,
  type Territory,
} from "../src/domain/conquest/targets.ts";

const COUNTS = [2, 3, 4, 5, 6];

describe("hex coordinates", () => {
  it("rings and discs have the textbook sizes", () => {
    expect(ring(0)).toHaveLength(1);
    for (let k = 1; k <= 6; k++) expect(ring(k)).toHaveLength(6 * k);
    expect(disc(5)).toHaveLength(91); // 3·5·6 + 1
    for (let k = 1; k <= 5; k++) for (const h of ring(k)) expect(hexDistance(h, { q: 0, r: 0 })).toBe(k);
  });
  it("ring corners sit at multiples of k", () => {
    const r5 = ring(5);
    for (let c = 0; c < 6; c++)
      expect(r5[c * 5]).toEqual({ q: DIRECTIONS[(c + 4) % 6]!.q * 5, r: DIRECTIONS[(c + 4) % 6]!.r * 5 });
  });
  it("symmetries preserve distance from the centre", () => {
    for (const op of SYMMETRIES)
      for (const h of disc(5))
        expect(hexDistance(op(h), { q: 0, r: 0 })).toBe(hexDistance(h, { q: 0, r: 0 }));
    expect(new Set(SYMMETRIES.map((op) => hexKey(op({ q: 3, r: -1 }))))).toHaveProperty("size", 12);
  });
});

describe("board layouts", () => {
  it("supports exactly 2–6 players", () => {
    expect(MIN_PLAYERS).toBe(2);
    expect(MAX_PLAYERS).toBe(6);
    expect(isSupportedPlayerCount(1)).toBe(false);
    expect(isSupportedPlayerCount(7)).toBe(false);
    expect(() => getLayout(7)).toThrow();
  });

  it("six players use the full 91-hex board: 1 CORE + 6 water + 84 territories", () => {
    const L = getLayout(6);
    expect(L.tiles).toHaveLength(85); // CORE + 84 land (water hexes are not tiles)
    expect(L.landCount).toBe(84);
    expect(L.tiles.filter((t) => t.kind === "home")).toHaveLength(6);
    expect(L.tiles.filter((t) => t.kind === "gate")).toHaveLength(6);
    // the six water hexes are exactly ring 1
    const present = new Set(L.tiles.map((t) => hexKey(t.hex)));
    expect(ring(1).every((h) => !present.has(hexKey(h)))).toBe(true);
  });

  for (const n of COUNTS) {
    describe(`${n} players`, () => {
      const L = getLayout(n);

      it("has one Home Base and one Gate per seat, on the right rings", () => {
        expect(L.homes).toHaveLength(n);
        expect(L.gates).toHaveLength(n);
        for (const h of L.homes) expect(hexDistance(L.tiles[h]!.hex, { q: 0, r: 0 })).toBe(5);
        for (const g of L.gates) expect(hexDistance(L.tiles[g]!.hex, { q: 0, r: 0 })).toBe(2);
        L.homes.forEach((h, s) => expect(L.tiles[h]!.seat).toBe(s));
        L.gates.forEach((g, s) => expect(L.tiles[g]!.seat).toBe(s));
      });

      it("has symmetric adjacency, and the CORE touches only the Gates", () => {
        L.adjacency.forEach((list, a) => {
          for (const b of list) expect(L.adjacency[b]).toContain(a);
          expect(new Set(list).size).toBe(list.length);
        });
        expect([...L.adjacency[L.coreId]!].sort()).toEqual([...L.gates].sort());
        for (const t of L.tiles) {
          if (t.kind === "core" || t.kind === "gate") continue;
          expect(L.adjacency[t.id]).not.toContain(L.coreId);
          for (const nb of L.adjacency[t.id]!) expect(hexDistance(t.hex, L.tiles[nb]!.hex)).toBe(1);
        }
      });

      it("gives each player about 14 territories of room", () => {
        expect(L.landCount).toBeGreaterThanOrEqual(14 * n);
        // water is removed in whole symmetry orbits (up to 3 tiles), so a board can land slightly above
        expect(L.landCount).toBeLessThanOrEqual(14 * n + 3);
      });

      it("passes every fairness check", () => {
        const report = measure(L);
        expect(report.failures).toEqual([]);
        for (const s of report.seats) expect(s.journey).toBe(4); // 3 steps to the Gate + the bridge
      });

      it("lets every Home Base walk to every territory", () => {
        for (const h of L.homes) {
          const d = walkDistances(L, h);
          for (const t of L.tiles) if (t.kind !== "core") expect(d[t.id]).toBeLessThan(Infinity);
        }
      });
    });
  }

  it("is deterministic: the same count always builds the same map", () => {
    for (const n of COUNTS) {
      const a = getLayout(n);
      expect(a.tiles.map((t) => hexKey(t.hex))).toMatchSnapshot(`tiles-${n}`);
    }
  });
});

// --- targeting --------------------------------------------------------------------------------

function blank(n: number): BoardState & { territories: Territory[] } {
  const layout = getLayout(n);
  const territories: Territory[] = layout.tiles.map(() => ({ owner: null, troops: 0 }));
  layout.homes.forEach((h, s) => (territories[h] = { owner: s, troops: 4 }));
  territories[layout.coreId] = { owner: null, troops: 6 };
  // Unit boards plan on the first turn the CORE is open; the turn limit has its own tests.
  return { layout, territories, turn: CORE_OPENS_TURN };
}

describe("valid targets", () => {
  it("turn 1: a Home Base with 4 troops can CONQUER exactly its 3 neighbours", () => {
    const s = blank(6);
    const home = s.layout.homes[0]!;
    expect(validTargets(s, 0, "conquer").sort()).toEqual([...s.layout.adjacency[home]!].sort());
  });

  it("a territory with 1 troop cannot be a source", () => {
    const s = blank(6);
    s.territories[s.layout.homes[0]!] = { owner: 0, troops: 1 };
    expect(validTargets(s, 0, "conquer")).toEqual([]);
    expect(validTargets(s, 0, "reinforce")).toEqual([]);
  });

  it("Home Bases are never attack targets, and never offered for FORTIFY", () => {
    const s = blank(2);
    const enemyHome = s.layout.homes[1]!;
    const myNeighbour = s.layout.adjacency[enemyHome]![0]!;
    s.territories[myNeighbour] = { owner: 0, troops: 8 };
    expect(validTargets(s, 0, "attack")).not.toContain(enemyHome);
    expect(validTargets(s, 0, "fortify")).not.toContain(s.layout.homes[0]);
    expect(validTargets(s, 0, "fortify")).toContain(myNeighbour);
  });

  it("the CORE is attackable only when qualified: 9 territories and a connected route to a Gate", () => {
    const s = blank(6);
    const { layout } = s;
    const gate = layout.gates[0]!;
    // walk a shortest path from Home Base 0 to Gate 0 and own it
    const fromHome = walkDistances(layout, layout.homes[0]!);
    const path = [gate];
    while (path[path.length - 1] !== layout.homes[0]) {
      const cur = path[path.length - 1]!;
      path.push(
        layout.adjacency[cur]!.find((n) => n !== layout.coreId && fromHome[n]! === fromHome[cur]! - 1)!,
      );
    }
    for (const id of path) s.territories[id] = { owner: 0, troops: 3 };
    s.territories[gate] = { owner: 0, troops: 8 };
    expect(qualification(s, 0).routeConnected).toBe(true);
    expect(qualification(s, 0).qualified).toBe(false); // only 4 territories
    expect(validTargets(s, 0, "attack")).not.toContain(layout.coreId);

    // add more connected territory until 9
    const extra = layout.tiles
      .filter((t) => t.kind === "land" && s.territories[t.id]!.owner === null)
      .sort((a, b) => fromHome[a.id]! - fromHome[b.id]!)
      .slice(0, CORE_QUALIFY_TERRITORIES - path.length);
    for (const t of extra) s.territories[t.id] = { owner: 0, troops: 1 };
    expect(qualification(s, 0).territories).toBe(CORE_QUALIFY_TERRITORIES);
    expect(qualification(s, 0).qualified).toBe(true);
    expect(validTargets(s, 0, "attack")).toContain(layout.coreId);

    // cut the route: the CORE stops being a target
    s.territories[path[1]!] = { owner: 1, troops: 2 };
    expect(qualification(s, 0).routeConnected).toBe(false);
    expect(validTargets(s, 0, "attack")).not.toContain(layout.coreId);
  });

  it("REINFORCE moves only through own territory, at most 3 steps", () => {
    const s = blank(6);
    const { layout } = s;
    const fromHome = walkDistances(layout, layout.homes[0]!);
    const line = layout.tiles.filter((t) => t.kind !== "core" && fromHome[t.id]! <= 4).map((t) => t.id);
    for (const id of line) s.territories[id] = { owner: 0, troops: 2 };
    s.territories[layout.homes[0]!] = { owner: 0, troops: 6 };
    const reach = validTargets(s, 0, "reinforce", layout.homes[0]!);
    for (const id of reach) expect(fromHome[id]!).toBeLessThanOrEqual(3);
    expect(reach.some((id) => fromHome[id] === 3)).toBe(true);
    expect(reach.some((id) => fromHome[id] === 4)).toBe(false);
  });
});

describe("map orientation (H-22, presentation only)", () => {
  it("every one of the 12 orientations keeps ids, kinds, seats, adjacency and hex neighbours", () => {
    expect(ORIENTATIONS).toBe(12);
    for (let n = MIN_PLAYERS; n <= MAX_PLAYERS; n++) {
      const base = getLayout(n);
      const keys = new Set<string>();
      for (let o = 0; o < ORIENTATIONS; o++) {
        const L = orientLayout(base, o);
        expect(L.adjacency).toBe(base.adjacency);
        expect(L.homes).toBe(base.homes);
        expect(L.gates).toBe(base.gates);
        expect(L.coreId).toBe(base.coreId);
        const at = new Map(L.tiles.map((t) => [hexKey(t.hex), t.id]));
        L.tiles.forEach((t, i) => {
          const b = base.tiles[i]!;
          expect([t.id, t.kind, t.seat, t.terrain]).toEqual([b.id, b.kind, b.seat, b.terrain]);
          // the drawn neighbours of every tile are exactly its neighbours on the original board
          const drawn = DIRECTIONS.map((d) => at.get(hexKey({ q: t.hex.q + d.q, r: t.hex.r + d.r })))
            .filter((x) => x !== undefined)
            .sort();
          const orig = new Map(base.tiles.map((x) => [hexKey(x.hex), x.id]));
          const was = DIRECTIONS.map((d) => orig.get(hexKey({ q: b.hex.q + d.q, r: b.hex.r + d.r })))
            .filter((x) => x !== undefined)
            .sort();
          expect(drawn).toEqual(was);
        });
        keys.add(L.tiles.map((t) => hexKey(t.hex)).join(";"));
      }
      expect(keys.size).toBe(12); // each orientation really draws the map differently
    }
  });

  it("an unknown orientation falls back to the original drawing", () => {
    const base = getLayout(3);
    for (const o of [-1, 12, 2.5, NaN]) expect(orientLayout(base, o)).toBe(base);
  });
});
