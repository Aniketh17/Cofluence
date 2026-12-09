/**
 * Hex grid maths (axial coordinates, flat-top orientation).
 * Pure and deterministic: shared by the server rules and the client renderer.
 * Reference: cube/axial model, where q + r + s = 0.
 */

export interface Hex {
  readonly q: number;
  readonly r: number;
}

/** The six neighbour directions, in a fixed rotational order. */
export const DIRECTIONS: readonly Hex[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

export const ORIGIN: Hex = { q: 0, r: 0 };

export const hexKey = (h: Hex): string => `${h.q},${h.r}`;
export const hexEq = (a: Hex, b: Hex): boolean => a.q === b.q && a.r === b.r;
export const add = (a: Hex, b: Hex): Hex => ({ q: a.q + b.q, r: a.r + b.r });
export const scale = (a: Hex, k: number): Hex => ({ q: a.q * k, r: a.r * k });

/** Grid distance: the number of steps between two hexes on an unobstructed grid. */
export function hexDistance(a: Hex, b: Hex): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

export const neighbours = (h: Hex): Hex[] => DIRECTIONS.map((d) => add(h, d));

/**
 * The hexes exactly k steps from the origin, walking the ring in rotational order.
 * Index 0 is a corner, and corners sit at indices 0, k, 2k, ... 5k.
 */
export function ring(k: number): Hex[] {
  if (k === 0) return [ORIGIN];
  const out: Hex[] = [];
  let h = scale(DIRECTIONS[4]!, k);
  for (let side = 0; side < 6; side++) {
    for (let step = 0; step < k; step++) {
      out.push(h);
      h = add(h, DIRECTIONS[side]!);
    }
  }
  return out;
}

/** Every hex within `radius` steps of the origin. */
export function disc(radius: number): Hex[] {
  const out: Hex[] = [];
  for (let q = -radius; q <= radius; q++) {
    for (let r = Math.max(-radius, -q - radius); r <= Math.min(radius, -q + radius); r++) {
      out.push({ q, r });
    }
  }
  return out;
}

/** The 12 symmetries of a hexagonal board (6 rotations × optional mirror), as functions. */
export const SYMMETRIES: readonly ((h: Hex) => Hex)[] = (() => {
  const rot = (h: Hex): Hex => ({ q: -h.r, r: h.q + h.r }); // 60° about the origin
  const mirror = (h: Hex): Hex => ({ q: h.r, r: h.q });
  const ops: ((h: Hex) => Hex)[] = [];
  for (let m = 0; m < 2; m++) {
    for (let k = 0; k < 6; k++) {
      ops.push((h: Hex) => {
        let x = m ? mirror(h) : h;
        for (let i = 0; i < k; i++) x = rot(x);
        return x;
      });
    }
  }
  return ops;
})();

/** Flat-top hex centre in pixels for a hex of circumradius `size` (before any isometric squash). */
export function toPixel(h: Hex, size: number): { x: number; y: number } {
  return {
    x: size * 1.5 * h.q,
    y: size * Math.sqrt(3) * (h.r + h.q / 2),
  };
}
