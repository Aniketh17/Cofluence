/** Headless full-match driver used by tests and scripts/simulate.ts. Not shipped to players. */
import { COLOR_IDS, EMBLEM_IDS, type MatchConfig } from "./constants.ts";
import { Rng } from "./rng.ts";
import {
  advance,
  activePlayers,
  chooseObjective,
  computeResults,
  createMatch,
  departPlayer,
  phaseDuration,
  proposePact,
  respondPact,
  setAction,
  setLock,
} from "./match.ts";
import { acceptPact, chooseAction, choosePactProposal, type Strategy } from "./bots.ts";
import type { MatchResults, MatchState } from "./types.ts";

export interface SimOptions {
  players: number;
  config: MatchConfig;
  seed: number;
  strategies: Strategy[];
  /** optional: player index that departs at the given round */
  departAt?: { index: number; round: number };
  onPhase?: (s: MatchState) => void;
}

export function simulateMatch(o: SimOptions): { state: MatchState; results: MatchResults } {
  const rng = new Rng(o.seed ^ 0x9e3779b9);
  const ids = Array.from({ length: o.players }, (_, i) => `p${i}`);
  const s = createMatch(
    ids.map((id, i) => ({ id, name: `P${i}`, color: COLOR_IDS[i]!, emblem: EMBLEM_IDS[i]! })),
    o.config,
    o.seed,
    0,
  );
  const strat = (pid: string) => o.strategies[Number(pid.slice(1)) % o.strategies.length]!;
  let now = 0;
  let guard = 0;
  while (s.phase !== "ended" && guard++ < 500) {
    if (s.phase === "objectives") {
      for (const p of s.players) {
        const pick =
          strat(p.id) === "objective" || rng.bool() ? p.objectiveOptions[0] : p.objectiveOptions[1];
        chooseObjective(s, p.id, pick);
      }
    }
    if (s.phase === "negotiation") {
      for (const p of activePlayers(s)) {
        const prop = choosePactProposal(s, p.id, strat(p.id), rng);
        if (prop) proposePact(s, p.id, prop.to, prop.node);
      }
      for (const pr of [...s.proposals]) {
        if (pr.status === "pending") respondPact(s, pr.to, pr.id, acceptPact(strat(pr.to), rng));
      }
    }
    if (s.phase === "actions") {
      if (o.departAt && s.round === o.departAt.round) {
        const pid = ids[o.departAt.index]!;
        if (s.players.find((p) => p.id === pid)?.status === "active") departPlayer(s, pid, now);
        if ((s.phase as string) === "ended") break;
      }
      for (const p of activePlayers(s)) {
        const a = chooseAction(s, p.id, strat(p.id), rng);
        if (a && setAction(s, p.id, a).ok) setLock(s, p.id, true);
      }
    }
    o.onPhase?.(s);
    now = s.phaseEndsAt + phaseDuration("event", 0); // jump to deadline
    advance(s, now);
  }
  return { state: s, results: computeResults(s) };
}
