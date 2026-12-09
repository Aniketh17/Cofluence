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

/** Faction identity: cosmetic only. Colours were chosen for distinctness on light backgrounds. */
export type ColorId = "coral" | "amber" | "lime" | "teal" | "azure" | "indigo" | "violet" | "rose";
export const COLORS: Record<ColorId, { name: string; hex: string; deep: string; soft: string }> = {
  coral: { name: "Coral", hex: "#ff6b4a", deep: "#d9452a", soft: "#ffe1d9" },
  amber: { name: "Amber", hex: "#ffb020", deep: "#c97d00", soft: "#fff0cc" },
  lime: { name: "Lime", hex: "#5cc72e", deep: "#3a9116", soft: "#e2f7d6" },
  teal: { name: "Teal", hex: "#14b8a6", deep: "#0b8478", soft: "#d2f5f0" },
  azure: { name: "Azure", hex: "#2f8bff", deep: "#1563d6", soft: "#dbeaff" },
  indigo: { name: "Indigo", hex: "#5b5bf0", deep: "#3b39c4", soft: "#e2e2ff" },
  violet: { name: "Violet", hex: "#b45cf0", deep: "#8a34c6", soft: "#f1e0ff" },
  rose: { name: "Rose", hex: "#f2479a", deep: "#c4256f", soft: "#ffdcec" },
};
export const COLOR_IDS = Object.keys(COLORS) as ColorId[];

export type EmblemId =
  "star" | "bolt" | "leaf" | "wave" | "crown" | "gear" | "flame" | "diamond" | "moon" | "eye";
export const EMBLEM_IDS: EmblemId[] = [
  "star",
  "bolt",
  "leaf",
  "wave",
  "crown",
  "gear",
  "flame",
  "diamond",
  "moon",
  "eye",
];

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
