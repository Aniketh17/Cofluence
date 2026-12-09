/**
 * Vector artwork placed on territories. Modular on purpose: each piece can later be swapped for
 * supplied raster artwork without touching the map logic.
 *
 * The facility miniatures reuse the bright floating-island set from board/Facility.tsx
 * (white and light-grey architecture, glass, restrained orange accents). Facilities are visual
 * only: they carry no gameplay effect (approved).
 */
import { memo } from "react";
import type { FacilityKind } from "../../domain/constants.ts";
import type { FacilityType, Terrain } from "../../domain/hex/layout.ts";
import { FacilityArt } from "../board/Facility.tsx";
import { Box, Cylinder, P, pts as isoPts, shade } from "../board/iso.tsx";
import { HEX, SQUASH, noise } from "./geometry.ts";

const WHITE = "#f4f7fb";
const GREY = "#d9e1ec";
const GLASS = "#7fd8f2";
const ORANGE = "#f7a23b";

/** Old island art is drawn for a 50-unit island; this fits it onto one territory. */
const FACILITY_SCALE = 0.36;

const FACILITY_ART: Record<FacilityType, FacilityKind> = {
  residential: "skyline",
  energy: "solar",
  comms: "signal",
  resource: "hydro",
  industrial: "foundry",
  research: "dome",
  defence: "depot",
  transit: "maglev",
};

export const FACILITY_NAMES: Record<FacilityType, string> = {
  residential: "Residential quarter",
  energy: "Energy plant",
  comms: "Comms tower",
  resource: "Resource works",
  industrial: "Industrial yard",
  research: "Research complex",
  defence: "Defence post",
  transit: "Transit hub",
};

export const Facility = memo(function Facility({ type }: { type: FacilityType }) {
  return (
    <g transform={`translate(0 ${-HEX * 0.08}) scale(${FACILITY_SCALE})`}>
      <FacilityArt kind={FACILITY_ART[type]} />
    </g>
  );
});

// --- terrain details ---------------------------------------------------------------------------

function Tree({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx={0} cy={0} rx={4.2} ry={1.8} fill="rgba(20,70,40,.22)" />
      <path d="M0 -13 L5.2 -2.4 L-5.2 -2.4 Z" fill="#3fa457" />
      <path d="M0 -15.5 L4 -7 L-4 -7 Z" fill="#5cc46b" />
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

// --- Home Base ---------------------------------------------------------------------------------

/** A Home Base keep: a modern white tower complex wearing the owner's colour. */
export const HomeKeep = memo(function HomeKeep({ color }: { color: string }) {
  const roof = shade(color, 0.1);
  return (
    <g transform={`translate(0 ${-HEX * 0.05}) scale(0.4)`}>
      <polygon points={isoPts([P(-42, -42), P(38, -42), P(38, 38), P(-42, 38)])} fill="#eef3f9" />
      <polygon points={isoPts([P(-36, -36), P(32, -36), P(32, 32), P(-36, 32)])} fill={shade(color, 0.72)} />
      <Box x={-32} y={-8} w={16} d={30} h={26} color={WHITE} windows={{ color: GLASS, rows: 3, cols: 2 }} />
      <Box x={8} y={-32} w={26} d={14} h={22} color={GREY} windows={{ color: GLASS, rows: 2, cols: 3 }} />
      <Box x={-14} y={-14} w={28} d={28} h={46} color={WHITE} windows={{ color: GLASS, rows: 5, cols: 3 }} />
      <Box x={-16} y={-16} w={32} d={32} z={46} h={4} color={roof} />
      <Box x={-8} y={-8} w={16} d={16} z={50} h={20} color={GLASS} top="#d9f7ff" />
      <Box x={-10} y={-10} w={20} d={20} z={70} h={3} color={ORANGE} />
      <Cylinder x={18} y={18} r={5} h={18} color={WHITE} top={roof} />
      {(() => {
        const [bx, by] = P(0, 0, 73);
        const [tx, ty] = P(0, 0, 112);
        return (
          <g>
            <line x1={bx} y1={by} x2={tx} y2={ty} stroke="#ffffff" strokeWidth={2.6} strokeLinecap="round" />
            <path
              d={`M${tx} ${ty} l24 5 l-24 9 z`}
              fill={color}
              stroke={shade(color, -0.3)}
              strokeWidth={1.2}
            />
          </g>
        );
      })()}
    </g>
  );
});

// --- Gate --------------------------------------------------------------------------------------

/** A Gate: twin pylons and a light arch marking the bridge head to the CORE. */
export const GateArch = memo(function GateArch() {
  const [ax, ay] = P(-22, 6, 40);
  const [bx, by] = P(6, -22, 40);
  return (
    <g transform={`translate(0 ${-HEX * 0.04}) scale(0.42)`}>
      <polygon points={isoPts([P(-34, -34), P(30, -34), P(30, 30), P(-34, 30)])} fill="#eef3f9" />
      <polygon points={isoPts([P(-26, -6), P(26, -6), P(26, 6), P(-26, 6)])} fill="#dfe8f3" />
      <Box x={-26} y={2} w={8} d={8} h={40} color={WHITE} />
      <Box x={2} y={-26} w={8} d={8} h={40} color={WHITE} />
      <Box x={-27} y={1} w={10} d={10} z={40} h={3} color={ORANGE} />
      <Box x={1} y={-27} w={10} d={10} z={40} h={3} color={ORANGE} />
      <path
        d={`M${ax} ${ay} Q ${(ax + bx) / 2} ${Math.min(ay, by) - 26} ${bx} ${by}`}
        fill="none"
        stroke="#7fe3f7"
        strokeWidth={4}
        strokeLinecap="round"
        className="halo"
      />
      <circle cx={(ax + bx) / 2} cy={Math.min(ay, by) - 13} r={4} fill="#ffffff" className="pulse" />
    </g>
  );
});

// --- CORE --------------------------------------------------------------------------------------

export const CoreSpire = memo(function CoreSpire() {
  return (
    <g transform={`translate(0 ${-HEX * 0.12}) scale(0.52)`}>
      <FacilityArt kind="core" />
    </g>
  );
});
