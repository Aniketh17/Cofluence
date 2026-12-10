/**
 * FINAL GAMEPLAY LOCK, Part A: the CORE is the only win, there is no turn limit, and a match can
 * otherwise end only by a unanimous draw, a forfeit or everyone leaving.
 */
import { describe, expect, it } from "vitest";
import { getLayout } from "../src/domain/hex/layout.ts";
import {
  advance,
  createGame,
  depart,
  drawProblem,
  proposeDraw,
  resolveNow,
  seatStats,
  setOrder,
  voteDraw,
  CORE_HOLD_TO_WIN,
  DRAW_COOLDOWN_TURNS,
  PLANNING_MS,
  RESOLUTION_MS,
  type GameState,
} from "../src/domain/conquest/game.ts";
import { connectedGates, qualification, type BoardState } from "../src/domain/conquest/targets.ts";
import type { EventId } from "../src/domain/conquest/events.ts";

const COUNTS = [2, 3, 4, 5, 6] as const;
const T0 = 5_000_000;

const calm = (g: GameState) => {
  g.events = Array.from({ length: 400 }, () => "calmWaters" as EventId);
  g.missions.forEach((m) => {
    m.offered = ["breaker", "bulwark"];
    m.chosen = "breaker";
  });
  return g;
};
const bs = (g: GameState): BoardState => ({ layout: getLayout(g.players), territories: g.territories, turn: g.turn });

/** Plays one quiet turn (no orders) and returns the next clock time. */
function quiet(g: GameState, now: number): number {
  resolveNow(g, now);
  advance(g, now + RESOLUTION_MS);
  return now + RESOLUTION_MS + 1;
}

