/**
 * The 3D board (docs/BOARD_3D.md): the same board, territories and interactions as the SVG HexMap,
 * drawn as a lit, photo-textured Roman island in WebGL. It takes HexMap's props, so a screen can
 * swap one for the other; it reads the layout and territories and never changes them.
 *
 * Layers, kept separate: terrain and cliffs (terrain.ts), architecture and nature (scenery.ts),
 * faction outlines and banners (banner.ts), number medallions (medallion.ts), then the gameplay
 * overlays: highlight, dimming, selection, order pins, move arrows, Gate ribbons and the CORE's
 * Hold ring. Tap, hover, zoom, pan, Fit, HUD insets, camera memory and keyboard access match the
 * SVG board.
 */
import {
  memo,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Environment, Lightformer, MapControls, PerformanceMonitor } from "@react-three/drei";
import * as THREE from "three";
import { Maximize2 } from "lucide-react";
import type { HexMapProps, MapPin } from "../map/HexMap.tsx";
import { TONE_COLOR } from "../map/HexMap.tsx";
import {
  buildIsland,
  cliffGeometry,
  outlineGeometry,
  SEA_Y,
  shallowsTexture,
  tileTopGeometry,
  type Island,
} from "./terrain.ts";
import { cliffMaterial, groundMaterial, pavingMaterial, pbr, seaMaterial } from "./materials.ts";
import { labelTexture, medallionTexture } from "./medallion.ts";
import { buildScenery, BANNER_AT, MEDALLION_AT, type MatKey } from "./scenery.ts";
import { bannerTexture, clothGeometry, clothMaterial } from "./banner.ts";
import "./board3d.css";
import { settings } from "./quality.ts";
import { texturesLoaded } from "./materials.ts";

export type Board3DProps = HexMapProps & {
  /** Called once the scene, its textures and the sky have loaded and the first frame is drawn. */
  onReady?: () => void;
  /** The GPU dropped the WebGL context (out of memory, driver reset): the caller steps down. */
  onLost?: () => void;
};

const PIN_COLOR: Record<MapPin["tone"], string> = {
  conquer: "#16a34a",
  attack: "#e11d48",
  fortify: "#1d6fe0",
  reinforce: "#d97706",
  inspect: "#56698f",
  capture: "#7c3aed",
  hold: "#0f766e",
};
const MARK: Record<"open" | "cut" | "closed" | "reach", { fill: string; text: string }> = {
  open: { fill: "#15803d", text: "OPEN" },
  cut: { fill: "#c2410c", text: "CUT OFF" },
  closed: { fill: "#9f1239", text: "CLOSED" },
  reach: { fill: "#1d4ed8", text: "IN REACH" },
};

const reducedMotion = () =>
  typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Commands from the HTML controls to the camera inside the canvas. */
type CamCmd = { kind: "zoom"; f: number } | { kind: "pan"; dx: number; dz: number } | { kind: "fit" };

export const Board3D = memo(function Board3D(props: Board3DProps) {
  const island = useMemo(() => buildIsland(props.layout), [props.layout]);
  const cmd = useRef<CamCmd[]>([]);
  const send = (c: CamCmd) => cmd.current.push(c);
  const ins = props.insets ?? NO_INSETS;
  const q = settings();
  // The pixel ratio starts at the tier's best and drops a step whenever the frame rate does.
  const [dpr, setDpr] = useState(() =>
    Math.min(q.dpr[1], typeof devicePixelRatio === "number" ? devicePixelRatio : 1),
  );
  const onLost = useRef(props.onLost);
  onLost.current = props.onLost;
  const label = (id: number) => {
    if (props.tileLabel) return props.tileLabel(id);
    const t = props.layout.tiles[id]!;
    const ter = props.territories[id]!;
    const owner = ter.owner === null ? "neutral" : (props.seats[ter.owner]?.name ?? "owned");
    return `${t.kind} ${id}, ${owner}, ${ter.troops} troops`;
  };
  // keyboard and screen readers: the highlighted (and selected) territories as real buttons
  const reachable = props.layout.tiles.filter(
    (t) => props.highlight?.ids.has(t.id) || props.selected === t.id,
  );
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = 0.8;
    const pan: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (pan[e.key]) send({ kind: "pan", dx: pan[e.key]![0], dz: pan[e.key]![1] });
    else if (e.key === "+" || e.key === "=") send({ kind: "zoom", f: 0.8 });
    else if (e.key === "-" || e.key === "_") send({ kind: "zoom", f: 1.25 });
    else if (e.key === "0") send({ kind: "fit" });
    else return;
    e.preventDefault();
  };
  return (
    <div
      className="board3d"
      tabIndex={0}
      role="group"
      aria-label="Map. Arrow keys pan, plus and minus zoom, 0 fits the board. Tab moves through the highlighted territories."
      onKeyDown={onKeyDown}
    >
      <Canvas
        shadows={q.shadowMap > 0 ? "soft" : false}
        frameloop={q.fps ? "demand" : "always"}
        dpr={dpr}
        gl={{ antialias: q.antialias, powerPreference: "high-performance" }}
        camera={{ fov: 30, near: 0.3, far: 400 }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = q.envLighting === "none" ? 1.1 : 1.0;
          gl.domElement.addEventListener("webglcontextlost", (e) => {
            e.preventDefault();
            onLost.current?.();
          });
        }}
      >
        {q.fps && <FrameCap fps={q.fps} />}
        <PerformanceMonitor
          // with a frame cap, only a rate well under the cap counts as struggling
          bounds={q.fps ? () => [q.fps! * 0.6, q.fps! * 0.9] : undefined}
          onDecline={() => setDpr((d) => Math.max(q.dpr[0], Math.round((d - 0.25) * 4) / 4))}
          flipflops={3}
        />
        <Suspense fallback={null}>
          <World island={island} cmd={cmd} {...props} />
        </Suspense>
      </Canvas>
      <div className="board3d__a11y">
        {reachable.map((t) => (
          <button key={t.id} type="button" aria-label={label(t.id)} onClick={() => props.onTileTap?.(t.id)} />
        ))}
      </div>
      <div
        className="hexmap__controls"
        style={props.insets ? { right: ins.right + 10, bottom: ins.bottom + 10 } : undefined}
      >
        <button type="button" aria-label="Zoom in" onClick={() => send({ kind: "zoom", f: 0.8 })}>
          +
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => send({ kind: "zoom", f: 1.25 })}>
          −
        </button>
        <button
          type="button"
          aria-label="Fit the whole board"
          title="Fit the whole board (0)"
          className="hexmap__fit"
          onClick={() => send({ kind: "fit" })}
        >
          <Maximize2 size={16} aria-hidden="true" />
          <span>Fit</span>
        </button>
      </div>
    </div>
  );
});

