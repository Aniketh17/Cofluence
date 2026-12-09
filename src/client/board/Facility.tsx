import { memo } from "react";
import type { FacilityKind } from "../../domain/constants.ts";
import { Box, Cylinder, P, Tank, pts, shade } from "./iso.tsx";

/**
 * Floating-island facility miniatures in the bright Shattered World style:
 * turquoise rims, green landscaping, white/light-grey architecture, warm orange accents,
 * low-poly indigo rock undersides. Drawn entirely in SVG so they stay crisp at any size.
 */

const WHITE = "#f4f7fb";
const GREY = "#d9e1ec";
const GLASS = "#7fd8f2";
const ORANGE = "#f7a23b";
const GREEN = "#7ccf6a";
const TEAL = "#5fcfdc";

export const islandRadius = (kind: FacilityKind) => (kind === "core" ? 66 : 50);

function octagon(R: number, c: number): [number, number][] {
  return [
    [-R + c, -R],
    [R - c, -R],
    [R, -R + c],
    [R, R - c],
    [R - c, R],
    [-R + c, R],
    [-R, R - c],
    [-R, -R + c],
  ];
}

/** Deterministic pseudo-random for rock facets. */
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export const Island = memo(function Island({ kind, seed }: { kind: FacilityKind; seed: number }) {
  const R = islandRadius(kind);
  const c = R * 0.42;
  const D = kind === "core" ? 20 : 16;
  const oct = octagon(R, c);
  const topPts = oct.map(([x, y]) => P(x, y, 0));
  const inner = octagon(R - 7, c - 2.9).map(([x, y]) => P(x, y, 0.01));

  // visible cliff faces: edges 2→3 (+x), 3→4 (diag), 4→5 (+y), plus the edge-on sides for clean silhouettes
  const faces: { a: number; b: number; col: string }[] = [
    { a: 1, b: 2, col: "#3a4aa6" },
    { a: 2, b: 3, col: "#33429a" },
    { a: 3, b: 4, col: "#3d4fb0" },
    { a: 4, b: 5, col: "#4a5dc4" },
    { a: 5, b: 6, col: "#4558bd" },
  ];

  // underside: low-poly rock hanging below the visible bottom chain
  const chain = [6, 5, 4, 3, 2, 1].map((i) => P(oct[i]![0], oct[i]![1], -D));
  const depth = kind === "core" ? 120 : 92;
  const [tx, ty] = P(0, 0, -D);
  const tip: [number, number] = [tx + (hash(seed) - 0.5) * 14, ty + depth];
  const mids = chain.map(([x, y], i) => {
    const k = 0.48 + hash(seed + i) * 0.14;
    return [x + (tip[0] - x) * k + (hash(seed + i * 3) - 0.5) * 10, y + (tip[1] - y) * k] as [number, number];
  });
  const rock = ["#2f3d93", "#36459f", "#2a3787", "#3c4cab", "#28347f", "#34439c"];

  return (
    <g className="island">
      {/* hanging energy strands like the reference's orange light lines */}
      <line
        x1={chain[1]![0] + 6}
        y1={chain[1]![1]}
        x2={chain[1]![0] + 6}
        y2={chain[1]![1] + depth * 1.15}
        className="strand"
      />
      <line
        x1={chain[4]![0] - 4}
        y1={chain[4]![1]}
        x2={chain[4]![0] - 4}
        y2={chain[4]![1] + depth * 0.95}
        className="strand strand--cyan"
      />
      {chain.slice(0, -1).map((p, i) => (
        <polygon
          key={`u${i}`}
          points={pts([p, chain[i + 1]!, mids[i + 1]!, mids[i]!])}
          fill={rock[i % rock.length]}
        />
      ))}
      {mids.slice(0, -1).map((m, i) => (
        <polygon key={`t${i}`} points={pts([m, mids[i + 1]!, tip])} fill={rock[(i + 3) % rock.length]} />
      ))}
      {/* small floating debris */}
      <rect
        x={tip[0] + 38}
        y={tip[1] - 30}
        width={6}
        height={6}
        fill="#8fa0d8"
        transform={`rotate(20 ${tip[0] + 41} ${tip[1] - 27})`}
        className="debris"
      />
      <rect
        x={tip[0] - 46}
        y={tip[1] - 52}
        width={4}
        height={4}
        fill="#aab7e6"
        className="debris debris--b"
      />
      {faces.map(({ a, b, col }) => {
        const A = oct[a]!;
        const B = oct[b]!;
        const quad = [P(A[0], A[1], 0), P(B[0], B[1], 0), P(B[0], B[1], -D), P(A[0], A[1], -D)];
        return <polygon key={`f${a}`} points={pts(quad)} fill={col} />;
      })}
      {/* circuit traces on the cliff faces */}
      {[3, 4].map((a) => {
        const A = oct[a]!;
        const B = oct[a + 1]!;
        const lerp = (t: number, z: number) => P(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, z);
        const [x1, y1] = lerp(0.2, -D * 0.35);
        const [x2, y2] = lerp(0.55, -D * 0.35);
        const [x3, y3] = lerp(0.62, -D * 0.7);
        const [x4, y4] = lerp(0.9, -D * 0.7);
        return (
          <polyline
            key={`c${a}`}
            points={`${x1},${y1} ${x2},${y2} ${x3},${y3} ${x4},${y4}`}
            fill="none"
            stroke="#8fe3ff"
            strokeOpacity={0.55}
            strokeWidth={1.1}
          />
        );
      })}
      <polygon points={pts(topPts)} fill={TEAL} />
      <polygon points={pts(inner)} fill={kind === "core" ? "#e9f3fb" : GREEN} />
      <polyline
        points={pts([topPts[2]!, topPts[3]!, topPts[4]!, topPts[5]!])}
        fill="none"
        stroke="#bff3ff"
        strokeWidth={1.4}
        strokeOpacity={0.8}
      />
    </g>
  );
});