/** Seat owns a shortest route from Home Base to the nearest rival (or Free) Gate, plus land to reach `size`. */
function qualify(g: GameState, seat: number, size = 9): number {
  const L = getLayout(g.players);
  const usable = L.gates.filter((_, i) => L.gateOrigin[i] !== seat);
  // breadth-first from the Home Base through land and Gates (never the CORE)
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
  const route: number[] = [];
  for (let id = gate; id !== -1; id = prev.get(id)!) route.unshift(id);
  for (const id of route.slice(1)) g.territories[id] = { owner: seat, troops: 2 };
  // more land next to what is already owned, until `size` territories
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

describe("draw by unanimous agreement", () => {
  for (const n of COUNTS)
    it(`${n}P: every active player accepts: the match ends as a draw with no winner`, () => {
      const g = calm(createGame(n, T0));
      expect(proposeDraw(g, 0, T0 + 1)).toEqual({ ok: true });
      for (let s = 1; s < n; s++) {
        expect(g.phase).toBe("planning");
        expect(voteDraw(g, s, true, T0 + 1 + s)).toEqual({ ok: true });
      }
      expect(g.phase).toBe("ended");
      expect(g.endReason).toBe("draw");
      expect(g.winners).toEqual([]);
      expect(seatStats(g).every((r) => !r.winner)).toBe(true);
    });

  it("one decline rejects it, the match continues, and the proposer waits 3 turns", () => {
    const g = calm(createGame(4, T0));
    proposeDraw(g, 1, T0 + 1);
    voteDraw(g, 0, true, T0 + 2);
    expect(voteDraw(g, 2, false, T0 + 3)).toEqual({ ok: true });
    expect(g.draw).toBeNull();
    expect(g.phase).toBe("planning");
    expect(g.log!.some((e) => e.kind === "draw-rejected" && e.seat === 1)).toBe(true);
    // the vote is closed; a late answer is refused
    expect(voteDraw(g, 3, true, T0 + 4).ok).toBe(false);
    // cooldown for the proposer only
    expect(drawProblem(g, 1)).toBe(`You can propose a draw again on turn ${1 + DRAW_COOLDOWN_TURNS}.`);
    expect(drawProblem(g, 2)).toBeNull();
    let now = T0 + 10;
    for (let i = 0; i < DRAW_COOLDOWN_TURNS - 1; i++) now = quiet(g, now);
    expect(g.turn).toBe(DRAW_COOLDOWN_TURNS);
    expect(proposeDraw(g, 1, now).ok).toBe(false);
    now = quiet(g, now);
    expect(g.turn).toBe(1 + DRAW_COOLDOWN_TURNS);
    expect(proposeDraw(g, 1, now)).toEqual({ ok: true });
  });

  it("no answer before planning ends counts as a decline: the vote expires with the turn", () => {
    const g = calm(createGame(3, T0));
    proposeDraw(g, 0, T0 + 1);
    voteDraw(g, 1, true, T0 + 2);
    advance(g, T0 + PLANNING_MS); // seat 2 never answers
    expect(g.phase).toBe("resolution");
    expect(g.draw).toBeNull();
    expect(g.endReason).toBeNull();
    expect(g.drawAllowedFrom![0]).toBe(1 + DRAW_COOLDOWN_TURNS);
  });

  it("only one vote at a time, only in planning, never twice per player, and only active players", () => {
    const g = calm(createGame(3, T0));
    expect(proposeDraw(g, 0, T0)).toEqual({ ok: true });
    expect(proposeDraw(g, 1, T0).ok).toBe(false);
    expect(voteDraw(g, 0, false, T0).ok).toBe(false); // the proposer already said yes
    expect(voteDraw(g, 1, true, T0)).toEqual({ ok: true });
    expect(voteDraw(g, 1, false, T0).ok).toBe(false);
    const h = calm(createGame(3, T0));
    depart(h, 2, T0);
    expect(proposeDraw(h, 2, T0).ok).toBe(false);
    resolveNow(h, T0 + 1);
    expect(proposeDraw(h, 0, T0 + 2).ok).toBe(false); // resolution
  });

  it("a departure settles the vote: the proposer leaving cancels it; the last holdout leaving completes it", () => {
    const g = calm(createGame(4, T0));
    proposeDraw(g, 0, T0);
    depart(g, 0, T0 + 1);
    expect(g.draw).toBeNull();
    expect(g.phase).toBe("planning");
    const h = calm(createGame(4, T0));
    proposeDraw(h, 0, T0);
    voteDraw(h, 1, true, T0);
    voteDraw(h, 2, true, T0);
    depart(h, 3, T0 + 1);
    expect(h.phase).toBe("ended");
    expect(h.endReason).toBe("draw");
  });
});

describe("forfeit and abandonment", () => {
  for (const n of COUNTS)
    it(`${n}P: when all but one leave, the last player wins by forfeit; nobody wins an abandoned match`, () => {
      const g = calm(createGame(n, T0));
      for (let s = 1; s < n; s++) depart(g, s, T0 + s);
      expect(g.endReason).toBe("forfeit");
      expect(g.winners).toEqual([0]);
      const h = calm(createGame(n, T0));
      // everyone leaving at once (the server closes the room): no winner
      h.departed = h.departed.map(() => true);
      h.departed[0] = false;
      depart(h, 0, T0);
      expect(h.endReason).toBe("players");
      expect(h.winners).toEqual([]);
    });
});

describe("the CORE is the only win, even in a long match", () => {
  for (const n of COUNTS)
    it(`${n}P: a CORE taken on turn 30 is held to Hold 3/3 and wins on turn 33`, () => {
      const g = calm(createGame(n, T0));
      const L = getLayout(n);
      const gate = qualify(g, 0, 10);
      let now = T0;
      while (g.turn < 30) now = quiet(g, now);
      expect(g.phase).toBe("planning");
      expect(qualification(bs(g), 0).qualified).toBe(true);
      expect(connectedGates(bs(g), 0)).toContain(gate);
      g.territories[gate]!.troops = 8;
      expect(setOrder(g, 0, 0, { kind: "attack", from: gate, to: L.coreId, count: 7 })).toEqual({ ok: true });
      now = quiet(g, now);
      expect(g.core).toEqual({ holder: 0, hold: 0 });
      for (let h = 1; h <= CORE_HOLD_TO_WIN; h++) {
        resolveNow(g, now);
        expect(g.core.hold).toBe(h);
        advance(g, now + RESOLUTION_MS);
        now += RESOLUTION_MS + 1;
      }
      expect(g.phase).toBe("ended");
      expect(g.endReason).toBe("core");
      expect(g.winners).toEqual([0]);
      expect(g.turn).toBe(33);
      const log = g.log!;
      expect(log.some((e) => e.kind === "core-capture" && e.seat === 0 && e.turn === 30)).toBe(true);
      expect(log.filter((e) => e.kind === "core-hold" && e.seat === 0).map((e) => e.turn)).toEqual([31, 32, 33]);
    });

  it("losing the route resets Hold to 0, even after many turns", () => {
    const g = calm(createGame(3, T0));
    const L = getLayout(3);
    const gate = qualify(g, 0, 10);
    let now = T0;
    while (g.turn < 25) now = quiet(g, now);
    g.territories[L.coreId] = { owner: 0, troops: 5 };
    g.core = { holder: 0, hold: 2 };
    g.territories[gate] = { owner: null, troops: 0 }; // the Gate is lost
    resolveNow(g, now);
    expect(g.core).toEqual({ holder: 0, hold: 0 });
    expect(g.log!.some((e) => e.kind === "core-reset" && e.seat === 0)).toBe(true);
  });

  it("the biggest empire with the most troops after 50 turns still has not won", () => {
    const g = calm(createGame(2, T0));
    qualify(g, 1, 20);
    let now = T0;
    while (g.turn <= 50) now = quiet(g, now);
    expect(g.phase).toBe("planning");
    expect(g.winners).toEqual([]);
    const st = seatStats(g);
    expect(st[1]!.territories).toBeGreaterThan(st[0]!.territories);
    expect(st.every((r) => !r.winner)).toBe(true);
  });
});