/**
 * Geometry built once per island and kept outside React. While the sky loads, React suspends and
 * discards the scene's memoised values, so building these in useMemo repeated seconds of work.
 */
const islandCache = new WeakMap<Island, Map<string, unknown>>();
function perIsland<T>(island: Island, key: string, make: () => T): T {
  let m = islandCache.get(island);
  if (!m) islandCache.set(island, (m = new Map()));
  if (!m.has(key)) {
    const t0 = performance.now();
    m.set(key, make());
    performance.measure?.(`board3d:build:${key}`, { start: t0, end: performance.now() });
  }
  return m.get(key) as T;
}

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

type WorldProps = Board3DProps & { island: Island; cmd: React.RefObject<CamCmd[]> };

function World(p: WorldProps) {
  const { island } = p;
  return (
    <>
      {settings().envLighting === "hdr" ? (
        <Environment
          files="/textures/3d/sky.hdr"
          background
          backgroundBlurriness={0.03}
          environmentIntensity={0.7}
        />
      ) : (
        <>
          <PlainSky />
          {settings().envLighting === "lite" && (
            // A tiny generated environment: warm sun panel, sky dome and green ground bounce.
            <Environment resolution={64} environmentIntensity={0.7}>
              <color attach="background" args={["#a9cfe8"]} />
              <Lightformer intensity={4} color="#ffd9a8" position={[-20, 19, -12]} scale={[12, 12, 1]} />
              <Lightformer
                intensity={1.2}
                color="#d4e8ff"
                position={[0, 25, 0]}
                rotation-x={Math.PI / 2}
                scale={[60, 60, 1]}
              />
              <Lightformer
                intensity={0.35}
                color="#7c9a58"
                position={[0, -6, 0]}
                rotation-x={-Math.PI / 2}
                scale={[60, 60, 1]}
              />
            </Environment>
          )}
        </>
      )}
      <Sun radius={island.radius} />
      <hemisphereLight args={["#d7ecff", "#4f6a2f", settings().envLighting === "none" ? 1.25 : 0.45]} />
      {settings().envLighting === "none" && <ambientLight color="#fff3e0" intensity={0.9} />}
      <Camera {...p} />
      <Sea island={island} />
      <Land {...p} />
      <Scenery island={island} />
      <Crystal island={island} />
      <Banners {...p} />
      <Medallions {...p} />
      <Overlays {...p} />
      <Ready onReady={p.onReady} />
    </>
  );
}

/**
 * Mounted once every suspended asset above it (the sky) has loaded. Waits for the textures too,
 * then for two drawn frames, so the board fades in complete: nothing pops in afterwards.
 */
