import { AnimatePresence, motion } from "motion/react";
import { Sparkles, TrendingUp } from "lucide-react";
import type { MatchView } from "../../shared/view.ts";
import type { ResolutionStep } from "../../domain/types.ts";
import { Avatar } from "../components/Avatar.tsx";
import { ActionIcon, ACTION_META } from "../components/ActionIcon.tsx";
import { describeStep, nodeName } from "./describe.ts";

export function RevealFeed({ match, steps }: { match: MatchView; steps: ResolutionStep[] }) {
  const p = (id: string) => match.players.find((x) => x.id === id);
  const name = (id: string) => p(id)?.name ?? "?";
  const passes = (match.lastSteps ?? []).filter((s) => s.kind === "pass");
  return (
    <div className="feed">
      <h4 className="section-title">Reveal · in priority order</h4>
      <ol className="feed-list">
        <AnimatePresence initial={false}>
          {steps.map((s, i) => {
            const d = describeStep(s, name, match.pacts);
            const pl = p(s.playerId);
            const kind = s.kind === "pactBonus" ? "pact" : s.kind;
            return (
              <motion.li
                key={`${s.playerId}-${s.kind}-${i}`}
                className={`feed-item tone-${d.tone}`}
                initial={{ opacity: 0, x: 24, scale: 0.96 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                transition={{ type: "spring", stiffness: 380, damping: 30 }}
              >
                {pl && <Avatar color={pl.color} emblem={pl.emblem} size={30} />}
                <span
                  className="feed-kind"
                  style={{ color: kind !== "pact" && kind !== "pass" ? ACTION_META[kind].tint : "#d99a00" }}
                >
                  <ActionIcon kind={kind} size={18} />
                </span>
                <span className="feed-text">{d.text}</span>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ol>
      {steps.length === 0 && <p className="muted">Revealing actions…</p>}
      {passes.length > 0 && match.phase === "scoring" && (
        <p className="muted tiny">Passed: {passes.map((s) => name(s.playerId)).join(", ")}</p>
      )}
    </div>
  );
}

export function ScoringPanel({ match }: { match: MatchView }) {
  const sc = match.lastScoring;
  if (!sc) return null;
  const p = (id: string) => match.players.find((x) => x.id === id)!;
  const rows = Object.entries(sc.gains).sort((a, b) => b[1] - a[1]);
  return (
    <div className="scoring">
      <h4 className="section-title">Round {sc.round} scoring</h4>
      {rows.length === 0 && <p className="muted">Nobody solely controls a node. No Influence this round!</p>}
      <ul className="score-list">
        {rows.map(([pid, g], i) => {
          const nodes = sc.nodes.filter((n) => n.awards[pid]).map((n) => nodeName(n.node));
          return (
            <motion.li
              key={pid}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 * i }}
            >
              <Avatar color={p(pid).color} emblem={p(pid).emblem} size={32} />
              <div>
                <b>{p(pid).name}</b>
                <span className="muted tiny"> {nodes.join(", ")}</span>
                {sc.underdog.includes(pid) && <span className="pill pill--orange">Underdog +1</span>}
              </div>
              <span className="score-gain">+{g}</span>
            </motion.li>
          );
        })}
      </ul>
      {Object.entries(sc.beaconStreaks)
        .filter(([, s]) => s > 0)
        .map(([pid, s]) => (
          <div key={pid} className="beacon-note">
            <Sparkles size={16} /> <b>{p(pid).name}</b> Beacon streak {s}/3
            {s === 2 ? ". One more scoring wins!" : ""}
          </div>
        ))}
      {sc.beaconWinner && (
        <div className="beacon-note beacon-note--win">
          <TrendingUp size={16} /> {p(sc.beaconWinner).name} lit the Confluence Beacon!
        </div>
      )}
    </div>
  );
}
