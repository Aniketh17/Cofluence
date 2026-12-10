/**
 * The interactive hex map: a bright floating-island world drawn in SVG.
 *
 * Rendering only: it receives the board state and display hints and reports taps.
 * It never decides what is legal; the caller passes in the highlights computed by the domain
 * rules, so what a player sees always matches what the server will accept.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { EmblemId } from "../../domain/constants.ts";
import { add, hexKey } from "../../domain/hex/coords.ts";
import type { BoardLayout, BoardTile } from "../../domain/hex/layout.ts";
import type { Territory } from "../../domain/conquest/targets.ts";
import { Maximize2 } from "lucide-react";
import { EmblemShape } from "../components/Emblem.tsx";
import { shade } from "../board/iso.tsx";
import {
  DEPTH,
  EDGE_DIRS,
  HEX,
  INNER,
  SQUASH,
  center,
  corners,
  lerp,
  noise,
  pts,
  type Pt,
} from "./geometry.ts";
import {
  CoreSpire,
  Facility,
  GateArch,
  GateRibbon,
  HomeKeep,
  TerrainDetail,
  type GateMark,
} from "./TileArt.tsx";

export type { GateMark } from "./TileArt.tsx";
import "./map.css";

export interface SeatStyle {
  name: string;
  color: string;
  deep: string;
  soft: string;
  emblem: EmblemId;
  /** A departed player's colours: their abandoned Home Base is drawn washed out. */
  faded?: boolean;
}

export type HighlightTone = "conquer" | "attack" | "fortify" | "reinforce" | "inspect";

export const TONE_COLOR: Record<HighlightTone, string> = {
  conquer: "#22c55e",
  attack: "#f43f5e",
  fortify: "#2f8bff",
  reinforce: "#f59e0b",
  inspect: "#ffffff",
};

export interface MapPin {
  id: number;
  text: string;
  tone: HighlightTone | "capture" | "hold";
  /** Resolution replay step (0, 1, 2): later steps appear later. */
  stage?: number;
}

export interface MapArrow {
  from: number;
  to: number;
  tone: HighlightTone;
  label?: string;
  /** Draw in this colour instead of the tone's (a faction's colour in the replay). */
  color?: string;
  /** Resolution replay step (0, 1, 2): later steps appear later. */
  stage?: number;
  /** Troops travelling along the arrow, shown as a token that moves once (replay only). */
  troops?: number;
}

const PIN_COLOR: Record<MapPin["tone"], string> = {
  conquer: "#16a34a",
  attack: "#e11d48",
  fortify: "#1d6fe0",
  reinforce: "#d97706",
  inspect: "#56698f",
  capture: "#7c3aed",
  hold: "#0f766e",
};

export interface HexMapProps {
  layout: BoardLayout;
  territories: readonly Territory[];
  seats: readonly SeatStyle[];
  fortified?: ReadonlySet<number>;
  /** Tiles to light up as valid choices, in the tone of the selected command. */
  highlight?: { ids: ReadonlySet<number>; tone: HighlightTone } | null;
  /** When a command is active, everything not highlighted is washed out. */
  dimOthers?: boolean;
  selected?: number | null;
  /** Secondary emphasis: neighbours of the selected tile, or the chosen source. */
  marked?: ReadonlySet<number>;
  /** Optional region tint per tile (seat or null), for the fairness view. */
  regions?: readonly (number | null)[] | null;
  coreHold?: { seat: number; hold: number } | null;
  /**
   * What each Gate means for the viewing player (open, cut off, closed to them, in reach), shown
   * as a ribbon on the Gate itself. Omit for spectators and decorative maps.
   */
  gateMarks?: ReadonlyMap<number, GateMark> | null;
  /** @deprecated The map always opens on Fit (FINAL LOCK §7); kept so older callers compile. */
  focusSeat?: number | null;
  /**
   * Remember the player's own pan and zoom under this key for the browser tab (sessionStorage),
   * and keep it across resizes and rotation. Without a key the map always fits the board.
   */
  cameraKey?: string;
  /**
   * Screen space covered by floating controls (px). Fit frames the board inside the rest, so the
   * HUD never hides a tile at the default view; the map still draws (and pans) underneath.
   */
  insets?: { top: number; right: number; bottom: number; left: number };
  showIds?: boolean;
  /** Small labelled markers drawn above tiles (e.g. the player's numbered orders). */
  pins?: readonly MapPin[];
  /** Arrows from one tile to another (e.g. planned moves, or last turn's attacks). */
  arrows?: readonly MapArrow[];
  onTileTap?: (id: number) => void;
  onTileHover?: (id: number | null) => void;
  /** Accessible name of a tile, for screen readers and keyboard users. */
  tileLabel?: (id: number) => string;
}

// --- camera ----------------------------------------------------------------------------------

interface Cam {
  x: number;
  y: number;
  k: number;
}

