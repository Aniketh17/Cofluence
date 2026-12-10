/**
 * Vector artwork placed on territories. Modular on purpose: each piece can later be swapped for
 * supplied raster artwork without touching the map logic.
 *
 * The look is a premium, Roman-inspired fantasy board game: marble, bronze and gold, terracotta
 * roofs, restrained orange. Facilities are visual only: they carry no gameplay effect (approved).
 */
import { memo } from "react";
import type { EmblemId } from "../../domain/constants.ts";
import type { FacilityType, Terrain } from "../../domain/hex/layout.ts";
import { EmblemShape } from "../components/Emblem.tsx";
import { HEX, SQUASH, noise } from "./geometry.ts";

export const FACILITY_NAMES: Record<FacilityType, string> = {
  residential: "Villa",
  energy: "Watermill",
  comms: "Beacon tower",
  resource: "Olive grove",
  industrial: "Forge",
  research: "Temple",
  defence: "Fort",
  transit: "Aqueduct",
};

/* Photo materials, defined as patterns in HexMap's MapDefs (CC0 textures, public/textures). */
const TERRACOTTA = "url(#tex-roof)";
const TERRACOTTA_DARK = "#6e3320";
const STONE = "url(#tex-stone-wall)";
const STONE_SIDE = "url(#tex-stone-wall)";
const STONE_LINE = "rgba(60,45,25,.45)";
/** Shade laid over a lit material: the side away from the sun, under eaves. */
const SHADE = "#1a1206";

/**
 * A small building in the board's oblique view: front face, a lit top and a shaded side.
 * (x, y) is the middle of the front face's base.
 */
function Block({
  x,
  y,
  w,
  h,
  d = 7,
  wall = STONE,
  side = STONE_SIDE,
  roof,
  roofDark,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  d?: number;
  wall?: string;
  side?: string;
  roof?: string;
  roofDark?: string;
}) {
  const l = x - w / 2;
  const r = x + w / 2;
  const t = y - h;
  const dx = d;
  const dy = -d * 0.55;
  const sidePath = `M${r} ${y} L${r + dx} ${y + dy} V${t + dy} L${r} ${t} Z`;
  const ridge = `${x + dx / 2} ${t + dy / 2 - h * 0.45 - 3}`;
  return (
    <g>
      {/* contact shadow, cast to the lower right */}
      <ellipse cx={x + dx * 0.7} cy={y + 0.6} rx={w / 2 + dx * 0.8} ry={2.4} fill="url(#contactShadow)" />
      <path d={sidePath} fill={side} stroke={STONE_LINE} strokeWidth={0.4} />
      <path d={sidePath} fill={SHADE} opacity={0.38} />
      <rect x={l} y={t} width={w} height={h} fill={wall} stroke={STONE_LINE} strokeWidth={0.4} />
      <rect x={l} y={t} width={w} height={h} fill="url(#wallShade)" />
      {roof ? (
        <>
          <path
            d={`M${l - 1.5} ${t} L${ridge} L${r + 1.5} ${t} Z`}
            fill={roof}
            stroke={roofDark}
            strokeWidth={0.4}
          />
          <path d={`M${l - 1.5} ${t} L${ridge} L${r + 1.5} ${t} Z`} fill="url(#roofLight)" />
          <path d={`M${r + 1.5} ${t} L${ridge} L${r + dx + 1} ${t + dy} Z`} fill={roof} />
          <path d={`M${r + 1.5} ${t} L${ridge} L${r + dx + 1} ${t + dy} Z`} fill={SHADE} opacity={0.42} />
          {/* eave shadow on the wall */}
          <rect x={l} y={t} width={w} height={1.6} fill={SHADE} opacity={0.3} />
        </>
      ) : (
        <path
          d={`M${l} ${t} L${r} ${t} L${r + dx} ${t + dy} L${l + dx} ${t + dy} Z`}
          fill="url(#tex-marble)"
          stroke={STONE_LINE}
          strokeWidth={0.4}
        />
      )}
    </g>
  );
}