const Tree = ({ x, y, r = 4.5 }: { x: number; y: number; r?: number }) => {
  const [cx, cy] = P(x, y, 0);
  return (
    <g>
      <ellipse cx={cx} cy={cy} rx={r * 0.9} ry={r * 0.45} fill="rgba(20,70,40,.25)" />
      <circle cx={cx} cy={cy - r * 1.1} r={r} fill="#4fb35a" />
      <circle cx={cx - r * 0.3} cy={cy - r * 1.4} r={r * 0.55} fill="#7fd77a" />
    </g>
  );
};

function Paving({
  x,
  y,
  w,
  d,
  color = "#e8eef6",
}: {
  x: number;
  y: number;
  w: number;
  d: number;
  color?: string;
}) {
  return <polygon points={pts([P(x, y), P(x + w, y), P(x + w, y + d), P(x, y + d)])} fill={color} />;
}

function Skyline() {
  return (
    <g>
      <Paving x={-40} y={-40} w={78} d={78} />
      <Box x={-34} y={-34} w={18} d={18} h={74} color={WHITE} windows={{ color: GLASS, rows: 9, cols: 2 }} />
      <Box x={-6} y={-34} w={16} d={16} h={52} color={GREY} windows={{ color: GLASS, rows: 6, cols: 2 }} />
      <Box
        x={-34}
        y={-6}
        w={16}
        d={16}
        h={40}
        color={WHITE}
        windows={{ color: "#9fdcff", rows: 5, cols: 2 }}
      />
      <Box x={-2} y={-2} w={14} d={14} h={4} color={ORANGE} />
      <Box x={0} y={0} w={10} d={10} z={4} h={22} color={GLASS} top="#c8f2ff" />
      <Tree x={24} y={-10} />
      <Tree x={26} y={16} />
      <Tree x={-8} y={28} />
      <Tree x={14} y={30} r={3.6} />
    </g>
  );
}

