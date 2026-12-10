/**
 * PROTOTYPE renderer for the Contested Gates art direction (docs/GATE_REDESIGN.md §7): a floating
 * 2.5D island of raised hex territories, marble Home Bases under tall faction standards, marble
 * Gate arches carrying a fixed plaque of their original region and a separate banner for their
 * current controller, stone bridges over a turquoise moat, and the CORE rotunda with its crystal.
 * Dev-only (the Gate Lab); the game's map is unchanged.
 */
import { memo, useMemo } from "react";
import type { Territory } from "../../domain/conquest/targets.ts";
import type { GateLayout } from "../../proto/gates/boards.ts";
import { EMBLEMS, FACTIONS, FREE_GATE, type EmblemId } from "../../proto/gates/factions.ts";
import type { Arrow } from "../../proto/gates/scenarios.ts";
import { DEPTH, HEX, SQUASH, center, corners, noise, pts, type Pt } from "../map/geometry.ts";

export interface BoardMarks {
  /** Gates the focused player can use now (owned, eligible, connected). */
  usable: number[];
  /** The focused player's own Gate (closed to them). */
  closed: number | null;
  /** The CORE can be attacked by the focused player this turn. */
  coreOpen: boolean;
  /** Pincer target tiles for the focused player. */
  pincer: number[];
}

interface Props {
  layout: GateLayout;
  territories: readonly Territory[];
  marks: BoardMarks;
  arrows: readonly Arrow[];
  selected: number | null;
  showRegions: boolean;
  onTile: (id: number) => void;
}