function useSize(ref: React.RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const r = e!.contentRect;
      setSize({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

export const HexMap = memo(function HexMap(props: HexMapProps) {
  const { layout, territories, seats } = props;
  const wrap = useRef<HTMLDivElement>(null);
  const size = useSize(wrap);

  const centers = useMemo(() => layout.tiles.map((t) => center(t.hex)), [layout]);
  const bounds = useMemo(() => {
    const xs = centers.map((c) => c[0]);
    const ys = centers.map((c) => c[1]);
    // Tight framing: enough room above for the standards, below for the cliffs.
    const pad = HEX * 1.15;
    return {
      x0: Math.min(...xs) - pad,
      x1: Math.max(...xs) + pad,
      y0: Math.min(...ys) - HEX * 2.1,
      y1: Math.max(...ys) + HEX * 1.1 + DEPTH,
    };
  }, [centers]);

  const ins = props.insets ?? NO_INSETS;
  const free = useMemo(
    () => ({
      w: Math.max(80, size.w - ins.left - ins.right),
      h: Math.max(80, size.h - ins.top - ins.bottom),
      cx: ins.left + Math.max(80, size.w - ins.left - ins.right) / 2,
      cy: ins.top + Math.max(80, size.h - ins.top - ins.bottom) / 2,
    }),
    [size, ins.top, ins.right, ins.bottom, ins.left],
  );
  const fitK = useMemo(() => {
    if (!size.w || !size.h) return 1;
    return Math.min(free.w / (bounds.x1 - bounds.x0), free.h / (bounds.y1 - bounds.y0)) * 0.98;
  }, [size, free, bounds]);

  const [cam, setCam] = useState<Cam | null>(null);
  /** The player's own view, relative to the board (centre in board units, zoom × Fit); null = Fit. */
  const rel = useRef<{ cx: number; cy: number; z: number } | null>(readCam(props.cameraKey));
  const userMoved = useRef(false);
  const fit = useCallback(() => {
    rel.current = null;
    userMoved.current = false;
    writeCam(props.cameraKey, null);
    setCam({
      k: fitK,
      x: free.cx - ((bounds.x0 + bounds.x1) / 2) * fitK,
      y: free.cy - ((bounds.y0 + bounds.y1) / 2) * fitK,
    });
  }, [fitK, free, bounds, props.cameraKey]);

  // The map opens on Fit (FINAL LOCK §7). A view the player chose is kept across resizes and
  // rotation, relative to the board, and restored when they come back in the same tab.
  useEffect(() => {
    if (!size.w) return;
    const r = rel.current;
    if (r) {
      const k = fitK * r.z;
      setCam({ k, x: free.cx - r.cx * k, y: free.cy - r.cy * k });
    } else fit();
    // re-frame when the board, viewport or HUD changes, not on every highlight
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, size.w, size.h, free.cx, free.cy, free.w, free.h]);

  // Record the view after the player pans or zooms.
  useEffect(() => {
    if (!cam || !userMoved.current || !size.w) return;
    rel.current = { cx: (free.cx - cam.x) / cam.k, cy: (free.cy - cam.y) / cam.k, z: cam.k / fitK };
    const id = window.setTimeout(() => writeCam(props.cameraKey, rel.current), 250);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam]);

  const clampK = (k: number) => Math.min(Math.max(k, fitK * 0.7), fitK * 4.5);

  const zoomAt = useCallback(
    (sx: number, sy: number, factor: number) => {
      userMoved.current = true;
      setCam((c) => {
        if (!c) return c;
        const k = clampK(c.k * factor);
        const f = k / c.k;
        return { k, x: sx - (sx - c.x) * f, y: sy - (sy - c.y) * f };
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fitK],
  );

  // Pointer handling: drag to pan, pinch to zoom; a short tap still reaches the tile.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ moved: boolean; pinch: number | null }>({ moved: false, pinch: null });

  const onPointerDown = (e: React.PointerEvent) => {
    // No pointer capture yet: capturing on press would retarget the click away from the tile.
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) drag.current = { moved: false, pinch: null };
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      drag.current.pinch = Math.hypot(a!.x - b!.x, a!.y - b!.y);
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, cur);
    if (pointers.current.size === 2 && drag.current.pinch) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      const rect = wrap.current!.getBoundingClientRect();
      zoomAt((a!.x + b!.x) / 2 - rect.left, (a!.y + b!.y) / 2 - rect.top, d / drag.current.pinch);
      drag.current.pinch = d;
      drag.current.moved = true;
      return;
    }
    const dx = cur.x - prev.x;
    const dy = cur.y - prev.y;
    if (!drag.current.moved && Math.hypot(dx, dy) < 3) return;
    if (!drag.current.moved) (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drag.current.moved = true;
    userMoved.current = true;
    setCam((c) => (c ? { ...c, x: c.x + dx, y: c.y + dy } : c));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) drag.current.pinch = null;
  };
  const onWheel = (e: React.WheelEvent) => {
    const rect = wrap.current!.getBoundingClientRect();
    zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * 0.0015));
  };

  // Token animations are skipped for players who ask for reduced motion.
  const [motion] = useState(
    () => typeof window === "undefined" || !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );

  const tap = useCallback(
    (id: number) => {
      if (drag.current.moved) return;
      props.onTileTap?.(id);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.onTileTap],
  );

  // Draw order: back (top of screen) to front.
  const order = useMemo(
    () =>
      [...layout.tiles].sort(
        (a, b) => centers[a.id]![1] - centers[b.id]![1] || centers[a.id]![0] - centers[b.id]![0],
      ),
    [layout, centers],
  );
  const present = useMemo(() => new Set(layout.tiles.map((t) => hexKey(t.hex))), [layout]);
  const idByKey = useMemo(() => new Map(layout.tiles.map((t) => [hexKey(t.hex), t.id])), [layout]);

  const ownerAt = (t: BoardTile, dir: number): number | null | undefined => {
    const id = idByKey.get(hexKey(add(t.hex, EDGE_DIRS[dir]!)));
    if (id === undefined || id === layout.coreId) return undefined;
    return territories[id]!.owner;
  };

  // Keyboard: arrows pan, + and − zoom, 0 fits the board. Tab reaches the highlighted tiles.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== wrap.current) return;
    const step = 60;
    const pan: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    if (pan[e.key]) {
      const [dx, dy] = pan[e.key]!;
      userMoved.current = true;
      setCam((c) => (c ? { ...c, x: c.x + dx, y: c.y + dy } : c));
    } else if (e.key === "+" || e.key === "=") zoomAt(size.w / 2, size.h / 2, 1.25);
    else if (e.key === "-" || e.key === "_") zoomAt(size.w / 2, size.h / 2, 0.8);
    else if (e.key === "0") fit();
    else return;
    e.preventDefault();
  };

  /** The faction engraved on a Gate's plaque: its original region (null for a Free Gate). */
  const gateOriginStyle = (id: number): SeatStyle | null => {
    const i = layout.gates.indexOf(id);
    if (i < 0) return null;
    const o = layout.gateOrigin[i];
    return o === null || o === undefined ? null : (seats[o] ?? null);
  };

  const label = (t: BoardTile): string => {
    if (props.tileLabel) return props.tileLabel(t.id);
    const ter = territories[t.id]!;
    const owner = ter.owner === null ? "neutral" : (seats[ter.owner]?.name ?? "owned");
    return `${t.kind} ${t.id}, ${owner}, ${ter.troops} troops`;
  };

  return (
    <div
      ref={wrap}
      className="hexmap"
      tabIndex={0}
      role="group"
      aria-label="Map. Arrow keys pan, plus and minus zoom, 0 fits the board. Tab moves through the highlighted territories."
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
    >
      <div className="hexmap__water" aria-hidden="true" />
      <div className="hexmap__clouds" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <svg
        className="hexmap__svg"
        width="100%"
        height="100%"
        aria-hidden={props.onTileTap ? undefined : true}
      >
        <MapDefs />
        {cam && (
          <g transform={`translate(${cam.x.toFixed(1)} ${cam.y.toFixed(1)}) scale(${cam.k.toFixed(4)})`}>
            <Sea layout={layout} centers={centers} bounds={bounds} motion={motion} />
            {/* soft shadows of the floating land on the water */}
            <g opacity={0.22} filter="url(#mapBlur)">
              {layout.tiles.map((t) => {
                const [cx, cy] = centers[t.id]!;
                return (
                  <polygon
                    key={t.id}
                    points={pts(corners(cx + 6, cy + DEPTH + 26, HEX * (t.kind === "core" ? 1.2 : 1.02)))}
                    fill="#0a5f73"
                  />
                );
              })}
            </g>
            <Bridges layout={layout} centers={centers} territories={territories} seats={seats} />
            {order.map((t) => (
              <HexTile
                key={t.id}
                tile={t}
                at={centers[t.id]!}
                seat={territories[t.id]!.owner === null ? null : (seats[territories[t.id]!.owner!] ?? null)}
                frontOpen={[0, 1, 2].map((d) => !present.has(hexKey(add(t.hex, EDGE_DIRS[d]!))))}
                borders={EDGE_DIRS.map((_, d) => {
                  const o = territories[t.id]!.owner;
                  if (o === null || t.kind === "core") return false;
                  return ownerAt(t, d) !== o;
                })}
                fortified={!!props.fortified?.has(t.id)}
                lit={props.highlight?.ids.has(t.id) ? props.highlight.tone : null}
                dim={
                  !!props.dimOthers &&
                  !!props.highlight &&
                  !props.highlight.ids.has(t.id) &&
                  props.selected !== t.id
                }
                selected={props.selected === t.id}
                marked={!!props.marked?.has(t.id)}
                gateOrigin={gateOriginStyle(t.id)}
                region={props.regions?.[t.id] ?? null}
                regionStyle={props.regions?.[t.id] != null ? (seats[props.regions[t.id]!] ?? null) : null}
                showId={!!props.showIds}
                label={props.onTileTap ? label(t) : null}
                onTap={tap}
                onHover={props.onTileHover}
              />
            ))}
            {/* labels above all the artwork, so nothing in front can hide them */}
            <g pointerEvents="none" className="map-labels">
              {order.map((t) => {
                const ter = territories[t.id]!;
                const isCore = t.kind === "core";
                const size = isCore ? HEX * 1.22 : HEX;
                const [x, y] = centers[t.id]!;
                const lift = props.selected === t.id ? -5 : 0;
                const mark = t.kind === "gate" ? props.gateMarks?.get(t.id) : undefined;
                const hold = isCore ? props.coreHold : null;
                return (
                  <g key={t.id} transform={`translate(${x.toFixed(1)} ${(y + lift).toFixed(1)})`}>
                    {mark && mark !== "none" && <GateRibbon mark={mark} />}
                    {(ter.troops > 0 || isCore) && (
                      <TroopBadge
                        x={size * 0.5}
                        y={size * SQUASH * 0.5}
                        troops={ter.troops}
                        seat={ter.owner === null ? null : (seats[ter.owner] ?? null)}
                        neutralCore={isCore && ter.owner === null}
                      />
                    )}
                    {hold && hold.hold > 0 && <HoldRing size={size} hold={hold.hold} />}
                  </g>
                );
              })}
            </g>
            {props.arrows?.map((a, i) => (
              <Arrow
                key={`a${i}`}
                from={centers[a.from]!}
                to={centers[a.to]!}
                tone={a.tone}
                label={a.label}
                color={a.color}
                stage={a.stage}
                troops={motion ? a.troops : undefined}
              />
            ))}
            {props.pins?.map((p, i) => {
              const [x, y] = centers[p.id]!;
              const same = props.pins!.slice(0, i).filter((q) => q.id === p.id).length;
              return (
                <g
                  key={`p${i}`}
                  transform={`translate(${(x - HEX * 0.42 + same * 17).toFixed(1)} ${(y - HEX * 0.95).toFixed(1)})`}
                  className={`pin${p.stage !== undefined ? ` stage stage-${p.stage}` : ""}`}
                  pointerEvents="none"
                >
                  <rect
                    x={-8.5}
                    y={-8.5}
                    width={17 + Math.max(0, p.text.length - 2) * 5}
                    height={17}
                    rx={8.5}
                    fill="#ffffff"
                  />
                  <rect
                    x={-7}
                    y={-7}
                    width={14 + Math.max(0, p.text.length - 2) * 5}
                    height={14}
                    rx={7}
                    fill={PIN_COLOR[p.tone]}
                  />
                  <text
                    x={Math.max(0, p.text.length - 2) * 2.5}
                    y={3.4}
                    textAnchor="middle"
                    className="pin__t"
                  >
                    {p.text}
                  </text>
                </g>
              );
            })}
          </g>
        )}
      </svg>
      <div
        className="hexmap__controls"
        style={props.insets ? { right: ins.right + 10, bottom: ins.bottom + 10 } : undefined}
      >
        <button type="button" aria-label="Zoom in" onClick={() => zoomAt(size.w / 2, size.h / 2, 1.25)}>
          +
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => zoomAt(size.w / 2, size.h / 2, 0.8)}>
          −
        </button>
        <button
          type="button"
          aria-label="Fit the whole board"
          title="Fit the whole board (0)"
          className="hexmap__fit"
          onClick={fit}
        >
          <Maximize2 size={16} aria-hidden="true" />
          <span>Fit</span>
        </button>
      </div>
    </div>
  );
});

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
const CAM_PREFIX = "confluence.cam.";
function readCam(key: string | undefined): { cx: number; cy: number; z: number } | null {
  if (!key || typeof sessionStorage === "undefined") return null;
  try {
    const v = JSON.parse(sessionStorage.getItem(CAM_PREFIX + key) ?? "null") as unknown;
    if (v && typeof v === "object") {
      const { cx, cy, z } = v as Record<string, unknown>;
      if ([cx, cy, z].every((n) => typeof n === "number" && Number.isFinite(n)))
        return { cx, cy, z } as never;
    }
  } catch {
    /* storage unavailable or corrupt: fit instead */
  }
  return null;
}
function writeCam(key: string | undefined, v: { cx: number; cy: number; z: number } | null) {
  if (!key || typeof sessionStorage === "undefined") return;
  try {
    if (v) sessionStorage.setItem(CAM_PREFIX + key, JSON.stringify(v));
    else sessionStorage.removeItem(CAM_PREFIX + key);
  } catch {
    /* storage unavailable: the view just isn't remembered */
  }
}