function Ready({ onReady }: { onReady?: () => void }) {
  const { gl, scene, camera } = useThree();
  const [loaded, setLoaded] = useState(false);
  const frames = useRef(0);
  const done = useRef(false);
  useEffect(() => {
    let live = true;
    const mark = (n: string) => performance.mark?.(`board3d:${n}`);
    mark("scene");
    void texturesLoaded()
      .then(() => {
        mark("textures");
        // Compile every shader before the first visible frame, in parallel where the browser
        // supports it (KHR_parallel_shader_compile), so the page never freezes while it happens.
        return gl.compileAsync(scene, camera).catch(() => undefined);
      })
      .then(() => {
        mark("compiled");
        if (live) setLoaded(true);
      });
    return () => {
      live = false;
    };
  }, [gl, scene, camera]);
  useFrame(() => {
    if (!loaded || done.current || ++frames.current < 2) return;
    done.current = true;
    performance.mark?.("board3d:ready");
    requestAnimationFrame(() => onReady?.());
  });
  return null;
}

/**
 * Draws a frame `fps` times a second (frameloop "demand"): the sea and banners keep moving while
 * the GPU, battery and the other tabs get a rest. Controls ask for extra frames while panning.
 */
function FrameCap({ fps }: { fps: number }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const id = window.setInterval(() => invalidate(), 1000 / fps);
    return () => window.clearInterval(id);
  }, [invalidate, fps]);
  return null;
}

/** The low tier's sky: the painted sky image behind the board, with no image-based lighting. */
function PlainSky() {
  const { scene } = useThree();
  useEffect(() => {
    const t = new THREE.TextureLoader().load("/textures/sky.webp");
    t.colorSpace = THREE.SRGBColorSpace;
    scene.background = t;
    return () => {
      scene.background = null;
      t.dispose();
    };
  }, [scene]);
  return null;
}

/** Golden-hour sun from the upper left, casting soft shadows across the island. */
function Sun({ radius }: { radius: number }) {
  const ref = useRef<THREE.DirectionalLight>(null);
  const size = settings().shadowMap;
  useLayoutEffect(() => {
    const l = ref.current;
    if (!l) return;
    const c = l.shadow.camera;
    c.left = c.bottom = -radius - 1;
    c.right = c.top = radius + 1;
    c.near = 1;
    c.far = 90;
    c.updateProjectionMatrix();
    l.target.position.set(0, 0, 0);
    l.target.updateMatrixWorld();
  }, [radius]);
  return (
    <directionalLight
      ref={ref}
      position={[-20, 19, -12]}
      intensity={2.3}
      color="#ffd9a8"
      castShadow={size > 0}
      shadow-mapSize={[size || 512, size || 512]}
      shadow-bias={-0.0005}
      shadow-normalBias={0.025}
    />
  );
}

// --- camera ------------------------------------------------------------------------------------

const TILT = (40 * Math.PI) / 180; // camera elevation above the horizon
const CAM_PREFIX = "confluence.cam3d.";

/**
 * The HUD's insets, ignoring changes under 24 px. The HUD's bars change size with what they show
 * (a longer order, the resolution text, a chip appearing); the board shouldn't move for that.
 */
function useSteadyInsets(ins: { top: number; right: number; bottom: number; left: number }) {
  const ref = useRef(ins);
  const r = ref.current;
  if (
    Math.abs(ins.top - r.top) >= 24 ||
    Math.abs(ins.bottom - r.bottom) >= 24 ||
    Math.abs(ins.left - r.left) >= 24 ||
    Math.abs(ins.right - r.right) >= 24
  )
    ref.current = ins;
  return ref.current;
}