function Olive({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx={1.6} cy={0.6} rx={4.6} ry={1.5} fill="url(#contactShadow)" />
      <rect x={-0.6} y={-3.5} width={1.2} height={3.5} fill="#5a4128" />
      <circle cx={0} cy={-5.5} r={3.6} fill="url(#oliveLeaf)" />
      <circle cx={-1.4} cy={-6.8} r={2} fill="url(#oliveLeaf)" />
      <circle cx={1.6} cy={-6.4} r={1.7} fill="url(#oliveLeaf)" />
    </g>
  );
}

function Prop({ type }: { type: FacilityType }) {
  switch (type) {
    case "residential": // villa with a courtyard wall
      return (
        <g>
          <path d="M-16 6 H12 L17 3" fill="none" stroke={STONE_SIDE} strokeWidth={2} />
          <Block x={-4} y={4} w={18} h={9} roof={TERRACOTTA} roofDark={TERRACOTTA_DARK} />
          <Block x={9} y={1} w={8} h={6} d={5} roof={TERRACOTTA} roofDark={TERRACOTTA_DARK} />
          <rect x={-6} y={-1} width={3} height={5} fill="#7b5a3b" />
          <Olive x={-14} y={2} s={0.8} />
        </g>
      );
    case "research": {
      // temple: podium, columns, pediment
      const cols = [-9, -4.5, 0, 4.5, 9];
      return (
        <g>
          <path d="M-14 6 H14 L19 3 H-9 Z" fill={STONE_SIDE} />
          <rect x={-14} y={2} width={28} height={4} fill={STONE} stroke={STONE_LINE} strokeWidth={0.5} />
          {cols.map((c) => (
            <rect
              key={c}
              x={c - 1.2}
              y={-12}
              width={2.4}
              height={14}
              fill="#f7f4ea"
              stroke={STONE_LINE}
              strokeWidth={0.4}
            />
          ))}
          <rect x={-12} y={-15} width={24} height={3} fill={STONE} stroke={STONE_LINE} strokeWidth={0.5} />
          <path d="M-13 -15 L0 -23 L13 -15 Z" fill="#f3efe2" stroke={GOLD} strokeWidth={0.9} />
          <path d="M13 -15 L0 -23 L5 -25.5 L18 -17.5 Z" fill={TERRACOTTA_DARK} />
        </g>
      );
    }
    case "comms": // beacon tower with a fire bowl
      return (
        <g>
          <Block x={0} y={5} w={9} h={24} d={5} />
          <rect x={-6} y={-21} width={12} height={3} fill={STONE} stroke={STONE_LINE} strokeWidth={0.5} />
          <path d="M-4 -21 Q0 -32 4 -21 Z" fill="#f7a23b" className="pulse" />
          <path d="M-2 -21 Q0 -27 2 -21 Z" fill="#ffd77a" />
          <rect x={-1.2} y={-6} width={2.4} height={4} rx={1.2} fill="#5c6670" />
        </g>
      );
    case "resource": // olive grove in rows
      return (
        <g>
          {[-12, -4, 4, 12].map((x, i) => (
            <g key={x}>
              <Olive x={x} y={-3 + (i % 2) * 2} s={0.9} />
              <Olive x={x + 3} y={6 + (i % 2) * 2} s={0.9} />
            </g>
          ))}
        </g>
      );
    case "industrial": // forge with a chimney and an anvil glow
      return (
        <g>
          <Block x={-2} y={5} w={18} h={10} roof={TERRACOTTA} roofDark={TERRACOTTA_DARK} />
          <Block x={8} y={-2} w={4} h={14} d={3} />
          <ellipse cx={11} cy={-20} rx={4} ry={3.4} fill="url(#smoke)" />
          <ellipse cx={14.5} cy={-26} rx={5.6} ry={4.4} fill="url(#smoke)" />
          <rect x={-5.5} y={-0.5} width={5} height={5} rx={0.8} fill="#2b1a0c" />
          <rect x={-5} y={0.5} width={4} height={4} rx={0.6} fill="#f09a3a" opacity={0.75} />
        </g>
      );
    case "energy": {
      // watermill: a house and a wheel
      return (
        <g>
          <Block x={-4} y={5} w={14} h={11} roof={TERRACOTTA} roofDark={TERRACOTTA_DARK} />
          <circle cx={9} cy={-1} r={7} fill="none" stroke="#7a5a3a" strokeWidth={1.6} />
          {[0, 45, 90, 135].map((a) => (
            <line
              key={a}
              x1={9 + 7 * Math.cos((a * Math.PI) / 180)}
              y1={-1 + 7 * Math.sin((a * Math.PI) / 180)}
              x2={9 - 7 * Math.cos((a * Math.PI) / 180)}
              y2={-1 - 7 * Math.sin((a * Math.PI) / 180)}
              stroke="#8a6a46"
              strokeWidth={1}
            />
          ))}
          <path d="M2 7 Q9 9 18 6" fill="none" stroke="#5fc8dc" strokeWidth={2.2} />
        </g>
      );
    }
    case "defence": // fort: wall with two towers
      return (
        <g>
          <Block x={0} y={5} w={26} h={8} d={6} />
          {[-11, 11].map((x) => (
            <g key={x}>
              <Block x={x} y={6} w={7} h={15} d={4} />
              {[-2.5, 0.5].map((c) => (
                <rect
                  key={c}
                  x={x + c}
                  y={-12}
                  width={2}
                  height={2.5}
                  fill={STONE}
                  stroke={STONE_LINE}
                  strokeWidth={0.4}
                />
              ))}
            </g>
          ))}
          <rect x={-3} y={-1} width={6} height={6} rx={3} fill="#5c6670" />
        </g>
      );
    case "transit": {
      // aqueduct: a run of stone arches carrying a water channel
      const arches = [-14, -5, 4, 13];
      return (
        <g>
          <path d="M-19 -10 L18 -14 L18 -11 L-19 -7 Z" fill={STONE} stroke={STONE_LINE} strokeWidth={0.5} />
          <path d="M-18 -9.6 L17 -13.4" stroke="#5fc8dc" strokeWidth={1.4} />
          {arches.map((x, i) => {
            const top = -8 - i * 1.1;
            return (
              <path
                key={x}
                d={`M${x - 4.5} ${top} H${x + 4.5} V${6 - i} H${x + 2.5} V${top + 7} A2.5 2.5 0 0 0 ${x - 2.5} ${top + 7} V${6 - i} H${x - 4.5} Z`}
                fill={STONE}
                stroke={STONE_LINE}
                strokeWidth={0.5}
              />
            );
          })}
        </g>
      );
    }
  }
}

