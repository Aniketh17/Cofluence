/**
 * CONFLUENCE product constants. Gameplay rules live in src/domain/conquest and src/domain/hex,
 * and are specified in docs/SPEC.md.
 */
export { MIN_PLAYERS, MAX_PLAYERS } from "./hex/layout.ts";

/** LOCKED: 12 active or grace-reserved seats across the whole application. */
export const GLOBAL_SEAT_CAP = 12;

/** LOCKED (H-11): match lengths, chosen by the host before starting. */
export type MatchConfig = "quick" | "standard" | "extended";
export const MATCH_CONFIGS: Record<MatchConfig, { turns: number; label: string; blurb: string }> = {
  quick: { turns: 12, label: "Quick", blurb: "12 turns · about 8 minutes" },
  standard: { turns: 16, label: "Standard", blurb: "16 turns · about 11 minutes" },
  extended: { turns: 20, label: "Extended", blurb: "20 turns · about 14 minutes" },
};

export const REMATCH_MS = 30_000;
export const GRACE_MS = 120_000; // two-minute reconnection grace
export const ROOM_IDLE_EXPIRY_MS = 15 * 60_000;

/** Facility artwork kinds (visual only). */
export type FacilityKind =
  "skyline" | "solar" | "signal" | "hydro" | "foundry" | "dome" | "depot" | "maglev" | "core";

/**
 * The six factions (GATE_REDESIGN.md §E3, decision G-11): cosmetic only, no gameplay effect. Each
 * player picks one unique faction in the lobby; its emblem is fixed. Internally a faction is still
 * called a "colour" (ColorId) and its emblem an EmblemId, so every view keeps working unchanged.
 * Fictional names and generic heraldic animals only.
 */
export type ColorId = "aquilae" | "solaris" | "serpentes" | "tritones" | "leones" | "noctuae";
export type EmblemId = "eagle" | "sun" | "serpent" | "trident" | "lion" | "owl";
export interface Faction {
  name: string;
  /** The standard's cloth. */
  hex: string;
  /** Darker shade: cliff sides, outlines, banner folds. */
  deep: string;
  /** Light tint: owned territory. */
  soft: string;
  emblem: EmblemId;
  /** A short motto shown in the lobby. */
  motto: string;
}
export const COLORS: Record<ColorId, Faction> = {
  aquilae: {
    name: "Aquilae",
    hex: "#6a3fa6",
    deep: "#3f2468",
    soft: "#d9ccf0",
    emblem: "eagle",
    motto: "Eyes on the summit",
  },
  solaris: {
    name: "Solaris",
    hex: "#d9a520",
    deep: "#8a6410",
    soft: "#f7e6b4",
    emblem: "sun",
    motto: "Light every road",
  },
  serpentes: {
    name: "Serpentes",
    hex: "#2f8a4e",
    deep: "#195131",
    soft: "#c9e9cf",
    emblem: "serpent",
    motto: "Patience wins",
  },
  tritones: {
    name: "Tritones",
    hex: "#2160c4",
    deep: "#123a7a",
    soft: "#cfdef7",
    emblem: "trident",
    motto: "The tide decides",
  },
  leones: {
    name: "Leones",
    hex: "#c23a2b",
    deep: "#7a1f16",
    soft: "#f6d0ca",
    emblem: "lion",
    motto: "Hold the line",
  },
  noctuae: {
    name: "Noctuae",
    hex: "#178a8c",
    deep: "#0c5153",
    soft: "#c6ebea",
    emblem: "owl",
    motto: "See it first",
  },
};
export const COLOR_IDS = Object.keys(COLORS) as ColorId[];
export const EMBLEM_IDS: EmblemId[] = COLOR_IDS.map((c) => COLORS[c].emblem);
export const FACTION_IDS = COLOR_IDS;
export const factionEmblem = (c: ColorId): EmblemId => COLORS[c].emblem;

/** Predefined quick messages (no free text). */
export const QUICK_MESSAGES = [
  "Want to team up?",
  "Let's take the CORE together.",
  "Leave me alone and I'll leave you alone.",
  "Watch the leader!",
  "Deal!",
  "Not this turn.",
  "Nice move!",
  "That was rude.",
  "Trust me.",
  "Good game!",
] as const;

export const NAME_MAX = 16;