/** Photo materials (CC0, Poly Haven; the sea is baked in-house): see public/textures/README.md. */
const TEX = "/textures/";
const VARIANTS = [0, 1, 2, 3] as const;
/**
 * One photo texture as an SVG pattern in board space. Ground textures lie in the board plane, so
 * they are foreshortened like the board (SQUASH); four turned and shifted variants per texture
 * keep neighbouring tiles from repeating.
 */
function TexPattern({
  id,
  file,
  size,
  flat = true,
  v = 0,
}: {
  id: string;
  file: string;
  size: number;
  flat?: boolean;
  v?: number;
}) {
  const turn = v * 90;
  const shift = v * size * 0.37;
  return (
    <pattern
      id={id}
      patternUnits="userSpaceOnUse"
      width={size}
      height={size}
      patternTransform={`${flat ? `scale(1 ${SQUASH}) ` : ""}translate(${shift} ${shift * 0.6}) rotate(${turn} ${size / 2} ${size / 2})`}
    >
      <image href={TEX + file} width={size} height={size} preserveAspectRatio="none" />
    </pattern>
  );
}

function MapDefs() {
  return (
    <defs>
      {VARIANTS.map((v) => (
        <g key={v}>
          <TexPattern id={`tex-grass-${v}`} file="grass.webp" size={150} v={v} />
          <TexPattern id={`tex-meadow-${v}`} file="meadow.webp" size={120} v={v} />
          <TexPattern id={`tex-shore-${v}`} file="shore.webp" size={130} v={v} />
        </g>
      ))}
      <TexPattern id="tex-marble" file="marble.webp" size={110} />
      <TexPattern id="tex-cliff" file="cliff.webp" size={70} flat={false} />
      <TexPattern id="tex-stone-shade" file="stone-shade.webp" size={34} />
      <TexPattern id="tex-stone-wall" file="stonewall.webp" size={46} flat={false} />
      <TexPattern id="tex-linen" file="linen-shade.webp" size={22} flat={false} />
      <TexPattern id="tex-roof" file="roof.webp" size={26} flat={false} />
      {/* depth on a cliff face: lit at the lip, in shadow under the overhang */}
      <linearGradient id="cliffShade" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#000" stopOpacity="0" />
        <stop offset="1" stopColor="#1a0f05" stopOpacity="0.45" />
      </linearGradient>
      <linearGradient id="underShade" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1a0f05" stopOpacity="0.35" />
        <stop offset="1" stopColor="#0c0702" stopOpacity="0.8" />
      </linearGradient>
      <TexPattern id="tex-marble-v" file="marble.webp" size={44} flat={false} />
      {/* shadows cast on the ground, lit materials, foliage, cloth and metal */}
      <radialGradient id="contactShadow">
        <stop offset="0" stopColor="#0d0a04" stopOpacity="0.42" />
        <stop offset="1" stopColor="#0d0a04" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="wallShade" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff6df" stopOpacity="0.12" />
        <stop offset="0.65" stopColor="#000" stopOpacity="0" />
        <stop offset="1" stopColor="#2a1a08" stopOpacity="0.32" />
      </linearGradient>
      <linearGradient id="roofLight" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#fff1d8" stopOpacity="0.22" />
        <stop offset="1" stopColor="#000" stopOpacity="0.12" />
      </linearGradient>
      <radialGradient id="leaf" cx="0.36" cy="0.3" r="0.75">
        <stop offset="0" stopColor="#8fb764" />
        <stop offset="0.45" stopColor="#4d7f38" />
        <stop offset="1" stopColor="#1c3a1a" />
      </radialGradient>
      <radialGradient id="oliveLeaf" cx="0.36" cy="0.3" r="0.75">
        <stop offset="0" stopColor="#b3c08e" />
        <stop offset="0.5" stopColor="#6f8150" />
        <stop offset="1" stopColor="#2f3b22" />
      </radialGradient>
      <linearGradient id="cypressLeaf" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#4c7c3f" />
        <stop offset="0.45" stopColor="#2a5530" />
        <stop offset="1" stopColor="#0f2a17" />
      </linearGradient>
      <linearGradient id="goldThread" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#fff2b8" />
        <stop offset="0.35" stopColor="#e2b94a" />
        <stop offset="0.7" stopColor="#a87a1c" />
        <stop offset="1" stopColor="#f0d27a" />
      </linearGradient>
      <linearGradient id="bronzePole" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#fbe7a6" />
        <stop offset="0.45" stopColor="#b98a2c" />
        <stop offset="1" stopColor="#5a3f10" />
      </linearGradient>
      <linearGradient id="bronzeBar" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fbe7a6" />
        <stop offset="0.5" stopColor="#c99a36" />
        <stop offset="1" stopColor="#6b4c14" />
      </linearGradient>
      <TexPattern id="tex-water" file="water.webp" size={160} />
      <radialGradient id="moatFade">
        <stop offset="0.5" stopColor="#fff" />
        <stop offset="1" stopColor="#000" />
      </radialGradient>
      <radialGradient id="bronzeRim" cx="0.35" cy="0.3" r="0.8">
        <stop offset="0" stopColor="#fff3c4" />
        <stop offset="0.45" stopColor="#d4a640" />
        <stop offset="1" stopColor="#6b4c14" />
      </radialGradient>
      {/* glassy enamel: a highlight upper left, depth lower right */}
      <radialGradient id="enamel" cx="0.32" cy="0.26" r="0.85">
        <stop offset="0" stopColor="#ffffff" stopOpacity="0.45" />
        <stop offset="0.35" stopColor="#ffffff" stopOpacity="0.06" />
        <stop offset="1" stopColor="#000000" stopOpacity="0.38" />
      </radialGradient>
      <radialGradient id="domeShade" cx="0.34" cy="0.25" r="0.9">
        <stop offset="0" stopColor="#ffffff" stopOpacity="0.35" />
        <stop offset="0.6" stopColor="#000" stopOpacity="0" />
        <stop offset="1" stopColor="#2a1a08" stopOpacity="0.38" />
      </radialGradient>
      <radialGradient id="smoke">
        <stop offset="0" stopColor="#e8e6e0" stopOpacity="0.55" />
        <stop offset="1" stopColor="#e8e6e0" stopOpacity="0" />
      </radialGradient>
      {/* soft contact shadow where the meadow meets the outer band */}
      <radialGradient id="tileAO" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0.72" stopColor="#000" stopOpacity="0" />
        <stop offset="1" stopColor="#0b1a05" stopOpacity="0.28" />
      </radialGradient>
      <filter id="mapBlur" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="7" />
      </filter>
      <filter id="litGlow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="3" result="b" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <linearGradient id="cliff" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#c49662" />
        <stop offset="1" stopColor="#8a5e38" />
      </linearGradient>
      <linearGradient id="rockUnder" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#7a5634" />
        <stop offset="1" stopColor="#4a321e" />
      </linearGradient>
      <linearGradient id="marble" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="0.6" stopColor="#e6e9ec" />
        <stop offset="1" stopColor="#c9ced4" />
      </linearGradient>
      <linearGradient id="clothFolds" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#000" stopOpacity="0.22" />
        <stop offset="0.2" stopColor="#fff" stopOpacity="0.16" />
        <stop offset="0.42" stopColor="#000" stopOpacity="0.14" />
        <stop offset="0.62" stopColor="#fff" stopOpacity="0.2" />
        <stop offset="0.84" stopColor="#000" stopOpacity="0.16" />
        <stop offset="1" stopColor="#000" stopOpacity="0.3" />
      </linearGradient>
      <radialGradient id="goldMedal" cx="0.35" cy="0.3" r="0.8">
        <stop offset="0" stopColor="#fff4c2" />
        <stop offset="0.45" stopColor="#e7c35a" />
        <stop offset="1" stopColor="#9a7420" />
      </radialGradient>
      {/* sunlight from the upper left across each tile's surface */}
      <linearGradient id="tileLight" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#fff6d8" stopOpacity="0.14" />
        <stop offset="0.5" stopColor="#fff6d8" stopOpacity="0" />
        <stop offset="1" stopColor="#0e1d08" stopOpacity="0.16" />
      </linearGradient>
      {/* fine grass texture, tiled across the land */}
      <pattern id="grassTex" width="14" height="9" patternUnits="userSpaceOnUse">
        <path
          d="M2 7 l1 -2.4 M5 6 l0.6 -2 M9 8 l-0.8 -2.2 M12 5 l0.8 -2"
          stroke="#3f7f33"
          strokeWidth="0.6"
          strokeLinecap="round"
        />
        <circle cx="7" cy="2" r="0.6" fill="#e6f5b4" />
      </pattern>
      <linearGradient id="fall" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#e9fbff" stopOpacity="0.95" />
        <stop offset="0.7" stopColor="#a8e6f2" stopOpacity="0.65" />
        <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
      </linearGradient>
      <radialGradient id="coreGlow">
        <stop offset="0" stopColor="rgba(140,230,255,0.95)" />
        <stop offset="1" stopColor="rgba(140,230,255,0)" />
      </radialGradient>
      <radialGradient id="moat">
        <stop offset="0.5" stopColor="#2fb8cf" />
        <stop offset="1" stopColor="#2fb8cf" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="shieldGrad" cx="0.5" cy="0.35" r="0.7">
        <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
        <stop offset="0.6" stopColor="#8fe3ff" stopOpacity="0.32" />
        <stop offset="1" stopColor="#2f8bff" stopOpacity="0.4" />
      </radialGradient>
      {(
        [
          ["meadow", "#9bd36a", "#78bb55"],
          ["grove", "#7fc35e", "#5a9f47"],
          ["highland", "#c7d68a", "#a2b66c"],
          ["shore", "#a9d97a", "#ead9a0"],
        ] as const
      ).map(([id, a, b]) => (
        <linearGradient key={id} id={`terrain-${id}`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
      ))}
    </defs>
  );
}

// --- sea ----------------------------------------------------------------------------------------

/**
 * The sea around the floating islands, in board coordinates so it pans and zooms with the map:
 * a ring of foam below the land, wave crests and sun glints. One animated group each, so it stays
 * cheap on phones; still for players who ask for reduced motion.
 */
const Sea = memo(function Sea({
  layout,
  centers,
  bounds,
  motion,
}: {
  layout: BoardLayout;
  centers: Pt[];
  bounds: { x0: number; x1: number; y0: number; y1: number };
  motion: boolean;
}) {
  void bounds;
  return (
    <g className="sea" pointerEvents="none">
      {/* turquoise shallows over sand where the islands meet the sea */}
      <g opacity={0.55} filter="url(#mapBlur)" className={motion ? "sea__shallows" : undefined}>
        {layout.tiles.map((t) => {
          const [cx, cy] = centers[t.id]!;
          return (
            <polygon
              key={t.id}
              points={pts(corners(cx, cy + DEPTH + 30, HEX * (t.kind === "core" ? 1.4 : 1.26)))}
              fill="#5fd0c8"
            />
          );
        })}
      </g>
    </g>
  );
});

// --- bridges -----------------------------------------------------------------------------------

const Bridges = memo(function Bridges({
  layout,
  centers,
  territories,
  seats,
}: {
  layout: BoardLayout;
  centers: Pt[];
  territories: readonly Territory[];
  seats: readonly SeatStyle[];
}) {
  const core = centers[layout.coreId]!;
  return (
    <g className="bridges">
      <mask
        id="moatMask"
        maskUnits="userSpaceOnUse"
        x={core[0] - HEX * 3}
        y={core[1] - HEX * 3}
        width={HEX * 6}
        height={HEX * 6}
      >
        <ellipse cx={core[0]} cy={core[1] + 8} rx={HEX * 2.4} ry={HEX * 2.4 * SQUASH} fill="url(#moatFade)" />
      </mask>
      <ellipse
        cx={core[0]}
        cy={core[1] + 8}
        rx={HEX * 2.4}
        ry={HEX * 2.4 * SQUASH}
        fill="url(#tex-water)"
        mask="url(#moatMask)"
      />
      {layout.gates.map((g) => {
        const gate = centers[g]!;
        const a = lerp(gate, core, 0.3);
        const b = lerp(core, gate, 0.42);
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy);
        const nx = (-dy / len) * 7;
        const ny = (dx / len) * 7 * 1.3;
        const deck: Pt[] = [
          [a[0] + nx, a[1] + ny],
          [b[0] + nx, b[1] + ny],
          [b[0] - nx, b[1] - ny],
          [a[0] - nx, a[1] - ny],
        ];
        const owner = territories[g]!.owner;
        const rail = owner === null ? "#d9c79c" : (seats[owner]?.color ?? "#d9c79c");
        const arches = [0.25, 0.5, 0.75].map((t) => lerp(a, b, t));
        return (
          <g key={g}>
            {arches.map(([x, y], i) => (
              <path
                key={i}
                d={`M${x - 6} ${y + 4} V${y + 18} H${x - 3} A3 3 0 0 1 ${x + 3} ${y + 18} H${x + 6} V${y + 4} Z`}
                fill="url(#tex-stone-wall)"
                stroke="#6f6248"
                strokeWidth={0.6}
              />
            ))}
            <polygon points={pts(deck.map(([x, y]) => [x, y + 5] as Pt))} fill="#9c8f74" />
            <polygon points={pts(deck)} fill="url(#tex-marble)" stroke="#8f7f5c" strokeWidth={1} />
            <line
              x1={deck[0]![0]}
              y1={deck[0]![1] - 2}
              x2={deck[1]![0]}
              y2={deck[1]![1] - 2}
              stroke={rail}
              strokeWidth={2}
            />
            <line
              x1={deck[3]![0]}
              y1={deck[3]![1] - 2}
              x2={deck[2]![0]}
              y2={deck[2]![1] - 2}
              stroke={rail}
              strokeWidth={2}
            />
          </g>
        );
      })}
    </g>
  );
});

