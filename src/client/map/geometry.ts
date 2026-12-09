/**
 * Screen geometry for the 2.5D hex map: flat-top hexes, vertically squashed for a tilted
 * "miniature world" view. All values are in SVG user units; the camera scales them.
 */
import type { Hex } from "../../domain/hex/coords.ts";

export const HEX = 40; // circumradius of one territory
export const SQUASH = 0.62; // vertical foreshortening of the board plane
export const DEPTH = 12; // visible height of a territory's cliff face
export const INNER = 0.82; // terrain inset; the outer band carries the owner's colour

export type Pt = [number, number];

export function center(h: Hex): Pt {
  return [HEX * 1.5 * h.q, HEX * Math.sqrt(3) * (h.r + h.q / 2) * SQUASH];
}

/** The six corners of a squashed flat-top hex. Index 0 = right, then clockwise on screen. */
export function corners(cx: number, cy: number, size = HEX): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    out.push([cx + size * Math.cos(a), cy + size * Math.sin(a) * SQUASH]);
  }
  return out;
}

/**
 * Edge i runs from corner i to corner i+1 and faces the neighbour in direction EDGE_DIRS[i].
 * Edges 0–2 face the viewer (their cliff faces are visible).
 */
export const EDGE_DIRS: readonly Hex[] = [
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
];

export const pts = (list: Pt[]) => list.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

export function lerp(a: Pt, b: Pt, t: number): Pt {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** Cheap deterministic noise in [0, 1) for decorative variation. */
export function noise(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