function Camera(p: WorldProps) {
  const { camera, size, scene } = useThree();
  const ctl = useRef<ComponentRef<typeof MapControls>>(null);
  const ins = useSteadyInsets(p.insets ?? NO_INSETS);
  const fit = useMemo(() => {
    const persp = camera as THREE.PerspectiveCamera;
    const freeW = Math.max(1, size.width - ins.left - ins.right),
      freeH = Math.max(1, size.height - ins.top - ins.bottom);
    const vfov = (persp.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (freeW / freeH));
    const r = p.island.radius;
    // the board is foreshortened vertically by the tilt
    const dv = (r * Math.sin(TILT) * 1.08) / Math.tan(vfov / 2) + r * Math.cos(TILT);
    const dh = (r * 1.02) / Math.tan(hfov / 2);
    const fill = Math.max(size.width / freeW, size.height / freeH);
    // the near edge of a tilted board looks wider than its middle, so the width needs more room
    return Math.max(dv * 0.9, dh * 1.12) * Math.min(fill, 1.6) ** 0.15;
  }, [camera, size, ins.left, ins.right, ins.top, ins.bottom, p.island.radius]);
  const tdx = (ins.left - ins.right) / 2,
    tdy = (ins.top - ins.bottom) / 2;

  // distance haze, scaled to the view: the island stays crisp and the far sea fades into the sky
  useLayoutEffect(() => {
    scene.fog = new THREE.Fog("#cfe0ea", fit * 1.15, fit * 3.2);
  }, [scene, fit]);

  /**
   * What the camera shows now. When the view changes (HUD insets, window size, a phone's address
   * bar) these ease towards the new fit and centre over a few frames instead of jumping.
   */
  const live = useRef<{ fit: number; dx: number; dy: number } | null>(null);
  const offset = (dx: number, dy: number) => {
    const persp = camera as THREE.PerspectiveCamera;
    if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01)
      persp.setViewOffset(size.width, size.height, -dx, -dy, size.width, size.height);
    else persp.clearViewOffset();
    persp.updateProjectionMatrix();
  };
  const place = (tx: number, tz: number, d: number) => {
    camera.position.set(tx, Math.sin(TILT) * d, tz + Math.cos(TILT) * d);
    camera.lookAt(tx, 0, tz);
    ctl.current?.target.set(tx, 0, tz);
    ctl.current?.update();
  };
  const bounds = (f: number) => {
    if (!ctl.current) return;
    ctl.current.minDistance = f * 0.28;
    ctl.current.maxDistance = f * 1.15;
  };
  // First placement: the remembered view, or the whole board.
  useLayoutEffect(() => {
    if (live.current) return;
    live.current = { fit, dx: tdx, dy: tdy };
    offset(tdx, tdy);
    bounds(fit);
    const saved = readCam(p.cameraKey);
    if (saved) place(saved.x, saved.z, saved.k * fit);
    else place(0, 0, fit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A resize resets the projection's full size: re-apply the current offset at once.
  useLayoutEffect(() => {
    if (live.current) offset(live.current.dx, live.current.dy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.width, size.height]);

  const dist = () => (ctl.current ? camera.position.distanceTo(ctl.current.target) : fit);
  const remember = () => {
    const t = ctl.current?.target;
    const a = live.current;
    if (t && a) writeCam(p.cameraKey, { x: t.x, z: t.z, k: dist() / a.fit });
  };
  useFrame((_, delta) => {
    const a = live.current;
    const c = ctl.current;
    if (!a || !c) return;
    const k = 1 - Math.exp(-Math.min(delta, 0.1) * 7);
    if (a.fit !== fit) {
      const ratio = dist() / a.fit;
      a.fit = Math.abs(fit - a.fit) < fit * 0.002 ? fit : a.fit + (fit - a.fit) * k;
      bounds(Math.max(a.fit, fit));
      c.minDistance = Math.min(a.fit, fit) * 0.28;
      place(c.target.x, c.target.z, ratio * a.fit);
      if (a.fit === fit) bounds(fit);
    }
    if (a.dx !== tdx || a.dy !== tdy) {
      const near = Math.abs(tdx - a.dx) < 0.5 && Math.abs(tdy - a.dy) < 0.5;
      a.dx = near ? tdx : a.dx + (tdx - a.dx) * k;
      a.dy = near ? tdy : a.dy + (tdy - a.dy) * k;
      offset(a.dx, a.dy);
    }
    const q = p.cmd.current;
    if (!q?.length) return;
    const t = c.target;
    for (const cm of q.splice(0)) {
      if (cm.kind === "fit") {
        place(0, 0, a.fit);
        writeCam(p.cameraKey, null);
      } else if (cm.kind === "zoom")
        place(t.x, t.z, Math.min(a.fit * 1.15, Math.max(a.fit * 0.28, dist() * cm.f)));
      else place(t.x + cm.dx, t.z + cm.dz, dist());
    }
    remember();
  });

  return (
    <MapControls
      ref={ctl}
      makeDefault
      enableRotate={false}
      enableDamping
      dampingFactor={0.12}
      screenSpacePanning={false}
      onEnd={remember}
      onChange={() => {
        // keep the island in view: the target never leaves the board
        const t = ctl.current?.target;
        if (!t) return;
        const max = p.island.radius * 0.8;
        const l = Math.hypot(t.x, t.z);
        if (l > max) {
          const k = max / l;
          const dx = t.x * k - t.x,
            dz = t.z * k - t.z;
          t.x += dx;
          t.z += dz;
          camera.position.x += dx;
          camera.position.z += dz;
        }
        t.y = 0;
      }}
    />
  );
}

function readCam(key: string | undefined): { x: number; z: number; k: number } | null {
  if (!key || typeof sessionStorage === "undefined") return null;
  try {
    const v = JSON.parse(sessionStorage.getItem(CAM_PREFIX + key) ?? "null") as Record<
      string,
      unknown
    > | null;
    if (v && [v.x, v.z, v.k].every((n) => typeof n === "number" && Number.isFinite(n)))
      return v as { x: number; z: number; k: number };
  } catch {
    /* storage unavailable or corrupt: fit instead */
  }
  return null;
}
function writeCam(key: string | undefined, v: { x: number; z: number; k: number } | null) {
  if (!key || typeof sessionStorage === "undefined") return;
  try {
    if (v) sessionStorage.setItem(CAM_PREFIX + key, JSON.stringify(v));
    else sessionStorage.removeItem(CAM_PREFIX + key);
  } catch {
    /* storage unavailable: the view just isn't remembered */
  }
}

// --- sea ---------------------------------------------------------------------------------------

function Sea({ island }: { island: Island }) {
  const mat = useMemo(seaMaterial, []);
  const res = settings().tier === "high" ? 1024 : 512;
  const { shallow, surf } = perIsland(island, "sea", () => ({
    shallow: shallowsTexture(island, res, 1.4, 1.2),
    surf: shallowsTexture(island, res, 0.18, 1.05),
  }));
  const still = useMemo(reducedMotion, []);
  useFrame((_, dt) => {
    const n = mat.normalMap;
    if (n && !still) {
      n.offset.x += dt * 0.006;
      n.offset.y += dt * 0.004;
    }
  });
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={SEA_Y} material={mat} receiveShadow>
        <planeGeometry args={[400, 400]} />
      </mesh>
      {/* turquoise shallows fading out to deep water */}
      <mesh rotation-x={-Math.PI / 2} position-y={SEA_Y + 0.004} renderOrder={1}>
        <planeGeometry args={[shallow.extent, shallow.extent]} />
        <meshBasicMaterial
          color="#36c2bd"
          alphaMap={shallow.tex}
          transparent
          opacity={0.6}
          depthWrite={false}
        />
      </mesh>
      {/* surf where the cliffs meet the sea */}
      <mesh rotation-x={-Math.PI / 2} position-y={SEA_Y + 0.008} renderOrder={2}>
        <planeGeometry args={[surf.extent, surf.extent]} />
        <meshBasicMaterial
          color="#f4fbff"
          alphaMap={surf.tex}
          transparent
          opacity={0.55}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

// --- land, outlines and gameplay tints ---------------------------------------------------------

function Land(p: WorldProps) {
  const { island, layout, territories, seats } = p;
  const ground = useMemo(groundMaterial, []);
  const paving = useMemo(pavingMaterial, []);
  const cliffs = useMemo(cliffMaterial, []);
  const cliffGeo = perIsland(island, "cliffs", () => cliffGeometry(island));
  const tops = perIsland(island, "tops", () => layout.tiles.map((t) => tileTopGeometry(island, t)));
  const outlines = perIsland(island, "outlines", () => ({
    owned: layout.tiles.map((t) => outlineGeometry(island, t, 0.95, 0.075, 0.03)),
    kerb: layout.tiles.map((t) => outlineGeometry(island, t, 1, 0.022, 0.012)),
    lit: layout.tiles.map((t) => outlineGeometry(island, t, 0.9, 0.1, 0.05)),
    fill: layout.tiles.map((t) => tileTopGeometry(island, t, 4, 0.03)),
  }));
  // Keyed on the seats' looks, not the array: every server message brings a new seats array.
  const seatKey = seats.map((s) => `${s.color}|${s.faded ? 1 : 0}`).join(",");
  const ownerMats = useMemo(
    () =>
      seats.map(
        (s) =>
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(s.color),
            emissive: new THREE.Color(s.color),
            emissiveIntensity: s.faded ? 0.05 : 0.55,
            roughness: 0.4,
            metalness: 0.25,
            side: THREE.DoubleSide,
            transparent: !!s.faded,
            opacity: s.faded ? 0.5 : 1,
            polygonOffset: true,
            polygonOffsetFactor: -2,
          }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seatKey],
  );
  useEffect(() => () => ownerMats.forEach((m) => m.dispose()), [ownerMats]);
  const kerbMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#e8dcc0",
        roughness: 0.9,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    [],
  );
  const lit = p.highlight;
  const litTone = lit?.tone ?? null;
  const litMat = useMemo(() => {
    const c = new THREE.Color(litTone ? TONE_COLOR[litTone] : "#fff");
    const base = { side: THREE.DoubleSide, depthWrite: false, transparent: true } as const;
    return {
      line: new THREE.MeshBasicMaterial({ ...base, color: c, toneMapped: false }),
      fill: new THREE.MeshBasicMaterial({ ...base, color: c, opacity: 0.28 }),
      dim: new THREE.MeshBasicMaterial({ ...base, color: "#0b1620", opacity: 0.42 }),
      sel: new THREE.MeshBasicMaterial({ ...base, color: "#ffffff", toneMapped: false }),
    };
  }, [litTone]);
  useEffect(() => () => Object.values(litMat).forEach((m) => m.dispose()), [litMat]);

  const tap = (id: number) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 6) return; // a drag, not a tap
    p.onTileTap?.(id);
  };

  return (
    <group>
      <mesh geometry={cliffGeo} material={cliffs} castShadow receiveShadow />
      {layout.tiles.map((t) => {
        const own = territories[t.id]?.owner ?? null;
        const isLit = !!lit?.ids.has(t.id);
        const dim = p.dimOthers && lit && !isLit && p.selected !== t.id;
        const paved = t.kind === "gate" || t.kind === "core";
        return (
          <group key={t.id}>
            <mesh
              geometry={tops[t.id]}
              material={paved ? paving : ground}
              receiveShadow
              onClick={tap(t.id)}
              onPointerOver={(e) => {
                e.stopPropagation();
                p.onTileHover?.(t.id);
                if (p.onTileTap) document.body.style.cursor = "pointer";
              }}
              onPointerOut={() => {
                p.onTileHover?.(null);
                document.body.style.cursor = "";
              }}
            />
            <mesh geometry={outlines.kerb[t.id]} material={kerbMat} renderOrder={3} />
            {own != null && ownerMats[own] && (
              <mesh geometry={outlines.owned[t.id]} material={ownerMats[own]} renderOrder={4} />
            )}
            {isLit && <mesh geometry={outlines.fill[t.id]} material={litMat.fill} renderOrder={5} />}
            {isLit && <mesh geometry={outlines.lit[t.id]} material={litMat.line} renderOrder={6} />}
            {dim && <mesh geometry={outlines.fill[t.id]} material={litMat.dim} renderOrder={5} />}
            {p.selected === t.id && (
              <mesh geometry={outlines.lit[t.id]} material={litMat.sel} renderOrder={7} />
            )}
          </group>
        );
      })}
    </group>
  );
}