// --- one territory -----------------------------------------------------------------------------

interface TileProps {
  tile: BoardTile;
  at: Pt;
  seat: SeatStyle | null;
  frontOpen: boolean[];
  borders: boolean[];
  fortified: boolean;
  lit: HighlightTone | null;
  dim: boolean;
  selected: boolean;
  marked: boolean;
  gateOrigin: SeatStyle | null;
  region: number | null;
  regionStyle: SeatStyle | null;
  showId: boolean;
  /** Set when the map is interactive: the tile is a keyboard-reachable button while highlighted. */
  label: string | null;
  onTap: (id: number) => void;
  onHover?: (id: number | null) => void;
}

const HexTile = memo(function HexTile(p: TileProps) {
  const { tile, seat } = p;
  const [cx, cy] = p.at;
  const isCore = tile.kind === "core";
  const size = isCore ? HEX * 1.22 : HEX;
  const lift = p.selected ? -5 : 0;
  const top = corners(0, 0, size);
  const inner = corners(0, 0, size * INNER);
  const seed = Math.abs(tile.hex.q * 31 + tile.hex.r * 17 + 7);

  const v = seed % 4;
  const ground =
    tile.terrain === "shore"
      ? `url(#tex-shore-${v})`
      : tile.terrain === "grove"
        ? `url(#tex-meadow-${v})`
        : `url(#tex-grass-${v})`;
  const paved = isCore || tile.kind === "gate";
  /* the outer band: the owner's dyed stone, or the open meadow (marble round Gates and the CORE) */
  const rim = seat ? seat.color : paved ? "url(#tex-marble)" : ground;
  const open = isCore ? [true, true, true] : p.frontOpen;

  return (
    <g
      className={`tile tile--${tile.kind}${p.selected ? " is-selected" : ""}${p.lit ? " is-lit" : ""}`}
      transform={`translate(${cx.toFixed(1)} ${(cy + lift).toFixed(1)})`}
      onClick={() => p.onTap(tile.id)}
      tabIndex={p.label !== null && (p.lit || p.selected) ? 0 : undefined}
      role={p.label !== null ? "button" : undefined}
      aria-label={p.label ?? undefined}
      onKeyDown={(e) => {
        // Enter on the already-selected tile is left to the page (it confirms the order).
        if (e.key === "Enter" && p.selected) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          p.onTap(tile.id);
        }
      }}
      onPointerEnter={() => p.onHover?.(tile.id)}
      onPointerLeave={() => p.onHover?.(null)}
    >
      {/* floating-rock underside and cliff faces on the edges that face the viewer */}
      {[0, 1, 2].map((e) => {
        if (!open[e]) return null;
        const a = top[e]!;
        const b = top[(e + 1) % 6]!;
        const mid = lerp(a, b, 0.5);
        const hang = DEPTH + (isCore ? 34 : 14 + noise(seed + e) * 16);
        return (
          <g key={`f${e}`}>
            <polygon
              points={pts([
                [a[0], a[1] + DEPTH],
                [b[0], b[1] + DEPTH],
                [mid[0] + (noise(seed * 3 + e) - 0.5) * 8, mid[1] + hang],
              ])}
              fill="url(#tex-cliff)"
            />
            <polygon
              points={pts([
                [a[0], a[1] + DEPTH],
                [b[0], b[1] + DEPTH],
                [mid[0] + (noise(seed * 3 + e) - 0.5) * 8, mid[1] + hang],
              ])}
              fill="url(#underShade)"
            />
            {/* the rock face, lit from the upper left: the left-facing face is in shade */}
            <polygon
              points={pts([a, b, [b[0], b[1] + DEPTH], [a[0], a[1] + DEPTH]])}
              fill="url(#tex-cliff)"
            />
            <polygon
              points={pts([a, b, [b[0], b[1] + DEPTH], [a[0], a[1] + DEPTH]])}
              fill="url(#cliffShade)"
            />
            {e !== 2 && (
              <polygon
                points={pts([a, b, [b[0], b[1] + DEPTH], [a[0], a[1] + DEPTH]])}
                fill="#140b03"
                opacity={e === 0 ? 0.3 : 0.14}
              />
            )}
            {/* turf over the lip */}
            <polygon points={pts([a, b, [b[0], b[1] + 2.4], [a[0], a[1] + 2.4]])} fill="#47642a" />
            <path
              d={`M${a[0]} ${a[1] + 2} Q${mid[0]} ${mid[1] + 4.6} ${b[0]} ${b[1] + 2}`}
              stroke="#3a5422"
              strokeWidth={1.4}
              fill="none"
              opacity={0.8}
            />
            {tile.kind === "land" && e === 1 && seed % 5 === 0 && (
              <g className="waterfall">
                <path
                  d={`M${mid[0] - 2.6} ${mid[1] + 1} C${mid[0] - 3} ${mid[1] + 8} ${mid[0] - 3.5} ${mid[1] + hang * 0.6} ${mid[0] - 4.5} ${mid[1] + hang + 6} L${mid[0] + 4.5} ${mid[1] + hang + 6} C${mid[0] + 3.5} ${mid[1] + hang * 0.6} ${mid[0] + 3} ${mid[1] + 8} ${mid[0] + 2.6} ${mid[1] + 1} Z`}
                  fill="url(#fall)"
                />
                <path
                  d={`M${mid[0] - 0.8} ${mid[1] + 2} V${mid[1] + hang}`}
                  stroke="#ffffff"
                  strokeWidth={1.1}
                  strokeLinecap="round"
                  strokeDasharray={`${hang * 0.4} ${hang * 0.3}`}
                  opacity={0.7}
                  className="waterfall__stream"
                />
                <ellipse cx={mid[0]} cy={mid[1] + hang + 6} rx={7} ry={2.4} fill="#ffffff" opacity={0.5} />
              </g>
            )}
          </g>
        );
      })}

      {/* territory surface: outer band carries ownership, inner hex carries the terrain */}
      <polygon points={pts(top)} fill={rim} stroke="rgba(30,22,10,.32)" strokeWidth={0.8} />
      {seat && <polygon points={pts(top)} fill="url(#tex-stone-shade)" />}
      <polygon
        points={pts(inner)}
        fill={paved ? "url(#tex-marble)" : ground}
        stroke={seat ? shade(seat.color, -0.35) : "rgba(30,40,15,.25)"}
        strokeWidth={seat ? 1.2 : 0.6}
      />
      {/* a light wash of the terrain's character (highland drier) */}
      {!paved && tile.terrain === "highland" && <polygon points={pts(inner)} fill="#d8cf8a" opacity={0.22} />}
      {seat && !isCore && <polygon points={pts(inner)} fill={seat.color} opacity={0.1} />}
      <polygon points={pts(inner)} fill="url(#tileAO)" />
      <polygon points={pts(top)} fill="url(#tileLight)" />
      {p.regionStyle && <polygon points={pts(inner)} fill={p.regionStyle.color} opacity={0.2} />}

      {/* country borders: a strong line wherever the neighbour has a different owner */}
      {seat &&
        p.borders.map((b, e) =>
          b ? (
            <line
              key={`b${e}`}
              x1={top[e]![0] * 0.97}
              y1={top[e]![1] * 0.97}
              x2={top[(e + 1) % 6]![0] * 0.97}
              y2={top[(e + 1) % 6]![1] * 0.97}
              stroke={seat.deep}
              strokeWidth={3}
              strokeLinecap="round"
            />
          ) : null,
        )}

      {/* artwork: purely decorative, and it never takes a tap meant for the tile behind it */}
      <g pointerEvents="none">
        {tile.kind === "land" && <TerrainDetail terrain={tile.terrain} seed={seed} />}
        {tile.kind === "land" && tile.facility && <Facility type={tile.facility} />}
        {tile.kind === "home" && <HomeKeep f={seat ?? NEUTRAL_ART} />}
        {tile.kind === "gate" && <GateArch origin={p.gateOrigin} controller={seat} />}
        {isCore && <CoreSpire holder={seat} />}

        {/* banner of the owner (Home Bases, Gates and the CORE fly their own) */}
        {seat && tile.kind === "land" && <Banner key={seat.color} seat={seat} />}

        {p.fortified && <Shield size={size} />}
        {seat?.faded && <polygon points={pts(top)} fill="#eef3f9" opacity={0.6} />}
      </g>

      {/* washes and highlights */}
      {p.dim && <polygon points={pts(top)} fill="#f3f8ff" opacity={0.62} />}
      {p.marked && (
        <polygon
          points={pts(corners(0, 0, size * 0.93))}
          fill="none"
          stroke="#ffffff"
          strokeWidth={2.4}
          strokeDasharray="5 4"
        />
      )}
      {p.lit && (
        <g filter="url(#litGlow)">
          <polygon points={pts(top)} fill={TONE_COLOR[p.lit]} opacity={0.18} className="lit-fill" />
          <polygon
            points={pts(corners(0, 0, size * 0.96))}
            fill="none"
            stroke={TONE_COLOR[p.lit]}
            strokeWidth={3.2}
            className="lit-ring"
          />
        </g>
      )}
      {p.selected && <polygon points={pts(top)} fill="none" stroke="#ffffff" strokeWidth={3.4} />}

      {p.showId && (
        <text x={-size * 0.5} y={size * SQUASH * 0.55} className="tile-id">
          {tile.id}
        </text>
      )}
    </g>
  );
});

