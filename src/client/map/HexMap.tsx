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
import { FacilityDefs } from "../board/Facility.tsx";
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
import { CoreSpire, Facility, GateArch, HomeKeep, TerrainDetail } from "./TileArt.tsx";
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
}

export interface MapArrow {
  from: number;
  to: number;
  tone: HighlightTone;
  label?: string;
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
    const pad = HEX * 1.4;
    return {
      x0: Math.min(...xs) - pad,
      x1: Math.max(...xs) + pad,
      y0: Math.min(...ys) - HEX * 1.8,
      y1: Math.max(...ys) + HEX * 1.6 + DEPTH,
    };
  }, [centers]);

  const fitK = useMemo(() => {
    if (!size.w || !size.h) return 1;
    return Math.min(size.w / (bounds.x1 - bounds.x0), size.h / (bounds.y1 - bounds.y0)) * 0.96;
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
    const small = size.w < 640;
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
        <FacilityDefs />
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
                    fill="#0b6a8a"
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
                territory={territories[t.id]!}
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
                region={props.regions?.[t.id] ?? null}
                regionStyle={props.regions?.[t.id] != null ? (seats[props.regions[t.id]!] ?? null) : null}
                hold={t.kind === "core" ? (props.coreHold ?? null) : null}
                showId={!!props.showIds}
                label={props.onTileTap ? label(t) : null}
                onTap={tap}
                onHover={props.onTileHover}
              />
            ))}
            {props.arrows?.map((a, i) => (
              <Arrow
                key={`a${i}`}
                from={centers[a.from]!}
                to={centers[a.to]!}
                tone={a.tone}
                label={a.label}
              />
            ))}
            {props.pins?.map((p, i) => {
              const [x, y] = centers[p.id]!;
              const same = props.pins!.slice(0, i).filter((q) => q.id === p.id).length;
              return (
                <g
                  key={`p${i}`}
                  transform={`translate(${(x - HEX * 0.42 + same * 17).toFixed(1)} ${(y - HEX * 0.95).toFixed(1)})`}
                  className="pin"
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
        <stop offset="0" stopColor="#c99a63" />
        <stop offset="1" stopColor="#9a6c43" />
      </linearGradient>
      <linearGradient id="rockUnder" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#5465c8" />
        <stop offset="1" stopColor="#3a4596" />
      </linearGradient>
      <radialGradient id="shieldGrad" cx="0.5" cy="0.35" r="0.7">
        <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
        <stop offset="0.6" stopColor="#8fe3ff" stopOpacity="0.32" />
        <stop offset="1" stopColor="#2f8bff" stopOpacity="0.4" />
      </radialGradient>
      {(
        [
          ["meadow", "#a6e57f", "#7fcf68"],
          ["grove", "#8fd877", "#62bb5c"],
          ["highland", "#cfe08f", "#a9c873"],
          ["shore", "#b6ea8a", "#f2dfa4"],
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
      {layout.gates.map((g) => {
        const gate = centers[g]!;
        const a = lerp(gate, core, 0.32);
        const b = lerp(core, gate, 0.38);
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy);
        const nx = (-dy / len) * 5.5;
        const ny = (dx / len) * 5.5 * 1.4;
        const deck: Pt[] = [
          [a[0] + nx, a[1] + ny],
          [b[0] + nx, b[1] + ny],
          [b[0] - nx, b[1] - ny],
          [a[0] - nx, a[1] - ny],
        ];
        const owner = territories[g]!.owner;
        const rail = owner === null ? "#f7a23b" : (seats[owner]?.color ?? "#f7a23b");
        const piers = [0.3, 0.7].map((t) => lerp(a, b, t));
        return (
          <g key={g}>
            {piers.map(([x, y], i) => (
              <rect
                key={i}
                x={x - 2.2}
                y={y}
                width={4.4}
                height={22}
                rx={1.5}
                fill="#dfe7f2"
                stroke="#b9c6d8"
                strokeWidth={0.6}
              />
            ))}
            <polygon points={pts(deck.map(([x, y]) => [x, y + 3.5] as Pt))} fill="#b9c6d8" />
            <polygon points={pts(deck)} fill="#f7fafd" stroke="#c9d5e5" strokeWidth={0.8} />
            <line
              x1={deck[0]![0]}
              y1={deck[0]![1]}
              x2={deck[1]![0]}
              y2={deck[1]![1]}
              stroke={rail}
              strokeWidth={1.6}
            />
            <line
              x1={deck[3]![0]}
              y1={deck[3]![1]}
              x2={deck[2]![0]}
              y2={deck[2]![1]}
              stroke={rail}
              strokeWidth={1.6}
            />
            <line
              x1={a[0]}
              y1={a[1]}
              x2={b[0]}
              y2={b[1]}
              stroke="#8fe3ff"
              strokeWidth={1.2}
              strokeDasharray="3 5"
              className="bridge-flow"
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
  territory: Territory;
  seat: SeatStyle | null;
  frontOpen: boolean[];
  borders: boolean[];
  fortified: boolean;
  lit: HighlightTone | null;
  dim: boolean;
  selected: boolean;
  marked: boolean;
  region: number | null;
  regionStyle: SeatStyle | null;
  hold: { seat: number; hold: number } | null;
  showId: boolean;
  /** Set when the map is interactive: the tile is a keyboard-reachable button while highlighted. */
  label: string | null;
  onTap: (id: number) => void;
  onHover?: (id: number | null) => void;
}

const HexTile = memo(function HexTile(p: TileProps) {
  const { tile, territory, seat } = p;
  const [cx, cy] = p.at;
  const isCore = tile.kind === "core";
  const size = isCore ? HEX * 1.22 : HEX;
  const lift = p.selected ? -5 : 0;
  const top = corners(0, 0, size);
  const inner = corners(0, 0, size * INNER);
  const seed = Math.abs(tile.hex.q * 31 + tile.hex.r * 17 + 7);

  const rim = seat ? seat.color : isCore ? "#e9f1fa" : "#79c766";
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
        fill={isCore ? "#f4f8fd" : `url(#terrain-${tile.terrain})`}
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
        {tile.kind === "home" && <HomeKeep color={seat?.color ?? "#b8c4d6"} />}
        {tile.kind === "gate" && <GateArch />}
        {isCore && <CoreSpire />}

        {/* banner of the owner (not on the Home Base, whose keep flies its own) */}
        {seat && tile.kind !== "home" && !isCore && <Banner seat={seat} />}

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

      {/* troops: always readable, front-right of the tile */}
      <g pointerEvents="none">
        {(territory.troops > 0 || isCore) && (
          <TroopBadge
            x={size * 0.5}
            y={size * SQUASH * 0.5}
            troops={territory.troops}
            seat={seat}
            neutralCore={isCore && territory.owner === null}
          />
        )}
        {p.hold && p.hold.hold > 0 && <HoldRing size={size} hold={p.hold.hold} />}
      </g>
      {p.showId && (
        <text x={-size * 0.5} y={size * SQUASH * 0.55} className="tile-id">
          {tile.id}
        </text>
      )}
    </g>
  );
});

function Arrow({ from, to, tone, label }: { from: Pt; to: Pt; tone: HighlightTone; label?: string }) {
  const a = lerp(from, to, 0.18);
  const b = lerp(from, to, 0.8);
  const mid = lerp(a, b, 0.5);
  const lift = Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.28 + 8;
  const c: Pt = [mid[0], mid[1] - lift];
  const ang = Math.atan2(b[1] - c[1], b[0] - c[0]);
  const head = (r: number, d: number): Pt => [b[0] + Math.cos(ang + r) * d, b[1] + Math.sin(ang + r) * d];
  const color = TONE_COLOR[tone];
  return (
    <g className="arrow" pointerEvents="none">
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
    <g transform={`translate(${x} ${y})`} className="banner">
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
      <circle r={10.5} fill="#ffffff" />
      <circle r={8.6} fill={fill} />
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