/** A territory's landmark. Visual only: facilities carry no gameplay effect (approved). */
export const Facility = memo(function Facility({ type }: { type: FacilityType }) {
  return (
    <g transform={`translate(0 ${-HEX * 0.02})`} className="facility">
      <Prop type={type} />
    </g>
  );
});

// --- terrain details ---------------------------------------------------------------------------

function Tree({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  // a round-crowned Mediterranean tree (holm oak / olive), lit from the upper left
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx={2.4} cy={0.4} rx={6} ry={2} fill="url(#contactShadow)" />
      <path d="M-0.6 0 L-0.4 -5 M0.4 -4 L2 -6" stroke="#4e3520" strokeWidth={1.3} strokeLinecap="round" />
      <circle cx={0} cy={-8} r={5.2} fill="url(#leaf)" />
      <circle cx={2.6} cy={-7} r={3.2} fill="url(#leaf)" />
      <circle cx={-2.6} cy={-9.8} r={3.4} fill="url(#leaf)" />
      <circle cx={1.8} cy={-11} r={3} fill="url(#leaf)" />
    </g>
  );
}

/** The Italian cypress: a tall dark flame, the signature tree of a Roman landscape. */
function Cypress({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx={3.4} cy={0.2} rx={4.4} ry={1.4} fill="url(#contactShadow)" />
      <path d="M0 -21 C3.6 -14 3.8 -5 2 -0.5 L-2 -0.5 C-3.8 -5 -3.6 -14 0 -21 Z" fill="url(#cypressLeaf)" />
      <path
        d="M-1.4 -16 Q0 -17 1.2 -15 M-1.9 -11 Q0 -12.4 1.8 -10.4 M-2 -6 Q0 -7.4 2 -5.6"
        stroke="#0f2a15"
        strokeWidth={0.5}
        fill="none"
        opacity={0.55}
      />
    </g>
  );
}