const NEUTRAL_ART = { color: "#b8c4d6", deep: "#6b7a99", emblem: "aries" as EmblemId };

function Arrow({
  from,
  to,
  tone,
  label,
  color: override,
  stage,
  troops,
}: {
  from: Pt;
  to: Pt;
  tone: HighlightTone;
  label?: string;
  color?: string;
  stage?: number;
  troops?: number;
}) {
  const a = lerp(from, to, 0.18);
  const b = lerp(from, to, 0.8);
  const mid = lerp(a, b, 0.5);
  const lift = Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.28 + 8;
  const c: Pt = [mid[0], mid[1] - lift];
  const ang = Math.atan2(b[1] - c[1], b[0] - c[0]);
  const head = (r: number, d: number): Pt => [b[0] + Math.cos(ang + r) * d, b[1] + Math.sin(ang + r) * d];
  const color = override ?? TONE_COLOR[tone];
  // SMIL begin times count from page load, so start the token's run explicitly once it is drawn.
  const token = useRef<SVGGElement>(null);
  useEffect(() => {
    const delay = 0.35 + (stage ?? 0) * 1.1;
    token.current?.querySelectorAll("animate, animateMotion").forEach((el) => {
      (el as SVGAnimationElement).beginElementAt?.(delay);
    });
  }, [stage, troops]);
  const d = `M${a[0]},${a[1]} Q${c[0]},${c[1]} ${b[0]},${b[1]}`;
  return (
    <g className={`arrow${stage !== undefined ? ` stage stage-${stage}` : ""}`} pointerEvents="none">
      <path
        d={`M${a[0]},${a[1]} Q${c[0]},${c[1]} ${b[0]},${b[1]}`}
        fill="none"
        stroke="#ffffff"
        strokeWidth={6}
        strokeLinecap="round"
      />
      <path
        d={`M${a[0]},${a[1]} Q${c[0]},${c[1]} ${b[0]},${b[1]}`}
        fill="none"
        stroke={color}
        strokeWidth={3.2}
        strokeLinecap="round"
        className="arrow__line"
      />
      <polygon
        points={pts([b, head(Math.PI - 0.45, 10), head(Math.PI + 0.45, 10)])}
        fill={color}
        stroke="#ffffff"
        strokeWidth={1.2}
      />
      {troops !== undefined && troops > 0 && (
        <g className="token" opacity={0} ref={token}>
          <circle r={9} fill="#f2d67a" stroke="#8a6a1e" strokeWidth={0.8} />
          <circle r={7.2} fill={color} />
          <text y={3.2} textAnchor="middle" className="pin__t">
            {troops}
          </text>
          <animateMotion
            dur="1.1s"
            begin="indefinite"
            fill="freeze"
            path={d}
            calcMode="spline"
            keySplines="0.4 0 0.2 1"
            keyTimes="0;1"
          />
          <animate
            attributeName="opacity"
            values="0;1;1;0"
            keyTimes="0;0.1;0.8;1"
            dur="1.3s"
            begin="indefinite"
            fill="freeze"
          />
        </g>
      )}
      {label && (
        <g transform={`translate(${c[0].toFixed(1)} ${(c[1] + lift * 0.45).toFixed(1)})`}>
          <circle r={8.5} fill="#ffffff" />
          <circle r={7} fill={color} />
          <text y={3.4} textAnchor="middle" className="pin__t">
            {label}
          </text>
        </g>
      )}
    </g>
  );
}

