/**
 * PROTOTYPE tool: labelled board diagrams and the graph-based fairness report for the Contested
 * Gates redesign. Writes docs/gates/board-<n>p.svg and docs/gates/ANALYSIS.md. Run:
 *   node --experimental-strip-types scripts/gate-analysis.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { toPixel } from "../src/domain/hex/coords.ts";
import { getGateLayout, walk, type GateLayout } from "../src/proto/gates/boards.ts";
import { analyse, type BoardAnalysis } from "../src/proto/gates/analysis.ts";
import { pincerPartners } from "../src/proto/gates/rules.ts";
import { EMBLEMS, FACTIONS, FREE_GATE } from "../src/proto/gates/factions.ts";

const OUT = "docs/gates";
const S = 30; // hex circumradius in the diagram

const P = (seat: number) => `P${seat + 1}`;
const gateName = (l: GateLayout, i: number) =>
  l.gateOrigin[i] === null ? `Free Gate ${i - l.players + 1}` : `Gate of ${P(l.gateOrigin[i]!)}`;
const coord = (l: GateLayout, id: number) => `(${l.tiles[id]!.hex.q},${l.tiles[id]!.hex.r})`;

/** Shortest walk from a seat's Home Base to a tile, Home Base included. */
function route(l: GateLayout, seat: number, to: number, avoid: Set<number> = new Set()): number[] {
  const from = l.homes[seat]!;
  const prev = new Map<number, number>([[from, -1]]);
  const q = [from];
  for (let i = 0; i < q.length && !prev.has(to); i++)
    for (const x of l.adjacency[q[i]!]!) {
      if (prev.has(x) || x === l.coreId || avoid.has(x) || l.tiles[x]!.kind === "home") continue;
      prev.set(x, q[i]!);
      q.push(x);
    }
  const out: number[] = [];
  for (let v = to; v !== -1 && v !== undefined; v = prev.get(v)!) out.unshift(v);
  return out;
}

/** The two tiles from which a target's ring neighbours strike its Gate, nearest each side. */
function pincerSpots(l: GateLayout, target: number) {
  const pair = pincerPartners(l.players, target);
  if (!pair) return null;
  const [L, R] = pair;
  const gate = l.gates[target]!;
  const dL = walk(l, L);
  const dR = walk(l, R);
  const around = l.adjacency[gate]!.filter((x) => x !== l.coreId && l.tiles[x]!.kind !== "home");
  let best: { a: number; b: number; v: number } | null = null;
  for (const a of around)
    for (const b of around)
      if (a !== b) {
        const v = Math.max(dL[a] ?? 99, dR[b] ?? 99) * 100 + (dL[a] ?? 99) + (dR[b] ?? 99);
        if (!best || v < best.v) best = { a, b, v };
      }
  return { L, R, gate, a: best!.a, b: best!.b, stepsL: dL[best!.a]!, stepsR: dR[best!.b]! };
}

function hexPoints(cx: number, cy: number, r: number) {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");
}