// --- architecture and nature -------------------------------------------------------------------

function sceneryMaterials(): Record<MatKey, THREE.Material> {
  const v = { vertexColors: true } as const;
  const leaf = (color: string) => {
    const m = pbr("foliage", { ...v, color: new THREE.Color(color), roughness: 0.95 }, 1);
    m.normalScale.set(1.6, 1.6);
    return m;
  };
  return {
    plaster: pbr("plaster", { ...v, roughness: 0.95 }),
    roof: pbr("roof", { ...v, color: new THREE.Color("#f0b89a") }),
    marble: pbr("marble", { ...v, color: new THREE.Color("#fbf6ee"), roughness: 0.5 }),
    stone: pbr("sandstone", { ...v, color: new THREE.Color("#f2e6cf") }),
    blocks: pbr("blocks", { ...v, color: new THREE.Color("#efe2c8") }),
    foliage: leaf("#b8d48a"),
    pine: leaf("#7fa453"),
    cypress: leaf("#4f7339"),
    vine: leaf("#8fb35a"),
    bark: pbr("bark", v),
    rock: pbr("rock", { ...v, color: new THREE.Color("#cfc3b2") }),
    sand: pbr("sand", v),
  };
}

function Scenery({ island }: { island: Island }) {
  const geos = perIsland(island, "scenery", () => buildScenery(island));
  const mats = useMemo(sceneryMaterials, []);
  return (
    <group>
      {[...geos].map(([k, g]) => (
        <mesh key={k} geometry={g} material={mats[k]} castShadow receiveShadow />
      ))}
    </group>
  );
}

