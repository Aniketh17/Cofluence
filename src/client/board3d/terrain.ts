/**
 * Terrain for the 3D board (docs/BOARD_3D.md). One continuous island built from the board's own
 * tiles: every height, beach and rock blend is a function of the world position only, so the land
 * flows across territory edges without seams, while each territory keeps its own mesh for picking,
 * ownership and highlighting. Nothing here changes the board: the tiles, their ids and their
 * neighbours come straight from the layout.
 *
 * World units: a hex's circumradius is 1. Flat-top hexes lie in the XZ plane; +Z points towards
 * the viewer (the same direction as +y on the SVG board), so both boards agree on left and right.
 */
import * as THREE from "three";
import type { BoardLayout, BoardTile } from "../../domain/hex/layout.ts";
import { hexKey, type Hex } from "../../domain/hex/coords.ts";

export const SQ3 = Math.sqrt(3);
/** The sea's surface. Land sits around 0; cliffs drop below the water. */
export const SEA_Y = -0.62;
const CLIFF_FOOT = -1.35;

export const tileCenter = (h: Hex): [number, number] => [1.5 * h.q, SQ3 * (h.r + h.q / 2)];

/** Corner i of a flat-top hex (0 = east, then towards +Z). Edge i joins corners i and i+1. */
export function hexCorner(cx: number, cz: number, i: number, r = 1): [number, number] {
  const a = (Math.PI / 3) * i;
  return [cx + r * Math.cos(a), cz + r * Math.sin(a)];
}

/** Edge i faces the neighbour in this direction (matches src/client/map/geometry.ts). */
export const EDGE_DIRS: readonly Hex[] = [
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
];

// --- deterministic noise ----------------------------------------------------------------------

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function valueNoise(x: number, z: number): number {
  const xi = Math.floor(x),
    zi = Math.floor(z);
  const xf = x - xi,
    zf = z - zi;
  const u = xf * xf * (3 - 2 * xf),
    v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi),
    b = hash2(xi + 1, zi),
    c = hash2(xi, zi + 1),
    d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Fractal noise in roughly [-0.5, 0.5]. */
export function fbm(x: number, z: number, octaves = 4): number {
  let sum = 0,
    amp = 0.5,
    f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * (valueNoise(x * f, z * f) - 0.5);
    f *= 2.03;
    amp *= 0.5;
  }
  return sum;
}
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

// --- the island -------------------------------------------------------------------------------

type Seg = [number, number, number, number];

