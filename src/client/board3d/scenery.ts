/**
 * The island's architecture and nature (docs/BOARD_3D.md, Phase 3): Roman temples, villas,
 * watchtowers, amphitheatres, aqueducts and vineyards on ordinary land, a walled fortress on every
 * Home Base, a triumphal arch on every Gate, a bridge from each Gate over the moat, and the CORE's
 * colonnaded rotunda. Olive trees, umbrella pines, cypresses and rocks fill the rest.
 *
 * All of it depends only on the layout (never on who owns what), so it is built once per board and
 * merged into one mesh per material: a few draw calls in total, cheap enough for phones. Each
 * territory's building follows its (purely visual) facility type, so the board never repeats one
 * model everywhere, and the same territory always looks the same.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { BoardTile } from "../../domain/hex/layout.ts";
import { fbm, SEA_Y, type Island } from "./terrain.ts";

export type MatKey =
  | "plaster"
  | "roof"
  | "marble"
  | "stone"
  | "blocks"
  | "foliage"
  | "pine"
  | "cypress"
  | "bark"
  | "rock"
  | "vine"
  | "sand";

class Kit {
  parts = new Map<MatKey, THREE.BufferGeometry[]>();
  add(key: MatKey, g: THREE.BufferGeometry, m: THREE.Matrix4, tint?: THREE.Color) {
    let geo = g.index ? g.toNonIndexed() : g.clone();
    geo.applyMatrix4(m);
    for (const name of Object.keys(geo.attributes))
      if (!["position", "normal", "uv"].includes(name)) geo.deleteAttribute(name);
    if (!geo.attributes.uv)
      geo.setAttribute(
        "uv",
        new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position!.count * 2), 2),
      );
    const n = geo.attributes.position!.count;
    const col = new Float32Array(n * 3);
    const c = tint ?? WHITE;
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo = geo.index ? geo.toNonIndexed() : geo;
    const list = this.parts.get(key) ?? [];
    list.push(geo);
    this.parts.set(key, list);
  }
  build(): Map<MatKey, THREE.BufferGeometry> {
    const out = new Map<MatKey, THREE.BufferGeometry>();
    for (const [k, list] of this.parts) {
      const g = mergeGeometries(list, false);
      if (g) {
        g.computeBoundingSphere();
        out.set(k, g);
      }
    }
    return out;
  }
}
const WHITE = new THREE.Color(1, 1, 1);

// --- primitives (base at y = 0, UVs scaled to real size so textures keep their scale) --------

function scaleUV(g: THREE.BufferGeometry, s: number) {
  const uv = g.attributes.uv;
  if (!uv) return g;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * s, uv.getY(i) * s);
  return g;
}
const box = (w: number, h: number, d: number, uv = 3) =>
  scaleUV(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), Math.max(w, h, d) * uv);
const cyl = (rt: number, rb: number, h: number, seg = 10, open = false, uv = 3) =>
  scaleUV(
    new THREE.CylinderGeometry(rt, rb, h, seg, 1, open).translate(0, h / 2, 0),
    Math.max(h, rb * 6) * uv,
  );
/** A hipped roof: a four-sided pyramid fitted to a w × d footprint. */
const hipRoof = (w: number, d: number, h: number) =>
  scaleUV(
    new THREE.ConeGeometry(Math.SQRT1_2, h, 4, 1)
      .rotateY(Math.PI / 4)
      .scale(w * 1.12, 1, d * 1.12)
      .translate(0, h / 2, 0),
    Math.max(w, d) * 4,
  );