/** The CORE's crystal, turning slowly above the rotunda's dome. */
function Crystal({ island }: { island: Island }) {
  const ref = useRef<THREE.Mesh>(null);
  const [cx, cz] = island.centers[island.layout.coreId]!;
  const y = island.height(cx, cz) + 1.38;
  const still = useMemo(reducedMotion, []);
  useFrame(({ clock }) => {
    if (!ref.current || still) return;
    ref.current.rotation.y = clock.elapsedTime * 0.5;
    ref.current.position.y = y + Math.sin(clock.elapsedTime * 1.3) * 0.04;
  });
  return (
    <group>
      <mesh ref={ref} position={[cx, y, cz]} scale={[0.17, 0.32, 0.17]} castShadow>
        <octahedronGeometry args={[1, 0]} />
        <meshPhysicalMaterial
          color="#7fd3ff"
          emissive="#2d8cff"
          emissiveIntensity={0.9}
          roughness={0.05}
          metalness={0.1}
          clearcoat={1}
          transparent
          opacity={0.92}
        />
      </mesh>
      <pointLight position={[cx, y, cz]} color="#7fc4ff" intensity={1.4} distance={3} />
    </group>
  );
}

// --- faction standards -------------------------------------------------------------------------

function Banners(p: WorldProps) {
  const { island, layout, territories, seats } = p;
  const pole = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#a8782c", metalness: 0.85, roughness: 0.35 }),
    [],
  );
  const finial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#f2cf6b", metalness: 1, roughness: 0.2 }),
    [],
  );
  const mats = useRef(new Map<string, THREE.MeshStandardMaterial>());
  const still = useMemo(reducedMotion, []);
  const matFor = (key: string, seat: (typeof seats)[number], phase: number) => {
    let m = mats.current.get(key);
    if (!m) {
      m = clothMaterial(bannerTexture(seat.emblem, seat.color, seat.deep), phase);
      mats.current.set(key, m);
    }
    return m;
  };
  useFrame(({ clock }) => {
    if (still) return;
    for (const m of mats.current.values())
      (m.userData.uniforms as { uTime: { value: number } }).uTime.value = clock.elapsedTime;
  });
  const small = useMemo(() => clothGeometry(0.22, 0.32), []);
  const big = useMemo(() => clothGeometry(0.42, 0.62), []);
  return (
    <group>
      {layout.tiles.map((t) => {
        const own = territories[t.id]?.owner;
        if (own == null || t.kind === "core") return null;
        const seat = seats[own];
        if (!seat || seat.faded) return null;
        const home = t.kind === "home";
        const [cx, cz] = island.centers[t.id]!;
        const [u, v] = home ? [-0.02, -0.1] : BANNER_AT;
        const x = cx + u,
          z = cz + v;
        const h = home ? 1.05 : 0.55;
        const y = island.height(x, z) + (home ? 0.14 : 0);
        const phase = t.id * 1.7;
        return (
          <group key={t.id} position={[x, y, z]} rotation-y={-0.35}>
            <mesh material={pole} castShadow position-y={h / 2}>
              <cylinderGeometry args={[0.011, 0.014, h, 6]} />
            </mesh>
            <mesh material={finial} position-y={h + 0.025}>
              <sphereGeometry args={[home ? 0.04 : 0.025, 10, 8]} />
            </mesh>
            <mesh material={pole} position={[home ? 0.21 : 0.11, h - 0.02, 0]} rotation-z={Math.PI / 2}>
              <cylinderGeometry args={[0.007, 0.007, home ? 0.46 : 0.25, 5]} />
            </mesh>
            <mesh
              geometry={home ? big : small}
              material={matFor(`${seat.emblem}|${seat.color}|${home ? "b" : "s"}|${t.id % 5}`, seat, phase)}
              position={[0.008, h - 0.03, 0]}
              castShadow
            />
          </group>
        );
      })}
      <CoreStandard {...p} pole={pole} finial={finial} matFor={matFor} />
    </group>
  );
}

