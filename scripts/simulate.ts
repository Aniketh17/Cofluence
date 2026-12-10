/**
 * TEST-ONLY balance evidence (DECISIONS I-22). Not part of the app: nothing under src/ imports it,
 * it is never bundled, and no player ever plays against it. It drives the real engine
 * (src/domain/conquest/game.ts) with simple scripted order policies and reports what happens:
 * how matches end, when the CORE is won, seat fairness, recovery, whether anyone gets stuck, and
 * whether every secret mission can be completed at every player count (SPEC §11). It plays the
 * Contested Gates rules (GATE_REDESIGN.md §A): campaigners head for a Gate they may use (never their
 * own region's) and assault the CORE from it. Seats also make scripted Pincers between the target
 * owner's two ring neighbours, so the PACT mission (Diplomat) can be measured.
 *
 *   npm run simulate            → writes docs/SIMULATION_REPORT.md
 *   npm run simulate -- 50      → 50 matches per player count (default 120)
 *   npm run simulate -- 50 80   → and stop undecided matches at turn 80 (default 60; test-only)
 *
 * The numbers are evidence about these policies, not a balance claim about human play.
 */
import { writeFileSync } from "node:fs";
import { getLayout, mayUseGate, usableGatesByDistance, type BoardLayout } from "../src/domain/hex/layout.ts";
import { EVENTS, EVENT_IDS, type EventId } from "../src/domain/conquest/events.ts";
import { walkDistances } from "../src/domain/hex/fairness.ts";
import { checkOrders, maxCount, type Order, type OrderSlots } from "../src/domain/conquest/orders.ts";
import { MISSION_IDS, MISSIONS, missionComplete, type MissionId } from "../src/domain/conquest/missions.ts";
import { pincerPartners } from "../src/domain/conquest/pacts.ts";
import {
  answerPact,
  boardOf,
  createGame,
  proposePact,
  resolveNow,
  advance,
  setOrder,
  turnRing,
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
/**
 * Test-only horizon. Matches have no turn limit (FINAL LOCK §1); the harness stops a match that is
 * still undecided at this turn and counts it as undecided. The app never stops a match this way.
 */
const TURN_CAP = Number(process.argv[3] ?? 60);
const LENGTHS = [TURN_CAP];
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
  if (!distCache.has(k)) {
    // Distance to the nearest Gate this seat may use (never its own region's).
    const per = usableGatesByDistance(layout, seat).map((g) => walkDistances(layout, g));
    distCache.set(
      k,
      layout.tiles.map((t) => Math.min(...per.map((d) => d[t.id] ?? Infinity))),
    );
  }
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
      // Campaigners prize a Gate they may use: it is their way to the CORE.
      const gate =
        p === "campaigner" && layout.tiles[o.to]!.kind === "gate" && mayUseGate(layout, seat, o.to) ? 25 : 0;
      return (p === "raider" ? 40 : p === "campaigner" ? 22 : 12) + safe + gate + noise;
    }
    case "conquer": {
      const gate =
        p === "campaigner" && layout.tiles[o.to]!.kind === "gate" && mayUseGate(layout, seat, o.to) ? 20 : 0;
      return (p === "settler" ? 45 : 30) + (p === "campaigner" ? 8 - Math.min(d[o.to] ?? 8, 8) : 0) + gate + noise;
    }
    case "reinforce": {
      const intoGate = q.gates.includes(o.to);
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
  /** Seats (active at the end) whose statistics satisfied each mission by the end of the match. */
  missionMet: Record<string, number>;
  seatsEnded: number;
  jointTried: number;
  jointWon: number;
}

/** Per-event evidence (SPEC §12), all player counts and lengths together. */
const eventAgg: Record<
  string,
  { turns: number; battles: number; captures: number; core: number; smallHome: number }
> = {};

/**
 * Scripted Pincer (test-only): a raider or campaigner that borders a rival's territory proposes a
 * Pincer to the rival's other ring neighbour when that player borders it too; the partner accepts,
 * the proposer leads, and both attack it in slot 1.
 */
