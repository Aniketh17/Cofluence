import { memo, useMemo } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  COLORS,
  CORE,
  FACILITIES,
  NODE_COUNT,
  type ColorId,
  type EmblemId,
  type EventId,
} from "../../domain/constants.ts";
import { controlOf, neighbors } from "../../domain/board.ts";
import { nodeValue } from "../../domain/scoring.ts";
import type { NodeId, PlayerId, Presence } from "../../domain/types.ts";
import { FacilityArt, FacilityDefs, Island, islandRadius } from "./Facility.tsx";
import { P, pts } from "./iso.tsx";
import { DRAW_ORDER, NODE_POS, VIEW_H, VIEW_W, chipAnchor, pos } from "./layout.ts";
import { EmblemShape } from "../components/Emblem.tsx";

export interface BoardPlayer {
  id: PlayerId;
  name: string;
  color: ColorId;
  emblem: EmblemId;
}

export type BoardEffect =
  | { id: string; type: "tokens"; from: NodeId | null; to: NodeId; color: ColorId; count: number }
  | { id: string; type: "zap"; node: NodeId; color: ColorId }
  | { id: string; type: "shield"; node: NodeId; color: ColorId; blocked: boolean }
  | { id: string; type: "fail"; node: NodeId }
  | { id: string; type: "pact"; node: NodeId; bonus: number }
  | { id: string; type: "capture"; node: NodeId; color: ColorId }
  | {
      id: string;
      type: "score";
      node: NodeId;
      color: ColorId;
      emblem: EmblemId;
      amount: number;
      index: number;
    };

export interface BoardProps {
  presence: Presence;
  players: BoardPlayer[];
  you?: PlayerId | null;
  event?: EventId | null;
  highlight?: ReadonlySet<NodeId>;
  selected?: readonly NodeId[];
  arrow?: { from: NodeId | null; to: NodeId; color: ColorId } | null;
  pactNodes?: { node: NodeId; colors: ColorId[] }[];
  shields?: { node: NodeId; color: ColorId }[];
  effects?: BoardEffect[];
  beacon?: { node: NodeId; color: ColorId; streak: number } | null;
  onNodeClick?: (n: NodeId) => void;
  onNodeHover?: (n: NodeId | null) => void;
  dimUnhighlighted?: boolean;
  showLabels?: boolean;
  className?: string;
  ariaLabel?: string;
}

const linkKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

function Links({ owners }: { owners: (ColorId | null)[] }) {
  const ring: React.ReactNode[] = [];
  const spokes: React.ReactNode[] = [];
  for (let a = 0; a < NODE_COUNT; a++) {
    for (const b of neighbors(a)) {
      if (b < a) continue;
      const [x1, y1] = pos(a);
      const [x2, y2] = pos(b);
      const shared = owners[a] && owners[a] === owners[b] ? COLORS[owners[a]!].hex : null;
      if (b === CORE || a === CORE) {
        spokes.push(
          <g key={linkKey(a, b)}>
            <line
              x1={x1}
              y1={y1 + 4}
              x2={x2}
              y2={y2 + 4}
              className="spoke-glow"
              style={shared ? { stroke: shared } : undefined}
            />
            <line x1={x1} y1={y1 + 4} x2={x2} y2={y2 + 4} className="spoke" />
            <line
              x1={x1}
              y1={y1 + 4}
              x2={x2}
              y2={y2 + 4}
              className="spoke-flow"
              style={shared ? { stroke: shared } : undefined}
            />
          </g>,
        );
      } else {
        ring.push(
          <g key={linkKey(a, b)}>
            <line x1={x1} y1={y1 + 14} x2={x2} y2={y2 + 14} className="bridge-shadow" />
            <line x1={x1} y1={y1 + 6} x2={x2} y2={y2 + 6} className="bridge-side" />
            <line x1={x1} y1={y1} x2={x2} y2={y2} className="bridge-deck" />
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              className="bridge-rail"
              style={shared ? { stroke: shared, strokeOpacity: 0.9 } : undefined}
            />
          </g>,
        );
      }
    }
  }
  return (
    <g className="links">
      {spokes}
      {ring}
    </g>
  );
}

function topOutline(n: NodeId, inset = 0) {
  const R = islandRadius(n === CORE ? "core" : "skyline") + inset;
  const c = R * 0.42;
  const oct: [number, number][] = [
    [-R + c, -R],
    [R - c, -R],
    [R, -R + c],
    [R, R - c],
    [R - c, R],
    [-R + c, R],
    [-R, R - c],
    [-R, -R + c],
  ];
  return pts(oct.map(([x, y]) => P(x, y, 0)));
}