function Rock({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx={2} cy={0.3} rx={7.5} ry={2} fill="url(#contactShadow)" />
      <path d="M-6 0 L-4.5 -5 L0.5 -7.2 L6 -3.2 L5 0 Z" fill="url(#tex-cliff)" />
      <path d="M-6 0 L-4.5 -5 L0.5 -7.2 L6 -3.2 L5 0 Z" fill="#efe7d6" opacity={0.35} />
      <path d="M0.5 -7.2 L6 -3.2 L5 0 L1 -1 Z" fill={SHADE} opacity={0.4} />
      <path d="M-4.5 -5 L0.5 -7.2 L1 -1 L-6 0 Z" fill="#ffffff" opacity={0.16} />
    </g>
  );
}

/** Rows of vines on stakes, in the oblique view. */
function Vineyard({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-11 -6 L9 -9 L13 2 L-7 5 Z" fill="#c9b47a" opacity={0.55} />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <path
            d={`M${-9 + i * 1.1} ${-4.6 + i * 2.6} L${9.6 + i * 1.1} ${-7.4 + i * 2.6}`}
            stroke="#4f7d2c"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeDasharray="1.6 1.1"
          />
          <circle cx={-2 + i * 2.6} cy={-5.4 + i * 2.6} r={0.9} fill="#6d2f6b" />
        </g>
      ))}
    </g>
  );
}

/** A ruined colonnade: column stumps, a standing pair with a lintel, a fallen drum. */
function Ruin({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  const col = (cx: number, h: number) => (
    <g>
      <rect
        x={cx - 1.6}
        y={-h}
        width={3.2}
        height={h}
        fill="url(#tex-marble)"
        stroke="#9c9078"
        strokeWidth={0.4}
      />
      <rect x={cx + 0.4} y={-h} width={1.2} height={h} fill={SHADE} opacity={0.28} />
    </g>
  );
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx={0} cy={0.5} rx={10} ry={2.2} fill="rgba(60,50,30,.2)" />
      <rect x={-10} y={-1.4} width={20} height={2} fill="#ddd4be" />
      {col(-7, 11)}
      {col(-2.5, 11)}
      <rect x={-9.2} y={-13} width={9} height={2.2} fill="#f6f2e8" stroke="#b9ae93" strokeWidth={0.5} />
      {col(2.5, 5)}
      {col(7, 3)}
      <ellipse cx={5} cy={1.6} rx={3} ry={1.4} fill="#e8e1cf" stroke="#b9ae93" strokeWidth={0.4} />
    </g>
  );
}