/** A gabled roof along X: a triangular prism. */
function gableRoof(w: number, d: number, h: number) {
  const s = new THREE.Shape();
  s.moveTo(-d / 2 - 0.012, 0);
  s.lineTo(d / 2 + 0.012, 0);
  s.lineTo(0, h);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w * 1.06, bevelEnabled: false });
  g.translate(0, 0, -w * 0.53).rotateY(Math.PI / 2);
  return scaleUV(g, 3.5);
}
/** A lumpy sphere: tree crowns and boulders. */
function blob(r: number, seed: number, detail = 2, rough = 0.28) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position!;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm(v.x * 9 + seed, v.y * 9 + v.z * 7 - seed, 3);
    v.multiplyScalar(1 + rough * n * 2);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  // spherical UVs for the leaf and rock scans
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    uv[i * 2] = (Math.atan2(v.z, v.x) / (2 * Math.PI) + 0.5) * r * 14;
    uv[i * 2 + 1] = (v.y * 0.5 + 0.5) * r * 10;
  }
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** Buildings are modelled at miniature size and drawn larger, so they read from the default view. */
const BUILD_SCALE = 1.75;
const TREE_SCALE = 1.7;
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const at = (x: number, y: number, z: number, rot = 0, s = 1, sy = s) =>
  M.clone().compose(
    new THREE.Vector3(x, y, z),
    Q.clone().setFromAxisAngle(UP, rot),
    new THREE.Vector3(s, sy, s),
  );

/** Local frame on a tile: place a part at (u, v) from the frame's origin, rotated with it. */
interface Frame {
  scale?: number;
  x: number;
  z: number;
  rot: number;
  y: (u: number, v: number) => number;
}
function frameAt(island: Island, x: number, z: number, rot: number): Frame {
  // buildings stand level at the lowest ground under their footprint, so they never float
  let y = Infinity;
  for (const [dx, dz] of [
    [0, 0],
    [0.14, 0.14],
    [-0.14, 0.14],
    [0.14, -0.14],
    [-0.14, -0.14],
  ])
    y = Math.min(y, island.height(x + dx!, z + dz!));
  return { x, z, rot, y: () => y };
}
function put(
  kit: Kit,
  f: Frame,
  key: MatKey,
  g: THREE.BufferGeometry,
  u: number,
  v: number,
  lift = 0,
  rot = 0,
  tint?: THREE.Color,
) {
  const c = Math.cos(f.rot),
    s = Math.sin(f.rot);
  // every building is drawn at BUILD_SCALE: offsets, heights and the part itself
  const B = f.scale ?? BUILD_SCALE;
  const x = f.x + (u * c + v * s) * B,
    z = f.z + (-u * s + v * c) * B;
  kit.add(key, g, at(x, f.y(u, v) + lift * B, z, f.rot + rot, B), tint);
}

// --- buildings ---------------------------------------------------------------------------------

const PLASTER_TINTS = ["#f3e9d6", "#efd9b8", "#e9cfa6", "#f6efe2", "#e7c9a0"].map((c) => new THREE.Color(c));

function villa(kit: Kit, f: Frame, seed: number, s = 1) {
  const tint = PLASTER_TINTS[seed % PLASTER_TINTS.length];
  const w = 0.24 * s,
    d = 0.17 * s,
    h = 0.1 * s;
  put(kit, f, "blocks", box(w + 0.02, 0.025, d + 0.02), 0, 0, -0.01);
  put(kit, f, "plaster", box(w, h, d), 0, 0, 0.012, 0, tint);
  put(kit, f, "roof", hipRoof(w, d, 0.07 * s), 0, 0, 0.012 + h);
  // a lower wing around a courtyard
  put(kit, f, "plaster", box(0.1 * s, 0.075 * s, 0.14 * s), w / 2 + 0.04 * s, 0.02 * s, 0.01, 0, tint);
  put(kit, f, "roof", hipRoof(0.1 * s, 0.14 * s, 0.05 * s), w / 2 + 0.04 * s, 0.02 * s, 0.01 + 0.075 * s);
}

function colonnade(
  kit: Kit,
  f: Frame,
  w: number,
  d: number,
  h: number,
  nx: number,
  nz: number,
  lift: number,
  cx = 0,
  cz = 0,
) {
  const col = cyl(0.011, 0.013, h, 8);
  for (let i = 0; i < nx; i++) {
    const u = cx - w / 2 + (w * i) / (nx - 1);
    put(kit, f, "marble", col, u, cz - d / 2, lift);
    put(kit, f, "marble", col, u, cz + d / 2, lift);
  }
  for (let j = 1; j < nz - 1; j++) {
    const v = cz - d / 2 + (d * j) / (nz - 1);
    put(kit, f, "marble", col, cx - w / 2, v, lift);
    put(kit, f, "marble", col, cx + w / 2, v, lift);
  }
}

