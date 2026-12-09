/**
 * TEST-ONLY balance evidence (DECISIONS I-22). Not part of the app: nothing under src/ imports it,
 * it is never bundled, and no player ever plays against it. It drives the real engine
 * (src/domain/conquest/game.ts) with simple scripted order policies and reports what happens:
 * how matches end, when the CORE is won, seat fairness, recovery, and whether anyone gets stuck.
 *
 *   npm run simulate            → writes docs/SIMULATION_REPORT.md
 *   npm run simulate -- 50      → 50 matches per player count and length (default 120)
 *
 * The numbers are evidence about these policies, not a balance claim about human play.
 */
import { writeFileSync } from "node:fs";
import { getLayout, type BoardLayout } from "../src/domain/hex/layout.ts";
import { walkDistances } from "../src/domain/hex/fairness.ts";
import { checkOrders, maxCount, type Order, type OrderSlots } from "../src/domain/conquest/orders.ts";
import {
  createGame,
  resolveNow,
  advance,
  setOrder,
  RESOLUTION_MS,
  type GameState,
} from "../src/domain/conquest/game.ts";
import {
  qualification,
  territoryCount,
  validTargets,
  type BoardState,
} from "../src/domain/conquest/targets.ts";

const PER = Number(process.argv[2] ?? 120);
const COUNTS = [2, 3, 4, 5, 6];
const LENGTHS = [12, 16, 20];
type Policy = "campaigner" | "raider" | "settler" | "random";
const POLICIES: Policy[] = ["campaigner", "raider", "settler", "random"];

