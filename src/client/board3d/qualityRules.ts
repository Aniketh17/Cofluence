/**
 * Rendering quality rules (no browser APIs here, so they can be tested). Rendering quality for the 3D board (docs/BOARD_3D.md, "Quality tiers"). Every tier draws the same
 * island, buildings, banners and numbers; lower tiers trade texture detail, shadows and resolution
 * for memory and frame rate.
 *
 * - high: a desktop or laptop with a real GPU.
 * - medium: phones and tablets, and computers reporting little memory: 512 px textures, no
 *   roughness maps, smaller shadows, generated sky lighting, pixel ratio up to 1.5.
 * - low: software rendering (no GPU acceleration), or after this browser lost the 3D board once:
 *   colour maps only, no shadows, no image-based lighting, pixel ratio 1.
 *
 * `?quality=high|medium|low` overrides the choice (kept for the browser); `?quality=auto` clears it.
 */
export type Tier = "high" | "medium" | "low";

export interface TierSettings {
  tier: Tier;
  dpr: [number, number];
  shadowMap: number;
  texDir: string;
  normalMaps: boolean;
  roughMaps: boolean;
  /** hdr: the photographed sky (lighting and backdrop); lite: generated light panels and the painted sky; none: lights only. */
  envLighting: "hdr" | "lite" | "none";
  anisotropy: number;
  physicalSea: boolean;
  antialias: boolean;
  /** Frame cap while nothing moves (null: every display frame). Panning and zooming draw at full rate. */
  fps: number | null;
}

export const TIERS: Record<Tier, TierSettings> = {
  high: {
    tier: "high",
    dpr: [1, 2],
    shadowMap: 2048,
    texDir: "",
    normalMaps: true,
    roughMaps: true,
    envLighting: "hdr",
    anisotropy: 8,
    physicalSea: true,
    antialias: true,
    fps: null,
  },
  medium: {
    tier: "medium",
    dpr: [1, 1.5],
    shadowMap: 1024,
    texDir: "512/",
    normalMaps: true,
    roughMaps: false,
    envLighting: "lite",
    anisotropy: 4,
    physicalSea: false,
    antialias: true,
    fps: 30,
  },
  low: {
    tier: "low",
    dpr: [1, 1],
    shadowMap: 0,
    texDir: "512/",
    normalMaps: false,
    roughMaps: false,
    envLighting: "none",
    anisotropy: 1,
    physicalSea: false,
    antialias: false,
    fps: 30,
  },
};

export const isTier = (x: unknown): x is Tier => x === "high" || x === "medium" || x === "low";

/** True for a software renderer: WebGL works, but every frame is drawn by the CPU. */
export const isSoftware = (gpu: string) => /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu);

export function detectTier(
  env: {
    search?: string;
    stored?: string | null;
    gpu?: string;
    coarse?: boolean;
    memory?: number;
    cores?: number;
    shortSide?: number;
  } = {},
): Tier {
  const q = new URLSearchParams(env.search ?? "").get("quality");
  if (isTier(q)) return q;
  if (isTier(env.stored)) return env.stored;
  if (isSoftware(env.gpu ?? "")) return "low";
  const weak = (env.memory !== undefined && env.memory <= 4) || (env.cores !== undefined && env.cores <= 4);
  if (env.coarse || weak || (env.shortSide !== undefined && env.shortSide < 600)) return "medium";
  return "high";
}