function temple(kit: Kit, f: Frame, s = 1) {
  const w = 0.34 * s,
    d = 0.22 * s,
    h = 0.13 * s;
  put(kit, f, "marble", box(w + 0.06, 0.02, d + 0.06), 0, 0, -0.005);
  put(kit, f, "marble", box(w + 0.03, 0.02, d + 0.03), 0, 0, 0.015);
  put(kit, f, "marble", box(w * 0.6, h * 0.9, d * 0.62), 0.02, 0, 0.035);
  colonnade(kit, f, w, d, h, 6, 4, 0.035);
  put(kit, f, "marble", box(w + 0.03, 0.022, d + 0.03), 0, 0, 0.035 + h);
  put(kit, f, "roof", gableRoof(w + 0.02, d + 0.03, 0.06 * s), 0, 0, 0.057 + h);
}

function tower(kit: Kit, f: Frame, u: number, v: number, s = 1, roof = true) {
  const r = 0.06 * s,
    h = 0.3 * s;
  put(kit, f, "stone", cyl(r, r * 1.12, h, 12), u, v, -0.01);
  put(kit, f, "stone", cyl(r * 1.22, r * 1.1, 0.03 * s, 12), u, v, h - 0.012);
  if (roof)
    put(
      kit,
      f,
      "roof",
      scaleUV(new THREE.ConeGeometry(r * 1.35, 0.12 * s, 12).translate(0, 0.06 * s, 0), 1.5),
      u,
      v,
      h + 0.018,
    );
  else
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      put(
        kit,
        f,
        "stone",
        box(0.02 * s, 0.03 * s, 0.02 * s),
        u + Math.cos(a) * r * 1.12,
        v + Math.sin(a) * r * 1.12,
        h + 0.018,
      );
    }
}

function amphitheatre(kit: Kit, f: Frame, s = 1) {
  const r = 0.2 * s;
  put(
    kit,
    f,
    "blocks",
    scaleUV(new THREE.CylinderGeometry(r, r * 1.04, 0.11 * s, 28, 1, true).translate(0, 0.055 * s, 0), 3),
    0,
    0,
    -0.005,
  );
  // tiers of seats down to the arena
  put(
    kit,
    f,
    "stone",
    scaleUV(
      new THREE.CylinderGeometry(r * 0.98, r * 0.5, 0.09 * s, 28, 1, true).translate(0, 0.045 * s, 0),
      2,
    ),
    0,
    0,
    0.012,
  );
  put(kit, f, "sand", cyl(r * 0.5, r * 0.5, 0.012, 24), 0, 0, 0.008);
  // arcade piers around the outside
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    put(
      kit,
      f,
      "blocks",
      box(0.018 * s, 0.11 * s, 0.022 * s),
      Math.cos(a) * r * 1.02,
      Math.sin(a) * r * 1.02,
      -0.005,
      -a,
    );
  }
}

function aqueduct(kit: Kit, f: Frame, len = 0.8, s = 1) {
  const n = 7;
  const h = 0.16 * s;
  for (let i = 0; i < n; i++) {
    const u = -len / 2 + (len * i) / (n - 1);
    put(kit, f, "blocks", box(0.035, h, 0.04), u, 0, -0.03);
  }
  put(kit, f, "blocks", box(len + 0.05, 0.04, 0.05), 0, 0, h - 0.03);
}

function vineyard(kit: Kit, f: Frame) {
  for (let i = 0; i < 6; i++) put(kit, f, "vine", box(0.42, 0.035, 0.028, 6), 0, -0.13 + i * 0.052, 0, 0);
}

