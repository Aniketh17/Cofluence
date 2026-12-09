/**
 * CONFLUENCE canonical constants.
 * Every rule value here is APPROVED in the spec v2.2 / Master Prompt or in docs/DECISIONS.md.
 */

export const OUTER_NODES = [0, 1, 2, 3, 4, 5, 6, 7] as const;
export const CORE = 8;
export const NODE_COUNT = 9;

/** APPROVED: 12 Presence per player, 2 start on the board, 10 in reserve. */
export const TOTAL_PRESENCE = 12;
export const START_PRESENCE = 2;
/** APPROVED: per-player cap at any single node. */
export const MAX_PRESENCE_PER_NODE = 4;

/** APPROVED (owner decision D-04): 2 to 8 players per match. */
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
/** APPROVED: 12 active or grace-reserved human seats across the whole application. */
export const GLOBAL_SEAT_CAP = 12;

export const OBJECTIVE_REWARD = 3;
export const BEACON_STREAK_TO_WIN = 3;

export type MatchConfig = "quick" | "standard" | "extended";
export const MATCH_CONFIGS: Record<MatchConfig, { rounds: number; label: string; blurb: string }> = {
  quick: { rounds: 5, label: "Quick", blurb: "5 rounds · about 6 minutes" },
  standard: { rounds: 7, label: "Standard", blurb: "7 rounds · about 8 minutes" },
  extended: { rounds: 9, label: "Extended", blurb: "9 rounds · about 10 minutes" },
};

/** Phase durations in milliseconds (APPROVED: 5 + 25 + 15 + 10 + 5 = 60s round; 30s briefing). */
export const PHASE_MS = {
  objectives: 20_000, // D-09: objective pick window
  briefing: 30_000,
  event: 5_000,
  negotiation: 25_000,
  actions: 15_000,
  reveal: 10_000,
  scoring: 5_000,
  rematch: 30_000, // D-10
} as const;

export const GRACE_MS = 120_000; // APPROVED two-minute reconnection grace
export const ROOM_IDLE_EXPIRY_MS = 15 * 60_000; // D-11

export type EventId =
  | "surge"
  | "transit"
  | "treaty"
  | "corePulse"
  | "outerPulse"
  | "reinforcedGrid"
  | "openNetwork"
  | "deadlock"
  | "underdog";

export const EVENT_IDS: EventId[] = [
  "surge",
  "transit",
  "treaty",
  "corePulse",
  "outerPulse",
  "reinforcedGrid",
  "openNetwork",
  "deadlock",
  "underdog",
];

export const EVENTS: Record<EventId, { name: string; short: string; detail: string }> = {
  surge: {
    name: "Surge",
    short: "EXPAND places 3 Presence.",
    detail: "EXPAND adds three Presence instead of two this round, costing three from reserve.",
  },
  transit: {
    name: "Transit",
    short: "SHIFT can move up to 3.",
    detail: "SHIFT may move one, two or three Presence this round. One must still remain at the source.",
  },
  treaty: {
    name: "Treaty",
    short: "PACT bonus is +2 each.",
    detail: "A successful PACT gives each partner +2 Presence instead of +1 this round.",
  },
  corePulse: {
    name: "Core Pulse",
    short: "CORE is worth 3 Influence.",
    detail: "Whoever solely controls the CORE scores 3 Influence this round instead of 2.",
  },
  outerPulse: {
    name: "Outer Pulse",
    short: "Outer nodes are worth 2.",
    detail: "Every solely controlled outer node scores 2 Influence this round instead of 1.",
  },
  reinforcedGrid: {
    name: "Reinforced Grid",
    short: "FORTIFY blocks two DISRUPTs.",
    detail: "FORTIFY blocks the first two DISRUPT actions against your Presence at the chosen node.",
  },
  openNetwork: {
    name: "Open Network",
    short: "EXPAND reaches 2 links away.",
    detail:
      "EXPAND may target a node up to two connections from a node you control. Nodes in between don't matter.",
  },
  deadlock: {
    name: "Deadlock",
    short: "Tied leaders each score 1.",
    detail: "On a contested node, every player tied for the most Presence scores 1 Influence this round.",
  },
  underdog: {
    name: "Underdog Signal",
    short: "Lowest score gets +1.",
    detail:
      "Players tied for the lowest Influence at the start of the round get +1 bonus if they score at least one node this round.",
  },
};

export type ObjectiveId = "diplomat" | "disruptor" | "networker" | "centralist" | "stronghold" | "conqueror";
export const OBJECTIVE_IDS: ObjectiveId[] = [
  "diplomat",
  "disruptor",
  "networker",
  "centralist",
  "stronghold",
  "conqueror",
];

export const OBJECTIVES: Record<ObjectiveId, { name: string; goal: string; how: string; timing: string }> = {
  diplomat: {
    name: "Diplomat",
    goal: "Complete 2 successful PACTs.",
    how: "Agree a PACT, then you and your partner both move into the target node. Do it in two different rounds. The same partner is fine.",
    timing: "Counts the moment it happens.",
  },
  disruptor: {
    name: "Disruptor",
    goal: "Remove 2 opponent Presence with DISRUPT.",
    how: "Use DISRUPT on nodes you share with opponents. Every token you knock out counts.",
    timing: "Counts the moment it happens.",
  },
  networker: {
    name: "Networker",
    goal: "Be present on 4 different nodes at the end.",
    how: "Spread out. Control doesn't matter, you just need at least 1 Presence on 4 nodes at final scoring.",
    timing: "Checked at final scoring.",
  },
  centralist: {
    name: "Centralist",
    goal: "Solely control the CORE in 2 scoring phases.",
    how: "Hold the CORE alone when scoring happens, twice. The two rounds don't need to be in a row.",
    timing: "Counts the moment it happens.",
  },
  stronghold: {
    name: "Stronghold",
    goal: "Solely control 2 adjacent nodes at the end.",
    how: "Finish the match controlling two connected nodes, such as neighbours on the ring or an outer node and the CORE.",
    timing: "Checked at final scoring.",
  },
  conqueror: {
    name: "Conqueror",
    goal: "Solely control 3 nodes at once.",
    how: "At any single scoring phase, be the sole controller of three or more nodes.",
    timing: "Counts the moment it happens.",
  },
};

/**
 * Facility roster (D-13: delegated by the owner to the implementer; names are presentational only).
 * Index = node id. 8 = CORE.
 */
export const FACILITIES: { name: string; kind: FacilityKind }[] = [
  { name: "Skyline Exchange", kind: "skyline" },
  { name: "Solar Terraces", kind: "solar" },
  { name: "Signal Array", kind: "signal" },
  { name: "Hydro Falls", kind: "hydro" },
  { name: "Foundry Works", kind: "foundry" },
  { name: "Research Dome", kind: "dome" },
  { name: "Fuel Depot", kind: "depot" },
  { name: "Maglev Station", kind: "maglev" },
  { name: "The Confluence", kind: "core" },
];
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

/** D-15: predefined quick messages (no free text). */
export const QUICK_MESSAGES = [
  "Want to team up?",
  "Let's take the CORE together.",
  "Leave me alone and I'll leave you alone.",
  "Watch the leader!",
  "Deal!",
  "Not this round.",
  "Nice move!",
  "That was rude.",
  "Trust me.",
  "Good game!",
] as const;

export const NAME_MAX = 16;
