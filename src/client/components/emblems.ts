import type { EmblemId } from "../../domain/constants.ts";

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
 * The six faction emblems on a 24×24 grid: `fill` drawn solid (even-odd, so an inner shape cuts a
 * hole: the lion's face, the owl's eyes) and `stroke` drawn as lines. Bold silhouettes, so they
 * read on a small troop chip as well as on a Home Base standard or a Gate plaque.
 */
export const EMBLEMS: Record<EmblemId, { fill: string; stroke?: string }> = {
  eagle: {
    fill: "M12 1.2 A2 2 0 1 1 11.99 1.2 Z M12 5.6 L13.6 7.6 L21.5 5.5 L17.2 10.4 L22 11.6 L15.6 13.6 L14.2 19.5 L12 16.6 L9.8 19.5 L8.4 13.6 L2 11.6 L6.8 10.4 L2.5 5.5 L10.4 7.6 Z",
  },
  sun: { fill: `M12 7.2 A4.8 4.8 0 1 1 11.99 7.2 Z ${rays(12, 6.2, 11, 0.22)}` },
  serpent: {
    fill: "M17.5 5.2 A1.7 1.7 0 1 1 17.49 5.2 Z",
    stroke: "M16 6.2 C8 4.5 5.5 10.5 11.5 12 C17.5 13.5 17 19.5 8 19.2",
  },
  trident: {
    fill: "M12 2 L13.4 5 L10.6 5 Z M6 3.5 L7.3 6.3 L4.7 6.3 Z M18 3.5 L19.3 6.3 L16.7 6.3 Z",
    stroke: "M12 5 V21.5 M6 6 V9.5 Q6 13 12 13 Q18 13 18 9.5 V6 M9.5 21.5 H14.5",
  },
  lion: {
    fill: `${scallop(11, 8.4, 2.2)} M12 7.2 A5.4 5.4 0 1 0 12.01 7.2 Z M9.5 11 L10.9 11.6 L9.5 12 Z M14.5 11 L13.1 11.6 L14.5 12 Z M10.4 14 L13.6 14 L12 15.8 Z`,
    stroke: "M12 15.8 V16.8 M10.4 17.4 Q12 16.6 13.6 17.4",
  },
  owl: {
    fill: "M5.6 3.4 L9 7.4 L15 7.4 L18.4 3.4 L19 12.6 Q19 20.6 12 20.6 Q5 20.6 5 12.6 Z M9.2 8.6 A2.9 2.9 0 1 0 9.21 8.6 Z M14.8 8.6 A2.9 2.9 0 1 0 14.81 8.6 Z M9.2 10.4 A1.1 1.1 0 1 1 9.19 10.4 Z M14.8 10.4 A1.1 1.1 0 1 1 14.79 10.4 Z M11 13.4 L13 13.4 L12 15.4 Z M3 21.4 H21 V22.6 H3 Z",
    stroke: "M7.4 15 Q8.6 18 11 19.2 M16.6 15 Q15.4 18 13 19.2",
  },
};