function Solar() {
  const panels: React.ReactNode[] = [];
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) {
      const x = -36 + c * 17;
      const y = -10 + r * 14;
      const q = [P(x, y, 7), P(x + 14, y, 7), P(x + 14, y + 9, 2), P(x, y + 9, 2)];
      panels.push(
        <g key={`${r}${c}`}>
          <polygon points={pts(q)} fill="#2b4aa0" stroke="#dfe9ff" strokeWidth={0.8} />
          <line
            x1={(q[0]![0] + q[3]![0]) / 2}
            y1={(q[0]![1] + q[3]![1]) / 2}
            x2={(q[1]![0] + q[2]![0]) / 2}
            y2={(q[1]![1] + q[2]![1]) / 2}
            stroke="#9fc0ff"
            strokeWidth={0.6}
          />
          <line
            x1={(q[0]![0] + q[1]![0]) / 2}
            y1={(q[0]![1] + q[1]![1]) / 2}
            x2={(q[3]![0] + q[2]![0]) / 2}
            y2={(q[3]![1] + q[2]![1]) / 2}
            stroke="#9fc0ff"
            strokeWidth={0.6}
          />
        </g>,
      );
    }
  const [hx, hy] = P(-28, -30, 64);
  const [bx, by] = P(-28, -30, 0);
  return (
    <g>
      <line x1={bx} y1={by} x2={hx} y2={hy} stroke={WHITE} strokeWidth={3} strokeLinecap="round" />
      <g transform={`translate(${hx} ${hy})`}>
        <g className="spin">
          {[0, 120, 240].map((a) => (
            <path
              key={a}
              d="M0 0 L2 -2 L1 -24 L-1 -24 L-2 -2 Z"
              fill={WHITE}
              stroke="#b9c7da"
              strokeWidth={0.5}
              transform={`rotate(${a})`}
            />
          ))}
        </g>
        <circle r={2.6} fill={ORANGE} />
      </g>
      <Box x={14} y={-36} w={16} d={14} h={14} color={WHITE} windows={{ color: GLASS, rows: 1 }} />
      <Box x={16} y={-34} w={6} d={6} z={14} h={3} color={ORANGE} />
      {panels}
      <Tree x={30} y={24} />
    </g>
  );
}

function Signal() {
  const base = P(-22, -24, 0);
  const apex = P(-22, -24, 86);
  const legs: [[number, number], [number, number]][] = [
    [P(-28, -30, 0), P(-16, -18, 0)],
    [P(-16, -30, 0), P(-28, -18, 0)],
  ];
  const lattice: React.ReactNode[] = [];
  for (let i = 0; i < 7; i++) {
    const z = i * 11;
    const w = 6 - i * 0.75;
    const [ax, ay] = P(-22 - w, -24, z);
    const [bx, by] = P(-22 + w, -24, z + 11);
    lattice.push(<line key={i} x1={ax} y1={ay} x2={bx} y2={by} stroke="#d4dbe7" strokeWidth={1} />);
  }
  const [dx, dy] = P(14, -20, 34);
  return (
    <g>
      <Box x={-12} y={-6} w={34} d={30} h={14} color={WHITE} windows={{ color: GLASS, rows: 1 }} />
      <Box x={-4} y={2} w={12} d={10} z={14} h={6} color={GREY} />
      {legs.map(([a, b], i) => (
        <g key={i}>
          <line x1={a[0]} y1={a[1]} x2={apex[0]} y2={apex[1]} stroke={WHITE} strokeWidth={2.2} />
          <line x1={b[0]} y1={b[1]} x2={apex[0]} y2={apex[1]} stroke="#c7d2e2" strokeWidth={2.2} />
        </g>
      ))}
      {lattice}
      <circle cx={base[0]} cy={base[1]} r={2} fill={GREY} />
      <circle cx={apex[0]} cy={apex[1] - 2} r={3.4} fill={ORANGE} className="blink" />
      <line x1={P(14, -20, 0)[0]} y1={P(14, -20, 0)[1]} x2={dx} y2={dy} stroke={GREY} strokeWidth={3} />
      <g transform={`translate(${dx} ${dy}) rotate(-28)`}>
        <ellipse rx={15} ry={9} fill={WHITE} stroke="#b8c6da" strokeWidth={1} />
        <ellipse rx={10} ry={5.6} fill="#e6eef8" />
        <line x1={0} y1={0} x2={10} y2={-9} stroke="#9fb0c8" strokeWidth={1.2} />
        <circle cx={10} cy={-9} r={1.8} fill={ORANGE} />
      </g>
      <g className="signal-waves">
        <circle cx={apex[0]} cy={apex[1]} r={10} />
        <circle cx={apex[0]} cy={apex[1]} r={10} />
      </g>
      <Tree x={28} y={-30} />
      <Tree x={-30} y={28} />
    </g>
  );
}