function fortress(kit: Kit, f: Frame, s = 1) {
  const w = 0.62 * s,
    h = 0.13 * s,
    t = 0.04 * s;
  put(kit, f, "blocks", box(w, 0.03, w), 0, 0, -0.02);
  put(kit, f, "blocks", box(w, h, t), 0, -w / 2, 0);
  put(kit, f, "blocks", box(w, h, t), 0, w / 2, 0);
  put(kit, f, "blocks", box(t, h, w), -w / 2, 0, 0);
  put(kit, f, "blocks", box(t, h, w), w / 2, 0, 0);
  // the gatehouse faces the viewer
  put(kit, f, "blocks", box(0.12 * s, h * 1.3, t * 1.6), 0, w / 2, 0);
  for (const [u, v] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])
    tower(kit, f, (u! * w) / 2, (v! * w) / 2, 1.05 * s, true);
  // the governor's palace inside the walls
  put(kit, f, "plaster", box(0.3 * s, 0.13 * s, 0.2 * s), 0, -0.04 * s, 0.01, 0, PLASTER_TINTS[3]);
  put(kit, f, "roof", hipRoof(0.3 * s, 0.2 * s, 0.09 * s), 0, -0.04 * s, 0.14 * s);
  colonnade(kit, f, 0.3 * s, 0.05, 0.1 * s, 6, 2, 0.01, 0, 0.1 * s);
}

function triumphalArch(kit: Kit, f: Frame, s = 1) {
  const w = 0.42 * s,
    h = 0.2 * s,
    d = 0.1 * s;
  put(kit, f, "marble", box(w + 0.08, 0.02, d + 0.12), 0, 0, -0.01);
  put(kit, f, "marble", box(0.13 * s, h, d), -w / 2 + 0.065 * s, 0, 0.01);
  put(kit, f, "marble", box(0.13 * s, h, d), w / 2 - 0.065 * s, 0, 0.01);
  put(kit, f, "marble", box(w, 0.075 * s, d * 1.05), 0, 0, 0.01 + h);
  put(kit, f, "marble", box(w * 0.7, 0.04 * s, d * 0.9), 0, 0, 0.085 * s + h);
  for (const u of [-1, 1]) {
    put(kit, f, "marble", cyl(0.012, 0.012, h, 8), u * (w / 2 - 0.02), d / 2 + 0.01, 0.01);
    put(kit, f, "marble", cyl(0.012, 0.012, h, 8), u * (w / 2 - 0.11 * s), d / 2 + 0.01, 0.01);
  }
}

function rotunda(kit: Kit, x: number, y: number, z: number) {
  const f: Frame = { x, z, rot: 0, y: () => y, scale: 1 };
  // three marble steps all round
  for (let i = 0; i < 3; i++)
    put(kit, f, "marble", cyl(0.86 - i * 0.06, 0.88 - i * 0.06, 0.035, 40), 0, 0, i * 0.035);
  const base = 0.105;
  const R = 0.62;
  const h = 0.36;
  const col = cyl(0.026, 0.03, h, 10);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    put(kit, f, "marble", col, Math.cos(a) * R, Math.sin(a) * R, base);
    put(kit, f, "marble", box(0.075, 0.025, 0.075), Math.cos(a) * R, Math.sin(a) * R, base + h);
  }
  put(kit, f, "marble", cyl(R * 0.72, R * 0.72, h, 28), 0, 0, base);
  put(kit, f, "marble", cyl(R + 0.05, R + 0.05, 0.06, 40), 0, 0, base + h + 0.02);
  put(kit, f, "marble", cyl(R * 0.82, R + 0.02, 0.05, 40), 0, 0, base + h + 0.08);
  const dome = new THREE.SphereGeometry(R * 0.84, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  put(kit, f, "marble", scaleUV(dome, 3), 0, 0, base + h + 0.12);
  put(kit, f, "marble", cyl(0.08, 0.1, 0.06, 16), 0, 0, base + h + 0.12 + R * 0.82);
  // a monumental stair down to each bridge is implied by the steps; statues on plinths flank it
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    put(kit, f, "marble", box(0.06, 0.08, 0.06), Math.cos(a) * 0.8, Math.sin(a) * 0.8, base);
    put(kit, f, "marble", cyl(0.016, 0.022, 0.1, 8), Math.cos(a) * 0.8, Math.sin(a) * 0.8, base + 0.08);
    put(kit, f, "marble", blob(0.02, i, 1, 0.1), Math.cos(a) * 0.8, Math.sin(a) * 0.8, base + 0.2);
  }
}

