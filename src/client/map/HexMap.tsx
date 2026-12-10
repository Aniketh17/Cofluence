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
  focusSeat?: number | null;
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

  const fitK = useMemo(() => {
    if (!size.w || !size.h) return 1;
    return Math.min(size.w / (bounds.x1 - bounds.x0), size.h / (bounds.y1 - bounds.y0)) * 0.98;
  }, [size, bounds]);

  const [cam, setCam] = useState<Cam | null>(null);
  const fit = useCallback(() => {
    setCam({
      k: fitK,
      x: size.w / 2 - ((bounds.x0 + bounds.x1) / 2) * fitK,
      y: size.h / 2 - ((bounds.y0 + bounds.y1) / 2) * fitK,
    });
  }, [fitK, size, bounds]);

  // Initial view: on small screens zoom in on the player's own Home Base; otherwise fit the board.
  const focus = props.focusSeat;
  useEffect(() => {
    if (!size.w) return;
    // A phone (not merely a narrow panel on a large screen).
    const small = size.w < 640 && window.innerWidth < 760;
    if (small && focus !== null && focus !== undefined && layout.homes[focus] !== undefined) {
      const k = Math.max(fitK, 1.15 * (size.w / 390));
      const home = centers[layout.homes[focus]!]!;
      const mid: Pt = lerp(home, [0, 0], 0.35);
      setCam({ k, x: size.w / 2 - mid[0] * k, y: size.h / 2 - mid[1] * k });
    } else fit();
    // re-frame when the board or viewport changes, not on every highlight
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, size.w, size.h, focus]);

  const clampK = (k: number) => Math.min(Math.max(k, fitK * 0.7), fitK * 4.5);

  const zoomAt = useCallback(
    (sx: number, sy: number, factor: number) => {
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
      <svg
        className="hexmap__svg"
        width="100%"
        height="100%"
        aria-hidden={props.onTileTap ? undefined : true}
      >
        <MapDefs />
        {cam && (
          <g transform={`translate(${cam.x.toFixed(1)} ${cam.y.toFixed(1)}) scale(${cam.k.toFixed(4)})`}>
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
      <div className="hexmap__controls">
        <button type="button" aria-label="Zoom in" onClick={() => zoomAt(size.w / 2, size.h / 2, 1.25)}>
          +
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => zoomAt(size.w / 2, size.h / 2, 0.8)}>
          −
        </button>
        <button type="button" aria-label="Fit board" className="hexmap__fit" onClick={fit}>
          Fit
        </button>
      </div>
    </div>
  );
});

function MapDefs() {
  return (
    <defs>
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
      <ellipse cx={core[0]} cy={core[1] + 8} rx={HEX * 2.4} ry={HEX * 2.4 * SQUASH} fill="url(#moat)" />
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
                fill="#b9a77d"
                stroke="#8f7f5c"
                strokeWidth={0.6}
              />
            ))}
            <polygon points={pts(deck.map(([x, y]) => [x, y + 5] as Pt))} fill="#9c8f74" />
            <polygon points={pts(deck)} fill="#efe6d2" stroke="#b9a77d" strokeWidth={1} />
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

  const rim = seat ? seat.color : isCore ? "#f1ece0" : tile.kind === "gate" ? "#e8e2cf" : "#6fb552";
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
              fill="url(#rockUnder)"
              opacity={0.95}
            />
            <polygon
              points={pts([a, b, [b[0], b[1] + DEPTH], [a[0], a[1] + DEPTH]])}
              fill="url(#cliff)"
              style={{ filter: e === 2 ? "brightness(1.08)" : e === 0 ? "brightness(0.9)" : undefined }}
            />
            <polygon points={pts([a, b, [b[0], b[1] + 3], [a[0], a[1] + 3]])} fill="#5aa94a" />
          </g>
        );
      })}

      {/* territory surface: outer band carries ownership, inner hex carries the terrain */}
      <polygon points={pts(top)} fill={rim} stroke="rgba(20,70,40,.28)" strokeWidth={1} />
      <polygon
        points={pts(inner)}
        fill={isCore ? "#f6f2e8" : tile.kind === "gate" ? "#ece6d3" : `url(#terrain-${tile.terrain})`}
        stroke={seat ? shade(seat.color, -0.25) : "rgba(30,90,40,.18)"}
        strokeWidth={seat ? 1.2 : 0.8}
      />
      {seat && !isCore && <polygon points={pts(inner)} fill={seat.color} opacity={0.12} />}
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

const NEUTRAL_ART = { color: "#b8c4d6", deep: "#6b7a99", emblem: "eagle" as EmblemId };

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
        <line x1={0} y1={0} x2={0} y2={-26} stroke="#ffffff" strokeWidth={1.6} strokeLinecap="round" />
        <path
          d="M0 -26 L15 -23 L13 -18.5 L15 -14 L0 -14 Z"
          fill={seat.color}
          stroke={seat.deep}
          strokeWidth={0.8}
        />
        <g transform="translate(7.76 -20.04)">
          <EmblemShape emblem={seat.emblem} size={9.1} color="#ffffff" />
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
      <circle r={11} fill="#f2d67a" stroke="#8a6a1e" strokeWidth={0.8} />
      <circle r={8.8} fill={fill} />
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