function mulberry(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const distCache = new Map<string, number[]>();
const toGate = (layout: BoardLayout, seat: number) => {
  const k = `${layout.players}:${seat}`;
  if (!distCache.has(k)) distCache.set(k, walkDistances(layout, layout.gates[seat]!));
  return distCache.get(k)!;
};

/** All legal single orders for one slot, given the slots already chosen. */
function candidates(board: BoardState, seat: number, chosen: OrderSlots, slot: number): Order[] {
  const { layout, territories } = board;
  const out: Order[] = [];
  const ok = (o: Order) => {
    const next = chosen.slice();
    next[slot] = o;
    return checkOrders(board, seat, next).ok;
  };
  for (const to of validTargets(board, seat, "conquer"))
    for (const from of layout.adjacency[to]!)
      if (territories[from]!.owner === seat && ok({ kind: "conquer", from, to }))
        out.push({ kind: "conquer", from, to });
  for (const to of validTargets(board, seat, "attack"))
    for (const from of layout.adjacency[to]!)
      if (territories[from]!.owner === seat) {
        const c = maxCount(board, seat, chosen, slot, { kind: "attack", from, to, count: 1 });
        if (c > 0) out.push({ kind: "attack", from, to, count: c });
      }
  for (const at of validTargets(board, seat, "fortify"))
    if (ok({ kind: "fortify", at })) out.push({ kind: "fortify", at });
  for (const from of validTargets(board, seat, "reinforce"))
    for (const to of validTargets(board, seat, "reinforce", from)) {
      const c = maxCount(board, seat, chosen, slot, { kind: "reinforce", from, to, count: 1 });
      if (c > 0) out.push({ kind: "reinforce", from, to, count: c });
    }
  return out;
}

function score(board: BoardState, seat: number, o: Order, p: Policy, rnd: () => number): number {
  const { layout, territories } = board;
  const noise = rnd() * (p === "random" ? 100 : 3);
  if (p === "random") return noise;
  const q = qualification(board, seat);
  const holds = territories[layout.coreId]!.owner === seat;
  const d = toGate(layout, seat);
  switch (o.kind) {
    case "attack": {
      const def = territories[o.to]!.troops;
      if (o.to === layout.coreId) return o.count > def ? 100 + noise : -50;
      const margin = o.count - def;
      if (margin <= 0) return -20 + noise;
      const safe = margin > 2 ? 10 : 0; // still wins if fortified
      return (p === "raider" ? 40 : p === "campaigner" ? 22 : 12) + safe + noise;
    }
    case "conquer":
      return (p === "settler" ? 45 : 30) + (p === "campaigner" ? 8 - (d[o.to] ?? 8) : 0) + noise;
    case "reinforce": {
      const intoGate = layout.tiles[o.to]!.kind === "gate" && o.to === layout.gates[seat];
      if (holds && o.to === layout.coreId) return 60 + noise;
      if (p === "campaigner" && intoGate && q.territories >= 7) return 50 + o.count + noise;
      return 2 + noise;
    }
    case "fortify":
      if (o.at === layout.coreId) return 55 + noise;
      return (p === "settler" ? 8 : 4) + noise;
  }
}

interface Stats {
  matches: number;
  end: Record<string, number>;
  coreWinTurns: number[];
  seatWins: number[];
  policyWins: Record<Policy, number>;
  policySeats: Record<Policy, number>;
  stuck: number;
  recoveryTurns: number;
  dippedThenRecovered: number;
  dipped: number;
  maxSmallGrowth: number;
}

function playMatch(n: number, turns: number, seed: number, st: Stats) {
  const rnd = mulberry(seed);
  const g: GameState = createGame(n, turns, 0, 1);
  const layout = getLayout(n);
  const pol: Policy[] = Array.from({ length: n }, () => POLICIES[Math.floor(rnd() * POLICIES.length)]!);
  const dip = new Array<boolean>(n).fill(false);
  const back = new Array<boolean>(n).fill(false);
  let now = 0;
  while (g.phase !== "ended") {
    const board: BoardState = { layout, territories: g.territories };
    for (let s = 0; s < n; s++) {
      const chosen: OrderSlots = [null, null, null];
      for (let slot = 0; slot < 3; slot++) {
        const c = candidates(board, s, chosen, slot);
        if (slot === 0 && c.length === 0) st.stuck++;
        if (!c.length) break;
        const best = c
          .map((o) => [score(board, s, o, pol[s]!, rnd), o] as const)
          .sort((a, b) => b[0] - a[0])[0]!;
        if (best[0] < 0) break;
        chosen[slot] = best[1];
        const r = setOrder(g, s, slot, best[1]);
        if (!r.ok) throw new Error(`engine refused a legal order: ${r.error}`);
      }
    }
    const before = g.territories.map((t) => ({ ...t }));
    resolveNow(g, now);
    st.recoveryTurns += g.lastReport!.recovery.length;
    for (let s = 0; s < n; s++) {
      const cnt = territoryCount({ layout, territories: g.territories }, s);
      if (g.turn >= 4 && cnt <= 3 && !dip[s]) dip[s] = true;
      if (dip[s] && cnt >= 4) back[s] = true;
      if (cnt <= 3) {
        const h = layout.homes[s]!;
        st.maxSmallGrowth = Math.max(st.maxSmallGrowth, g.territories[h]!.troops - before[h]!.troops);
      }
    }
    now += 1;
    advance(g, now + RESOLUTION_MS);
    now += RESOLUTION_MS + 1;
  }
  st.matches++;
  st.end[g.endReason!] = (st.end[g.endReason!] ?? 0) + 1;
  if (g.endReason === "core") st.coreWinTurns.push(g.turn);
  for (const w of g.winners) {
    st.seatWins[w]! += 1 / g.winners.length;
    st.policyWins[pol[w]!] += 1 / g.winners.length;
  }
  for (const p of pol) st.policySeats[p]++;
  st.dipped += dip.filter(Boolean).length;
  st.dippedThenRecovered += back.filter(Boolean).length;
}

const rows: string[] = [];
const t0 = Date.now();
let seed = 1;
let totalCore = 0;
let totalMatches = 0;
let earliest = Infinity;
let early = 0;
for (const n of COUNTS) {
  for (const turns of LENGTHS) {
    const st: Stats = {
      matches: 0,
      end: {},
      coreWinTurns: [],
      seatWins: new Array(n).fill(0),
      policyWins: { campaigner: 0, raider: 0, settler: 0, random: 0 },
      policySeats: { campaigner: 0, raider: 0, settler: 0, random: 0 },
      stuck: 0,
      recoveryTurns: 0,
      dippedThenRecovered: 0,
      dipped: 0,
      maxSmallGrowth: 0,
    };
    for (let i = 0; i < PER; i++) playMatch(n, turns, seed++, st);
    const cw = st.coreWinTurns;
    totalCore += cw.length;
    totalMatches += st.matches;
    if (cw.length) earliest = Math.min(earliest, ...cw);
    early += cw.filter((t) => t < 8).length;
    const pct = (x: number) => `${((100 * x) / st.matches).toFixed(0)}%`;
    const seatShare = st.seatWins.map((w) => pct(w)).join(" / ");
    const polRate = POLICIES.map(
      (p) => `${p} ${st.policySeats[p] ? ((100 * st.policyWins[p]) / st.policySeats[p]).toFixed(0) : "–"}%`,
    ).join(", ");
    const median = cw.length ? [...cw].sort((a, b) => a - b)[Math.floor(cw.length / 2)] : "–";
    rows.push(
      `| ${n} | ${turns} | ${st.matches} | ${pct(st.end.core ?? 0)} | ${cw.length ? Math.min(...cw) : "–"} | ${median} | ${seatShare} | ${polRate} | ${st.stuck} | ${st.dipped ? `${st.dippedThenRecovered}/${st.dipped}` : "0/0"} | ${st.maxSmallGrowth} |`,
    );
    console.log(
      `${n}P ${turns}T: ${st.matches} matches, CORE wins ${cw.length}, earliest ${cw.length ? Math.min(...cw) : "-"}`,
    );
  }
}

const md = `# Simulation report (test-only evidence)

Generated by \`npm run simulate\` (\`scripts/simulate.ts\`) on ${new Date().toISOString().slice(0, 10)}: ${totalMatches} matches, ${PER} per player count and match length, ${((Date.now() - t0) / 1000).toFixed(0)} s.

**What this is.** The real engine, driven by four simple scripted order policies, assigned at random to seats. It is a test harness only (DECISIONS I-22): it is not in the app, and nobody plays against it. **These numbers describe these policies, not human play, and are not a balance claim.** Real playtests decide balance.

| Policy | Behaviour |
| --- | --- |
| campaigner | expands toward its Gate, stacks the Gate once near 9 territories, assaults and then defends the CORE |
| raider | prefers attacks it is sure to win, otherwise expands |
| settler | prefers CONQUER and fortifying |
| random | any legal order |

## Results

Columns: players, turns, matches, share of matches won at the CORE, earliest and median CORE-win turn, win share by seat (seat order), win rate by policy (wins ÷ seats played), turns where a player had **no legal order at all** (must be 0), players who dropped to 3 or fewer territories after turn 3 and later got back to 4+ (recovered / dipped), and the largest Home Base gain seen for a player on 3 or fewer territories (must be ≤ 3).

| P | Turns | Matches | CORE wins | Earliest | Median | Seat win share | Policy win rate | No legal order | Recovered / dipped | Max small-player Home gain |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
${rows.join("\n")}

## Summary

- CORE victories: ${totalCore} of ${totalMatches} matches (${((100 * totalCore) / totalMatches).toFixed(0)}%). Earliest CORE win: turn ${earliest === Infinity ? "–" : earliest}. CORE wins before turn 8: ${early} (${totalCore ? ((100 * early) / totalCore).toFixed(0) : 0}% of CORE wins). The Phase 4 acceptance criterion is "wins happen, but not before turn 8".
- Other matches end at the turn limit on Influence.
- Seat shares and policy rates are reported as evidence for the owner; scripted policies are far from human play, and the sample per row is small.
`;
writeFileSync(new URL("../docs/SIMULATION_REPORT.md", import.meta.url), md);
console.log(
  `\nWrote docs/SIMULATION_REPORT.md (${totalMatches} matches, ${totalCore} CORE wins, earliest turn ${earliest})`,
);
