/**
 * PROTOTYPE: the six strategic examples of docs/GATE_REDESIGN.md §C as step-by-step boards for the
 * Gate Lab. Every step is validated with the redesigned rules and resolved by the real engine
 * (resolveTurn), so what the Lab shows is what the rules would do. The same situations are
 * asserted on every board in tests/gate-proto.test.ts.
 */
import {
  resolveTurn,
  CORE_GUARDIAN,
  type JointStrike,
  type TurnReport,
} from "../../domain/conquest/resolve.ts";
import type { BoardState, Territory } from "../../domain/conquest/targets.ts";
import type { Order, OrderSlots } from "../../domain/conquest/orders.ts";
import { getGateLayout, walk, type GateLayout } from "./boards.ts";
import { analyse } from "./analysis.ts";
import { gateCheckOrders, pincerPartners } from "./rules.ts";

/** Proposed starting garrison of each player's own Gate (decision G-3). */
export const GATE_START_TROOPS = 2;
export const HOME_START_TROOPS = 4;

export type ScenarioId = "c1" | "c2" | "c3" | "c4" | "c6";

export const SCENARIO_LIST: { id: ScenarioId; title: string; min: number }[] = [
  { id: "c1", title: "C1 · Take a rival Gate alone, then storm the CORE", min: 2 },
  { id: "c2", title: "C2 · Pincer: two neighbours take a fortified Gate", min: 3 },
  { id: "c3", title: "C3 · The same attack without a PACT fails", min: 3 },
  { id: "c4", title: "C4–C5 · Lose your Gate, take another to get back in", min: 2 },
  { id: "c6", title: "C6 · A Truce while racing for separate Gates", min: 4 },
];

export interface Arrow {
  seat: number;
  from: number;
  to: number;
  label: string;
}

export interface Step {
  caption: string;
  turn: number;
  territories: Territory[];
  /** Orders about to be resolved (shown as arrows), if any. */
  arrows: Arrow[];
  /** The seat whose view the step is about (eligible Gates and checklist). */
  focus: number;
  report?: TurnReport;
}

export function startTerritories(l: GateLayout): Territory[] {
  const t: Territory[] = l.tiles.map(() => ({ owner: null, troops: 0 }));
  t[l.coreId] = { owner: null, troops: CORE_GUARDIAN };
  l.homes.forEach((h, s) => (t[h] = { owner: s, troops: HOME_START_TROOPS }));
  l.gates.forEach((g, i) => {
    const o = l.gateOrigin[i]!;
    if (o !== null) t[g] = { owner: o, troops: GATE_START_TROOPS };
  });
  return t;
}

