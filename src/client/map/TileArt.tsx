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

const TERRACOTTA = "#c8643b";
const TERRACOTTA_DARK = "#93432a";
const STONE = "#e9e2d0";
const STONE_SIDE = "#c9bfa5";
const STONE_LINE = "#a79a7a";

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
  return (
    <g>
      <path d={`M${r} ${y} L${r + dx} ${y + dy} V${t + dy} L${r} ${t} Z`} fill={side} stroke={STONE_LINE} strokeWidth={0.5} />
      <rect x={l} y={t} width={w} height={h} fill={wall} stroke={STONE_LINE} strokeWidth={0.5} />
      {roof ? (
        <>
          <path
            d={`M${l - 1.5} ${t} L${x + dx / 2} ${t + dy / 2 - h * 0.45 - 3} L${r + 1.5} ${t} Z`}
            fill={roof}
            stroke={roofDark}
            strokeWidth={0.6}
          />
          <path
            d={`M${r + 1.5} ${t} L${x + dx / 2} ${t + dy / 2 - h * 0.45 - 3} L${r + dx + 1} ${t + dy} Z`}
            fill={roofDark}
          />
        </>
      ) : (
        <path d={`M${l} ${t} L${r} ${t} L${r + dx} ${t + dy} L${l + dx} ${t + dy} Z`} fill="#f6f2e6" stroke={STONE_LINE} strokeWidth={0.5} />
      )}
    </g>
  );
}

function Olive({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx={0} cy={0.5} rx={3.6} ry={1.4} fill="rgba(30,60,20,.25)" />
      <rect x={-0.6} y={-3.5} width={1.2} height={3.5} fill="#7a5a3a" />
      <circle cx={0} cy={-5.5} r={3.6} fill="#7d9a52" />
      <circle cx={-1.2} cy={-6.6} r={1.8} fill="#9db66c" />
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
            <rect key={c} x={c - 1.2} y={-12} width={2.4} height={14} fill="#f7f4ea" stroke={STONE_LINE} strokeWidth={0.4} />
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
          <circle cx={11} cy={-21} r={3} fill="rgba(180,180,180,0.5)" />
          <circle cx={14} cy={-26} r={3.8} fill="rgba(200,200,200,0.35)" />
          <rect x={-6} y={-1} width={6} height={6} rx={1} fill="#f7a23b" opacity={0.85} />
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
                <rect key={c} x={x + c} y={-12} width={2} height={2.5} fill={STONE} stroke={STONE_LINE} strokeWidth={0.4} />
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
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx={0} cy={0} rx={4.2} ry={1.8} fill="rgba(20,70,40,.22)" />
      <path d="M0 -13 L5.2 -2.4 L-5.2 -2.4 Z" fill="#2f7d3c" />
      <path d="M0 -15.5 L4 -7 L-4 -7 Z" fill="#4a9e48" />
      <rect x={-0.8} y={-2.6} width={1.6} height={2.6} fill="#8a5a36" />
    </g>
  );
}

