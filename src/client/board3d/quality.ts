/** This browser's quality tier for the 3D board; the rules are in qualityRules.ts. */
import { detectTier, isTier, TIERS, type Tier } from "./qualityRules.ts";
export * from "./qualityRules.ts";

const KEY = "confluence.board.quality";
const order: Tier[] = ["high", "medium", "low"];

/** The GPU's name, where the browser reveals it ("" if not). */
export function gpuName(): string {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return "";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return name;
  } catch {
    return "";
  }
}

let cached: Tier | null = null;

/** This browser's tier (worked out once per page load). */
export function currentTier(): Tier {
  if (cached) return cached;
  let stored: string | null = null;
  try {
    const q = new URLSearchParams(location.search).get("quality");
    if (isTier(q)) localStorage.setItem(KEY, q);
    if (q === "auto") localStorage.removeItem(KEY);
    stored = localStorage.getItem(KEY);
  } catch {
    /* storage unavailable */
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  cached = detectTier({
    search: location.search,
    stored,
    gpu: gpuName(),
    coarse: matchMedia("(pointer: coarse)").matches,
    memory: nav.deviceMemory,
    cores: nav.hardwareConcurrency,
    shortSide: Math.min(screen.width, screen.height),
  });
  return cached;
}

/**
 * The board failed or the GPU dropped its context at this tier: remember the next tier down for
 * this browser. Returns the new tier, or null if already at the lowest.
 */
export function stepDown(): Tier | null {
  const now = currentTier();
  const next = order[order.indexOf(now) + 1];
  if (!next) return null;
  cached = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* storage unavailable */
  }
  return next;
}

export const settings = () => TIERS[currentTier()];