class Story {
  t: Territory[];
  steps: Step[] = [];
  constructor(readonly l: GateLayout) {
    this.t = startTerritories(l);
  }
  board(turn: number): BoardState {
    return { layout: this.l, territories: this.t, turn, event: null };
  }
  path(seat: number, to: number, avoid: ReadonlySet<number> = new Set()): number[] {
    const { l } = this;
    const from = l.homes[seat]!;
    const prev = new Map<number, number>([[from, -1]]);
    const q = [from];
    for (let i = 0; i < q.length && !prev.has(to); i++)
      for (const x of l.adjacency[q[i]!]!) {
        if (prev.has(x) || x === l.coreId || avoid.has(x) || l.tiles[x]!.kind === "home") continue;
        prev.set(x, q[i]!);
        q.push(x);
      }
    const out: number[] = [];
    for (let v = to; v !== from; v = prev.get(v)!) out.unshift(v);
    return out;
  }
  give(seat: number, tiles: readonly number[], troops: number) {
    for (const id of tiles) this.t[id] = { owner: seat, troops };
  }
  padTo(seat: number, count: number, avoid: ReadonlySet<number> = new Set()) {
    const { l } = this;
    const d = walk(l, seat);
    const own = () => this.t.filter((x, id) => x.owner === seat && id !== l.coreId).length;
    while (own() < count) {
      const next = l.tiles
        .filter(
          (x) =>
            x.kind === "land" &&
            this.t[x.id]!.owner === null &&
            !avoid.has(x.id) &&
            l.adjacency[x.id]!.some((y) => this.t[y]!.owner === seat),
        )
        .sort((a, b) => (d[a.id] ?? 99) - (d[b.id] ?? 99) || a.id - b.id)[0];
      if (!next) return;
      this.give(seat, [next.id], 1);
    }
  }
  show(caption: string, turn: number, focus: number) {
    this.steps.push({ caption, turn, territories: this.t.map((x) => ({ ...x })), arrows: [], focus });
  }
  /** Shows the orders, then resolves them with the real engine and shows the result. */
  play(
    caption: string,
    after: string,
    turn: number,
    focus: number,
    bySeat: Record<number, Order[]>,
    joint: JointStrike[] = [],
  ) {
    const b = this.board(turn);
    const orders: OrderSlots[] = this.l.homes.map(() => [null, null, null]);
    const arrows: Arrow[] = [];
    for (const [k, list] of Object.entries(bySeat)) {
      const seat = Number(k);
      const slots: OrderSlots = [list[0] ?? null, list[1] ?? null, list[2] ?? null];
      const check = gateCheckOrders(b, seat, slots);
      if (!check.ok) throw new Error(`scenario order refused for P${seat + 1}: ${check.reason}`);
      orders[seat] = slots;
      for (const o of list)
        if (o.kind === "attack") arrows.push({ seat, from: o.from, to: o.to, label: `ATTACK ${o.count}` });
        else if (o.kind === "conquer") arrows.push({ seat, from: o.from, to: o.to, label: "CONQUER" });
    }
    this.steps.push({ caption, turn, territories: this.t.map((x) => ({ ...x })), arrows, focus });
    const r = resolveTurn({ board: b, orders, active: this.l.homes.map(() => true), jointStrikes: joint });
    this.t = r.territories;
    this.steps.push({
      caption: after,
      turn: turn + 1,
      territories: this.t.map((x) => ({ ...x })),
      arrows: [],
      focus,
      report: r.report,
    });
  }
  /** Sets up a seat one step short of a Gate, with a strong territory next to it. */
  approach(seat: number, gate: number, troops = 6): number {
    const p = this.path(seat, gate).slice(0, -1);
    this.give(
      seat,
      p.filter((id) => this.t[id]!.owner === null || this.t[id]!.owner === seat),
      2,
    );
    const last = p.at(-1)!;
    this.give(seat, [last], troops);
    return last;
  }
}

const P = (s: number) => `P${s + 1}`;
const atk = (from: number, to: number, count: number): Order => ({ kind: "attack", from, to, count });
const gateLabel = (l: GateLayout, id: number) => {
  const o = l.gateOrigin[l.gates.indexOf(id)];
  return o === null || o === undefined ? "a Free Gate" : `${P(o)}'s Gate`;
};

