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

const rays = (n: number, r1: number, r2: number, w: number) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const p = (rr: number, da: number) =>
      `${(12 + rr * Math.cos(a + da)).toFixed(2)} ${(12 + rr * Math.sin(a + da)).toFixed(2)}`;
    return `M${p(r1, -w)} L${p(r2, 0)} L${p(r1, w)} Z`;
  }).join(" ");

/** A closed, scalloped outline (r = base ± wave), like a lion's mane. */
const scallop = (lobes: number, base: number, wave: number) =>
  Array.from({ length: lobes * 12 }, (_, i) => {
    const a = (i / (lobes * 12)) * Math.PI * 2 - Math.PI / 2;
    const r = base + wave * Math.abs(Math.cos((a + Math.PI / 2) * (lobes / 2)));
    return `${i ? "L" : "M"}${(12 + r * Math.cos(a)).toFixed(2)} ${(12.6 + r * Math.sin(a)).toFixed(2)}`;
  }).join(" ") + " Z";

/**
 * Each emblem as SVG elements on a 24×24 grid: `fill` parts drawn solid, `stroke` parts as
 * lines. Colours are applied by the renderer (gold on the standard, engraved on a plaque).
 */
export const EMBLEMS: Record<EmblemId, { fill: string; stroke?: string }> = {
  // (fills use the even-odd rule, so an inner shape cuts a hole: the lion's face, the owl's eyes)
  // spread-winged bird, seen from the front, head raised
  eagle: {
    fill: "M12 1.2 A2 2 0 1 1 11.99 1.2 Z M12 5.6 L13.6 7.6 L21.5 5.5 L17.2 10.4 L22 11.6 L15.6 13.6 L14.2 19.5 L12 16.6 L9.8 19.5 L8.4 13.6 L2 11.6 L6.8 10.4 L2.5 5.5 L10.4 7.6 Z",
  },
  // a disc with twelve rays
  sun: { fill: `M12 7.2 A4.8 4.8 0 1 1 11.99 7.2 Z ${rays(12, 6.2, 11, 0.22)}` },
  // a coiled serpent
  serpent: {
    fill: "M17.5 5.2 A1.7 1.7 0 1 1 17.49 5.2 Z",
    stroke: "M16 6.2 C8 4.5 5.5 10.5 11.5 12 C17.5 13.5 17 19.5 8 19.2",
  },
  // a three-pronged spear
  trident: {
    fill: "M12 2 L13.4 5 L10.6 5 Z M6 3.5 L7.3 6.3 L4.7 6.3 Z M18 3.5 L19.3 6.3 L16.7 6.3 Z",
    stroke: "M12 5 V21.5 M6 6 V9.5 Q6 13 12 13 Q18 13 18 9.5 V6 M9.5 21.5 H14.5",
  },
  // a maned head: a ring of mane locks around an open face, with eyes, nose and mouth
  lion: {
    fill: `${scallop(11, 8.4, 2.2)} M12 7.2 A5.4 5.4 0 1 0 12.01 7.2 Z M9.5 11 L10.9 11.6 L9.5 12 Z M14.5 11 L13.1 11.6 L14.5 12 Z M10.4 14 L13.6 14 L12 15.8 Z`,
    stroke: "M12 15.8 V16.8 M10.4 17.4 Q12 16.6 13.6 17.4",
  },
  // a perched owl: ear tufts, two large open eyes with pupils, a beak, folded wings, feet on a perch
  owl: {
    fill: "M5.6 3.4 L9 7.4 L15 7.4 L18.4 3.4 L19 12.6 Q19 20.6 12 20.6 Q5 20.6 5 12.6 Z M9.2 8.6 A2.9 2.9 0 1 0 9.21 8.6 Z M14.8 8.6 A2.9 2.9 0 1 0 14.81 8.6 Z M9.2 10.4 A1.1 1.1 0 1 1 9.19 10.4 Z M14.8 10.4 A1.1 1.1 0 1 1 14.79 10.4 Z M11 13.4 L13 13.4 L12 15.4 Z M3 21.4 H21 V22.6 H3 Z",
    stroke: "M7.4 15 Q8.6 18 11 19.2 M16.6 15 Q15.4 18 13 19.2",
  },
};