function bridge(kit: Kit, island: Island, from: [number, number], to: [number, number]) {
  const dx = to[0] - from[0],
    dz = to[1] - from[1];
  const L = Math.hypot(dx, dz);
  const ux = dx / L,
    uz = dz / L;
  const a = [from[0] + ux * 0.78, from[1] + uz * 0.78];
  const b = [to[0] - ux * 0.88, to[1] - uz * 0.88];
  const len = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
  const rot = Math.atan2(-uz, ux);
  const mx = (a[0]! + b[0]!) / 2,
    mz = (a[1]! + b[1]!) / 2;
  const y0 = Math.max(island.height(a[0]!, a[1]!), 0.05);
  const f: Frame = { x: mx, z: mz, rot, y: () => y0, scale: 1 };
  put(kit, f, "marble", box(len + 0.2, 0.05, 0.26), 0, 0, -0.03);
  put(kit, f, "marble", box(len + 0.2, 0.05, 0.025), 0, -0.12, 0.02);
  put(kit, f, "marble", box(len + 0.2, 0.05, 0.025), 0, 0.12, 0.02);
  const piers = 4;
  const depth = y0 - SEA_Y + 0.05;
  for (let i = 0; i < piers; i++) {
    const u = -len / 2 + (len * (i + 0.5)) / piers;
    put(kit, f, "blocks", box(0.07, depth, 0.24), u, 0, -depth - 0.03);
  }
}

// --- nature ------------------------------------------------------------------------------------

const LEAF_TINTS = ["#9fbf6a", "#86ad57", "#a9c46f", "#7a9c4c", "#b3c97a"].map((c) => new THREE.Color(c));

function oliveTree(kit: Kit, x: number, y: number, z: number, s: number, seed: number) {
  const tint = LEAF_TINTS[seed % LEAF_TINTS.length]!;
  kit.add("bark", cyl(0.012, 0.018, 0.1, 6), at(x, y, z, 0, s));
  kit.add("foliage", blob(0.075, seed), at(x, y + 0.12 * s, z, seed, s, s * 0.85), tint);
  kit.add("foliage", blob(0.055, seed + 3), at(x + 0.04 * s, y + 0.1 * s, z + 0.03 * s, seed, s), tint);
}
function umbrellaPine(kit: Kit, x: number, y: number, z: number, s: number, seed: number) {
  kit.add("bark", cyl(0.01, 0.016, 0.2, 6), at(x, y, z, 0, s));
  kit.add("pine", blob(0.11, seed, 2, 0.22), at(x, y + 0.21 * s, z, seed, s, s * 0.42));
}
function cypress(kit: Kit, x: number, y: number, z: number, s: number, seed: number) {
  kit.add("bark", cyl(0.008, 0.01, 0.04, 5), at(x, y, z, 0, s));
  kit.add("cypress", blob(0.04, seed, 2, 0.12), at(x, y + 0.13 * s, z, seed, s, s * 3.6));
}
function rock(kit: Kit, x: number, y: number, z: number, s: number, seed: number) {
  kit.add("rock", blob(0.07, seed, 1, 0.4), at(x, y + 0.01, z, seed, s, s * 0.7));
}

// --- the whole island ---------------------------------------------------------------------------

const rnd = (seed: number) => {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
};

/** Where a territory's medallion and banner stand: kept free of buildings and trees. */
export const MEDALLION_AT: [number, number] = [0.38, 0.42];
export const BANNER_AT: [number, number] = [-0.42, 0.3];