export function buildScenario(id: ScenarioId, players: number): Step[] {
  const l = getGateLayout(players);
  const st = new Story(l);
  const near = analyse(l, { routes: false }).seats.map((s) =>
    s.options.map((o) => ({ id: l.gates[o.gate]!, origin: o.origin })),
  );
  const take = (seat: number, gate: number, turn: number, why: string) => {
    const from = st.approach(seat, gate);
    const neutral = st.t[gate]!.owner === null;
    st.play(
      `${why} ${P(seat)} ${neutral ? "conquers" : "attacks"} ${gateLabel(l, gate)} from next door.`,
      `${P(seat)} now controls ${gateLabel(l, gate)}: its plaque keeps the original region, the banner shows the new controller.`,
      turn,
      seat,
      { [seat]: [neutral ? { kind: "conquer", from, to: gate } : atk(from, gate, 5)] },
    );
  };

  switch (id) {
    case "c1": {
      const g = near[0]!.find((x) => x.origin !== null)!;
      st.show(
        `Start. ${P(0)} can't use the Gate of its own region. Its nearest usable Gates are its neighbours'.`,
        1,
        0,
      );
      take(0, g.id, 2, "Turn 2.");
      st.padTo(0, 9);
      st.t[g.id] = { owner: 0, troops: 8 };
      st.show(
        `Turn 5. ${P(0)} has 9 territories and an unbroken route from its Home Base to the captured Gate: qualified.`,
        5,
        0,
      );
      st.play(
        `${P(0)} attacks the CORE across that Gate's bridge with 7 against the guardian's 6.`,
        `${P(0)} holds the CORE. Hold starts counting at the end of the next turn, as today.`,
        5,
        0,
        { 0: [atk(g.id, l.coreId, 7)] },
      );
      break;
    }
    case "c2":
    case "c3": {
      const target = 1;
      const [L, R] = pincerPartners(players, target)!;
      const gate = l.gates[target]!;
      const dL = walk(l, L);
      const dR = walk(l, R);
      const around = l.adjacency[gate]!.filter((x) => x !== l.coreId && l.tiles[x]!.kind === "land");
      const a = [...around].sort((x, y) => dL[x]! - dL[y]!)[0]!;
      const b = around.filter((x) => x !== a).sort((x, y) => dR[x]! - dR[y]!)[0]!;
      const pathA = st.path(L, a, new Set([gate]));
      st.give(L, pathA, 2);
      st.give(R, st.path(R, b, new Set([gate, ...pathA])), 2);
      st.give(L, [a], 5);
      st.give(R, [b], 5);
      st.t[gate] = { owner: target, troops: 5 };
      const pact = id === "c2";
      st.show(
        `${P(L)} and ${P(R)} sit on either side of ${P(target)} in the seating ring, so they may form a Pincer against it. Each stands next to ${P(target)}'s Gate (5 troops).`,
        3,
        L,
      );
      st.play(
        pact
          ? `Pincer PACT, ${P(L)} leading. Each sends 4 from its own side; ${P(target)} fortifies (5 + 2 = 7).`
          : `No PACT: the same two attacks of 4, while ${P(target)} fortifies (5 + 2 = 7).`,
        pact
          ? `One combined side of 8 beats 7: ${P(L)}, the lead, takes the Gate with 1 troop; ${P(R)} earns +2 Influence but no Gate.`
          : `Two separate sides of 4 tie each other: a standoff between attackers, and the Gate holds.`,
        3,
        L,
        { [L]: [atk(a, gate, 4)], [R]: [atk(b, gate, 4)], [target]: [{ kind: "fortify", at: gate }] },
        pact ? [{ proposer: L, partner: R, target: gate }] : [],
      );
      break;
    }
    case "c4": {
      const [g1, g2] = near[0]!;
      take(0, g1!.id, 2, "Turn 2.");
      st.padTo(0, 10, new Set(st.path(0, g2!.id)));
      st.show(`${P(0)} is qualified through ${gateLabel(l, g1!.id)}.`, 5, 0);
      const taker = g1!.origin ?? 1;
      const from = l.adjacency[g1!.id]!.find(
        (x) => x !== l.coreId && st.t[x]!.owner === null && l.tiles[x]!.kind === "land",
      )!;
      st.give(taker, [from], 8);
      st.t[g1!.id] = { owner: 0, troops: 2 };
      st.play(
        `${P(taker)} strikes back at ${gateLabel(l, g1!.id)} with 7.`,
        `${P(0)} lost the Gate and with it every way into the CORE: it isn't qualified any more (and would lose its Hold if it held the CORE).`,
        5,
        0,
        { [taker]: [atk(from, g1!.id, 7)] },
      );
      take(0, g2!.id, 6, "C5.");
      st.show(`${P(0)} is qualified again through ${gateLabel(l, g2!.id)}.`, 7, 0);
      break;
    }
    case "c6": {
      const A = 0;
      const B = 2;
      const gA = near[A]!.find((g) => g.origin !== null && g.origin !== B)!;
      const gB = near[B]!.find((g) => g.origin !== null && g.origin !== A && g.origin !== gA.origin)!;
      st.show(
        `${P(A)} and ${P(B)} agree a 2-turn Truce: each is after a different Gate. The Truce changes no ownership.`,
        2,
        A,
      );
      const fa = st.approach(A, gA.id);
      const fb = st.approach(B, gB.id);
      st.play(
        `Both strike in the same turn: ${P(A)} at ${gateLabel(l, gA.id)}, ${P(B)} at ${gateLabel(l, gB.id)}.`,
        `Each controls only the Gate it captured. ${P(A)} can't use ${P(B)}'s new Gate, Truce or not. Breaking the Truce would still cost 2 Influence and a public Betrayal marker.`,
        2,
        A,
        { [A]: [atk(fa, gA.id, 5)], [B]: [atk(fb, gB.id, 5)] },
      );
      break;
    }
  }
  return st.steps;
}
