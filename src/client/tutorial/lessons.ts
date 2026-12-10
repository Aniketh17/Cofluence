/**
 * The guided tutorial's fixed example boards (SPEC §15, H-08). Nothing here plays: each lesson is a
 * fixed position with the one order the player is taught to give. Where a lesson needs another
 * player's move (a planned attack to defend against, a partner's half of a Pincer), that move
 * is part of the fixed example and is shown to the player in advance, labelled as an example.
 * Outcomes come from the real engine (resolveTurn, and the real game state for the CORE lesson).
 */
import {
  gateOriginOf,
  getLayout,
  routeTo,
  usableGatesByDistance,
  type BoardLayout,
} from "../../domain/hex/layout.ts";
import { walkDistances } from "../../domain/hex/fairness.ts";
import { CORE_GUARDIAN, type JointStrike } from "../../domain/conquest/resolve.ts";
import { CORE_OPENS_TURN, type Territory } from "../../domain/conquest/targets.ts";
import type { Order, OrderKind } from "../../domain/conquest/orders.ts";

export const TUTORIAL_PLAYERS = 3;
export const YOU = 0;
export const ALLY = 1;
export const RIVAL = 2;

export interface ExampleMove {
  seat: number;
  order: Order;
  /** Shown to the player before they act. */
  note: string;
}

export interface Lesson {
  id: "board" | "conquer" | "reinforce" | "attack" | "fortify" | "gate" | "pact" | "core" | "done";
  title: string;
  /** What the player is asked to do (or, for a reading step, what to look at). */
  task: string;
  board: Territory[];
  turn: number;
  /** The command to use; null for a reading step. */
  command: OrderKind | null;
  /** The exact order taught. Its count is fixed (the most the source can send). */
  order: Order | null;
  example: ExampleMove[];
  /** The PACT lesson: the player first proposes this Pincer, then attacks. */
  joint: JointStrike | null;
  /** Shown after the turn resolves. */
  after: string;
  /** Tiles to point at on a reading step. */
  spotlight: number[];
}

/**
 * A shortest route from a seat's Home Base to a Gate it may use (Home Base first): the nearest one
 * from the region of `prefer` if there is one, else the nearest usable Gate.
 */
export function routeOf(layout: BoardLayout, seat: number, prefer?: number): number[] {
  const usable = usableGatesByDistance(layout, seat);
  const pick = usable.find((g) => gateOriginOf(layout, g) === prefer) ?? usable[0]!;
  return routeTo(layout, seat, pick);
}

function base(layout: BoardLayout): Territory[] {
  const t: Territory[] = layout.tiles.map(() => ({ owner: null, troops: 0 }));
  t[layout.coreId] = { owner: null, troops: CORE_GUARDIAN };
  layout.homes.forEach((h, s) => (t[h] = { owner: s, troops: 4 }));
  // Each player also starts holding the Gate of their own region (which they can never use).
  layout.gates.forEach((g, i) => {
    const origin = layout.gateOrigin[i];
    if (origin !== null && origin !== undefined) t[g] = { owner: origin, troops: 2 };
  });
  return t;
}