/** Decorative scatter around the rim of a tile, kept clear of the centre where facilities stand. */
export const TerrainDetail = memo(function TerrainDetail({
  terrain,
  seed,
}: {
  terrain: Terrain;
  seed: number;
}) {
  const spots: [number, number][] = [
    [-0.58, -0.32],
    [0.58, -0.26],
    [-0.64, 0.26],
    [0.54, 0.36],
    [-0.12, 0.6],
  ].map(([x, y]) => [x! * HEX * 0.82, y! * HEX * 0.82 * SQUASH]);
  const pick = spots.filter((_, i) => noise(seed * 7 + i) > (terrain === "grove" ? 0.15 : 0.55));
  const road = seed % 3 === 0;
  const edge = seed % 6;
  // a dirt road from one edge towards the centre
  const ang = (Math.PI / 3) * edge + Math.PI / 6;
  const rx = Math.cos(ang) * HEX * 0.86;
  const ry = Math.sin(ang) * HEX * 0.86 * SQUASH;
  return (
    <g>
      {road && (
        <g>
          {/* a worn track: packed earth with paler wheel ruts */}
          <path
            d={`M${rx} ${ry} Q${rx * 0.4} ${ry * 0.2 + 3} 0 4`}
            stroke="#7d6646"
            strokeOpacity={0.55}
            strokeWidth={4.4}
            fill="none"
            strokeLinecap="round"
          />
          <path
            d={`M${rx} ${ry} Q${rx * 0.4} ${ry * 0.2 + 3} 0 4`}
            stroke="#b9a274"
            strokeOpacity={0.5}
            strokeWidth={1.8}
            fill="none"
            strokeLinecap="round"
          />
        </g>
      )}
      {terrain === "grove" &&
        pick.map(([x, y], i) =>
          i % 2 === 0 ? (
            <Cypress key={i} x={x} y={y + 4} s={0.85 + noise(seed + i) * 0.3} />
          ) : (
            <Tree key={i} x={x} y={y + 4} s={0.85 + noise(seed + i) * 0.3} />
          ),
        )}
      {terrain === "highland" && (
        <>
          {pick.map(([x, y], i) => (
            <Rock key={i} x={x} y={y + 3} s={0.8 + noise(seed + i) * 0.4} />
          ))}
          {seed % 4 === 1 && <Ruin x={spots[3]![0] - 2} y={spots[3]![1] + 3} s={0.75} />}
          {seed % 2 === 0 && <Cypress x={spots[0]![0]} y={spots[0]![1] + 4} s={0.8} />}
        </>
      )}
      {terrain === "meadow" && (
        <>
          {pick
            .slice(0, 2)
            .map(([x, y], i) =>
              i === 0 && seed % 2 ? (
                <Cypress key={i} x={x} y={y + 4} s={0.8} />
              ) : (
                <Tree key={i} x={x} y={y + 4} s={0.75} />
              ),
            )}
          {seed % 4 === 1 && <Vineyard x={spots[2]![0] + 2} y={spots[2]![1] + 2} s={0.7} />}
        </>
      )}
      {terrain === "shore" && (
        <>
          {seed % 2 === 0 && <Vineyard x={spots[1]![0] - 2} y={spots[1]![1] + 2} s={0.72} />}
          {pick.slice(0, 2).map(([x, y], i) => (
            <Rock key={i} x={x} y={y + 2} s={0.55} />
          ))}
          {seed % 3 === 1 && <Cypress x={spots[4]![0]} y={spots[4]![1] + 3} s={0.75} />}
        </>
      )}
    </g>
  );
});

// --- shared pieces ------------------------------------------------------------------------------

/** The faction a piece of art is drawn for (a subset of the map's SeatStyle). */
export interface ArtFaction {
  color: string;
  deep: string;
  emblem: EmblemId;
}

const GOLD = "#c9a23e";
const GOLD_DARK = "#8a6a1e";
const GOLD_LIGHT = "#f2d67a";
const MARBLE = "url(#tex-marble-v)";
const VEIN = "#9aa3ad";

/** Each flag catches the wind at its own moment (a phase from its colour), never in lockstep. */
const windPhase = (color: string) =>
  `${-(([...color].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) >>> 0) % 47) / 10}s`;

/** The zodiac glyph worked in gold thread: a dark under-stitch for depth, then the gold. */
function GoldGlyph({ f, size }: { f: ArtFaction; size: number }) {
  return (
    <>
      <g transform={`translate(${size * 0.04} ${size * 0.05})`} opacity={0.45}>
        <EmblemShape emblem={f.emblem} size={size} color="#1a1004" />
      </g>
      <EmblemShape emblem={f.emblem} size={size} color="url(#goldThread)" />
    </>
  );
}

/**
 * A flag on a gilded pole: a hanging cloth in the sign's colour, woven linen with soft folds, the
 * zodiac glyph embroidered in gold, a fringe of gold tassels. It sways a little in the wind.
 */