function Banner({ seat }: { seat: SeatStyle }) {
  const x = -HEX * 0.5;
  const y = -HEX * SQUASH * 0.15;
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="banner raise">
        <ellipse cx={2.4} cy={0.4} rx={3.6} ry={1.2} fill="url(#contactShadow)" />
        <rect x={-0.9} y={-27} width={1.8} height={27} fill="url(#bronzePole)" />
        <circle cx={0} cy={-27.4} r={1.4} fill="url(#goldMedal)" />
        <g className="standard__cloth" style={{ transformOrigin: "0px -26px" }}>
          <path d="M0 -26 L15 -23 L13 -18.5 L15 -14 L0 -14 Z" fill={seat.color} />
          <path d="M0 -26 L15 -23 L13 -18.5 L15 -14 L0 -14 Z" fill="url(#tex-linen)" />
          <path d="M0 -26 L15 -23 L13 -18.5 L15 -14 L0 -14 Z" fill="url(#clothFolds)" />
          <path
            d="M0 -26 L15 -23 L13 -18.5 L15 -14 L0 -14 Z"
            fill="none"
            stroke={seat.deep}
            strokeWidth={0.5}
          />
          <g transform="translate(6.9 -19.8)">
            <EmblemShape emblem={seat.emblem} size={8.4} color="url(#goldThread)" />
          </g>
        </g>
      </g>
    </g>
  );
}

