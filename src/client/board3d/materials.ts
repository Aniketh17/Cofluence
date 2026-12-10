/**
 * Physically based materials for the 3D board, built from CC0 Poly Haven photo scans
 * (public/textures/3d, credits in public/textures/README.md). Every map is loaded once and shared.
 */
import * as THREE from "three";

import { settings } from "./quality.ts";

const DIR = "/textures/3d/";
const loader = new THREE.TextureLoader();
const cache = new Map<string, THREE.Texture>();
const pending = new Map<string, Promise<void>>();

/**
 * A texture, shared by everything that uses it. Its file comes from the quality tier's folder
 * (512 px copies on phones). The board only fades in once every requested file has arrived
 * (`texturesLoaded`), so surfaces never pop in.
 */
export function tex(name: string, color = false, repeat = 1): THREE.Texture {
  const key = `${name}|${repeat}`;
  let t = cache.get(key);
  if (!t) {
    const q = settings();
    const url = DIR + q.texDir + name + ".webp";
    let done!: () => void;
    pending.set(key, new Promise<void>((res) => (done = res)));
    // A file that fails to load leaves the plain material colour; it never blocks the board.
    t = loader.load(
      url,
      () => done(),
      undefined,
      () => done(),
    );
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = q.anisotropy;
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    cache.set(key, t);
  }
  return t;
}

/** Resolves once every texture requested so far has loaded (or failed). */
export const texturesLoaded = () => Promise.all(pending.values()).then(() => undefined);

/** A PBR set: colour, plus normal and roughness maps where the quality tier keeps them. */
export function pbr(name: string, opts: THREE.MeshStandardMaterialParameters = {}, repeat = 1) {
  const q = settings();
  return new THREE.MeshStandardMaterial({
    map: tex(`${name}_diff`, true, repeat),
    ...(q.normalMaps ? { normalMap: tex(`${name}_nor`, false, repeat) } : {}),
    ...(q.roughMaps ? { roughnessMap: tex(`${name}_rough`, false, repeat) } : {}),
    ...opts,
  });
}

/**
 * The ground: meadow grass with sand on the beaches and bare rock on hilltops and cliff edges,
 * blended per vertex (aSand, aRock) in the shader, and tinted by soft colour patches.
 */
export function groundMaterial() {
  const m = pbr("grass", { vertexColors: true, roughness: 1 });
  m.normalScale.set(0.9, 0.9);
  const sand = tex("sand_diff", true);
  const rock = tex("rock_diff", true);
  const field = tex("field_diff", true);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.sandMap = { value: sand };
    sh.uniforms.rockMap = { value: rock };
    sh.uniforms.fieldMap = { value: field };
    sh.vertexShader = sh.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float aSand;\nattribute float aRock;\nvarying float vSand;\nvarying float vRock;\nvarying vec2 vWorld;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvSand = aSand;\nvRock = aRock;\nvWorld = (modelMatrix * vec4(position, 1.0)).xz;",
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform sampler2D sandMap;\nuniform sampler2D rockMap;\nuniform sampler2D fieldMap;\nvarying float vSand;\nvarying float vRock;\nvarying vec2 vWorld;",
      )
      .replace(
        "#include <map_fragment>",
        `vec4 grassC = texture2D(map, vMapUv);
         // a second, larger grass scan at another scale and angle hides the repeat
         vec2 fuv = mat2(0.8, -0.6, 0.6, 0.8) * vWorld * 0.09;
         vec4 fieldC = texture2D(fieldMap, fuv);
         float patchy = smoothstep(0.35, 0.65, texture2D(fieldMap, vWorld * 0.021).g * 1.4);
         vec4 g = mix(grassC, fieldC * vec4(0.95, 1.05, 0.8, 1.0), 0.15 + 0.2 * patchy);
         // lush Mediterranean spring green
         g.rgb *= vec3(0.74, 1.02, 0.5) * 1.12;
         vec4 r = texture2D(rockMap, vWorld * 0.3);
         vec4 s = texture2D(sandMap, vWorld * 0.35);
         vec4 c = mix(g, r, clamp(vRock, 0.0, 1.0) * 0.85);
         c = mix(c, s, clamp(vSand, 0.0, 1.0));
         diffuseColor *= c;`,
      );
  };
  return m;
}

export const cliffMaterial = () => {
  const m = pbr("cliff", { side: THREE.DoubleSide, roughness: 1, color: new THREE.Color("#efe5d4") });
  m.normalScale.set(1.4, 1.4);
  return m;
};

/** Pale stone paving for the Gates and the CORE's plinth. */
export const pavingMaterial = () => {
  const m = pbr("paving", { vertexColors: true, color: new THREE.Color("#efe6d6") });
  return m;
};

/**
 * The sea: a glossy surface whose two layered normal maps drift in different directions, so it
 * catches the sky and the sun as moving ripples. Deep blue far out; the shallows are a separate
 * layer laid over it around the island.
 */
export function seaMaterial(): THREE.MeshStandardMaterial {
  const q = settings();
  const n1 = tex("water_nor", false, 9);
  if (!q.physicalSea)
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color("#0c4a6e"),
      roughness: q.envLighting !== "none" ? 0.12 : 0.35,
      metalness: 0,
      ...(q.normalMaps ? { normalMap: n1, normalScale: new THREE.Vector2(0.55, 0.55) } : {}),
      envMapIntensity: 1.1,
    });
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#0c4a6e"),
    roughness: 0.06,
    metalness: 0,
    normalMap: n1,
    normalScale: new THREE.Vector2(0.55, 0.55),
    envMapIntensity: 1.1,
    clearcoat: 0.6,
    clearcoatRoughness: 0.12,
  });
}
