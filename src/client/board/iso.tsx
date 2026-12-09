/**
 * Tiny isometric toolkit for the facility miniatures.
 * Ground coordinates (x, y) lie on the island plane, z points up. Light comes from the upper left.
 */
const C = Math.cos(Math.PI / 6);
const S = Math.sin(Math.PI / 6);

export const P = (x: number, y: number, z = 0): [number, number] => [(x - y) * C, (x + y) * S - z];
export const pts = (list: [number, number][]) =>
  list.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ");

export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const f = (c: number) =>
    Math.max(0, Math.min(255, Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt))));
  return `#${((f(r) << 16) | (f(g) << 8) | f(b)).toString(16).padStart(6, "0")}`;
}

interface BoxProps {
  x: number;
  y: number;
  z?: number;
  w: number;
  d: number;
  h: number;
  color: string;
  top?: string;
  stroke?: string;
  windows?: { color: string; rows: number; cols?: number };
}

/** Iso box: top + the two camera-facing sides (y+d side is "left", x+w side is "right"). */
export function Box({ x, y, z = 0, w, d, h, color, top, stroke = "rgba(20,40,90,.18)", windows }: BoxProps) {
  const t = top ?? shade(color, 0.25);
  const left = shade(color, 0.02);
  const right = shade(color, -0.16);
  const z1 = z + h;
  const win: React.ReactNode[] = [];
  if (windows) {
    const cols = windows.cols ?? Math.max(1, Math.round(w / 7));
    const rows = windows.rows;
    for (let r = 0; r < rows; r++) {
      const zz = z + (h * (r + 0.35)) / rows;
      const hh = (h / rows) * 0.42;
      for (let c = 0; c < cols; c++) {
        const xa = x + (w * (c + 0.2)) / cols;
        const xb = x + (w * (c + 0.8)) / cols;
        win.push(
          <polygon
            key={`l${r}-${c}`}
            points={pts([P(xa, y + d, zz), P(xb, y + d, zz), P(xb, y + d, zz + hh), P(xa, y + d, zz + hh)])}
            fill={windows.color}
          />,
        );
      }
      const dcols = Math.max(1, Math.round(d / 7));
      for (let c = 0; c < dcols; c++) {
        const ya = y + (d * (c + 0.2)) / dcols;
        const yb = y + (d * (c + 0.8)) / dcols;
        win.push(
          <polygon
            key={`r${r}-${c}`}
            points={pts([P(x + w, ya, zz), P(x + w, yb, zz), P(x + w, yb, zz + hh), P(x + w, ya, zz + hh)])}
            fill={shade(windows.color, -0.15)}
          />,
        );
      }
    }
  }
  return (
    <g>
      <polygon
        points={pts([P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z1), P(x, y + d, z1)])}
        fill={left}
        stroke={stroke}
        strokeWidth={0.6}
      />
      <polygon
        points={pts([P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z1), P(x + w, y, z1)])}
        fill={right}
        stroke={stroke}
        strokeWidth={0.6}
      />
      <polygon
        points={pts([P(x, y, z1), P(x + w, y, z1), P(x + w, y + d, z1), P(x, y + d, z1)])}
        fill={t}
        stroke={stroke}
        strokeWidth={0.6}
      />
      {win}
    </g>
  );
}

/** Vertical cylinder standing on (x, y). */
export function Cylinder({
  x,
  y,
  z = 0,
  r,
  h,
  color,
  top,
}: {
  x: number;
  y: number;
  z?: number;
  r: number;
  h: number;
  color: string;
  top?: string;
}) {
  const [cx, cy] = P(x, y, z);
  const rx = r * 1.2247;
  const ry = r * 0.7071;
  const gid = `cyl-${Math.round(x)}-${Math.round(y)}-${Math.round(r)}-${color.slice(1)}`;
  return (
    <g>
      <defs>
        <linearGradient id={gid} x1="0" x2="1">
          <stop offset="0" stopColor={shade(color, 0.12)} />
          <stop offset="0.55" stopColor={color} />
          <stop offset="1" stopColor={shade(color, -0.25)} />
        </linearGradient>
      </defs>
      <path
        d={`M${cx - rx},${cy} L${cx - rx},${cy - h} A${rx},${ry} 0 0 0 ${cx + rx},${cy - h} L${cx + rx},${cy} A${rx},${ry} 0 0 1 ${cx - rx},${cy} Z`}
        fill={`url(#${gid})`}
        stroke="rgba(20,40,90,.18)"
        strokeWidth={0.6}
      />
      <ellipse
        cx={cx}
        cy={cy - h}
        rx={rx}
        ry={ry}
        fill={top ?? shade(color, 0.3)}
        stroke="rgba(20,40,90,.18)"
        strokeWidth={0.6}
      />
    </g>
  );
}

/** Horizontal tank lying along the x axis. */
export function Tank({
  x,
  y,
  z = 0,
  len,
  r,
  color,
  cap,
}: {
  x: number;
  y: number;
  z?: number;
  len: number;
  r: number;
  color: string;
  cap: string;
}) {
  const segs = 10;
  const body: React.ReactNode[] = [];
  // approximate with stacked rings drawn back to front
  for (let i = 0; i <= segs; i++) {
    const xx = x + (len * i) / segs;
    const [cx, cy] = P(xx, y, z + r);
    body.push(
      <ellipse
        key={i}
        cx={cx}
        cy={cy}
        rx={r * 0.62}
        ry={r}
        fill={i === segs ? cap : color}
        stroke={i === segs ? shade(cap, -0.2) : "none"}
      />,
    );
  }
  const [a1, b1] = P(x, y, z + 2 * r);
  const [a2, b2] = P(x + len, y, z + 2 * r);
  return (
    <g>
      {body}
      <line
        x1={a1}
        y1={b1 + 2}
        x2={a2}
        y2={b2 + 2}
        stroke="#ffffff"
        strokeOpacity={0.7}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </g>
  );
}