const Chip = memo(function Chip({
  x,
  y,
  color,
  emblem,
  count,
  you,
}: {
  x: number;
  y: number;
  color: ColorId;
  emblem: EmblemId;
  count: number;
  you: boolean;
}) {
  const c = COLORS[color];
  return (
    <motion.g
      initial={{ opacity: 0, scale: 0.4 }}
      animate={{ opacity: 1, scale: 1, x, y }}
      exit={{ opacity: 0, scale: 0.4 }}
      transition={{ type: "spring", stiffness: 420, damping: 28 }}
      className="chip"
    >
      <rect
        x={-29}
        y={-17}
        width={58}
        height={34}
        rx={17}
        fill={c.deep}
        transform="translate(0 3)"
        opacity={0.35}
      />
      <rect
        x={-29}
        y={-17}
        width={58}
        height={34}
        rx={17}
        fill={c.hex}
        stroke={you ? "#ffd25a" : "#ffffff"}
        strokeWidth={you ? 4 : 3}
      />
      <g transform="translate(-12 0)">
        <EmblemShape emblem={emblem} size={19} color="#ffffff" />
      </g>
      <motion.text
        key={count}
        x={12}
        y={8}
        textAnchor="middle"
        className="chip-count"
        initial={{ scale: 1.6 }}
        animate={{ scale: 1 }}
      >
        {count}
      </motion.text>
    </motion.g>
  );
});

function Chips({
  node,
  cell,
  lookup,
  you,
}: {
  node: NodeId;
  cell: Record<PlayerId, number>;
  lookup: Map<PlayerId, BoardPlayer>;
  you?: PlayerId | null;
}) {
  const entries = Object.entries(cell)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const [ax, ay] = chipAnchor(node);
  const perRow = 3;
  return (
    <g>
      <AnimatePresence>
        {entries.map(([pid, n], i) => {
          const pl = lookup.get(pid);
          if (!pl) return null;
          const row = Math.floor(i / perRow);
          const inRow = Math.min(perRow, entries.length - row * perRow);
          const col = i % perRow;
          const x = ax + (col - (inRow - 1) / 2) * 62;
          const y = ay + row * 38;
          return (
            <Chip key={pid} x={x} y={y} color={pl.color} emblem={pl.emblem} count={n} you={pid === you} />
          );
        })}
      </AnimatePresence>
    </g>
  );
}

function Flag({ node, color, emblem }: { node: NodeId; color: ColorId; emblem: EmblemId }) {
  const R = islandRadius(node === CORE ? "core" : "skyline");
  const [bx, by] = P(-R + 12, R - 22, 0);
  const c = COLORS[color];
  return (
    <motion.g
      key={`${color}-${emblem}`}
      initial={{ scaleY: 0, opacity: 0 }}
      animate={{ scaleY: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 18 }}
      style={{ originX: `${bx}px`, originY: `${by}px` }}
      className="flag"
    >
      <line x1={bx} y1={by} x2={bx} y2={by - 58} stroke="#ffffff" strokeWidth={3} strokeLinecap="round" />
      <circle cx={bx} cy={by - 59} r={3} fill="#ffd25a" />
      <g className="flag-wave" style={{ transformOrigin: `${bx}px ${by - 50}px` }}>
        <path d={`M${bx} ${by - 56} h34 q-6 11 0 22 h-34 z`} fill={c.hex} stroke="#ffffff" strokeWidth={2} />
        <g transform={`translate(${bx + 15} ${by - 45})`}>
          <EmblemShape emblem={emblem} size={15} color="#ffffff" />
        </g>
      </g>
    </motion.g>
  );
}

function ValueBadge({ node, event }: { node: NodeId; event?: EventId | null }) {
  const v = nodeValue(node, event ?? null);
  const base = node === CORE ? 2 : 1;
  const R = islandRadius(node === CORE ? "core" : "skyline");
  const [x, y] = P(R - 2, -R + 26, 0);
  const boosted = v > base;
  return (
    <g
      transform={`translate(${x + 18} ${y - 6})`}
      className={`value-badge${boosted ? " value-badge--boost" : ""}`}
    >
      <rect x={-19} y={-13} width={38} height={26} rx={13} />
      <text x={0} y={6} textAnchor="middle">
        +{v}
      </text>
    </g>
  );
}