export function buildScenery(island: Island): Map<MatKey, THREE.BufferGeometry> {
  const kit = new Kit();
  const { layout } = island;
  const core = island.centers[layout.coreId]!;
  for (const t of layout.tiles) {
    const [cx, cz] = island.centers[t.id]!;
    const r = rnd(t.id * 7919 + 17);
    const rot = (Math.floor(r() * 6) * Math.PI) / 3 + (r() - 0.5) * 0.3;
    if (t.kind === "core") {
      rotunda(kit, cx, island.height(cx, cz), cz);
      continue;
    }
    if (t.kind === "gate") {
      // the arch faces its bridge to the CORE
      const a = Math.atan2(-(core[1] - cz), core[0] - cx) + Math.PI / 2;
      triumphalArch(kit, frameAt(island, cx, cz, a));
      bridge(kit, island, [cx, cz], core);
      continue;
    }
    if (t.kind === "home") {
      fortress(kit, { ...frameAt(island, cx - 0.04, cz - 0.08, 0), scale: 1.45 });
      scatterTrees(kit, island, t, r, 3, 0.72);
      continue;
    }
    placeBuilding(kit, island, t, r, rot);
    const trees = t.terrain === "grove" ? 14 : t.terrain === "highland" ? 4 : 7;
    scatterTrees(kit, island, t, r, trees, 0.42);
    if (t.terrain === "highland")
      for (let i = 0; i < 4; i++) {
        const a = r() * Math.PI * 2,
          d = 0.3 + r() * 0.4;
        const x = cx + Math.cos(a) * d,
          z = cz + Math.sin(a) * d;
        if (clearOfMarkers(cx, cz, x, z)) rock(kit, x, island.height(x, z), z, 0.8 + r(), t.id * 3 + i);
      }
  }
  return kit.build();
}

function placeBuilding(kit: Kit, island: Island, t: BoardTile, r: () => number, rot: number) {
  const [cx, cz] = island.centers[t.id]!;
  const f = frameAt(island, cx - 0.05, cz - 0.08, rot);
  switch (t.facility) {
    case "research":
    case "comms":
      temple(kit, f);
      break;
    case "defence":
      tower(kit, f, -0.12, 0, 1, false);
      tower(kit, f, 0.16, 0.05, 0.8, true);
      put(kit, f, "blocks", box(0.26, 0.08, 0.035), 0.02, 0.02, -0.01);
      break;
    case "industrial":
    case "energy":
      amphitheatre(kit, f);
      break;
    case "transit":
      aqueduct(kit, f);
      villa(kit, frameAt(island, cx + 0.05, cz + 0.18, rot), 2, 0.8);
      break;
    case "resource":
      vineyard(kit, frameAt(island, cx - 0.1, cz + 0.05, rot));
      villa(kit, frameAt(island, cx + 0.18, cz - 0.22, rot), 4, 0.75);
      break;
    default:
      villa(kit, f, t.id);
      villa(kit, frameAt(island, cx + 0.34, cz + 0.02, rot + 0.4), t.id + 1, 0.75);
      if (r() > 0.4) villa(kit, frameAt(island, cx - 0.32, cz + 0.22, rot - 0.3), t.id + 2, 0.65);
  }
}

function clearOfMarkers(cx: number, cz: number, x: number, z: number) {
  for (const [u, v] of [MEDALLION_AT, BANNER_AT])
    if (Math.hypot(x - (cx + u), z - (cz + v)) < 0.2) return false;
  return Math.hypot(x - cx, z - cz) < 0.82;
}

function scatterTrees(kit: Kit, island: Island, t: BoardTile, r: () => number, n: number, keepOut: number) {
  const [cx, cz] = island.centers[t.id]!;
  let placed = 0;
  for (let tries = 0; tries < n * 8 && placed < n; tries++) {
    const a = r() * Math.PI * 2,
      d = Math.sqrt(r()) * 0.8;
    const x = cx + Math.cos(a) * d,
      z = cz + Math.sin(a) * d;
    if (Math.hypot(x - cx + 0.05, z - cz + 0.08) < keepOut) continue;
    if (!clearOfMarkers(cx, cz, x, z)) continue;
    if (island.shoreDist(x, z) < 0.08) continue;
    const y = island.height(x, z);
    const k = r();
    const s = (0.8 + r() * 0.5) * TREE_SCALE;
    const seed = Math.floor(r() * 1000);
    if (t.terrain === "grove" ? k < 0.55 : k < 0.45) oliveTree(kit, x, y, z, s, seed);
    else if (k < 0.75) cypress(kit, x, y, z, s, seed);
    else umbrellaPine(kit, x, y, z, s, seed);
    placed++;
  }
}