function Hydro() {
  const water = [P(-44, -44, 1), P(36, -44, 1), P(36, -10, 1), P(-44, -10, 1)];
  const channel = [P(-12, 0, 0.5), P(8, 0, 0.5), P(8, 50, 0.5), P(-12, 50, 0.5)];
  const [fx1, fy1] = P(-12, 50, 0);
  const [fx2, fy2] = P(8, 50, 0);
  return (
    <g>
      <polygon points={pts(water)} fill="#53c3ef" />
      <polygon points={pts(water)} fill="url(#waterShine)" opacity={0.6} />
      <Box x={-44} y={-10} w={80} d={8} h={14} color={GREY} />
      {[-30, -10, 10].map((x) => (
        <g key={x}>
          <Box x={x} y={-10} w={12} d={8} z={14} h={6} color={WHITE} />
        </g>
      ))}
      <polygon points={pts(channel)} fill="#4cc0ee" />
      <g className="flow">
        <line x1={P(-2, 2, 1)[0]} y1={P(-2, 2, 1)[1]} x2={P(-2, 48, 1)[0]} y2={P(-2, 48, 1)[1]} />
      </g>
      {/* waterfall over the cliff */}
      <polygon
        points={`${fx1},${fy1} ${fx2},${fy2} ${fx2 + 4},${fy2 + 96} ${fx1 - 4},${fy1 + 96}`}
        fill="url(#fallGrad)"
      />
      <g className="flow flow--fall">
        <line x1={(fx1 + fx2) / 2 - 4} y1={fy1} x2={(fx1 + fx2) / 2 - 4} y2={fy1 + 94} />
        <line x1={(fx1 + fx2) / 2 + 5} y1={fy1 + 6} x2={(fx1 + fx2) / 2 + 5} y2={fy1 + 92} />
      </g>
      <Box x={14} y={8} w={18} d={14} h={12} color={WHITE} windows={{ color: GLASS, rows: 1 }} />
      <Cylinder x={-30} y={18} r={6} h={10} color={WHITE} top={ORANGE} />
      <Tree x={26} y={32} />
      <Tree x={-34} y={36} r={3.8} />
    </g>
  );
}