function Effect({ e }: { e: BoardEffect }) {
  switch (e.type) {
    case "tokens": {
      const [tx, ty] = pos(e.to);
      const [fx, fy] = e.from === null ? [tx, ty - 260] : pos(e.from);
      const c = COLORS[e.color].hex;
      const mx = (fx + tx) / 2;
      const my = Math.min(fy, ty) - 90;
      return (
        <g>
          <motion.path
            d={`M${fx} ${fy} Q${mx} ${my} ${tx} ${ty}`}
            fill="none"
            stroke={c}
            strokeWidth={5}
            strokeLinecap="round"
            strokeDasharray="2 12"
            initial={{ pathLength: 0, opacity: 0.9 }}
            animate={{ pathLength: 1, opacity: 0 }}
            transition={{ duration: 0.9, ease: "easeOut" }}
          />
          {Array.from({ length: e.count }, (_, i) => (
            <motion.circle
              key={i}
              r={9}
              fill={c}
              stroke="#fff"
              strokeWidth={3}
              initial={{ cx: fx, cy: fy, opacity: 0, scale: 0.5 }}
              animate={{
                cx: [fx, mx, tx],
                cy: [fy, my, ty],
                opacity: [0, 1, 1, 0],
                scale: [0.5, 1.1, 1, 0.6],
              }}
              transition={{ duration: 0.75, delay: i * 0.09, ease: "easeInOut" }}
            />
          ))}
          <motion.circle
            cx={tx}
            cy={ty}
            r={20}
            fill="none"
            stroke={c}
            strokeWidth={4}
            initial={{ r: 10, opacity: 0 }}
            animate={{ r: 70, opacity: [0, 0.9, 0] }}
            transition={{ duration: 0.7, delay: 0.6 }}
          />
        </g>
      );
    }
    case "zap": {
      const [x, y] = pos(e.node);
      return (
        <g transform={`translate(${x} ${y})`}>
          <motion.circle
            r={20}
            fill="#ff5a5f"
            initial={{ r: 10, opacity: 0.8 }}
            animate={{ r: 95, opacity: 0 }}
            transition={{ duration: 0.6 }}
          />
          <motion.path
            d="M6 -70 L-14 -18 L4 -18 L-8 30 L22 -30 L4 -30 L16 -70 Z"
            fill="#ffe15a"
            stroke="#ff5a5f"
            strokeWidth={4}
            strokeLinejoin="round"
            initial={{ scale: 0.2, opacity: 0, y: -40 }}
            animate={{ scale: [0.2, 1.25, 1], opacity: [0, 1, 0], y: [-40, 0, 0] }}
            transition={{ duration: 0.85, times: [0, 0.35, 1] }}
          />
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <motion.line
              key={a}
              x1={0}
              y1={0}
              x2={Math.cos((a * Math.PI) / 180) * 30}
              y2={Math.sin((a * Math.PI) / 180) * 30}
              stroke="#ff8a5a"
              strokeWidth={5}
              strokeLinecap="round"
              initial={{ pathLength: 0, opacity: 1, scale: 0.6 }}
              animate={{ pathLength: 1, opacity: 0, scale: 2.2 }}
              transition={{ duration: 0.55, delay: 0.2 }}
            />
          ))}
        </g>
      );
    }
    case "shield": {
      const [x, y] = pos(e.node);
      const c = COLORS[e.color].hex;
      return (
        <motion.g
          transform={`translate(${x} ${y - 30})`}
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: [0, 1, 1, 0], scale: [0.5, 1.1, 1, 1] }}
          transition={{ duration: 1.2, times: [0, 0.25, 0.8, 1] }}
        >
          <path
            d="M0 -62 L50 -42 L50 8 C50 40 26 58 0 68 C-26 58 -50 40 -50 8 L-50 -42 Z"
            fill={c}
            fillOpacity={0.22}
            stroke={c}
            strokeWidth={5}
          />
          <path
            d="M0 -48 L38 -33 L38 6 C38 30 20 44 0 52 C-20 44 -38 30 -38 6 L-38 -33 Z"
            fill="none"
            stroke="#fff"
            strokeWidth={2.5}
            strokeOpacity={0.9}
          />
          {e.blocked && (
            <text y={10} textAnchor="middle" className="fx-label">
              BLOCKED
            </text>
          )}
        </motion.g>
      );
    }
    case "fail": {
      const [x, y] = pos(e.node);
      return (
        <motion.g
          transform={`translate(${x} ${y - 40})`}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: [0, 1, 0], y: [10, -10, -30] }}
          transition={{ duration: 1.2 }}
        >
          <circle r={24} fill="#ffffff" stroke="#9aa8bd" strokeWidth={3} />
          <path d="M-9 -9 L9 9 M9 -9 L-9 9" stroke="#7b8aa5" strokeWidth={5} strokeLinecap="round" />
        </motion.g>
      );
    }
    case "pact": {
      const [x, y] = pos(e.node);
      return (
        <g transform={`translate(${x} ${y})`}>
          <motion.circle
            r={30}
            fill="none"
            stroke="#ffc53d"
            strokeWidth={6}
            initial={{ r: 20, opacity: 1 }}
            animate={{ r: 110, opacity: 0 }}
            transition={{ duration: 1 }}
          />
          <motion.text
            y={-60}
            textAnchor="middle"
            className="fx-label fx-label--gold"
            initial={{ opacity: 0, y: -40 }}
            animate={{ opacity: [0, 1, 0], y: [-40, -80, -100] }}
            transition={{ duration: 1.4 }}
          >
            PACT +{e.bonus}
          </motion.text>
        </g>
      );
    }
    case "capture": {
      const [x, y] = pos(e.node);
      const c = COLORS[e.color].hex;
      return (
        <g transform={`translate(${x} ${y})`}>
          {[0, 1].map((i) => (
            <motion.ellipse
              key={i}
              rx={60}
              ry={34}
              fill="none"
              stroke={c}
              strokeWidth={6}
              initial={{ scale: 0.6, opacity: 0.9 }}
              animate={{ scale: 2.2, opacity: 0 }}
              transition={{ duration: 1, delay: i * 0.18 }}
            />
          ))}
          {Array.from({ length: 10 }, (_, i) => {
            const a = (i / 10) * Math.PI * 2;
            return (
              <motion.circle
                key={i}
                r={5}
                fill={i % 2 ? c : "#ffd25a"}
                initial={{ cx: 0, cy: -20, opacity: 1 }}
                animate={{ cx: Math.cos(a) * 90, cy: -20 + Math.sin(a) * 55 - 30, opacity: 0 }}
                transition={{ duration: 0.9, ease: "easeOut" }}
              />
            );
          })}
        </g>
      );
    }
    case "score": {
      const [x, y] = pos(e.node);
      const c = COLORS[e.color];
      return (
        <motion.g
          initial={{ opacity: 0, x, y: y - 40 }}
          animate={{ opacity: [0, 1, 1, 0], y: [y - 40, y - 110, y - 130, y - 150] }}
          transition={{ duration: 2.2, delay: 0.1 + e.index * 0.12, times: [0, 0.2, 0.8, 1] }}
        >
          <rect x={-40} y={-22} width={80} height={44} rx={22} fill={c.hex} stroke="#fff" strokeWidth={3} />
          <g transform="translate(-17 0)">
            <EmblemShape emblem={e.emblem} size={20} color="#fff" />
          </g>
          <text x={14} y={9} textAnchor="middle" className="score-float">
            +{e.amount}
          </text>
        </motion.g>
      );
    }
  }
}