export function buildLessons(): Lesson[] {
  const L = getLayout(TUTORIAL_PLAYERS);
  const path = routeOf(L, YOU, RIVAL); // [home, x1, x2, ..., Rival's Gate]
  const [home, x1, x2, gate] = [path[0]!, path[1]!, path[2]!, path[path.length - 1]!];
  const ownGate = L.gates[L.gateOrigin.indexOf(YOU)]!;
  const beforeGate = path[path.length - 2]!;
  const plainLand = (id: number) => L.tiles[id]!.kind === "land" && !path.includes(id);
  // A rival territory next to x2, and an ally territory next to that one (for the Joint Strike).
  const enemy = L.adjacency[x2]!.find(plainLand)!;
  const allyTile = L.adjacency[enemy]!.find((x) => plainLand(x) && !L.adjacency[x2]!.includes(x))!;
  const set = (t: Territory[], id: number, owner: number | null, troops: number) =>
    (t[id] = { owner, troops });

  const lessons: Lesson[] = [];
  const add = (l: Omit<Lesson, "example" | "joint" | "spotlight"> & Partial<Lesson>) =>
    lessons.push({ example: [], joint: null, spotlight: [], ...l });

  add({
    id: "board",
    title: "Your island",
    task: "This is your Home Base, with 4 troops. Home Bases can never be attacked, so nobody is ever knocked out. The CORE sits in the middle, reached only across a bridge from a Gate. You start with the Gate of your own region, but it is CLOSED to you: its plaque shows your emblem and you can never enter the CORE through it. To reach the CORE you must capture another Gate.",
    board: base(L),
    turn: 1,
    command: null,
    order: null,
    spotlight: [home, ownGate, gate, L.coreId],
    after: "",
  });

  add({
    id: "conquer",
    title: "CONQUER: claim empty land",
    task: "Choose Conquer, then tap the highlighted empty territory next to your Home Base.",
    board: base(L),
    turn: 1,
    command: "conquer",
    order: { kind: "conquer", from: home, to: x1 },
    after:
      "One troop moved in and the territory is yours. After every turn, territories below 3 troops grow by 1, and your Home Base grows by 2 (up to 6).",
  });

  const rb = base(L);
  set(rb, home, YOU, 6);
  set(rb, x1, YOU, 1);
  set(rb, x2, YOU, 1);
  add({
    id: "reinforce",
    title: "REINFORCE: move troops",
    task: "Choose Reinforce, tap your Home Base to move troops from it, then tap the territory two steps away.",
    board: rb,
    turn: 2,
    command: "reinforce",
    order: { kind: "reinforce", from: home, to: x2, count: 5 },
    after:
      "Five troops walked two steps through your own land; one always stays behind. Reinforcements arrive before any battle, so they can attack in the same turn.",
  });

  const ab = base(L);
  set(ab, home, YOU, 4);
  set(ab, x1, YOU, 2);
  set(ab, x2, YOU, 6);
  set(ab, enemy, RIVAL, 3);
  add({
    id: "attack",
    title: "ATTACK: take a rival's territory",
    task: "Choose Attack, then tap Rival's highlighted territory. You send 5 of your 6 troops against their 3.",
    board: ab,
    turn: 3,
    command: "attack",
    order: { kind: "attack", from: x2, to: enemy, count: 5 },
    after:
      "5 against 3: the strictly larger side wins and keeps the difference, 2 troops. On a tie, the defender holds.",
  });

  const fb = base(L);
  set(fb, home, YOU, 4);
  set(fb, x1, YOU, 3);
  set(fb, x2, YOU, 3);
  set(fb, enemy, RIVAL, 6);
  add({
    id: "fortify",
    title: "FORTIFY: defend",
    task: "In this example Rival is about to attack your territory with 4 troops (in a real match you never see orders before the reveal). Choose Fortify and tap that territory.",
    board: fb,
    turn: 3,
    command: "fortify",
    order: { kind: "fortify", at: x2 },
    example: [
      {
        seat: RIVAL,
        order: { kind: "attack", from: enemy, to: x2, count: 4 },
        note: "Example: Rival attacks with 4.",
      },
    ],
    after:
      "Your 3 troops plus FORTIFY's +2 make 5 against 4, so you hold. Without FORTIFY it would have been 4 against 3, and you would have lost it.",
  });

  // Capturing a Gate: the route up to Rival's Gate is yours; take the Gate itself.
  const gb = base(L);
  for (const id of path.slice(1, -1)) set(gb, id, YOU, 2);
  set(gb, beforeGate, YOU, 6);
  add({
    id: "gate",
    title: "Capture a Gate",
    task: "Your land now reaches Rival's Gate, which they hold with 2 troops. Choose Attack and tap the Gate to send 5 troops.",
    board: gb,
    turn: 4,
    command: "attack",
    order: { kind: "attack", from: beforeGate, to: gate, count: 5 },
    after:
      "The Gate is yours: its banner now shows your colours, while its plaque still shows Rival's region. A Gate you hold, that isn't your own region's and is joined to your Home Base by your territory, is where a CORE assault starts. The ribbon under each Gate tells you: OPEN, CUT OFF, CLOSED or IN REACH.",
  });

  const pb = base(L);
  set(pb, home, YOU, 4);
  set(pb, x1, YOU, 3);
  set(pb, x2, YOU, 6);
  set(pb, enemy, RIVAL, 6);
  set(pb, allyTile, ALLY, 6);
  add({
    id: "pact",
    title: "A PACT: the Pincer",
    task: "Rival's 6 troops are too many for you alone. You and Ally sit either side of Rival in the seating ring, so you can propose a Pincer: both attack the same Rival territory from your own land, and you agree who leads. Propose it, then place your attack. In this example Ally accepts and attacks with 4.",
    board: pb,
    turn: 4,
    command: "attack",
    order: { kind: "attack", from: x2, to: enemy, count: 5 },
    joint: { proposer: YOU, partner: ALLY, target: enemy, lead: YOU },
    example: [
      {
        seat: ALLY,
        order: { kind: "attack", from: allyTile, to: enemy, count: 4 },
        note: "Example: Ally accepts and attacks with 4.",
      },
    ],
    after:
      "Your 5 and Ally's 4 combine into one side: 9 against 6. You led, so you take the territory; Ally, the supporter, gains +1 troop on their Home Base, and both count it for missions. If either half had been missing, the other would have fought alone with no reward. A Truce is the other PACT: no attacks between two players for 2 turns, and breaking it is a public Betrayal marker.",
  });

  // CORE: qualified (9 territories with an unbroken route to the Gate), Gate stacked to 8, turn 5.
  const cb = base(L);
  set(cb, home, YOU, 4);
  for (const id of path.slice(1)) set(cb, id, YOU, 3);
  set(cb, gate, YOU, 8);
  const d = walkDistances(L, home);
  const extra = L.tiles
    .filter((t) => t.kind === "land" && cb[t.id]!.owner === null)
    .sort((a, b) => d[a.id]! - d[b.id]! || a.id - b.id);
  let owned = path.length;
  for (const t of extra) {
    if (owned >= 9) break;
    set(cb, t.id, YOU, 2);
    owned++;
  }
  add({
    id: "core",
    title: "The road to the CORE",
    task: `You own 9 territories (Gates count, the CORE doesn't) and hold Rival's captured Gate, joined to your Home Base by your land, so you qualify. The CORE opens on turn ${CORE_OPENS_TURN}. That Gate holds 8: choose Attack and tap the CORE to send 7 across its bridge against the guardian of 6.`,
    board: cb,
    turn: CORE_OPENS_TURN,
    command: "attack",
    order: { kind: "attack", from: gate, to: L.coreId, count: 7 },
    after:
      "7 against 6: the CORE is yours, Hold 0/3. Keep it, your 9 territories and a usable Gate joined to your Home Base for 3 turn ends in a row and you win. Losing any of them resets Hold to 0.",
  });

  add({
    id: "done",
    title: "Ready to play",
    task: "One more thing: at the start of a match you choose one of two secret missions, worth +3 troops on your Home Base once completed. A match is 20 turns, then overtime in blocks of 5 with the same rules, until someone holds the CORE for 3 turns.",
    board: cb,
    turn: CORE_OPENS_TURN,
    command: null,
    order: null,
    after: "",
  });
  return lessons;
}