function Foundry() {
  return (
    <g>
      <Paving x={-40} y={-40} w={70} d={60} color="#dfe5ee" />
      <Box x={-36} y={-36} w={36} d={28} h={22} color="#cfd8e4" windows={{ color: "#9fb4cf", rows: 2 }} />
      {[0, 1, 2].map((i) => (
        <polygon
          key={i}
          points={pts(
            [
              P(-36 + i * 12, -36, 22),
              P(-24 + i * 12, -36, 22),
              P(-24 + i * 12, -8, 22),
              P(-36 + i * 12, -8, 22),
            ].map(([a, b], k) => [a, b - (k === 0 || k === 3 ? 0 : 7)] as [number, number]),
          )}
          fill={i % 2 ? "#eef3f9" : "#e3e9f2"}
          stroke="rgba(20,40,90,.15)"
          strokeWidth={0.6}
        />
      ))}
      <Cylinder x={-24} y={-2} r={5} h={46} color={WHITE} top="#9aa8bd" />
      <Cylinder x={-8} y={-4} r={4} h={36} color={WHITE} top="#9aa8bd" />
      <Box x={-26.5} y={-4.5} w={5} d={5} z={34} h={3} color={ORANGE} />
      <g className="steam">
        <circle cx={P(-24, -2, 50)[0]} cy={P(-24, -2, 50)[1]} r={6} />
        <circle cx={P(-8, -4, 40)[0]} cy={P(-8, -4, 40)[1]} r={5} />
      </g>
      {/* crane */}
      {(() => {
        const [ax, ay] = P(22, -24, 0);
        const [bx, by] = P(22, -24, 70);
        const [cx2, cy2] = P(-10, -24, 70);
        const [ex, ey] = P(30, -24, 70);
        return (
          <g stroke={ORANGE} strokeLinecap="round">
            <line x1={ax} y1={ay} x2={bx} y2={by} strokeWidth={3} />
            <line x1={cx2} y1={cy2} x2={ex} y2={ey} strokeWidth={2.4} />
            <line x1={bx} y1={by - 10} x2={cx2} y2={cy2} strokeWidth={0.9} />
            <line x1={bx} y1={by - 10} x2={ex} y2={ey} strokeWidth={0.9} />
            <line x1={cx2 + 8} y1={cy2 + 4} x2={cx2 + 8} y2={cy2 + 32} strokeWidth={0.8} stroke="#6b7a96" />
          </g>
        );
      })()}
      <Box x={8} y={6} w={22} d={18} h={14} color={GREY} windows={{ color: "#a9bcd6", rows: 1 }} />
      <Box x={-30} y={18} w={10} d={6} h={6} color={ORANGE} />
      <Box x={-18} y={20} w={10} d={6} h={6} color="#4aa3e8" />
      <Box x={-30} y={18} z={6} w={10} d={6} h={6} color="#5bc27a" />
      <Tree x={30} y={32} r={3.8} />
    </g>
  );
}

function Dome() {
  const [cx, cy] = P(-4, -4, 6);
  const rx = 30 * 1.2247;
  const ry = 30 * 0.7071;
  return (
    <g>
      <Cylinder x={-4} y={-4} r={30} h={6} color={WHITE} top="#e7eef7" />
      <path
        d={`M${cx - rx},${cy} A${rx},${rx * 0.95} 0 0 1 ${cx + rx},${cy} A${rx},${ry} 0 0 1 ${cx - rx},${cy} Z`}
        fill="url(#domeGrad)"
        stroke="#ffffff"
        strokeWidth={1.2}
      />
      {[-0.6, -0.2, 0.2, 0.6].map((k) => (
        <path
          key={k}
          d={`M${cx + rx * k},${cy + ry * Math.sqrt(1 - k * k)} Q${cx + rx * k * 1.05},${cy - rx * 0.95 * Math.sqrt(1 - k * k)} ${cx},${cy - rx * 0.95}`}
          fill="none"
          stroke="#ffffff"
          strokeOpacity={0.55}
          strokeWidth={0.9}
        />
      ))}
      <ellipse
        cx={cx - rx * 0.35}
        cy={cy - rx * 0.55}
        rx={8}
        ry={4}
        fill="#ffffff"
        opacity={0.65}
        transform={`rotate(-25 ${cx - rx * 0.35} ${cy - rx * 0.55})`}
      />
      <circle cx={cx} cy={cy - rx * 0.95 - 4} r={3} fill={ORANGE} className="blink" />
      <Box x={24} y={18} w={16} d={14} h={10} color={WHITE} windows={{ color: GLASS, rows: 1 }} />
      <Tree x={-38} y={30} />
      <Tree x={-24} y={38} r={3.6} />
      <Tree x={36} y={-30} />
    </g>
  );
}