function BoardImpl(props: BoardProps) {
  const {
    presence,
    players,
    you,
    event,
    highlight,
    selected,
    arrow,
    pactNodes,
    shields,
    effects,
    beacon,
    onNodeClick,
    onNodeHover,
    dimUnhighlighted,
    showLabels = true,
  } = props;
  const lookup = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const controls = useMemo(
    () => Array.from({ length: NODE_COUNT }, (_, n) => controlOf(presence, n)),
    [presence],
  );
  const owners = controls.map((c) => (c.kind === "controlled" ? (lookup.get(c.by)?.color ?? null) : null));

  return (
    <svg
      className={`board ${props.className ?? ""}`}
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      role="group"
      aria-label={props.ariaLabel ?? "The Shattered World network: nine facilities"}
    >
      <FacilityDefs />
      <defs>
        <radialGradient id="boardSky" cx="50%" cy="42%" r="65%">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx={500} cy={520} rx={470} ry={420} fill="url(#boardSky)" />
      <Links owners={owners} />

      {arrow && (
        <g className="arrow-preview">
          {(() => {
            const [tx, ty] = pos(arrow.to);
            const [fx, fy] = arrow.from === null ? [tx, ty - 200] : pos(arrow.from);
            const mx = (fx + tx) / 2;
            const my = Math.min(fy, ty) - 80;
            return <path d={`M${fx} ${fy} Q${mx} ${my} ${tx} ${ty - 20}`} stroke={COLORS[arrow.color].hex} />;
          })()}
        </g>
      )}

      {DRAW_ORDER.map((n) => {
        const kind = FACILITIES[n]!.kind;
        const [x, y] = NODE_POS[n]!;
        const ctl = controls[n]!;
        const owner = ctl.kind === "controlled" ? lookup.get(ctl.by) : null;
        const isTarget = highlight?.has(n) ?? false;
        const isSelected = selected?.includes(n) ?? false;
        const dim = dimUnhighlighted && !isTarget && !isSelected;
        const interactive = Boolean(onNodeClick);
        const label = `${FACILITIES[n]!.name}${n === CORE ? " (CORE)" : ""}: ${
          ctl.kind === "neutral"
            ? "neutral"
            : ctl.kind === "contested"
              ? "contested"
              : `controlled by ${owner?.name ?? "?"}`
        }${isTarget ? ", valid target" : ""}`;
        const pact = pactNodes?.find((p) => p.node === n);
        const shield = shields?.filter((s) => s.node === n) ?? [];
        return (
          <g
            key={n}
            transform={`translate(${x} ${y})`}
            className={`node${dim ? " node--dim" : ""}${isTarget ? " node--target" : ""}${isSelected ? " node--selected" : ""}`}
          >
            <g className="node-float" style={{ animationDelay: `${(n * 0.37) % 3}s` }}>
              <Island kind={kind} seed={n + 1} />
              {owner && (
                <polygon
                  points={topOutline(n, -1)}
                  className="owner-aura"
                  style={{ fill: COLORS[owner.color].hex, stroke: COLORS[owner.color].hex }}
                />
              )}
              {ctl.kind === "contested" && <polygon points={topOutline(n, 2)} className="contested-ring" />}
              {isTarget && <polygon points={topOutline(n, 6)} className="target-ring" />}
              {isSelected && <polygon points={topOutline(n, 8)} className="selected-ring" />}
              <FacilityArt kind={kind} />
              {owner && <Flag node={n} color={owner.color} emblem={owner.emblem} />}
              {ctl.kind === "contested" && (
                <g transform={`translate(${n === CORE ? -88 : -72} -8)`} className="contested-badge">
                  <circle r={15} />
                  <path d="M-7 -7 L7 7 M7 -7 L-7 7" />
                </g>
              )}
              {pact && (
                <g transform="translate(0 -6)" className="pact-marker">
                  <ellipse rx={(n === CORE ? 66 : 50) * 1.35} ry={(n === CORE ? 66 : 50) * 0.78} />
                </g>
              )}
              {shield.map((s, i) => (
                <g key={i} transform={`translate(${-28 + i * 26} ${-64})`} className="shield-marker">
                  <path
                    d="M0 -14 L12 -9 L12 2 C12 9 6 13 0 16 C-6 13 -12 9 -12 2 L-12 -9 Z"
                    fill={COLORS[s.color].hex}
                    stroke="#fff"
                    strokeWidth={2.5}
                  />
                </g>
              ))}
              {beacon && beacon.node === n && (
                <g className="beacon-rays" style={{ color: COLORS[beacon.color].hex }}>
                  {Array.from({ length: beacon.streak }, (_, i) => (
                    <ellipse key={i} rx={90 + i * 22} ry={50 + i * 12} cy={-10} />
                  ))}
                </g>
              )}
              <ValueBadge node={n} event={event} />
              {showLabels && (
                <text y={n === CORE ? -150 : -108} textAnchor="middle" className="node-label">
                  {FACILITIES[n]!.name}
                </text>
              )}
            </g>
            {interactive && (
              <ellipse
                rx={n === CORE ? 120 : 98}
                ry={n === CORE ? 110 : 92}
                cy={n === CORE ? -10 : 0}
                className="hit"
                tabIndex={0}
                role="button"
                aria-label={label}
                onClick={() => onNodeClick?.(n)}
                onMouseEnter={() => onNodeHover?.(n)}
                onMouseLeave={() => onNodeHover?.(null)}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter" || ev.key === " ") {
                    ev.preventDefault();
                    onNodeClick?.(n);
                  }
                }}
              />
            )}
          </g>
        );
      })}

      {/* chips above all islands so nothing hides them */}
      {DRAW_ORDER.map((n) => (
        <Chips key={`chips-${n}`} node={n} cell={presence[n] ?? {}} lookup={lookup} you={you} />
      ))}

      <g className="effects" pointerEvents="none">
        <AnimatePresence>
          {effects?.map((e) => (
            <motion.g key={e.id} exit={{ opacity: 0 }}>
              <Effect e={e} />
            </motion.g>
          ))}
        </AnimatePresence>
      </g>
    </svg>
  );
}

export const Board = memo(BoardImpl);