export function Standard({
  x,
  y,
  h,
  f,
  scale = 1,
}: {
  x: number;
  y: number;
  h: number;
  f: ArtFaction;
  scale?: number;
}) {
  const w = 26 * scale;
  const cloth = 30 * scale;
  const top = y - h;
  const bar = top + 6 * scale;
  const shape = `M${x - w / 2} ${bar} H${x + w / 2} V${bar + cloth} L${x + w / 4} ${bar + cloth - 4 * scale} L${x} ${bar + cloth + 2 * scale} L${x - w / 4} ${bar + cloth - 4 * scale} L${x - w / 2} ${bar + cloth} Z`;
  return (
    <g className="standard">
      {/* pole: turned bronze, lit from the left */}
      <rect x={x - 1.5 * scale} y={top} width={3 * scale} height={h} fill="url(#bronzePole)" />
      <circle
        cx={x}
        cy={top - 3 * scale}
        r={3.4 * scale}
        fill="url(#goldMedal)"
        stroke={GOLD_DARK}
        strokeWidth={0.6}
      />
      <rect
        x={x - w / 2 - 3}
        y={bar - 1.3 * scale}
        width={w + 6}
        height={2.6 * scale}
        rx={1.3 * scale}
        fill="url(#bronzeBar)"
      />
      <g
        className="standard__cloth"
        style={{ transformOrigin: `${x}px ${bar}px`, animationDelay: windPhase(f.color) }}
      >
        <path d={shape} fill={f.color} />
        <path d={shape} fill="url(#tex-linen)" />
        <path d={shape} fill="url(#clothFolds)" />
        <path d={shape} fill="none" stroke={f.deep} strokeWidth={0.7} />
        {/* gold-thread borders */}
        <path
          d={`M${x - w / 2} ${bar + 2.6} H${x + w / 2}`}
          stroke="url(#goldThread)"
          strokeWidth={1.4 * scale}
        />
        <g transform={`translate(${x} ${bar + cloth / 2 + 1})`}>
          <GoldGlyph f={f} size={17 * scale} />
        </g>
        {[-0.5, -0.25, 0, 0.25, 0.5].map((k) => (
          <circle
            key={k}
            cx={x + k * w}
            cy={bar + cloth + (k === 0 ? 3.2 : Math.abs(k) === 0.25 ? -2.4 : 1.2) * scale}
            r={1.1 * scale}
            fill="url(#goldMedal)"
          />
        ))}
      </g>
    </g>
  );
}

// --- Home Base ---------------------------------------------------------------------------------

/** A Home Base: a marble keep with towers roofed in the faction's colour, under its tall standard. */
export const HomeKeep = memo(function HomeKeep({ f }: { f: ArtFaction }) {
  const tower = (tx: number, ty: number, hgt: number, w: number) => (
    <g>
      <rect
        x={tx - w / 2}
        y={ty - hgt}
        width={w}
        height={hgt}
        fill={MARBLE}
        stroke={VEIN}
        strokeWidth={0.8}
      />
      <rect
        x={tx - w / 2 - 1.5}
        y={ty - hgt - 3}
        width={w + 3}
        height={3.5}
        fill="#e9edf1"
        stroke={VEIN}
        strokeWidth={0.6}
      />
      <rect x={tx - w / 2} y={ty - hgt} width={w} height={hgt} fill="url(#wallShade)" />
      <rect x={tx + w / 6} y={ty - hgt} width={w / 3} height={hgt} fill={SHADE} opacity={0.22} />
      <path
        d={`M${tx - w / 2 - 1} ${ty - hgt - 3} L${tx} ${ty - hgt - 14} L${tx + w / 2 + 1} ${ty - hgt - 3} Z`}
        fill={TERRACOTTA}
      />
      <path
        d={`M${tx - w / 2 - 1} ${ty - hgt - 3} L${tx} ${ty - hgt - 14} L${tx + w / 2 + 1} ${ty - hgt - 3} Z`}
        fill={f.color}
        opacity={0.55}
      />
      <path
        d={`M${tx} ${ty - hgt - 14} L${tx + w / 2 + 1} ${ty - hgt - 3} L${tx} ${ty - hgt - 3} Z`}
        fill={SHADE}
        opacity={0.32}
      />
      <circle cx={tx} cy={ty - hgt - 14} r={1.3} fill={GOLD_LIGHT} />
      <rect x={tx - 1.5} y={ty - hgt / 2 - 3} width={3} height={5} rx={1.5} fill="#5c6670" />
    </g>
  );
  return (
    <g className="home-keep" transform="translate(0 2)">
      <ellipse cx={6} cy={6} rx={32} ry={11} fill="url(#contactShadow)" />
      <Standard x={2} y={-20} h={60} f={f} />
      {tower(-19, 2, 24, 10)}
      {tower(19, 2, 24, 10)}
      <rect x={-15} y={-15} width={30} height={19} fill={MARBLE} stroke={VEIN} strokeWidth={0.6} />
      <rect x={-15} y={-15} width={30} height={19} fill="url(#wallShade)" />
      <path d="M-12 -15 A12 8 0 0 1 12 -15 Z" fill="#eef1f4" stroke="#b7a165" strokeWidth={1} />
      <rect x={-4} y={-6} width={8} height={10} rx={4} fill="#56606a" />
      {tower(-8, 6, 13, 7)}
      {tower(8, 6, 13, 7)}
      <path d="M-18 6 H18" stroke={GOLD} strokeWidth={1.4} />
    </g>
  );
});