function Rock({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-6 0 L-4 -5 L1 -7 L6 -3 L5 0 Z" fill="#b9c2d4" />
      <path d="M1 -7 L6 -3 L5 0 L1 -1 Z" fill="#9aa4bb" />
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
    [-0.55, -0.3],
    [0.55, -0.25],
    [-0.6, 0.25],
    [0.5, 0.35],
    [-0.1, 0.55],
  ].map(([x, y]) => [x! * HEX * 0.82, y! * HEX * 0.82 * SQUASH]);
  const pick = spots.filter((_, i) => noise(seed * 7 + i) > (terrain === "grove" ? 0.15 : 0.6));
  return (
    <g>
      {terrain === "grove" &&
        pick.map(([x, y], i) => <Tree key={i} x={x} y={y + 4} s={0.9 + noise(seed + i) * 0.3} />)}
      {terrain === "highland" &&
        pick.map(([x, y], i) => <Rock key={i} x={x} y={y + 3} s={0.8 + noise(seed + i) * 0.4} />)}
      {terrain === "meadow" && pick.slice(0, 2).map(([x, y], i) => <Tree key={i} x={x} y={y + 4} s={0.75} />)}
      {terrain === "shore" &&
        pick
          .slice(0, 3)
          .map(([x, y], i) => (
            <circle key={i} cx={x} cy={y + 2} r={1.6} fill={i % 2 ? "#ffd37a" : "#ffffff"} opacity={0.9} />
          ))}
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
const MARBLE = "url(#marble)";
const VEIN = "#9aa3ad";

/** A Roman standard: gold pole and crossbar, a hanging cloth with the faction's emblem, tassels. */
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
  return (
    <g className="standard">
      <line x1={x} y1={y} x2={x} y2={top} stroke={GOLD_DARK} strokeWidth={3 * scale} />
      <line x1={x} y1={y} x2={x} y2={top} stroke="#e9c766" strokeWidth={1.4 * scale} />
      <circle cx={x} cy={top - 3 * scale} r={3.4 * scale} fill={GOLD_LIGHT} stroke={GOLD_DARK} strokeWidth={0.8} />
      <line
        x1={x - w / 2 - 3}
        y1={bar}
        x2={x + w / 2 + 3}
        y2={bar}
        stroke={GOLD}
        strokeWidth={2.4 * scale}
        strokeLinecap="round"
      />
      <path
        d={`M${x - w / 2} ${bar} H${x + w / 2} V${bar + cloth} L${x + w / 4} ${bar + cloth - 5 * scale} L${x} ${bar + cloth + 2 * scale} L${x - w / 4} ${bar + cloth - 5 * scale} L${x - w / 2} ${bar + cloth} Z`}
        fill={f.color}
        stroke={f.deep}
        strokeWidth={1}
      />
      <path d={`M${x - w / 2} ${bar + 3} H${x + w / 2}`} stroke="#e7c35a" strokeWidth={1.3 * scale} />
      <g transform={`translate(${x} ${bar + cloth / 2 + 1})`}>
        <EmblemShape emblem={f.emblem} size={18 * scale} color="#f6e3a1" />
      </g>
    </g>
  );
}

// --- Home Base ---------------------------------------------------------------------------------

/** A Home Base: a marble keep with towers roofed in the faction's colour, under its tall standard. */
export const HomeKeep = memo(function HomeKeep({ f }: { f: ArtFaction }) {
  const tower = (tx: number, ty: number, hgt: number, w: number) => (
    <g>
      <rect x={tx - w / 2} y={ty - hgt} width={w} height={hgt} fill={MARBLE} stroke={VEIN} strokeWidth={0.8} />
      <rect
        x={tx - w / 2 - 1.5}
        y={ty - hgt - 3}
        width={w + 3}
        height={3.5}
        fill="#e9edf1"
        stroke={VEIN}
        strokeWidth={0.6}
      />
      <path
        d={`M${tx - w / 2 - 1} ${ty - hgt - 3} L${tx} ${ty - hgt - 14} L${tx + w / 2 + 1} ${ty - hgt - 3} Z`}
        fill={f.color}
        stroke={f.deep}
        strokeWidth={0.8}
      />
      <circle cx={tx} cy={ty - hgt - 14} r={1.3} fill={GOLD_LIGHT} />
      <rect x={tx - 1.5} y={ty - hgt / 2 - 3} width={3} height={5} rx={1.5} fill="#5c6670" />
    </g>
  );
  return (
    <g className="home-keep" transform="translate(0 2)">
      <ellipse cx={0} cy={4} rx={28} ry={11} fill="rgba(40,50,30,0.2)" />
      <Standard x={2} y={-20} h={60} f={f} />
      {tower(-19, 2, 24, 10)}
      {tower(19, 2, 24, 10)}
      <rect x={-15} y={-15} width={30} height={19} fill={MARBLE} stroke={VEIN} strokeWidth={0.8} />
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
      <ellipse cx={0} cy={y + 4} rx={22} ry={8} fill="rgba(40,50,30,0.18)" />
      <path
        d={`M-16 ${y + 4} V${y - 18} A16 16 0 0 1 16 ${y - 18} V${y + 4} H8 V${y - 14} A8 8 0 0 0 -8 ${y - 14} V${y + 4} Z`}
        fill={MARBLE}
        stroke="#9ba2aa"
        strokeWidth={1}
      />
      <path d={`M-18 ${y - 20} A18 18 0 0 1 18 ${y - 20}`} fill="none" stroke={GOLD} strokeWidth={2} />
      {/* engraved plaque: the original region, never changes */}
      <circle cx={0} cy={y - 28} r={8.6} fill="#f1ece0" stroke="#b28f3b" strokeWidth={1.6} />
      <circle cx={0} cy={y - 28} r={6.7} fill={origin ? origin.color : "#7a8594"} />
      {origin ? (
        <g transform={`translate(0 ${y - 28})`}>
          <EmblemShape emblem={origin.emblem} size={10} color="#fbefc6" />
        </g>
      ) : (
        <text x={0} y={y - 24.6} textAnchor="middle" className="gate-free">
          F
        </text>
      )}
      {/* the controller's banner: changes the moment the Gate is captured */}
      {controller && (
        <g className="gate-banner raise" key={controller.color}>
          <line x1={22} y1={y + 2} x2={22} y2={y - 42} stroke={GOLD_DARK} strokeWidth={2.2} />
          <circle cx={22} cy={y - 43} r={2} fill={GOLD_LIGHT} />
          <path d={`M22 ${y - 41} h17 v20 l-8.5 -4 l-8.5 4 Z`} fill={controller.color} stroke={controller.deep} strokeWidth={0.8} />
          <g transform={`translate(30.5 ${y - 32})`}>
            <EmblemShape emblem={controller.emblem} size={11} color="#f6e3a1" />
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
      <ellipse cx={0} cy={4} rx={38} ry={15} fill="#f6f2e8" stroke={GOLD} strokeWidth={1.4} />
      <ellipse cx={0} cy={4} rx={30} ry={11} fill="none" stroke="#e5dcc4" strokeWidth={1} />
      {cols.map((c) => (
        <rect key={c} x={c - 2.2} y={-30} width={4.4} height={34} fill={MARBLE} stroke="#a8aeb5" strokeWidth={0.5} />
      ))}
      <rect x={-28} y={-35} width={56} height={5.5} fill="#eef0f2" stroke={GOLD} strokeWidth={1} />
      <path d="M-26 -35 A26 19 0 0 1 26 -35 Z" fill="#f3f4f6" stroke={GOLD} strokeWidth={1.4} />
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