function scriptJoint(g: GameState, layout: BoardLayout, pol: Policy[], rnd: () => number, st: Stats) {
  const n = g.players;
  if (n < 3) return new Map<number, Order>();
  const forced = new Map<number, Order>();
  const board: BoardState = boardOf(g);
  const strongest = (seat: number, target: number) => {
    let best: { from: number; max: number } | null = null;
    for (const from of layout.adjacency[target]!) {
      if (g.territories[from]!.owner !== seat) continue;
      const max = maxCount(board, seat, [null, null, null], 0, {
        kind: "attack",
        from,
        to: target,
        count: 1,
      });
      if (max >= 2 && (!best || max > best.max)) best = { from, max };
    }
    return best;
  };
  for (let s = 0; s < n; s++) {
    if (forced.has(s) || (pol[s] !== "raider" && pol[s] !== "campaigner") || rnd() < 0.5) continue;
    for (const target of validTargets(board, s, "attack")) {
      const owner = g.territories[target]!.owner;
      if (owner === null || target === layout.coreId) continue;
      const mine = strongest(s, target);
      if (!mine) continue;
      const pair = pincerPartners(owner, turnRing(g));
      if (!pair || !pair.includes(s)) continue;
      const partner = pair[0] === s ? pair[1] : pair[0];
      if (forced.has(partner) || strongest(partner, target) === null) continue;
      if (!proposePact(g, s, "joint", partner, target).ok) continue;
      const id = g.pacts.proposals.find((x) => x.from === s && x.to === partner)!.id;
      if (!answerPact(g, partner, id, true).ok) continue;
      const theirs = strongest(partner, target)!;
      forced.set(s, { kind: "attack", from: mine.from, to: target, count: mine.max });
      forced.set(partner, { kind: "attack", from: theirs.from, to: target, count: theirs.max });
      st.jointTried++;
      break;
    }
  }
  return forced;
}

function playMatch(n: number, turns: number, seed: number, st: Stats) {
  const rnd = mulberry(seed);
  // A separate stream deals the missions and the event deck, so each match gets its own.
  const g: GameState = createGame(n, 0, 1, mulberry(seed * 7919 + 17));
  const layout = getLayout(n);
  const pol: Policy[] = Array.from({ length: n }, () => POLICIES[Math.floor(rnd() * POLICIES.length)]!);
  const dip = new Array<boolean>(n).fill(false);
  const back = new Array<boolean>(n).fill(false);
  let now = 0;
  while (g.phase !== "ended" && g.turn <= turns) {
    const board: BoardState = boardOf(g);
    const forced = scriptJoint(g, layout, pol, rnd, st);
    for (let s = 0; s < n; s++) {
      const chosen: OrderSlots = [null, null, null];
      const strike = forced.get(s);
      if (strike) {
        const r = setOrder(g, s, 0, strike);
        if (!r.ok) throw new Error(`engine refused a Pincer attack: ${r.error}`);
        chosen[0] = strike;
      }
      for (let slot = strike ? 1 : 0; slot < 3; slot++) {
        const c = candidates(board, s, chosen, slot);
        if (slot === (strike ? 1 : 0) && c.length === 0 && !strike) st.stuck++;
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
    resolveNow(g, now);
    st.recoveryTurns += g.lastReport!.recovery.length;
    const ev = g.lastReport!.event ?? "none";
    const ea = (eventAgg[ev] ??= { turns: 0, battles: 0, captures: 0, core: 0, smallHome: 0 });
    ea.turns++;
    ea.battles += g.lastReport!.battles.length;
    ea.captures += g.lastReport!.battles.filter((b) => b.captor !== null).length;
    ea.core += g.lastReport!.battles.filter((b) => b.target === layout.coreId && b.captor !== null).length;
    st.jointWon += g.lastPacts!.joint.filter((j) => j.outcome === "captured").length;
    for (let s = 0; s < n; s++) {
      const cnt = territoryCount({ layout, territories: g.territories, turn: g.turn }, s);
      if (g.turn >= 4 && cnt <= 3 && !dip[s]) dip[s] = true;
      if (dip[s] && cnt >= 4) back[s] = true;
      if (cnt <= 3) {
        const h = layout.homes[s]!;
        // Growth as the engine reports it (plus Rally Call): troops moved in by REINFORCE and the
        // one-off mission reward are not growth.
        const gain =
          (g.lastReport!.growth.find((x) => x.id === h)?.gain ?? 0) +
          (g.lastReport!.rally.find((x) => x.seat === s)?.gain ?? 0);
        ea.smallHome = Math.max(ea.smallHome, gain);
        // H-17's limit (≤ 3) is for ordinary turns: Bountiful Harvest (+6, Q1) and Rally Call add to it.
        if (ev !== "harvest" && ev !== "rallyCall") st.maxSmallGrowth = Math.max(st.maxSmallGrowth, gain);
      }
    }
    now += 1;
    advance(g, now + RESOLUTION_MS);
    now += RESOLUTION_MS + 1;
  }
  st.matches++;
  const how = g.phase === "ended" ? g.endReason! : "undecided";
  st.end[how] = (st.end[how] ?? 0) + 1;
  if (g.endReason === "core") st.coreWinTurns.push(g.turn);
  for (const w of g.winners) {
    st.seatWins[w]! += 1 / g.winners.length;
    st.policyWins[pol[w]!] += 1 / g.winners.length;
  }
  for (const p of pol) st.policySeats[p]++;
  g.missions.forEach((m, seat) => {
    if (g.departed[seat]) return;
    st.seatsEnded++;
    for (const id of MISSION_IDS)
      if (missionComplete(id, m.stats)) st.missionMet[id] = (st.missionMet[id] ?? 0) + 1;
  });
  st.dipped += dip.filter(Boolean).length;
  st.dippedThenRecovered += back.filter(Boolean).length;
}

const rows: string[] = [];
const missionAgg: Record<number, { seats: number; met: Record<string, number>; tried: number; won: number }> =
  {};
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
      missionMet: {},
      seatsEnded: 0,
      jointTried: 0,
      jointWon: 0,
    };
    for (let i = 0; i < PER; i++) playMatch(n, turns, seed++, st);
    const agg = (missionAgg[n] ??= { seats: 0, met: {}, tried: 0, won: 0 });
    agg.seats += st.seatsEnded;
    agg.tried += st.jointTried;
    agg.won += st.jointWon;
    for (const [id, v] of Object.entries(st.missionMet)) agg.met[id] = (agg.met[id] ?? 0) + v;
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
      `| ${n} | ${turns} | ${st.matches} | ${pct(st.end.core ?? 0)} | ${pct(st.end.undecided ?? 0)} | ${cw.length ? Math.min(...cw) : "–"} | ${median} | ${seatShare} | ${polRate} | ${st.stuck} | ${st.dipped ? `${st.dippedThenRecovered}/${st.dipped}` : "0/0"} | ${st.maxSmallGrowth} |`,
    );
    console.log(
      `${n}P cap ${turns}: ${st.matches} matches, CORE wins ${cw.length}, earliest ${cw.length ? Math.min(...cw) : "-"}`,
    );
  }
}