// --- Gate --------------------------------------------------------------------------------------

/** How the Gate stands for the viewing player (see gateAccess in the rules). */
export type GateMark = "open" | "cut" | "closed" | "reach" | "none";

const MARK_STYLE: Record<Exclude<GateMark, "none">, { fill: string; text: string }> = {
  open: { fill: "#15803d", text: "OPEN" },
  cut: { fill: "#c2410c", text: "CUT OFF" },
  closed: { fill: "#9f1239", text: "CLOSED" },
  reach: { fill: "#1d4ed8", text: "IN REACH" },
};

/**
 * A marble Gate arch. The round plaque on the arch is the Gate's ORIGINAL region (fixed, engraved;
 * "F" for a Free Gate); the banner on its own pole is the CURRENT controller and changes on
 * capture. GateRibbon (drawn above all the art) says what the Gate means for the viewer.
 */
export const GateArch = memo(function GateArch({
  origin,
  controller,
}: {
  origin: ArtFaction | null;
  controller: ArtFaction | null;
}) {
  const y = 0;
  return (
    <g className="gate-arch">
      <ellipse cx={6} cy={y + 5} rx={26} ry={8} fill="url(#contactShadow)" />
      <path
        d={`M-16 ${y + 4} V${y - 18} A16 16 0 0 1 16 ${y - 18} V${y + 4} H8 V${y - 14} A8 8 0 0 0 -8 ${y - 14} V${y + 4} Z`}
        fill={MARBLE}
        stroke="#8f8a7c"
        strokeWidth={0.7}
      />
      {/* the arch's inner faces, in shadow */}
      <path
        d={`M8 ${y + 4} V${y - 14} A8 8 0 0 0 -8 ${y - 14} V${y + 4} H-6 V${y - 13} A6 6 0 0 1 6 ${y - 13} V${y + 4} Z`}
        fill={SHADE}
        opacity={0.3}
      />
      <path d={`M-18 ${y - 20} A18 18 0 0 1 18 ${y - 20}`} fill="none" stroke={GOLD} strokeWidth={2} />
      {/* engraved plaque: the original region, never changes */}
      <circle cx={0} cy={y - 28} r={8.6} fill="#f1ece0" stroke="#b28f3b" strokeWidth={1.6} />
      <circle cx={0} cy={y - 28} r={6.7} fill={origin ? origin.color : "#7a8594"} />
      {origin ? (
        <g transform={`translate(0 ${y - 28})`}>
          <EmblemShape emblem={origin.emblem} size={10} color="url(#goldThread)" />
        </g>
      ) : (
        <text x={0} y={y - 24.6} textAnchor="middle" className="gate-free">
          F
        </text>
      )}
      {/* the controller's banner: changes the moment the Gate is captured */}
      {controller && (
        <g className="gate-banner raise" key={controller.color}>
          <rect x={21} y={y - 42} width={2.2} height={44} fill="url(#bronzePole)" />
          <circle cx={22} cy={y - 43} r={2} fill="url(#goldMedal)" />
          <g
            className="standard__cloth"
            style={{ transformOrigin: `22px ${y - 41}px`, animationDelay: windPhase(controller.color) }}
          >
            <path d={`M22 ${y - 41} h17 v20 l-8.5 -4 l-8.5 4 Z`} fill={controller.color} />
            <path d={`M22 ${y - 41} h17 v20 l-8.5 -4 l-8.5 4 Z`} fill="url(#tex-linen)" />
            <path d={`M22 ${y - 41} h17 v20 l-8.5 -4 l-8.5 4 Z`} fill="url(#clothFolds)" />
            <path
              d={`M22 ${y - 41} h17 v20 l-8.5 -4 l-8.5 4 Z`}
              fill="none"
              stroke={controller.deep}
              strokeWidth={0.6}
            />
            <g transform={`translate(30.5 ${y - 32})`}>
              <GoldGlyph f={controller} size={12} />
            </g>
          </g>
        </g>
      )}
    </g>
  );
});