function distToSeg(px: number, pz: number, [ax, az, bx, bz]: Seg): number {
  const dx = bx - ax,
    dz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

export interface Island {
  layout: BoardLayout;
  centers: [number, number][];
  /** Edges of the land that face water (the outer coast and the moat around the CORE). */
  coast: { tile: number; edge: number; seg: Seg; moat: boolean }[];
  /** Highland tile centres: soft hills that spill naturally into the neighbours. */
  hills: [number, number][];
  /** Radius that encloses the whole island, for framing the camera. */
  radius: number;
  height: (x: number, z: number) => number;
  /** 0 on the shoreline, growing inland (world units). */
  shoreDist: (x: number, z: number) => number;
}

export function buildIsland(layout: BoardLayout): Island {
  const byKey = new Map(layout.tiles.map((t) => [hexKey(t.hex), t]));
  const centers = layout.tiles.map((t) => tileCenter(t.hex));
  const coast: Island["coast"] = [];
  for (const t of layout.tiles) {
    const [cx, cz] = centers[t.id]!;
    for (let e = 0; e < 6; e++) {
      const d = EDGE_DIRS[e]!;
      if (byKey.has(hexKey({ q: t.hex.q + d.q, r: t.hex.r + d.r }))) continue;
      const a = hexCorner(cx, cz, e),
        b = hexCorner(cx, cz, (e + 1) % 6);
      // the CORE's ring of water: edges facing the centre
      const mx = (a[0] + b[0]) / 2,
        mz = (a[1] + b[1]) / 2;
      // (ring 1 is water: those edges sit about 2.6 from the centre; the outer coast is further out)
      const moat = t.kind === "core" || Math.hypot(mx, mz) < 3.2;
      coast.push({ tile: t.id, edge: e, seg: [a[0], a[1], b[0], b[1]], moat });
    }
  }
  const hills = layout.tiles
    .filter((t) => t.terrain === "highland" && t.kind === "land")
    .map((t) => centers[t.id]!);
  const radius = Math.max(...centers.map(([x, z]) => Math.hypot(x, z))) + 1.2;
  const coreXZ = centers[layout.coreId]!;

  const shoreDist = (x: number, z: number) => {
    let best = 9;
    for (const c of coast) best = Math.min(best, distToSeg(x, z, c.seg));
    return best;
  };
  const height = (x: number, z: number) => {
    let h = 0.07 * fbm(x * 0.55 + 11, z * 0.55 - 3) + 0.025 * fbm(x * 2.4, z * 2.4, 3);
    for (const [hx, hz] of hills) {
      const d2 = (x - hx) ** 2 + (z - hz) ** 2;
      h += 0.3 * Math.exp(-d2 / 0.42) * (0.75 + 0.5 * valueNoise(x * 1.7, z * 1.7));
    }
    // the CORE stands on a raised, level plinth
    const dc = Math.hypot(x - coreXZ[0], z - coreXZ[1]);
    if (dc < 1.05) h = 0.12 + 0.004 * fbm(x * 3, z * 3);
    // the land rolls gently down to the cliff tops
    const s = shoreDist(x, z);
    return h - 0.05 * (1 - smooth(0, 0.35, s));
  };
  return { layout, centers, coast, hills, radius, height, shoreDist };
}

// --- tile tops --------------------------------------------------------------------------------

/**
 * One territory's top surface: the hex split into 6 sectors, each subdivided n times, with heights
 * and normals taken from the island's height field. Attributes:
 *  - aSand: beach blend (shore tiles only, near the outer coast),
 *  - aRock: exposed rock (hill tops and cliff edges),
 *  - color: soft light-and-dark patches that break up the grass texture's repeat.
 */
export function tileTopGeometry(island: Island, tile: BoardTile, n = 7, lift = 0): THREE.BufferGeometry {
  const [cx, cz] = island.centers[tile.id]!;
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    sand: number[] = [],
    rock: number[] = [],
    col: number[] = [];
  const idx: number[] = [];
  const shore = tile.terrain === "shore" && tile.kind === "land";
  const eps = 0.02;
  const vert = (x: number, z: number) => {
    const h = island.height(x, z);
    const hx = island.height(x + eps, z) - island.height(x - eps, z);
    const hz = island.height(x, z + eps) - island.height(x, z - eps);
    const nv = new THREE.Vector3(-hx / (2 * eps), 1, -hz / (2 * eps)).normalize();
    pos.push(x, h + lift, z);
    nor.push(nv.x, nv.y, nv.z);
    uv.push(x * 0.22, z * 0.22);
    const s = island.shoreDist(x, z);
    const nearOuter = island.coast.some((c) => !c.moat && distToSeg(x, z, c.seg) < 0.75);
    sand.push(shore && nearOuter ? 1 - smooth(0.12, 0.62, s + 0.08 * fbm(x * 4, z * 4)) : 0);
    const steep = 1 - nv.y;
    rock.push(
      Math.min(1, smooth(0.16, 0.42, h) * 0.7 + smooth(0.07, 0.2, steep) + (1 - smooth(0, 0.1, s)) * 0.6),
    );
    const p = 0.86 + 0.32 * (fbm(x * 0.9 + 5, z * 0.9 + 9) + 0.5) * 0.9;
    const warm = 0.5 + fbm(x * 0.5 - 7, z * 0.5 + 2);
    col.push(p * (0.92 + 0.1 * warm), p, p * (0.88 - 0.06 * warm));
    return pos.length / 3 - 1;
  };
  for (let s = 0; s < 6; s++) {
    const a = hexCorner(cx, cz, s),
      b = hexCorner(cx, cz, (s + 1) % 6);
    // barycentric grid over (centre, a, b)
    const rows: number[][] = [];
    for (let i = 0; i <= n; i++) {
      const row: number[] = [];
      for (let j = 0; j <= i; j++) {
        const u = i / n,
          v = i === 0 ? 0 : j / i;
        const x = cx + u * ((1 - v) * (a[0] - cx) + v * (b[0] - cx));
        const z = cz + u * ((1 - v) * (a[1] - cz) + v * (b[1] - cz));
        row.push(vert(x, z));
      }
      rows.push(row);
    }
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        idx.push(rows[i]![j]!, rows[i + 1]![j + 1]!, rows[i + 1]![j]!);
        if (j < i) idx.push(rows[i]![j]!, rows[i]![j + 1]!, rows[i + 1]![j + 1]!);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("aSand", new THREE.Float32BufferAttribute(sand, 1));
  g.setAttribute("aRock", new THREE.Float32BufferAttribute(rock, 1));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

// --- cliffs -----------------------------------------------------------------------------------

/**
 * The rock faces under every coastal edge, from the land's edge down into the sea. The face
 * bulges and juts with noise and flares out towards its foot, so the coast reads as weathered
 * stone rather than an extruded hexagon.
 */
export function cliffGeometry(island: Island, n = 7, rows = 9): THREE.BufferGeometry {
  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  let run = 0;
  for (const c of island.coast) {
    const [ax, az, bx, bz] = c.seg;
    const len = Math.hypot(bx - ax, bz - az);
    // outward normal: away from the tile centre
    const [cx, cz] = island.centers[c.tile]!;
    let ox = (ax + bx) / 2 - cx,
      oz = (az + bz) / 2 - cz;
    const ol = Math.hypot(ox, oz);
    ox /= ol;
    oz /= ol;
    const base = pos.length / 3;
    // extend each face a little past its corners so neighbouring faces overlap at the joints
    for (let i = 0; i <= n; i++) {
      const t = -0.04 + (1.08 * i) / n;
      const x0 = ax + (bx - ax) * t,
        z0 = az + (bz - az) * t;
      const top = island.height(Math.min(Math.max(x0, Math.min(ax, bx)), Math.max(ax, bx)), z0);
      for (let k = 0; k <= rows; k++) {
        const f = k / rows;
        const y = top + (CLIFF_FOOT - top) * f;
        const jut =
          k === 0
            ? 0
            : 0.1 * fbm(x0 * 2.2 + y * 1.7, z0 * 2.2 - y * 1.3) +
              0.05 * fbm(x0 * 6 + y * 5, z0 * 6) +
              0.18 * f * f +
              (c.moat ? -0.02 : 0.06) * f;
        pos.push(x0 + ox * jut, y, z0 + oz * jut);
        uv.push((run + t * len) * 0.45, (top - y) * 0.45);
      }
    }
    run += len;
    for (let i = 0; i < n; i++)
      for (let k = 0; k < rows; k++) {
        const a = base + i * (rows + 1) + k,
          b = a + rows + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// --- borders ----------------------------------------------------------------------------------

/**
 * A flat band that follows the ground just inside a territory's outline: the owner's colour on
 * owned land, a quiet stone kerb on neutral land, the command's colour when highlighted.
 */
export function outlineGeometry(island: Island, tile: BoardTile, inset: number, width: number, lift = 0.018) {
  const [cx, cz] = island.centers[tile.id]!;
  const pos: number[] = [],
    idx: number[] = [];
  const per = 8;
  for (let e = 0; e < 6; e++) {
    for (let i = 0; i <= per; i++) {
      if (e > 0 && i === 0) continue;
      const t = i / per;
      const a = hexCorner(cx, cz, e, inset),
        b = hexCorner(cx, cz, (e + 1) % 6, inset);
      const x = a[0] + (b[0] - a[0]) * t,
        z = a[1] + (b[1] - a[1]) * t;
      const dx = x - cx,
        dz = z - cz;
      const l = Math.hypot(dx, dz);
      const ix = x - (dx / l) * width,
        iz = z - (dz / l) * width;
      pos.push(x, island.height(x, z) + lift, z, ix, island.height(ix, iz) + lift, iz);
    }
  }
  const count = pos.length / 6;
  for (let i = 0; i < count; i++) {
    const a = i * 2,
      b = ((i + 1) % count) * 2;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// --- the sea around the island ----------------------------------------------------------------

/**
 * A top-down mask of the island, blurred: turquoise shallows and a ring of surf where the cliffs
 * meet the sea. Drawn on a canvas once per layout.
 */
export function shallowsTexture(island: Island, size = 1024, blur = 0.9, grow = 1.25) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const R = island.radius + 3;
  const px = (v: number) => ((v + R) / (2 * R)) * size;
  g.fillStyle = "#000";
  g.fillRect(0, 0, size, size);
  g.filter = `blur(${(blur / (2 * R)) * size}px)`;
  g.fillStyle = "#fff";
  for (const t of island.layout.tiles) {
    const [cx, cz] = island.centers[t.id]!;
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const [x, z] = hexCorner(cx, cz, i, grow);
      if (i === 0) g.moveTo(px(x), px(z));
      else g.lineTo(px(x), px(z));
    }
    g.closePath();
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  return { tex, extent: 2 * R };
}