/**
 * The CORE holder's standard: a tall pole planted beside the rotunda with a large waving banner in
 * the holder's flag, seen by every player from the default camera. It changes hands the moment the
 * CORE does and is taken down when the CORE is empty. Drawn from the server's territories alone.
 */
function CoreStandard(
  p: WorldProps & {
    pole: THREE.Material;
    finial: THREE.Material;
    matFor: (key: string, seat: WorldProps["seats"][number], phase: number) => THREE.Material;
  },
) {
  const { island, layout, territories, seats } = p;
  const geo = useMemo(() => clothGeometry(0.62, 0.92), []);
  const own = territories[layout.coreId]?.owner;
  const seat = own == null ? undefined : seats[own];
  if (!seat) return null;
  const [cx, cz] = island.centers[layout.coreId]!;
  const x = cx - 0.62,
    z = cz + 0.5;
  const y = island.height(x, z);
  const h = 2.25;
  return (
    <group position={[x, y, z]} rotation-y={-0.35}>
      <mesh material={p.pole} castShadow position-y={h / 2}>
        <cylinderGeometry args={[0.02, 0.026, h, 8]} />
      </mesh>
      <mesh material={p.finial} position-y={h + 0.05}>
        <sphereGeometry args={[0.06, 12, 10]} />
      </mesh>
      <mesh material={p.pole} position={[0.3, h - 0.03, 0]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.011, 0.011, 0.66, 6]} />
      </mesh>
      <mesh
        geometry={geo}
        material={p.matFor(`${seat.emblem}|${seat.color}|core`, seat, 0.4)}
        position={[0.012, h - 0.05, 0]}
        castShadow
      />
    </group>
  );
}

// --- medallions --------------------------------------------------------------------------------

/** Each territory's troop count on a bronze medallion that always faces the camera. */
function Medallions(p: WorldProps) {
  const { island, layout, territories, seats } = p;
  return (
    <group>
      {layout.tiles.map((t) => {
        const tr = territories[t.id];
        const isCore = t.kind === "core";
        if (!tr || (tr.troops <= 0 && !isCore)) return null;
        const [cx, cz] = island.centers[t.id]!;
        const [u, v] = isCore ? [0.55, 0.75] : MEDALLION_AT;
        const x = cx + u,
          z = cz + v;
        const y = island.height(x, z) + 0.3 + (p.selected === t.id ? 0.08 : 0);
        const seat = tr.owner != null ? seats[tr.owner] : null;
        const map = medallionTexture(tr.troops, seat?.color ?? "#5b6b86", seat?.deep ?? "#2c3a55");
        const s = isCore ? 0.6 : 0.5;
        return (
          <sprite key={t.id} position={[x, y, z]} scale={[s, s, s]} renderOrder={20}>
            <spriteMaterial map={map} depthTest={false} transparent toneMapped={false} />
          </sprite>
        );
      })}
    </group>
  );
}