/** The ribbon under a Gate that says what it means for the viewing player. */
export function GateRibbon({ mark }: { mark: Exclude<GateMark, "none"> }) {
  const m = MARK_STYLE[mark];
  const w = m.text.length * 6 + 14;
  return (
    <g className={`gate-mark gate-mark--${mark}`} transform="translate(-8 15)">
      <rect x={-w / 2} y={-6.5} width={w} height={12} rx={6} fill={m.fill} stroke="#fff" strokeWidth={1.2} />
      <text y={2.6} textAnchor="middle" className="gate-mark__t">
        {m.text}
      </text>
    </g>
  );
}

// --- CORE --------------------------------------------------------------------------------------

/** The CORE: a monumental marble rotunda crowned by a floating crystal. */
export const CoreSpire = memo(function CoreSpire({ holder }: { holder: ArtFaction | null }) {
  const cols = [-22, -13, -4.5, 4.5, 13, 22];
  return (
    <g className="core-spire" transform="translate(0 -4)">
      <ellipse cx={0} cy={10} rx={46} ry={19} fill={MARBLE} stroke="#a99a74" strokeWidth={1.2} />
      <ellipse cx={0} cy={4} rx={38} ry={15} fill="url(#tex-marble)" stroke={GOLD_DARK} strokeWidth={0.8} />
      <ellipse cx={0} cy={4} rx={30} ry={11} fill="none" stroke="#e5dcc4" strokeWidth={1} />
      {cols.map((c) => (
        <rect
          key={c}
          x={c - 2.2}
          y={-30}
          width={4.4}
          height={34}
          fill={MARBLE}
          stroke="#8f8a7c"
          strokeWidth={0.4}
        />
      ))}
      {cols.map((c) => (
        <rect key={`s${c}`} x={c + 0.6} y={-30} width={1.6} height={34} fill={SHADE} opacity={0.25} />
      ))}
      <rect x={-28} y={-35} width={56} height={5.5} fill={MARBLE} stroke={GOLD_DARK} strokeWidth={0.6} />
      <rect x={-28} y={-30} width={56} height={1.8} fill="#1a1206" opacity={0.3} />
      <path d="M-26 -35 A26 19 0 0 1 26 -35 Z" fill={MARBLE} stroke={GOLD_DARK} strokeWidth={0.8} />
      <path d="M-26 -35 A26 19 0 0 1 26 -35 Z" fill="url(#domeShade)" />
      <circle cx={0} cy={-64} r={18} fill="url(#coreGlow)" className="pulse" />
      <path d="M0 -82 L9 -64 L0 -48 L-9 -64 Z" fill="#5fd4ff" stroke="#e9fbff" strokeWidth={1.2} />
      <path d="M0 -82 L9 -64 L0 -64 Z" fill="#b4efff" />
      {holder && (
        <g transform="translate(0 -30)" className="raise" key={holder.color}>
          <Standard x={30} y={2} h={44} f={holder} scale={0.8} />
        </g>
      )}
    </g>
  );
});