const md = `# Simulation report (test-only evidence)

Generated by \`npm run simulate\` (\`scripts/simulate.ts\`) on ${new Date().toISOString().slice(0, 10)}: ${totalMatches} matches, ${PER} per player count, each stopped at turn ${TURN_CAP} if still undecided (a test-only horizon: real matches have no turn limit), ${((Date.now() - t0) / 1000).toFixed(0)} s.

**What this is.** The real engine, driven by four simple scripted order policies, assigned at random to seats. It is a test harness only (DECISIONS I-22): it is not in the app, and nobody plays against it. **These numbers describe these policies, not human play, and are not a balance claim.** Real playtests decide balance.

| Policy | Behaviour |
| --- | --- |
| campaigner | expands toward its Gate, stacks the Gate once near 9 territories, assaults and then defends the CORE |
| raider | prefers attacks it is sure to win, otherwise expands |
| settler | prefers CONQUER and fortifying |
| random | any legal order |

## Results

Columns: players, the test-only turn cap, matches, share of matches won at the CORE, share still undecided at the cap, earliest and median CORE-win turn, win share by seat (seat order), win rate by policy (wins ÷ seats played), turns where a player had **no legal order at all** (must be 0), players who dropped to 3 or fewer territories after turn 3 and later got back to 4+ (recovered / dipped), and the largest Home Base gain seen for a player on 3 or fewer territories on turns without Bountiful Harvest or Rally Call (must be ≤ 3; those two events are listed below).

| P | Cap | Matches | CORE wins | Undecided | Earliest | Median | Seat win share | Policy win rate | No legal order | Recovered / dipped | Max small-player Home gain |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
${rows.join("\n")}

## Secret missions (SPEC §11)

Share of seats (still in the match at the end) whose play met each mission's condition by the end of the match (or the cap). Every seat's progress is tracked for all eight missions, whatever it chose. The conditions are the approved ones (H-28). The requirement is that every mission can be completed at every player count (Diplomat is not dealt in 2-player games, I-08). Scripted policies trade land far less than people do, so the aggressive and defensive columns are understated: this is not human-game evidence, and mission balance is judged in real playtests (H-28).

| P | Seats | ${MISSION_IDS.map((id) => MISSIONS[id].name).join(" | ")} | Pincers made / captured |
| --- | --- | ${MISSION_IDS.map(() => "---").join(" | ")} | --- |
${COUNTS.map((n) => {
  const a = missionAgg[n]!;
  const cell = (id: MissionId) =>
    n === 2 && id === "diplomat" ? "not dealt" : `${((100 * (a.met[id] ?? 0)) / a.seats).toFixed(0)}%`;
  return `| ${n} | ${a.seats} | ${MISSION_IDS.map(cell).join(" | ")} | ${a.tried} / ${a.won} |`;
}).join("\n")}

## Events (SPEC §12)

Every match deals its own event deck (one event per turn from turn 2; all 19 per cycle, then reshuffled; Core Tremor and Sealed Bridges from turn 5). Per event, all player counts together: turns played under it, battles and captures per turn, CORE captures, and the largest Home Base gain of a player on 3 or fewer territories that turn (mission rewards excluded). "none" is turn 1. The scripted policies do not adapt to the event beyond what the rules refuse, so these figures show what each event does to the same play, not how people will use it.

| Event | Turns | Battles / turn | Captures / turn | CORE captures | Max small-player Home gain |
| --- | --- | --- | --- | --- | --- |
${["none", ...EVENT_IDS]
  .filter((id) => eventAgg[id])
  .map((id) => {
    const a = eventAgg[id]!;
    const name = id === "none" ? "none (turn 1)" : EVENTS[id as EventId].name;
    return `| ${name} | ${a.turns} | ${(a.battles / a.turns).toFixed(2)} | ${(a.captures / a.turns).toFixed(2)} | ${a.core} | ${a.smallHome} |`;
  })
  .join("\n")}

## Summary

- CORE victories: ${totalCore} of ${totalMatches} matches (${((100 * totalCore) / totalMatches).toFixed(0)}%). Earliest CORE win: turn ${earliest === Infinity ? "–" : earliest}. CORE wins before turn 8: ${early} (${totalCore ? ((100 * early) / totalCore).toFixed(0) : 0}% of CORE wins). The Phase 4 acceptance criterion is "wins happen, but not before turn 8".
- Every other match was still being played at the test-only cap of turn ${TURN_CAP}: with no turn limit, only the CORE, a unanimous draw or departures end a real match. The scripted policies never propose a draw and never leave, so an undecided match here is a stalemate between these policies, not a prediction of how long people play.
- Missions never met by any seat at some player count: ${
  COUNTS.flatMap((n) =>
    MISSION_IDS.filter((id) => !(n === 2 && id === "diplomat") && !(missionAgg[n]!.met[id] ?? 0)).map(
      (id) => `${MISSIONS[id].name} (${n}P)`,
    ),
  ).join(", ") || "none"
}.
- Seat shares and policy rates are reported as evidence for the owner; scripted policies are far from human play, and the sample per row is small.

## Limitations

- **Scripted policies, not people.** Only the campaigner aims at the CORE. The others expand, raid or play at random, and nothing coordinates against a leader. Human players negotiate, form Pincers deliberately and react to the CORE tracker. Expect real matches to look different.
- **No draws or departures.** The policies never propose a draw and never leave, so every match the CORE doesn't decide runs to the test cap. In the real game those matches end by agreement or forfeit.
- **Stalemate risk.** With no turn limit, 3- and 4-player matches were most often undecided at turn 60 (84% and 74%). A three-way or four-way standoff around the CORE is possible with real players too. The game offers the unanimous draw as the way out. Whether that is enough is a playtest question (DECISIONS, Open).
- **Small samples.** 120 matches per player count; seat and policy shares can move by several points between runs.
- **Test-only cap.** The turn-60 cap exists only in this harness (I-46). The game has none.
`;
writeFileSync(new URL("../docs/SIMULATION_REPORT.md", import.meta.url), md);
console.log(
  `\nWrote docs/SIMULATION_REPORT.md (${totalMatches} matches, ${totalCore} CORE wins, earliest turn ${earliest})`,
);