function emblem(id: keyof typeof EMBLEMS, cx: number, cy: number, size: number, color: string) {
  const e = EMBLEMS[id];
  const k = size / 24;
  const t = `translate(${(cx - size / 2).toFixed(1)},${(cy - size / 2).toFixed(1)}) scale(${k.toFixed(3)})`;
  return `<g transform="${t}"><path d="${e.fill}" fill="${color}" fill-rule="evenodd"/>${
    e.stroke
      ? `<path d="${e.stroke}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
      : ""
  }</g>`;
}

function diagram(l: GateLayout, a: BoardAnalysis): string {
  const px = l.tiles.map((t) => toPixel(t.hex, S));
  const xs = px.map((p) => p.x);
  const ys = px.map((p) => p.y);
  const pad = 70;
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  const w = Math.max(Math.max(...xs) - minX + pad, 820);
  const h = Math.max(...ys) - minY + pad + 60;
  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX.toFixed(0)} ${minY.toFixed(0)} ${w.toFixed(0)} ${h.toFixed(0)}" font-family="Georgia, 'Times New Roman', serif">`,
    `<defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#3a2a10"/></marker></defs>`,
    `<rect x="${minX}" y="${minY}" width="${w}" height="${h}" fill="#bfe9f2"/>`,
  );
  // moat
  out.push(`<circle cx="0" cy="0" r="${(S * 2.6).toFixed(0)}" fill="#55c4d6" opacity="0.55"/>`);
  // bridges
  for (const g of l.gates) {
    const p = px[g]!;
    out.push(
      `<line x1="0" y1="0" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}" stroke="#d9c08a" stroke-width="9" stroke-linecap="round"/>`,
    );
    out.push(
      `<line x1="0" y1="0" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}" stroke="#f6ead0" stroke-width="5" stroke-linecap="round"/>`,
    );
  }
  // tiles
  for (const t of l.tiles) {
    const { x, y } = px[t.id]!;
    if (t.kind === "core") {
      out.push(
        `<polygon points="${hexPoints(x, y, S * 0.98)}" fill="#fffaf0" stroke="#b8902e" stroke-width="3"/>`,
      );
      out.push(
        `<text x="${x}" y="${y + 5}" text-anchor="middle" font-size="13" font-weight="700" fill="#7a5a12">CORE</text>`,
      );
      continue;
    }
    const r = l.region[t.id];
    const fill = r === null || r === undefined ? "#a9d67e" : FACTIONS[r]!.tint;
    out.push(
      `<polygon points="${hexPoints(x, y, S * 0.97)}" fill="${fill}" stroke="#5d8a3a" stroke-width="1"/>`,
    );
    if (t.kind === "home") {
      const f = FACTIONS[t.seat!]!;
      out.push(
        `<polygon points="${hexPoints(x, y, S * 0.97)}" fill="${f.color}" stroke="${f.dark}" stroke-width="3"/>`,
      );
      out.push(emblem(f.emblem, x, y - 5, 22, "#f7e7b0"));
      out.push(
        `<text x="${x}" y="${y + 19}" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">${P(t.seat!)}</text>`,
      );
    }
  }
  // gates: plaque (original region) on a marble arch tile
  l.gates.forEach((g, i) => {
    const { x, y } = px[g]!;
    const origin = l.gateOrigin[i]!;
    const plate = origin === null ? FREE_GATE : FACTIONS[origin]!;
    out.push(
      `<polygon points="${hexPoints(x, y, S * 0.97)}" fill="#f4efe4" stroke="${plate.dark}" stroke-width="3"/>`,
    );
    out.push(
      `<path d="M${x - 13} ${y + 10} V${y - 4} A13 13 0 0 1 ${x + 13} ${y - 4} V${y + 10} H${x + 7} V${y - 2} A7 7 0 0 0 ${x - 7} ${y - 2} V${y + 10} Z" fill="#e2d6bd" stroke="#9c8a63" stroke-width="1"/>`,
    );
    out.push(
      `<circle cx="${x}" cy="${y - 7}" r="7.5" fill="${plate.color}" stroke="${plate.dark}" stroke-width="1.5"/>`,
    );
    if (origin !== null) out.push(emblem(FACTIONS[origin]!.emblem, x, y - 7, 11, "#fbf0c8"));
    else
      out.push(
        `<text x="${x}" y="${y - 3.5}" text-anchor="middle" font-size="9" font-weight="700" fill="#fff">F</text>`,
      );
    out.push(
      `<text x="${x}" y="${y + 20}" text-anchor="middle" font-size="9" font-weight="700" fill="#3a2a10">${origin === null ? "FREE" : `G${origin + 1}`}</text>`,
    );
  });
  // example routes for P1 to its two nearest eligible Gates
  const s0 = a.seats[0]!;
  const dashes = ["7 5", "2 5"];
  s0.options.slice(0, 2).forEach((o, k) => {
    const pathIds = route(l, 0, l.gates[o.gate]!);
    const pts = pathIds.map((id) => `${px[id]!.x.toFixed(1)},${px[id]!.y.toFixed(1)}`).join(" ");
    out.push(
      `<polyline points="${pts}" fill="none" stroke="${FACTIONS[0]!.dark}" stroke-width="3.5" stroke-dasharray="${dashes[k]}" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#arrow)" opacity="0.9"/>`,
    );
  });
  // Pincer on P2's Gate
  const pin = pincerSpots(l, 1);
  if (pin) {
    for (const [seat, spot] of [
      [pin.L, pin.a],
      [pin.R, pin.b],
    ] as const) {
      const f = FACTIONS[seat]!;
      const p = px[spot]!;
      const g = px[pin.gate]!;
      out.push(
        `<polygon points="${hexPoints(p.x, p.y, S * 0.97)}" fill="none" stroke="${f.color}" stroke-width="4" stroke-dasharray="5 3"/>`,
      );
      const mx = p.x + (g.x - p.x) * 0.72;
      const my = p.y + (g.y - p.y) * 0.72;
      out.push(
        `<line x1="${p.x.toFixed(1)}" y1="${p.y.toFixed(1)}" x2="${mx.toFixed(1)}" y2="${my.toFixed(1)}" stroke="${f.dark}" stroke-width="3" marker-end="url(#arrow)"/>`,
      );
      out.push(
        `<text x="${p.x}" y="${p.y + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="${f.dark}">${P(seat)}</text>`,
      );
    }
  }
  // legend
  const ly = Math.max(...ys) + pad - 18;
  const legend = [
    `${l.players} players · ${l.landCount} territories · radius ${l.spec.radius}`,
    `Faint colour: each player's starting region. G1…: a Gate's plaque (its original region). Gold bars: bridges to the CORE.`,
    `Dashed arrows: P1's routes to its two nearest usable Gates.${pin ? ` Outlined: where ${P(pin.L)} and ${P(pin.R)} stand to Pincer P2's Gate.` : " No Pincer in 2-player games."}`,
  ];
  legend.forEach((text, i) =>
    out.push(
      `<text x="${minX + 14}" y="${ly + i * 16}" font-size="${i === 0 ? 13 : 11}" font-weight="${i === 0 ? 700 : 400}" fill="#1f3a44">${text}</text>`,
    ),
  );
  out.push("</svg>");
  return out.join("\n");
}