function Depot() {
  return (
    <g>
      <Paving x={-42} y={-38} w={84} d={70} color="#e3e9f1" />
      <Tank x={-36} y={-28} len={46} r={9} color={WHITE} cap={ORANGE} />
      <Tank x={-36} y={-6} len={46} r={9} color="#eef3f9" cap={ORANGE} />
      <Tank x={-36} y={16} len={46} r={9} color={WHITE} cap={ORANGE} />
      <Box x={20} y={-34} w={16} d={14} h={14} color={GREY} windows={{ color: "#a9bcd6", rows: 1 }} />
      {(() => {
        const a = P(18, -24, 6);
        const b = P(18, 26, 6);
        return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#9fb0c8" strokeWidth={2.4} />;
      })()}
      <Box x={24} y={14} w={10} d={10} h={7} color={ORANGE} />
      <Tree x={36} y={34} r={3.8} />
    </g>
  );
}

function Maglev() {
  const deck = [P(-58, 14, 18), P(58, 14, 18), P(58, 24, 18), P(-58, 24, 18)];
  const deckSide = [P(-58, 24, 18), P(58, 24, 18), P(58, 24, 14), P(-58, 24, 14)];
  return (
    <g>
      <Box x={-30} y={-36} w={52} d={22} h={16} color={WHITE} windows={{ color: GLASS, rows: 2 }} />
      <Box x={-34} y={-40} w={60} d={30} z={16} h={3} color={ORANGE} top="#ffc677" />
      {[-40, -14, 12, 38].map((x) => (
        <Box key={x} x={x} y={17} w={5} d={4} h={14} color={GREY} />
      ))}
      <polygon points={pts(deckSide)} fill="#c3cddc" />
      <polygon points={pts(deck)} fill="#eef3f9" stroke="#b9c6d8" strokeWidth={0.6} />
      <g className="train">
        <Box x={-36} y={15} z={18} w={44} d={8} h={8} color={WHITE} top="#e9f7ff" />
        <polygon points={pts([P(-36, 15, 22), P(8, 15, 22), P(8, 23, 22), P(-36, 23, 22)])} fill="none" />
        <polygon
          points={pts([P(-34, 23, 20), P(6, 23, 20), P(6, 23, 23.5), P(-34, 23, 23.5)])}
          fill={GLASS}
        />
        <polygon
          points={pts([P(8, 15, 18), P(16, 19, 18), P(8, 23, 18), P(8, 23, 26), P(8, 15, 26)])}
          fill="#dfe8f3"
        />
      </g>
      <Tree x={-36} y={36} />
      <Tree x={30} y={36} r={3.6} />
    </g>
  );
}

