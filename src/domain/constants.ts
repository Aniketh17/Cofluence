/**
 * CONFLUENCE product constants. Gameplay rules live in src/domain/conquest and src/domain/hex,
 * and are specified in docs/SPEC.md.
 */
export { MIN_PLAYERS, MAX_PLAYERS } from "./hex/layout.ts";

/** LOCKED: 12 active or grace-reserved seats across the whole application. */
export const GLOBAL_SEAT_CAP = 12;

export const REMATCH_MS = 30_000;
export const GRACE_MS = 120_000; // two-minute reconnection grace
export const ROOM_IDLE_EXPIRY_MS = 15 * 60_000;

/** Facility artwork kinds (visual only). */
export type FacilityKind =
  "skyline" | "solar" | "signal" | "hydro" | "foundry" | "dome" | "depot" | "maglev" | "core";

/**
 * The twelve zodiac factions (decision H-41, replacing the six heraldic factions of G-11): cosmetic
 * only, no gameplay effect. Each player picks one unique sign's flag in the lobby (12 flags, at most
 * 6 players); the player still chooses their own name. Internally a faction is still called a
 * "colour" (ColorId) and its glyph an EmblemId, so every view keeps working unchanged.
 * Cloth colours run round the colour wheel with alternating light and dark, so any six stay
 * distinct on the map.
 */
export type ColorId =
  | "aries"
  | "taurus"
  | "gemini"
  | "cancer"
  | "leo"
  | "virgo"
  | "libra"
  | "scorpio"
  | "sagittarius"
  | "capricorn"
  | "aquarius"
  | "pisces";
/** Each sign's glyph has the sign's own id. */
export type EmblemId = ColorId;
export interface Faction {
  name: string;
  /** The flag's cloth. */
  hex: string;
  /** Darker shade: cliff sides, outlines, banner folds. */
  deep: string;
  /** Light tint: owned territory. */
  soft: string;
  emblem: EmblemId;
  /** Element and dates, shown under the sign's name. */
  motto: string;
}
const sign = (
  name: string,
  hex: string,
  deep: string,
  soft: string,
  motto: string,
  id: ColorId,
): Faction => ({
  name,
  hex,
  deep,
  soft,
  emblem: id,
  motto,
});
export const COLORS: Record<ColorId, Faction> = {
  aries: sign("Aries", "#b3261e", "#6b1410", "#f3cbc7", "Fire · 21 Mar – 19 Apr", "aries"),
  taurus: sign("Taurus", "#3f7a33", "#22461b", "#d0e5c9", "Earth · 20 Apr – 20 May", "taurus"),
  gemini: sign("Gemini", "#d9a514", "#7f5f06", "#f6e4ae", "Air · 21 May – 20 Jun", "gemini"),
  cancer: sign("Cancer", "#178a8c", "#0b5052", "#c4e9e8", "Water · 21 Jun – 22 Jul", "cancer"),
  leo: sign("Leo", "#e0701b", "#86400b", "#f8d8bb", "Fire · 23 Jul – 22 Aug", "leo"),
  virgo: sign("Virgo", "#8a6a3c", "#4c3a1f", "#eadcc3", "Earth · 23 Aug – 22 Sep", "virgo"),
  libra: sign("Libra", "#c4528a", "#71274e", "#f3cfe0", "Air · 23 Sep – 22 Oct", "libra"),
  scorpio: sign("Scorpio", "#6f1d3b", "#3e0a1f", "#e6c4d0", "Water · 23 Oct – 21 Nov", "scorpio"),
  sagittarius: sign("Sagittarius", "#7d3fb0", "#462266", "#dfccf0", "Fire · 22 Nov – 21 Dec", "sagittarius"),
  capricorn: sign("Capricorn", "#4a5663", "#262e36", "#d4d9df", "Earth · 22 Dec – 19 Jan", "capricorn"),
  aquarius: sign("Aquarius", "#1f84c9", "#0f4d78", "#cbe3f5", "Air · 20 Jan – 18 Feb", "aquarius"),
  pisces: sign("Pisces", "#33409c", "#1b235e", "#cdd2f0", "Water · 19 Feb – 20 Mar", "pisces"),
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

/** A faction by id; an unknown id (a room stored before the zodiac flags) falls back to Aries. */
export const faction = (c: string): Faction => COLORS[c as ColorId] ?? COLORS.aries;