function TroopBadge({
  x,
  y,
  troops,
  seat,
  neutralCore,
}: {
  x: number;
  y: number;
  troops: number;
  seat: SeatStyle | null;
  neutralCore: boolean;
}) {
  const fill = seat ? seat.color : neutralCore ? "#6b7a99" : "#8a98b5";
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} className="troops">
      <ellipse cx={1.4} cy={2.6} rx={11.4} ry={10.4} fill="#0d0a04" opacity={0.32} />
      <circle r={11} fill="url(#bronzeRim)" stroke="#5a3f10" strokeWidth={0.6} />
      <circle r={8.8} fill={fill} />
      <circle r={8.8} fill="url(#enamel)" />
      <circle r={8.8} fill="none" stroke="#2a1a05" strokeOpacity={0.35} strokeWidth={0.8} />
      <text y={3.6} textAnchor="middle" className="troops__n">
        {troops}
      </text>
    </g>
  );
}

function Shield({ size }: { size: number }) {
  const rx = size * 0.92;
  const ry = size * 0.92 * SQUASH;
  return (
    <g className="shield" pointerEvents="none">
      <path
        d={`M${-rx} 0 A${rx} ${ry} 0 0 0 ${rx} 0 A${rx} ${size * 0.95} 0 0 0 ${-rx} 0 Z`}
        fill="url(#shieldGrad)"
        stroke="#7fd2ff"
        strokeWidth={1.4}
      />
      <path
        d={`M${-rx * 0.55} ${-size * 0.55} Q 0 ${-size * 0.85} ${rx * 0.55} ${-size * 0.55}`}
        fill="none"
        stroke="#ffffff"
        strokeWidth={1.4}
        opacity={0.7}
      />
    </g>
  );
}

function HoldRing({ size, hold }: { size: number; hold: number }) {
  return (
    <g transform={`translate(0 ${-size * 1.25})`} className="hold">
      {[0, 1, 2].map((i) => (
        <circle
          key={i}
          cx={(i - 1) * 12}
          cy={0}
          r={4.6}
          fill={i < hold ? "#ffc53d" : "#ffffff"}
          stroke="#f0730f"
          strokeWidth={1.2}
        />
      ))}
    </g>
  );
}