function Core() {
  const halo = P(0, 0, 100);
  const pylons: [number, number][] = [
    [-46, -46],
    [46, -46],
    [46, 46],
    [-46, 46],
  ];
  return (
    <g>
      <Cylinder x={0} y={0} r={42} h={2} color="#e3edf7" top="#f4f9ff" />
      {(() => {
        const [cx, cy] = P(0, 0, 2.2);
        return (
          <>
            <ellipse
              cx={cx}
              cy={cy}
              rx={34 * 1.2247}
              ry={34 * 0.7071}
              fill="none"
              stroke="#7fdcf3"
              strokeWidth={2}
              strokeDasharray="6 5"
              className="spin-slow"
              style={{ transformOrigin: `${cx}px ${cy}px` }}
            />
            <ellipse cx={cx} cy={cy} rx={22 * 1.2247} ry={22 * 0.7071} fill="#d6f2fb" />
          </>
        );
      })()}
      {pylons
        .filter(([x, y]) => x + y < 0)
        .map(([x, y]) => (
          <Pylon key={`${x}${y}`} x={x} y={y} />
        ))}
      <Box x={-16} y={-16} w={32} d={32} h={30} color={WHITE} windows={{ color: GLASS, rows: 3, cols: 3 }} />
      <Box
        x={-11}
        y={-11}
        w={22}
        d={22}
        z={30}
        h={30}
        color="#eef3f9"
        windows={{ color: GLASS, rows: 3, cols: 2 }}
      />
      <Box x={-13} y={-13} w={26} d={26} z={30} h={2.5} color={ORANGE} />
      <Box x={-6} y={-6} w={12} d={12} z={60} h={30} color={GLASS} top="#d9f7ff" />
      {(() => {
        const [ax, ay] = P(0, 0, 90);
        const [bx, by] = P(0, 0, 130);
        return (
          <line x1={ax} y1={ay} x2={bx} y2={by} stroke={WHITE} strokeWidth={2.4} strokeLinecap="round" />
        );
      })()}
      <g transform={`translate(${halo[0]} ${halo[1]})`}>
        <ellipse rx={30} ry={11} fill="none" stroke="url(#haloGrad)" strokeWidth={4} className="halo" />
        <ellipse
          rx={20}
          ry={7}
          fill="none"
          stroke="#bdf6ff"
          strokeWidth={1.4}
          strokeDasharray="4 6"
          className="halo halo--rev"
        />
      </g>
      <circle cx={P(0, 0, 132)[0]} cy={P(0, 0, 132)[1]} r={7} fill="url(#beaconGlow)" className="pulse" />
      {pylons
        .filter(([x, y]) => x + y >= 0)
        .map(([x, y]) => (
          <Pylon key={`${x}${y}`} x={x} y={y} />
        ))}
    </g>
  );
}

function Pylon({ x, y }: { x: number; y: number }) {
  const [tx, ty] = P(x, y, 26);
  const [sx, sy] = P(0, 0, 78);
  return (
    <g>
      <line x1={tx} y1={ty} x2={sx} y2={sy} className="beam" />
      <Cylinder x={x} y={y} r={4} h={24} color={WHITE} top={GLASS} />
      <circle cx={tx} cy={ty} r={3} fill="#bdf6ff" className="pulse" />
    </g>
  );
}

const ART: Record<FacilityKind, () => React.ReactElement> = {
  skyline: Skyline,
  solar: Solar,
  signal: Signal,
  hydro: Hydro,
  foundry: Foundry,
  dome: Dome,
  depot: Depot,
  maglev: Maglev,
  core: Core,
};

export const FacilityArt = memo(function FacilityArt({ kind }: { kind: FacilityKind }) {
  const Art = ART[kind];
  return (
    <g className={`facility facility--${kind}`}>
      <Art />
    </g>
  );
});

/** Shared gradients used by facility art; render once per board. */
export function FacilityDefs() {
  return (
    <defs>
      <linearGradient id="domeGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#e9fbff" stopOpacity="0.95" />
        <stop offset="0.5" stopColor="#8fe0f5" stopOpacity="0.85" />
        <stop offset="1" stopColor="#3fb3e0" stopOpacity="0.9" />
      </linearGradient>
      <linearGradient id="fallGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#6fd3f6" />
        <stop offset="1" stopColor="#6fd3f6" stopOpacity="0" />
      </linearGradient>
      <linearGradient id="waterShine" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
        <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.5" />
        <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
      </linearGradient>
      <linearGradient id="haloGrad" x1="0" x2="1">
        <stop offset="0" stopColor="#5fe2ff" />
        <stop offset="0.5" stopColor="#ffffff" />
        <stop offset="1" stopColor="#5fe2ff" />
      </linearGradient>
      <radialGradient id="beaconGlow">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="0.5" stopColor="#8ff0ff" />
        <stop offset="1" stopColor="#3fd0f0" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

export { shade };
