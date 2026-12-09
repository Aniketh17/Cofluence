/**
 * Public events (SPEC §12, the pool approved by the owner on 2026-12-10, H-24..H-26).
 *
 * One event per turn from turn 2, shown at the start of planning and lasting that turn only.
 * The deck is dealt when the match starts, without replacement, and never reshuffled, so no event
 * repeats in a match. Core Tremor and Sealed Bridges are only dealt from turn 5.
 *
 * Events change only the numbers and limits that orders and resolution already use. None of them
 * adds an order, moves troops on its own, touches Home Base protection or the CORE Hold counter
 * (H-21): the Hold counter is computed in game.ts from the board alone and never reads the event.
 */

export type EventId =
  | "harvest"
  | "ironWalls"
  | "blitz"
  | "openRoads"
  | "landRush"
  | "rallyCall"
  | "coreTremor"
  | "calmWaters"
  | "supplyLines"
  | "scorchedEarth"
  | "mudSeason"
  | "frontierFever"
  | "hardGround"
  | "warDrums"
  | "exhaustion"
  | "lull"
  | "swiftCurrents"
  | "sealedBridges"
  | "prosperity";

export interface EventInfo {
  name: string;
  /** The exact effect, as approved in docs/EVENT_POOL.md, phrased for players. */
  text: string;
  /** The first turn the event may be dealt. */
  earliest: number;
}

/** The first turn with an event. Turn 1 never has one. */
export const FIRST_EVENT_TURN = 2;

export const EVENTS: Record<EventId, EventInfo> = {
  harvest: {
    name: "Bountiful Harvest",
    text: "Growth is doubled: territories +2 up to 3, Home Bases +4 up to 6. A recovering Home Base grows +6 up to 8.",
    earliest: 2,
  },
  ironWalls: { name: "Iron Walls", text: "FORTIFY gives +3 instead of +2.", earliest: 2 },
  blitz: {
    name: "Blitz",
    text: "A tie between the strongest attacking side and the defence goes to the attacker, who moves in with 1 troop. Ties between attacking sides are still standoffs.",
    earliest: 2,
  },
  openRoads: { name: "Open Roads", text: "REINFORCE reaches up to 5 steps instead of 3.", earliest: 2 },
  landRush: {
    name: "Land Rush",
    text: "CONQUER costs no troop. The new territory still starts with 1.",
    earliest: 2,
  },
  rallyCall: {
    name: "Rally Call",
    text: "The player or players with the fewest territories gain +3 troops on their Home Base, up to 8.",
    earliest: 2,
  },
  coreTremor: {
    name: "Core Tremor",
    text: "An unheld CORE's guardian is 4. A held CORE cannot be fortified.",
    earliest: 5,
  },
  calmWaters: { name: "Calm Waters", text: "No effect. A quiet turn.", earliest: 2 },
  supplyLines: {
    name: "Supply Lines",
    text: "Every REINFORCE delivers 1 extra troop; the source loses only the chosen amount. The destination is still capped at 8.",
    earliest: 2,
  },
  scorchedEarth: {
    name: "Scorched Earth",
    text: "Territories, Gates and a held CORE do not grow. Home Bases grow as usual.",
    earliest: 2,
  },
  mudSeason: {
    name: "Mud Season",
    text: "ATTACKs can send at most 4 troops from any one territory. Attacks on the CORE are exempt.",
    earliest: 2,
  },
  frontierFever: {
    name: "Frontier Fever",
    text: "A successful CONQUER leaves 2 troops instead of 1. It still costs 1.",
    earliest: 2,
  },
  hardGround: { name: "Hard Ground", text: "A defender that holds loses at most 1 troop.", earliest: 2 },
  warDrums: { name: "War Drums", text: "Every attacking side gets +1 strength.", earliest: 2 },
  exhaustion: {
    name: "Exhaustion",
    text: "Every attacking side gets −1 strength; the troops still leave. Attacks on the CORE are exempt.",
    earliest: 2,
  },
  lull: {
    name: "Lull",
    text: "No ATTACK on ordinary territory. Gates and the CORE can still be attacked; CONQUER, FORTIFY and REINFORCE work as usual.",
    earliest: 2,
  },
  swiftCurrents: { name: "Swift Currents", text: "REINFORCE reaches only 1 step.", earliest: 2 },
  sealedBridges: {
    name: "Sealed Bridges",
    text: "No REINFORCE may cross a bridge (Gate to CORE or CORE to Gate). Attacks across bridges work as usual.",
    earliest: 5,
  },
  prosperity: {
    name: "Prosperity",
    text: "Territories and Gates grow +1 up to 4 instead of 3. Home Bases and the CORE grow as usual.",
    earliest: 2,
  },
};

export const EVENT_IDS = Object.keys(EVENTS) as EventId[];

export const isEventId = (x: unknown): x is EventId => typeof x === "string" && x in EVENTS;

/**
 * Deals the match's events: one per turn from turn 2, without replacement. Entry i is the event of
 * turn i + 2. A uniformly random order is drawn first; then any card dealt before its earliest turn
 * is swapped with a random card that is allowed in that position. The result never repeats an event
 * and never deals Core Tremor or Sealed Bridges before turn 5.
 */
export function dealEvents(totalTurns: number, rand: () => number): EventId[] {
  const count = Math.max(0, Math.min(EVENT_IDS.length, totalTurns - 1));
  const pick = (n: number) => Math.min(n - 1, Math.floor(rand() * n));
  const deck = EVENT_IDS.slice();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  const turnOf = (i: number) => i + FIRST_EVENT_TURN;
  const fits = (id: EventId, i: number) => EVENTS[id].earliest <= turnOf(i);
  for (let i = 0; i < count; i++) {
    if (fits(deck[i]!, i)) continue;
    // Swap with a card (dealt later, or left out of this match) that may sit here, and whose new
    // place is allowed too. Later positions are always allowed for a late card.
    const options: number[] = [];
    for (let j = i + 1; j < deck.length; j++)
      if (fits(deck[j]!, i) && (j >= count || fits(deck[i]!, j))) options.push(j);
    const j = options[pick(options.length)]!;
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck.slice(0, count);
}

/** The event of a turn, from the dealt deck; null on turn 1 and past the deck. */
export const eventOfTurn = (deck: readonly EventId[], turn: number): EventId | null =>
  turn >= FIRST_EVENT_TURN ? (deck[turn - FIRST_EVENT_TURN] ?? null) : null;

// --- The rule numbers each event changes (one place, shared by validation and resolution) ---

type E = EventId | null | undefined;

export const reinforceRangeFor = (e: E, base: number): number =>
  e === "openRoads" ? 5 : e === "swiftCurrents" ? 1 : base;
export const fortifyBonusFor = (e: E, base: number): number => (e === "ironWalls" ? 3 : base);
/** Troops a CONQUER takes from its source. */
export const conquerCostFor = (e: E): number => (e === "landRush" ? 0 : 1);
/** Troops a successful CONQUER leaves on the new territory. */
export const conquerTroopsFor = (e: E): number => (e === "frontierFever" ? 2 : 1);
/** Most troops ATTACKs may send from one territory in total (CORE attacks exempt), or null. */
export const MUD_SEASON_LIMIT = 4;
export const attackLimitFor = (e: E): number | null => (e === "mudSeason" ? MUD_SEASON_LIMIT : null);
/** Strength added to each attacking side; CORE battles are exempt from Exhaustion. */
export const sideModifierFor = (e: E, atCore: boolean): number =>
  e === "warDrums" ? 1 : e === "exhaustion" && !atCore ? -1 : 0;
export const CORE_TREMOR_GUARDIAN = 4;
