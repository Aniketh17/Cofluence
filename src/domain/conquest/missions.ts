/**
 * Secret missions (SPEC §11). Each player is dealt 2 missions from different categories, chooses 1,
 * and completes it at most once: +3 Influence and +3 troops on the Home Base (8 maximum, I-07).
 *
 * Progress is tracked as running per-seat statistics from turn 1, so the moment a player picks
 * their mission (during the first planning phase, I-23) never changes what counts.
 */
import type { TurnReport } from "./resolve.ts";
import { connectedToHome, qualification, type BoardState, type Territory } from "./targets.ts";

export type MissionId =
  "pathfinder" | "heartland" | "raider" | "breaker" | "bulwark" | "avenger" | "vanguard" | "diplomat";
export type MissionCategory = "expansion" | "aggression" | "defence" | "core" | "pact";

export const MISSION_INFLUENCE = 3;
export const MISSION_TROOPS = 3;

export interface MissionDef {
  name: string;
  category: MissionCategory;
  /** What completes it, as shown to the player. */
  text: string;
  /** Progress needed (shown as value/target). */
  target: number;
}

export const MISSIONS: Record<MissionId, MissionDef> = {
  pathfinder: {
    name: "Pathfinder",
    category: "expansion",
    text: "Conquer 5 neutral territories.",
    target: 5,
  },
  heartland: {
    name: "Heartland",
    category: "expansion",
    text: "Own a connected group of 8 territories that includes your Home Base.",
    target: 8,
  },
  raider: {
    name: "Raider",
    category: "aggression",
    text: "Capture 2 territories from opponents.",
    target: 2,
  },
  breaker: {
    name: "Breaker",
    category: "aggression",
    text: "Win an attack against a fortified territory.",
    target: 1,
  },
  bulwark: { name: "Bulwark", category: "defence", text: "Repel 2 attacks.", target: 2 },
  avenger: {
    name: "Avenger",
    category: "defence",
    text: "Recapture a territory an opponent took from you.",
    target: 1,
  },
  vanguard: {
    name: "Vanguard",
    category: "core",
    text: "Be qualified for a CORE assault at the end of any turn.",
    target: 1,
  },
  diplomat: {
    name: "Diplomat",
    category: "pact",
    text: "Complete 2 successful Joint Strikes.",
    target: 2,
  },
};

export const MISSION_IDS = Object.keys(MISSIONS) as MissionId[];

export interface MissionStats {
  /** Neutral territories won by CONQUER. */
  conquered: number;
  /** Territories captured from an opponent by ATTACK (the captor of a Joint Strike gets it). */
  captured: number;
  /** Attacks won against a fortified territory. */
  fortifiedWins: number;
  /** Battles on the player's territory in which the defence held. */
  repelled: number;
  /** Territories an opponent took from the player that the player owns again. */
  recaptured: number;
  /** Largest connected group including the Home Base seen at a turn end. */
  heartland: number;
  /** Qualified for a CORE assault at some turn end. */
  qualified: boolean;
  /** Joint Strikes that captured their target, as proposer or partner. */
  jointWins: number;
}

export interface MissionState {
  offered: MissionId[];
  chosen: MissionId | null;
  /** Turn the chosen mission was completed (rewarded once), or null. */
  completedTurn: number | null;
  stats: MissionStats;
  /** Territories an opponent captured from this player and that they have not taken back yet. */
  lost: number[];
}

export const emptyStats = (): MissionStats => ({
  conquered: 0,
  captured: 0,
  fortifiedWins: 0,
  repelled: 0,
  recaptured: 0,
  heartland: 1,
  qualified: false,
  jointWins: 0,
});

export const newMissionState = (offered: MissionId[] = []): MissionState => ({
  offered,
  chosen: null,
  completedTurn: null,
  stats: emptyStats(),
  lost: [],
});

/**
 * Deals 2 missions from different categories to each seat (SPEC §11). Diplomat is never dealt in a
 * 2-player game, where a Joint Strike has no third player to target (I-08). `rand` returns [0, 1).
 */
export function dealMissions(players: number, rand: () => number): MissionId[][] {
  const pool = MISSION_IDS.filter((id) => players > 2 || id !== "diplomat");
  const pick = <T>(xs: T[]): T => xs[Math.min(xs.length - 1, Math.floor(rand() * xs.length))]!;
  return Array.from({ length: players }, () => {
    const first = pick(pool);
    const second = pick(pool.filter((id) => MISSIONS[id].category !== MISSIONS[first].category));
    return [first, second];
  });
}

/** Current progress toward a mission, capped at its target. */
export function missionProgress(id: MissionId, s: MissionStats): number {
  const value = {
    pathfinder: s.conquered,
    heartland: s.heartland,
    raider: s.captured,
    breaker: s.fortifiedWins,
    bulwark: s.repelled,
    avenger: s.recaptured,
    vanguard: s.qualified ? 1 : 0,
    diplomat: s.jointWins,
  }[id];
  return Math.min(value, MISSIONS[id].target);
}

export const missionComplete = (id: MissionId, s: MissionStats): boolean =>
  missionProgress(id, s) >= MISSIONS[id].target;

/**
 * Updates every seat's statistics from one resolved turn.
 * `before` is the board at the start of the turn; `after` the board once the turn has resolved.
 */
export function recordTurn(
  states: MissionState[],
  report: TurnReport,
  before: readonly Territory[],
  after: BoardState,
  active: readonly boolean[],
): void {
  for (const c of report.conquests) if (c.winner !== null) states[c.winner]!.stats.conquered += 1;
  for (const b of report.battles) {
    if (b.captor === null) {
      if (b.defender !== null && b.sides.length > 0) states[b.defender]!.stats.repelled += 1;
      continue;
    }
    const s = states[b.captor]!.stats;
    if (b.defender !== null && b.defender !== b.captor) {
      s.captured += 1;
      const lost = states[b.defender]!.lost;
      if (!lost.includes(b.target)) lost.push(b.target);
    }
    if (b.fortified) s.fortifiedWins += 1;
    const side = b.sides.find((x) => x.seats[0] === b.captor);
    if (side && side.seats.length === 2) for (const seat of side.seats) states[seat]!.stats.jointWins += 1;
  }
  states.forEach((st, seat) => {
    if (!active[seat]) return;
    // Avenger: a territory an opponent took is back in this player's hands (by ATTACK or CONQUER).
    st.lost = st.lost.filter((id) => {
      const back = after.territories[id]!.owner === seat && before[id]!.owner !== seat;
      if (back) st.stats.recaptured += 1;
      return !back;
    });
    st.stats.heartland = Math.max(st.stats.heartland, connectedToHome(after, seat).size);
    if (qualification(after, seat).qualified) st.stats.qualified = true;
  });
}