const spreadOf = (xs: number[]) =>
  `${Math.min(...xs)}${Math.max(...xs) === Math.min(...xs) ? "" : `–${Math.max(...xs)}`}`;

function section(l: GateLayout, a: BoardAnalysis): string {
  const lines: string[] = [];
  lines.push(`## ${l.players} players`, "");
  lines.push(`![${l.players}-player board](board-${l.players}p.svg)`, "");
  lines.push(
    `Radius-${l.spec.radius} island, ${l.landCount} territories (${(l.landCount / l.players).toFixed(1)} per seat), ${l.gates.length} Gates${l.players === 2 ? " (2 of them Free Gates)" : ""}, ${l.spec.water.length} water tiles inside the disc. Connected: ${a.connected ? "yes" : "**no**"}.`,
    "",
  );
  lines.push(
    "| Seat | Natural room | Home neighbours | Room within 3 | Own Gate (own / nearest rival) | Usable Gates: steps, routes | Near options | Borders | Border tiles | Pincer on own Gate | Pincer tiles | Steps to the CORE |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  );
  for (const s of a.seats)
    lines.push(
      `| ${P(s.seat)} | ${s.share.toFixed(1)} | ${s.homeNeighbours} | ${s.nearby3} | ${s.ownGate} / ${s.ownGateRival} | ${s.options
        .map((o) => `${o.origin === null ? "Free" : `G${o.origin + 1}`} ${o.steps} (${o.routes})`)
        .join(
          ", ",
        )} | ${s.nearOptions} | ${s.borders.map(P).join(", ")} | ${s.borderTiles} | ${s.pincerOnGate ?? "–"} | ${s.pincerTiles} | ${s.coreSteps} |`,
    );
  lines.push("");
  const pins = l.homes.map((_, t) => pincerSpots(l, t)).filter((x) => x !== null);
  if (pins.length) {
    lines.push(
      "Pincer positions on every Gate (actual hex coordinates `(q,r)`; each source is a real neighbour of the Gate, reached on foot from that player's Home Base):",
      "",
      "| Target Gate | Pincer pair | Source of the first | Source of the second | Steps (first / second) |",
      "| --- | --- | --- | --- | --- |",
    );
    for (const p of pins)
      lines.push(
        `| ${gateName(l, l.gates.indexOf(p!.gate))} ${coord(l, p!.gate)} | ${P(p!.L)} + ${P(p!.R)} | ${P(p!.L)} at ${coord(l, p!.a)} | ${P(p!.R)} at ${coord(l, p!.b)} | ${p!.stepsL} / ${p!.stepsR} |`,
      );
    lines.push("");
  }
  const S0 = a.seats;
  lines.push(
    `Summary: nearest usable Gate ${spreadOf(S0.map((s) => s.options[0]!.steps))} steps, second ${spreadOf(S0.map((s) => s.options[1]!.steps))}; routes to each ${spreadOf(S0.flatMap((s) => [s.options[0]!.routes, s.options[1]!.routes]))}; own-Gate lead over the nearest rival ${spreadOf(S0.map((s) => s.ownGateRival - s.ownGate))} steps; natural room ${spreadOf(S0.map((s) => s.share))}.`,
    "",
  );
  return lines.join("\n");
}

mkdirSync(OUT, { recursive: true });
const parts: string[] = [
  "# Contested Gates: board analysis (prototype)",
  "",
  "Generated by `node --experimental-strip-types scripts/gate-analysis.ts` from `src/proto/gates/boards.ts`. **Prototype only: the game still uses the current boards.** Every figure is computed on the real tile adjacency: a route never passes through the CORE or another player's Home Base, as the rules require.",
  "",
  "How to read the columns:",
  "",
  "- **Natural room:** tiles nearer this Home Base than any other (a tie is shared).",
  "- **Own Gate:** steps from the player's Home Base to the Gate of their own region, and from the nearest rival's. The owner can't use it, but gets there first to defend it.",
  "- **Usable Gates:** every Gate the player may use, as steps (and separate routes, up to 3: paths that share no territory, so one lost territory never cuts them all).",
  "- **Near options:** usable Gates no more than 1 step farther than the nearest. Two or more means a real choice.",
  "- **Pincer on own Gate:** the fewest steps both of the player's ring neighbours need to stand on two different tiles next to it.",
  "- **Pincer tiles:** tiles of the player's region that both ring neighbours can reach within 6 steps.",
  "",
];
for (const n of [2, 3, 4, 5, 6]) {
  const l = getGateLayout(n);
  const a = analyse(l);
  writeFileSync(`${OUT}/board-${n}p.svg`, diagram(l, a) + "\n");
  parts.push(section(l, a));
}
writeFileSync(`${OUT}/ANALYSIS.md`, parts.join("\n"));
console.log(`Wrote ${OUT}/ANALYSIS.md and 5 diagrams`);
