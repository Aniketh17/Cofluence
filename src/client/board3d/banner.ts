/**
 * Zodiac standards for the 3D board: a dyed cloth in the sign's colour with a woven gold border,
 * the sign's glyph in gold thread and a swallow-tailed hem, painted once per sign and cached. The
 * cloth waves in the vertex shader, so a hundred banners cost no CPU time per frame.
 */
import * as THREE from "three";
import { EMBLEMS } from "../components/emblems.ts";
import type { EmblemId } from "../../domain/constants.ts";

const cache = new Map<string, THREE.CanvasTexture>();

export function bannerTexture(emblem: EmblemId, color: string, deep: string): THREE.CanvasTexture {
  const key = `${emblem}|${color}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const W = 128,
    H = 192,
    c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  // the cloth, cut with a swallow tail
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(W, 0);
  g.lineTo(W, H);
  g.lineTo(W / 2, H - 34);
  g.lineTo(0, H);
  g.closePath();
  g.save();
  g.clip();
  let gr = g.createLinearGradient(0, 0, W, H);
  gr.addColorStop(0, color);
  gr.addColorStop(1, deep);
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  // woven texture: fine warp and weft
  g.globalAlpha = 0.08;
  g.fillStyle = "#000";
  for (let y = 0; y < H; y += 2) g.fillRect(0, y, W, 1);
  g.fillStyle = "#fff";
  for (let x = 0; x < W; x += 3) g.fillRect(x, 0, 1, H);
  g.globalAlpha = 1;
  // gold border
  g.strokeStyle = "#e9c46a";
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(7, 4);
  g.lineTo(W - 7, 4);
  g.lineTo(W - 7, H - 8);
  g.lineTo(W / 2, H - 40);
  g.lineTo(7, H - 8);
  g.closePath();
  g.stroke();
  g.restore();
  // the glyph in gold thread, with a dark under-stitch for relief
  const e = EMBLEMS[emblem] ?? EMBLEMS.aries;
  const draw = (dx: number, dy: number, col: string) => {
    g.save();
    g.translate(W / 2 - 36 + dx, 46 + dy);
    g.scale(3, 3);
    g.strokeStyle = col;
    g.fillStyle = col;
    g.lineWidth = 2.3;
    g.lineCap = "round";
    g.lineJoin = "round";
    if (e.stroke) g.stroke(new Path2D(e.stroke));
    if (e.fill) g.fill(new Path2D(e.fill), "evenodd");
    g.restore();
  };
  draw(1.5, 2, "rgba(30,15,0,0.55)");
  gr = g.createLinearGradient(0, 40, 0, 120);
  gr.addColorStop(0, "#fff1b0");
  gr.addColorStop(0.5, "#e2b54c");
  gr.addColorStop(1, "#a8761c");
  draw(0, 0, gr as unknown as string);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.set(key, t);
  return t;
}

/** A cloth plane hanging from its top edge, along +X from the pole, with wind in the shader. */
export function clothGeometry(w: number, h: number) {
  const g = new THREE.PlaneGeometry(w, h, 8, 10);
  g.translate(w / 2, -h / 2, 0);
  return g;
}

export function clothMaterial(map: THREE.Texture, phase: number) {
  const m = new THREE.MeshStandardMaterial({
    map,
    side: THREE.DoubleSide,
    transparent: true,
    alphaTest: 0.5,
    roughness: 0.85,
  });
  const uniforms = { uTime: { value: 0 }, uPhase: { value: phase } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uPhase;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         float k = clamp(position.x / 0.3, 0.0, 1.0);
         float wv = sin(position.x * 18.0 - uTime * 3.2 + uPhase) * 0.5 + sin(position.y * 11.0 + uTime * 2.1 + uPhase) * 0.3;
         transformed.z += wv * 0.03 * k;
         transformed.y -= k * k * 0.015;`,
      );
  };
  m.userData.uniforms = uniforms;
  return m;
}