// --- gameplay overlays: pins, arrows, Gate ribbons, CORE hold --------------------------------

function useStage(stage: number | undefined) {
  const [on, setOn] = useState(stage === undefined);
  useEffect(() => {
    if (stage === undefined) return;
    const id = window.setTimeout(() => setOn(true), reducedMotion() ? 0 : 300 + stage * 1100);
    return () => window.clearTimeout(id);
  }, [stage]);
  return on;
}

function Overlays(p: WorldProps) {
  const { island, layout } = p;
  return (
    <group>
      {p.arrows?.map((a, i) => (
        <Arrow3D key={`a${i}`} island={island} {...a} />
      ))}
      {p.pins?.map((pin, i) => {
        const same = p.pins!.slice(0, i).filter((q) => q.id === pin.id).length;
        return <Pin3D key={`p${i}`} island={island} pin={pin} slot={same} />;
      })}
      {layout.tiles.map((t) => {
        if (t.kind !== "gate") return null;
        const mark = p.gateMarks?.get(t.id);
        if (!mark || mark === "none") return null;
        const [cx, cz] = island.centers[t.id]!;
        const st = MARK[mark];
        return (
          <sprite
            key={`g${t.id}`}
            position={[cx, island.height(cx, cz) + 0.62, cz]}
            scale={[0.72, 0.18, 1]}
            renderOrder={21}
          >
            <spriteMaterial
              map={labelTexture(st.text, st.fill)}
              depthTest={false}
              transparent
              toneMapped={false}
            />
          </sprite>
        );
      })}
      {p.coreHold && (
        <HoldRing
          island={island}
          hold={p.coreHold.hold}
          color={p.seats[p.coreHold.seat]?.color ?? "#0f766e"}
        />
      )}
    </group>
  );
}

function Pin3D({ island, pin, slot }: { island: Island; pin: MapPin; slot: number }) {
  const on = useStage(pin.stage);
  const [cx, cz] = island.centers[pin.id]!;
  const x = cx - 0.4 + slot * 0.3,
    z = cz - 0.5;
  if (!on) return null;
  return (
    <sprite
      position={[x, island.height(x, z) + 0.55, z]}
      scale={[0.3 + Math.max(0, pin.text.length - 2) * 0.08, 0.3, 1]}
      renderOrder={22}
    >
      <spriteMaterial
        map={labelTexture(pin.text, PIN_COLOR[pin.tone], true)}
        depthTest={false}
        transparent
        toneMapped={false}
      />
    </sprite>
  );
}

function Arrow3D(a: { island: Island } & NonNullable<HexMapProps["arrows"]>[number]) {
  const on = useStage(a.stage);
  const { island } = a;
  const geo = useMemo(() => {
    const [x0, z0] = island.centers[a.from]!;
    const [x1, z1] = island.centers[a.to]!;
    const p0 = new THREE.Vector3(x0, island.height(x0, z0) + 0.12, z0);
    const p1 = new THREE.Vector3(x1, island.height(x1, z1) + 0.12, z1);
    const dir = p1.clone().sub(p0);
    const len = dir.length();
    const end = p0.clone().add(dir.clone().multiplyScalar((len - 0.28) / len));
    const mid = p0
      .clone()
      .lerp(end, 0.5)
      .add(new THREE.Vector3(0, 0.25 + len * 0.12, 0));
    const curve = new THREE.QuadraticBezierCurve3(p0, mid, end);
    const tube = new THREE.TubeGeometry(curve, 24, 0.035, 8, false);
    const tangent = curve.getTangent(1);
    const head = new THREE.ConeGeometry(0.09, 0.22, 12);
    head.translate(0, 0.11, 0);
    head.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent));
    head.translate(end.x, end.y, end.z);
    return { tube, head };
  }, [island, a.from, a.to]);
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(a.color ?? TONE_COLOR[a.tone]),
        toneMapped: false,
        depthTest: false,
        transparent: true,
        opacity: 0.95,
      }),
    [a.color, a.tone],
  );
  if (!on) return null;
  return (
    <group renderOrder={19}>
      <mesh geometry={geo.tube} material={mat} renderOrder={19} />
      <mesh geometry={geo.head} material={mat} renderOrder={19} />
    </group>
  );
}

function HoldRing({ island, hold, color }: { island: Island; hold: number; color: string }) {
  const [cx, cz] = island.centers[island.layout.coreId]!;
  const y = island.height(cx, cz) + 0.03;
  return (
    <group position={[cx, y, cz]}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} rotation-x={-Math.PI / 2} rotation-z={(i * 2 * Math.PI) / 3 + 0.08} renderOrder={8}>
          <ringGeometry args={[0.92, 1.0, 32, 1, 0, (2 * Math.PI) / 3 - 0.16]} />
          <meshBasicMaterial
            color={i < hold ? color : "#ffffff"}
            transparent
            opacity={i < hold ? 0.95 : 0.35}
            toneMapped={false}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}
