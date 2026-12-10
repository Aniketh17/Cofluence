/**
 * PROTOTYPE tool: searches the water for the Contested Gates boards (docs/GATE_REDESIGN.md §B).
 * Simulated annealing over the tiles that may be submerged, in whole symmetry orbits, so a
 * symmetric board stays exactly symmetric. Prints the best water list per player count; the chosen
 * lists are frozen by hand in src/proto/gates/boards.ts. Run:
 *   node --experimental-strip-types scripts/gate-boards-search.ts [players] [seed]
 */
import { ORIGIN, SYMMETRIES, disc, hexDistance, hexKey, ring, type Hex } from "../src/domain/hex/coords.ts";
import { GATE_BOARDS, buildGateLayout, type GateBoardSpec } from "../src/proto/gates/boards.ts";
import { analyse } from "../src/proto/gates/analysis.ts";

const TARGET: Record<number, number> = { 5: 76 };

/** Water must reach the open sea: no enclosed lakes inside the island. */
function noLakes(water: Set<string>, radius: number): boolean {
  const all = disc(radius + 1);
  const isWater = (h: Hex) => hexDistance(h, ORIGIN) > radius || water.has(hexKey(h));
  const seen = new Set<string>();
  const q: Hex[] = all.filter((h) => hexDistance(h, ORIGIN) === radius + 1);
  q.forEach((h) => seen.add(hexKey(h)));
  for (let i = 0; i < q.length; i++)
    for (const d of [
      [1, 0],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [0, -1],
      [1, -1],
    ]) {
      const n = { q: q[i]!.q + d[0]!, r: q[i]!.r + d[1]! };
      const k = hexKey(n);
      if (seen.has(k) || hexDistance(n, ORIGIN) > radius + 1 || !isWater(n)) continue;
      seen.add(k);
      q.push(n);
    }
  return [...water].every((k) => seen.has(k));
}

function orbitsFor(spec: GateBoardSpec): string[][] {
  const outer = ring(spec.radius);
  const inner = ring(2);
  const homes = spec.homes.map((i) => hexKey(outer[i]!));
  const gates = spec.gates.map((i) => hexKey(inner[i]!));
  const free = new Set(spec.freeGates.map((i) => hexKey(inner[i]!)));
  const ops = SYMMETRIES.filter((op) => {
    const img = (k: string) => {
      const [q, r] = k.split(",").map(Number);
      return hexKey(op({ q: q!, r: r! }));
    };
    return (
      homes.every((h, s) => {
        const j = homes.indexOf(img(h));
        return j >= 0 && img(gates[s]!) === gates[j];
      }) && [...free].every((f) => free.has(img(f)))
    );
  });
  const fixed = new Set([...homes, ...gates, ...free, ...ring(2).map(hexKey)]);
  const seen = new Set<string>();
  const orbits: string[][] = [];
  for (const h of disc(spec.radius)) {
    const k = hexKey(h);
    if (hexDistance(h, ORIGIN) < 3 || fixed.has(k) || seen.has(k)) continue;
    const orbit = [...new Set(ops.map((op) => hexKey(op(h as Hex))))];
    orbit.forEach((x) => seen.add(x));
    orbits.push(orbit);
  }
  return orbits;
}

const spread = (xs: number[]) => Math.max(...xs) - Math.min(...xs);

export function score(spec: GateBoardSpec, target: number): number {
  if (!noLakes(new Set(spec.water), spec.radius)) return Infinity;
  const l = buildGateLayout(spec);
  const a = analyse(l);
  if (!a.connected) return Infinity;
  const S = a.seats;
  if (S.some((s) => s.options.some((o) => !Number.isFinite(o.steps)))) return Infinity;
  const opt = (i: number) => S.map((s) => s.options[i]?.steps ?? 99);
  const margin = S.map((s) => s.ownGateRival - s.ownGate);
  let v = Math.abs(l.landCount - target) * 40;
  v += spread(S.map((s) => s.share)) * 2;
  v += spread(S.map((s) => s.ownGate)) * 6 + spread(margin) * 6;
  v += spread(opt(0)) * 10 + spread(opt(1)) * 6;
  v += spread(S.map((s) => s.nearby3)) * 1.5 + spread(S.map((s) => s.homeNeighbours)) * 3;
  if (S[0]!.pincerOnGate !== null) v += spread(S.map((s) => s.pincerOnGate!)) * 4;
  v += spread(S.map((s) => s.borderTiles)) * 0.6;
  v += spread(S.map((s) => s.options[0]!.routes + s.options[1]!.routes)) * 4;
  for (const s of S) {
    if (s.options[0]!.routes < 2) v += 30;
    if (s.options[1]!.routes < 2) v += 30;
    if (s.nearOptions < 2) v += 25;
    if (s.ownGateRival - s.ownGate < 1) v += 25;
    if (s.borderTiles < 8) v += (8 - s.borderTiles) * 3;
  }
  // Prefer a compact island: few one-tile spikes.
  for (const t of l.tiles) if (t.kind === "land" && l.adjacency[t.id]!.length <= 2) v += 0.7;
  return v;
}

function search(players: number, seed: number) {
  const base = GATE_BOARDS[players]!;
  const target = TARGET[players]!;
  const orbits = orbitsFor(base);
  let x = seed >>> 0 || 1;
  const rnd = () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296;
  const on = orbits.map(() => false);
  const specOf = (state: boolean[]): GateBoardSpec => ({
    ...base,
    water: orbits.flatMap((o, i) => (state[i] ? o : [])).sort(),
  });
  let cur = score(specOf(on), target);
  let best = { v: cur, state: on.slice() };
  const iters = 6000;
  for (let it = 0; it < iters; it++) {
    const T = 6 * (1 - it / iters) + 0.05;
    const i = Math.floor(rnd() * orbits.length);
    on[i] = !on[i];
    let j = -1;
    if (rnd() < 0.6) {
      // swap: toggle another orbit the other way to keep the land count
      const cands = orbits.map((_, k) => k).filter((k) => k !== i && on[k] === !on[i]);
      if (cands.length) {
        j = cands[Math.floor(rnd() * cands.length)]!;
        on[j] = !on[j];
      }
    }
    const v = score(specOf(on), target);
    if (v <= cur || rnd() < Math.exp((cur - v) / T)) {
      cur = v;
      if (v < best.v) best = { v, state: on.slice() };
    } else {
      on[i] = !on[i];
      if (j >= 0) on[j] = !on[j];
    }
  }
  return { score: best.v, spec: specOf(best.state) };
}

const only = process.argv[2] ? [Number(process.argv[2])] : [5];
const seeds = process.argv[3] ? [Number(process.argv[3])] : [1, 2, 3, 4, 5, 6, 7, 8];
for (const n of only) {
  let top: ReturnType<typeof search> | null = null;
  for (const s of seeds) {
    const r = search(n, s);
    if (!top || r.score < top.score) top = r;
  }
  console.log(`${n}P best score ${top!.score.toFixed(2)} land ${buildGateLayout(top!.spec).landCount}`);
  console.log(`  water: ${JSON.stringify(top!.spec.water)}`);
}
