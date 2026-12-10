/**
 * PROTOTYPE: the six fictional factions of the Contested Gates art direction
 * (docs/GATE_REDESIGN.md §7). Each has a palette and an emblem drawn as simple SVG on a 24×24 grid,
 * so the same emblem can sit on a Home Base standard, a Gate plaque and an ownership banner.
 * Fictional names and generic heraldic animals only: no real house, legion or brand.
 */
export interface Faction {
  name: string;
  /** The standard's cloth. */
  color: string;
  /** Darker shade: cliff sides, outlines, banner folds. */
  dark: string;
  /** Light tint: owned territory. */
  tint: string;
  emblem: EmblemId;
}

export type EmblemId = "eagle" | "sun" | "serpent" | "trident" | "lion" | "owl";

/** Seat order matches the board: seat 0 is P1, and so on around the island. */
export const FACTIONS: readonly Faction[] = [
  { name: "Aquilae", color: "#6a3fa6", dark: "#3f2468", tint: "#b69be0", emblem: "eagle" },
  { name: "Solaris", color: "#d9a520", dark: "#8a6410", tint: "#f2d98a", emblem: "sun" },
  { name: "Serpentes", color: "#2f8a4e", dark: "#195131", tint: "#9fd6a9", emblem: "serpent" },
  { name: "Tritones", color: "#2160c4", dark: "#123a7a", tint: "#9dbdf0", emblem: "trident" },
  { name: "Leones", color: "#c23a2b", dark: "#7a1f16", tint: "#f0a59a", emblem: "lion" },
  { name: "Noctuae", color: "#178a8c", dark: "#0c5153", tint: "#93d6d4", emblem: "owl" },
];

/** A Free Gate's plaque (2-player board): no region, open to both players. */
export const FREE_GATE = { name: "Free Gate", color: "#b9924a", dark: "#6f5427", tint: "#ead7ae" };

export { EMBLEMS } from "../../client/components/emblems.ts";