function Emblem({
  id,
  x,
  y,
  size,
  color,
}: {
  id: EmblemId;
  x: number;
  y: number;
  size: number;
  color: string;
}) {
  const e = EMBLEMS[id];
  return (
    <g transform={`translate(${x - size / 2},${y - size / 2}) scale(${size / 24})`}>
      <path d={e.fill} fill={color} fillRule="evenodd" />
      {e.stroke && (
        <path
          d={e.stroke}
          fill="none"
          stroke={color}
          strokeWidth={1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </g>
  );
}

/** A Roman-style standard: gold pole and crossbar, a hanging cloth with the emblem, tassels. */
function Standard({
  x,
  y,
  h,
  seat,
  scale = 1,
}: {
  x: number;
  y: number;
  h: number;
  seat: number;
  scale?: number;
}) {
  const f = FACTIONS[seat]!;
  const w = 30 * scale;
  const cloth = 36 * scale;
  const top = y - h;
  const bar = top + 7 * scale;
  return (
    <g className="gl-standard">
      <line x1={x} y1={y} x2={x} y2={top} stroke="#8a6a1e" strokeWidth={3.2 * scale} />
      <line x1={x} y1={y} x2={x} y2={top} stroke="#e9c766" strokeWidth={1.6 * scale} />
      <circle cx={x} cy={top - 3 * scale} r={3.6 * scale} fill="#f2d67a" stroke="#8a6a1e" strokeWidth={0.8} />
      <line
        x1={x - w / 2 - 3}
        y1={bar}
        x2={x + w / 2 + 3}
        y2={bar}
        stroke="#c9a23e"
        strokeWidth={2.6 * scale}
        strokeLinecap="round"
      />
      <path
        d={`M${x - w / 2} ${bar} H${x + w / 2} V${bar + cloth} L${x + w / 4} ${bar + cloth - 5 * scale} L${x} ${bar + cloth + 2 * scale} L${x - w / 4} ${bar + cloth - 5 * scale} L${x - w / 2} ${bar + cloth} Z`}
        fill={f.color}
        stroke={f.dark}
        strokeWidth={1}
      />
      <path d={`M${x - w / 2} ${bar + 3} H${x + w / 2}`} stroke="#e7c35a" strokeWidth={1.4 * scale} />
      <path
        d={`M${x - w / 2} ${bar + cloth - 3 * scale} H${x + w / 2}`}
        stroke="#e7c35a"
        strokeWidth={1}
        opacity={0.8}
      />
      <Emblem id={f.emblem} x={x} y={bar + cloth / 2 + 1} size={21 * scale} color="#f6e3a1" />
      {[-1, 1].map((s) => (
        <line
          key={s}
          x1={x + (s * w) / 2}
          y1={bar}
          x2={x + (s * w) / 2}
          y2={bar + 9 * scale}
          stroke="#e7c35a"
          strokeWidth={1.2}
        />
      ))}
    </g>
  );
}

/** Marble castle with towers in the faction's colour. */
function HomeBase({ x, y, seat }: { x: number; y: number; seat: number }) {
  const f = FACTIONS[seat]!;
  const tower = (tx: number, ty: number, hgt: number, w: number) => (
    <g>
      <rect
        x={tx - w / 2}
        y={ty - hgt}
        width={w}
        height={hgt}
        fill="url(#gl-marble)"
        stroke="#9aa3ad"
        strokeWidth={0.8}
      />
      <rect
        x={tx - w / 2 - 1.5}
        y={ty - hgt - 3}
        width={w + 3}
        height={3.5}
        fill="#e9edf1"
        stroke="#9aa3ad"
        strokeWidth={0.6}
      />
      <path
        d={`M${tx - w / 2 - 1} ${ty - hgt - 3} L${tx} ${ty - hgt - 15} L${tx + w / 2 + 1} ${ty - hgt - 3} Z`}
        fill={f.color}
        stroke={f.dark}
        strokeWidth={0.8}
      />
      <circle cx={tx} cy={ty - hgt - 15} r={1.4} fill="#f2d67a" />
      <rect x={tx - 1.6} y={ty - hgt / 2 - 3} width={3.2} height={5} rx={1.6} fill="#5c6670" />
    </g>
  );
  return (
    <g className="gl-home">
      <ellipse cx={x} cy={y + 4} rx={30} ry={12} fill="rgba(40,50,30,0.18)" />
      <Standard x={x + 2} y={y - 22} h={66} seat={seat} />
      {tower(x - 21, y + 2, 26, 11)}
      {tower(x + 21, y + 2, 26, 11)}
      <rect
        x={x - 17}
        y={y - 16}
        width={34}
        height={20}
        fill="url(#gl-marble)"
        stroke="#9aa3ad"
        strokeWidth={0.8}
      />
      <path
        d={`M${x - 13} ${y - 16} A13 9 0 0 1 ${x + 13} ${y - 16} Z`}
        fill="#eef1f4"
        stroke="#b7a165"
        strokeWidth={1}
      />
      <rect x={x - 4.5} y={y - 6} width={9} height={10} rx={4.5} fill="#56606a" />
      {tower(x - 9, y + 6, 14, 8)}
      {tower(x + 9, y + 6, 14, 8)}
      <path d={`M${x - 20} ${y + 6} H${x + 20}`} stroke="#c9a23e" strokeWidth={1.4} />
    </g>
  );
}

/**
 * A marble Gate arch. The round plaque on the arch is the Gate's ORIGINAL region (fixed, engraved);
 * the banner on its own pole is the CURRENT controller (changes on capture).
 */
function GateArch({
  x,
  y,
  origin,
  controller,
}: {
  x: number;
  y: number;
  origin: number | null;
  controller: number | null;
}) {
  const plate = origin === null ? FREE_GATE : FACTIONS[origin]!;
  return (
    <g className="gl-gate">
      <ellipse cx={x} cy={y + 4} rx={24} ry={9} fill="rgba(40,50,30,0.16)" />
      <path
        d={`M${x - 18} ${y + 4} V${y - 20} A18 18 0 0 1 ${x + 18} ${y - 20} V${y + 4} H${x + 9} V${y - 16} A9 9 0 0 0 ${x - 9} ${y - 16} V${y + 4} Z`}
        fill="url(#gl-marble)"
        stroke="#9ba2aa"
        strokeWidth={1}
      />
      <path
        d={`M${x - 20} ${y - 22} A20 20 0 0 1 ${x + 20} ${y - 22}`}
        fill="none"
        stroke="#c9a23e"
        strokeWidth={2}
      />
      <rect x={x - 20} y={y + 2} width={11} height={3} fill="#d8dde2" />
      <rect x={x + 9} y={y + 2} width={11} height={3} fill="#d8dde2" />
      {/* engraved plaque: original region */}
      <circle cx={x} cy={y - 31} r={9.5} fill="#f1ece0" stroke="#b28f3b" strokeWidth={1.8} />
      <circle cx={x} cy={y - 31} r={7.4} fill={plate.color} />
      {origin !== null ? (
        <Emblem id={FACTIONS[origin]!.emblem} x={x} y={y - 31} size={11.5} color="#fbefc6" />
      ) : (
        <text x={x} y={y - 27.6} textAnchor="middle" className="gl-free">
          F
        </text>
      )}
      {/* controller banner */}
      {controller !== null && (
        <g>
          <line x1={x + 24} y1={y + 2} x2={x + 24} y2={y - 46} stroke="#8a6a1e" strokeWidth={2.2} />
          <path
            d={`M${x + 24} ${y - 45} h18 v22 l-9 -4 l-9 4 Z`}
            fill={FACTIONS[controller]!.color}
            stroke={FACTIONS[controller]!.dark}
            strokeWidth={0.8}
          />
          <Emblem id={FACTIONS[controller]!.emblem} x={x + 33} y={y - 35} size={12} color="#f6e3a1" />
        </g>
      )}
    </g>
  );
}

function Core({ x, y, holder }: { x: number; y: number; holder: number | null }) {
  const cols = [-20, -12, -4, 4, 12, 20];
  return (
    <g className="gl-core">
      <ellipse cx={x} cy={y + 8} rx={44} ry={18} fill="url(#gl-marble)" stroke="#a99a74" strokeWidth={1.2} />
      <ellipse cx={x} cy={y + 2} rx={36} ry={14} fill="#f6f2e8" stroke="#c9a23e" strokeWidth={1.4} />
      {cols.map((c) => (
        <rect
          key={c}
          x={x + c - 2}
          y={y - 30}
          width={4}
          height={32}
          fill="url(#gl-marble)"
          stroke="#a8aeb5"
          strokeWidth={0.5}
        />
      ))}
      <rect x={x - 26} y={y - 34} width={52} height={5} fill="#eef0f2" stroke="#c9a23e" strokeWidth={1} />
      <path
        d={`M${x - 24} ${y - 34} A24 18 0 0 1 ${x + 24} ${y - 34} Z`}
        fill="#f3f4f6"
        stroke="#c9a23e"
        strokeWidth={1.4}
      />
      <circle cx={x} cy={y - 62} r={16} fill="url(#gl-glow)" />
      <path
        d={`M${x} ${y - 78} L${x + 8} ${y - 62} L${x} ${y - 48} L${x - 8} ${y - 62} Z`}
        fill="#5fd4ff"
        stroke="#e9fbff"
        strokeWidth={1.2}
      />
      <path d={`M${x} ${y - 78} L${x + 8} ${y - 62} L${x} ${y - 62} Z`} fill="#b4efff" />
      <path
        d={`M${x - 26} ${y + 16} h52 v13 l-26 5 l-26 -5 Z`}
        fill={holder === null ? "#9b1c1c" : FACTIONS[holder]!.color}
        stroke="#c9a23e"
        strokeWidth={1.2}
      />
      <text x={x} y={y + 26} textAnchor="middle" className="gl-core-label">
        CORE
      </text>
    </g>
  );
}

function Tree({ x, y, k }: { x: number; y: number; k: number }) {
  return (
    <g>
      <rect x={x - 1} y={y - 3} width={2} height={5} fill="#6b4a2b" />
      <circle cx={x} cy={y - 7 * k} r={5.5 * k} fill="#3f8f3a" />
      <circle cx={x - 2 * k} cy={y - 9 * k} r={3 * k} fill="#5fb24f" />
    </g>
  );
}

export const GateBoard = memo(function GateBoard({
  layout,
  territories,
  marks,
  arrows,
  selected,
  showRegions,
  onTile,
}: Props) {
  const geo = useMemo(() => {
    const cs = layout.tiles.map((t) => center(t.hex));
    const xs = cs.map((c) => c[0]);
    const ys = cs.map((c) => c[1]);
    const minX = Math.min(...xs) - HEX * 1.6;
    const maxX = Math.max(...xs) + HEX * 1.6;
    const minY = Math.min(...ys) - HEX * 2.4;
    const maxY = Math.max(...ys) + HEX * 1.4;
    const order = layout.tiles
      .filter((t) => t.kind !== "core")
      .map((t) => t.id)
      .sort((a, b) => cs[a]![1] - cs[b]![1] || cs[a]![0] - cs[b]![0]);
    return { cs, view: `${minX} ${minY} ${maxX - minX} ${maxY - minY}`, order };
  }, [layout]);
  const { cs } = geo;
  const corePt = cs[layout.coreId]!;
  const gateIndex = (id: number) => layout.gates.indexOf(id);

  const tileTop = (id: number) => {
    const t = layout.tiles[id]!;
    const owner = territories[id]!.owner;
    // Owned: the controller's colour. Unowned land of a starting region: a pale wash of that faction.
    if (owner !== null) return mix(FACTIONS[owner]!.tint, FACTIONS[owner]!.color, 0.3);
    if (t.kind === "gate") return "#eef1e4";
    const r = layout.region[id];
    return showRegions && r !== null && r !== undefined ? mix(FACTIONS[r]!.tint, "#fbf7e6", 0.45) : "#8fcf5b";
  };

  return (
    <svg className="gl-board" viewBox={geo.view} role="img" aria-label="Contested Gates prototype board">
      <defs>
        <linearGradient id="gl-sea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9fe3f0" />
          <stop offset="1" stopColor="#4fb7d6" />
        </linearGradient>
        <linearGradient id="gl-cliff" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b48756" />
          <stop offset="1" stopColor="#6f4a2c" />
        </linearGradient>
        <linearGradient id="gl-marble" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.6" stopColor="#e6e9ec" />
          <stop offset="1" stopColor="#c9ced4" />
        </linearGradient>
        <radialGradient id="gl-glow">
          <stop offset="0" stopColor="rgba(140,230,255,0.95)" />
          <stop offset="1" stopColor="rgba(140,230,255,0)" />
        </radialGradient>
        <radialGradient id="gl-moat">
          <stop offset="0.55" stopColor="#3fc6d9" />
          <stop offset="1" stopColor="#7fe0e8" />
        </radialGradient>
        <marker
          id="gl-arrow"
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L10 5 L0 10 z" fill="context-stroke" />
        </marker>
      </defs>
      <rect x="-2000" y="-2000" width="4000" height="4000" fill="url(#gl-sea)" />
      {/* the moat around the CORE island */}
      <ellipse
        cx={corePt[0]}
        cy={corePt[1] + 6}
        rx={HEX * 2.55}
        ry={HEX * 2.55 * SQUASH}
        fill="url(#gl-moat)"
      />
      {/* bridges: one stone walkway from each Gate to the CORE */}
      {layout.gates.map((g) => {
        const [x1, y1] = cs[g]!;
        const [x2, y2] = corePt;
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const nx = -Math.sin(ang) * 7;
        const ny = Math.cos(ang) * 7;
        return (
          <g key={`b${g}`} className="gl-bridge">
            <path
              d={`M${x1 + nx} ${y1 + ny + 6} L${x2 + nx} ${y2 + ny + 6} L${x2 - nx} ${y2 - ny + 6} L${x1 - nx} ${y1 - ny + 6} Z`}
              fill="#9c8f74"
            />
            <path
              d={`M${x1 + nx} ${y1 + ny} L${x2 + nx} ${y2 + ny} L${x2 - nx} ${y2 - ny} L${x1 - nx} ${y1 - ny} Z`}
              fill="#efe6d2"
              stroke="#b9a77d"
              strokeWidth={1}
            />
            <line
              x1={x1 + nx}
              y1={y1 + ny - 3}
              x2={x2 + nx}
              y2={y2 + ny - 3}
              stroke="#d9c79c"
              strokeWidth={1.6}
            />
            <line
              x1={x1 - nx}
              y1={y1 - ny - 3}
              x2={x2 - nx}
              y2={y2 - ny - 3}
              stroke="#d9c79c"
              strokeWidth={1.6}
            />
          </g>
        );
      })}
      {/* territories, back to front */}
      {geo.order.map((id) => {
        const [x, y] = cs[id]!;
        const c = corners(x, y);
        const low = [c[0]!, c[1]!, c[2]!, c[3]!];
        const cliff = [
          ...low,
          ...low
            .slice()
            .reverse()
            .map(([a, b]) => [a, b + DEPTH] as Pt),
        ];
        const owner = territories[id]!.owner;
        const sel = selected === id;
        return (
          <g key={id} className="gl-tile" onClick={() => onTile(id)}>
            <polygon points={pts(cliff)} fill="url(#gl-cliff)" stroke="#5c3d22" strokeWidth={0.6} />
            <polygon
              points={pts(c)}
              fill={tileTop(id)}
              stroke={owner !== null ? FACTIONS[owner]!.color : "#5f9a3c"}
              strokeWidth={owner !== null ? 2.4 : 1}
            />
            <polygon
              points={pts(corners(x, y, HEX * 0.8))}
              fill="none"
              stroke="rgba(255,255,255,0.35)"
              strokeWidth={1}
            />
            {sel && <polygon points={pts(c)} fill="none" stroke="#fff" strokeWidth={3.5} />}
          </g>
        );
      })}
      {/* decoration and buildings, back to front */}
      {geo.order.map((id) => {
        const t = layout.tiles[id]!;
        const [x, y] = cs[id]!;
        if (t.kind === "home") return <HomeBase key={`h${id}`} x={x} y={y} seat={t.seat!} />;
        if (t.kind === "gate")
          return (
            <GateArch
              key={`g${id}`}
              x={x}
              y={y}
              origin={layout.gateOrigin[gateIndex(id)]!}
              controller={territories[id]!.owner}
            />
          );
        const n = noise(id + 7);
        if (n < 0.55) return null;
        return (
          <g key={`d${id}`} pointerEvents="none">
            <Tree x={x - 12 + n * 10} y={y - 2} k={0.8 + n * 0.3} />
            {n > 0.8 && <Tree x={x + 10} y={y + 6} k={0.7} />}
          </g>
        );
      })}
      <Core x={corePt[0]} y={corePt[1]} holder={territories[layout.coreId]!.owner} />
      {/* rule marks for the viewing player */}
      {marks.usable.map((g) => (
        <ellipse
          key={`u${g}`}
          className="gl-usable"
          cx={cs[g]![0]}
          cy={cs[g]![1]}
          rx={HEX * 0.95}
          ry={HEX * 0.95 * SQUASH}
        />
      ))}
      {marks.closed !== null && (
        <g className="gl-closed" pointerEvents="none">
          <ellipse
            cx={cs[marks.closed]![0]}
            cy={cs[marks.closed]![1]}
            rx={HEX * 0.95}
            ry={HEX * 0.95 * SQUASH}
          />
          <text x={cs[marks.closed]![0]} y={cs[marks.closed]![1] + HEX * 0.75} textAnchor="middle">
            your region: closed to you
          </text>
        </g>
      )}
      {marks.coreOpen && (
        <ellipse
          className="gl-usable"
          cx={corePt[0]}
          cy={corePt[1]}
          rx={HEX * 1.25}
          ry={HEX * 1.25 * SQUASH}
        />
      )}
      {marks.pincer.map((id) => (
        <g key={`p${id}`} className="gl-pincer" pointerEvents="none">
          <ellipse cx={cs[id]![0]} cy={cs[id]![1]} rx={HEX * 0.7} ry={HEX * 0.7 * SQUASH} />
          <text x={cs[id]![0]} y={cs[id]![1] + 4} textAnchor="middle">
            ⚔
          </text>
        </g>
      ))}
      {/* troop counts */}
      {layout.tiles.map((t) => {
        const tr = territories[t.id]!;
        if (tr.owner === null && t.kind !== "core") return null;
        const [x, y] = cs[t.id]!;
        const fill = tr.owner === null ? "#5b6470" : FACTIONS[tr.owner]!.color;
        const dy = t.kind === "core" ? 40 : HEX * 0.42;
        return (
          <g key={`n${t.id}`} className="gl-count" pointerEvents="none">
            <circle
              cx={x + (t.kind === "core" ? 30 : HEX * 0.5)}
              cy={y + dy}
              r={9}
              fill={fill}
              stroke="#fff"
              strokeWidth={1.6}
            />
            <text x={x + (t.kind === "core" ? 30 : HEX * 0.5)} y={y + dy + 3.6} textAnchor="middle">
              {tr.troops}
            </text>
          </g>
        );
      })}
      {/* orders about to resolve */}
      {arrows.map((a, i) => {
        const [x1, y1] = cs[a.from]!;
        const [x2, y2] = cs[a.to]!;
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2 - 22;
        const color = FACTIONS[a.seat]!.dark;
        return (
          <g key={`a${i}`} className="gl-order" pointerEvents="none">
            <path
              d={`M${x1} ${y1} Q${mx} ${my} ${x1 + (x2 - x1) * 0.86} ${y1 + (y2 - y1) * 0.86}`}
              fill="none"
              stroke={color}
              strokeWidth={4}
              markerEnd="url(#gl-arrow)"
            />
            <text x={mx} y={my + 2} textAnchor="middle" fill={color}>
              {a.label}
            </text>
          </g>
        );
      })}
      {/* click targets for the CORE */}
      <ellipse
        cx={corePt[0]}
        cy={corePt[1]}
        rx={HEX}
        ry={HEX * SQUASH}
        fill="transparent"
        onClick={() => onTile(layout.coreId)}
      />
    </svg>
  );
});

function mix(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa
    .map((v, i) =>
      Math.round(v + (pb[i]! - v) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
