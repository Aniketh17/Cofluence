import { useEffect, useMemo, useRef } from "react";
import { motion } from "motion/react";
import { Award, Check, Crown, Home as HomeIcon, RefreshCw, Target, X } from "lucide-react";
import { COLORS, EVENTS, OBJECTIVES } from "../../domain/constants.ts";
import type { MatchResults } from "../../domain/types.ts";
import type { ClientCommand } from "../../shared/protocol.ts";
import type { RoomView } from "../../shared/view.ts";
import { Board } from "../board/Board.tsx";
import { Avatar } from "../components/Avatar.tsx";
import { AnimatedNumber, Btn, Ring } from "../components/ui.tsx";
import { useRemaining } from "../lib/clock.ts";
import { sfx } from "../lib/sfx.ts";

const END_TEXT: Record<MatchResults["endReason"], string> = {
  beacon: "Ended early: the Confluence Beacon was lit",
  rounds: "All rounds played",
  players: "Ended early: not enough players remained",
};

export function Results({
  view,
  results,
  send,
  onLeave,
}: {
  view: RoomView;
  results: MatchResults | null;
  send: (c: ClientCommand) => void;
  onLeave: () => void;
}) {
  const r = results ?? view.results;
  const played = useRef(false);
  useEffect(() => {
    if (r && !played.current) {
      played.current = true;
      sfx.play("victory");
    }
  }, [r]);

  if (!r) {
    return (
      <div className="centered">
        <div className="panel panel-pad results-missing">
          <h2>The match has ended</h2>
          <p className="muted">
            Results are only kept for a short time and aren't available on this device any more.
          </p>
          <Rematch view={view} send={send} onLeave={onLeave} />
        </div>
      </div>
    );
  }

  const ranked = [...r.players].sort((a, b) => a.rank - b.rank);
  const winners = ranked.filter((p) => p.winner);
  const iWon = winners.some((w) => w.id === view.you);

  return (
    <div className="results">
      <Confetti colors={winners.map((w) => COLORS[w.color].hex)} />
      <motion.section
        className="results-hero"
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 160, damping: 20 }}
      >
        <span className="eyebrow">{END_TEXT[r.endReason]}</span>
        <div className="winner-avatars">
          {winners.map((w, i) => (
            <motion.div
              key={w.id}
              className="winner-avatar"
              initial={{ scale: 0, rotate: -30 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ delay: 0.3 + i * 0.15, type: "spring", stiffness: 220, damping: 14 }}
            >
              <Crown className="winner-crown" size={34} />
              <Avatar color={w.color} emblem={w.emblem} size={96} />
            </motion.div>
          ))}
        </div>
        <h1>
          {winners.length === 0
            ? "No winner"
            : iWon
              ? winners.length > 1
                ? "You share the win!"
                : "You win!"
              : `${winners.map((w) => w.name).join(" & ")} ${winners.length > 1 ? "win" : "wins"}!`}
        </h1>
        <p className="muted">
          {r.roundsPlayed} of {r.totalRounds} rounds ·{" "}
          {r.config === "quick" ? "Quick" : r.config === "standard" ? "Standard" : "Extended"} match
        </p>
      </motion.section>

      <div className="results-grid">
        <section className="panel panel-pad results-rank">
          <h2>Final standings</h2>
          <ol>
            {ranked.map((p, i) => (
              <motion.li
                key={p.id}
                className={`${p.winner ? "is-winner" : ""}${p.id === view.you ? " is-you" : ""}${!p.eligible ? " is-out" : ""}`}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.5 + i * 0.08 }}
              >
                <span className="rank-no">{p.eligible ? p.rank : "–"}</span>
                <Avatar color={p.color} emblem={p.emblem} size={40} />
                <div className="rank-main">
                  <strong>
                    {p.name}
                    {p.id === view.you && <span className="muted"> (you)</span>}
                  </strong>
                  <span className="rank-break">
                    {p.boardInfluence} board
                    {p.objectiveBonus > 0 && <b className="gold"> + {p.objectiveBonus} mission</b>}
                    {p.status === "departed" && <span className="muted"> · left the match</span>}
                  </span>
                  {p.objective && (
                    <span className={`rank-objective${p.objectiveCompleted ? " done" : ""}`}>
                      <Target size={13} /> {OBJECTIVES[p.objective].name}{" "}
                      {p.objectiveCompleted ? <Check size={13} /> : <X size={13} />}
                    </span>
                  )}
                </div>
                <span className="rank-score" style={{ color: COLORS[p.color].deep }}>
                  <AnimatedNumber value={p.finalInfluence} />
                </span>
              </motion.li>
            ))}
          </ol>
        </section>

        <section className="panel panel-pad results-board">
          <h2>Final board</h2>
          <Board
            presence={r.finalPresence}
            players={r.players.map((p) => ({ id: p.id, name: p.name, color: p.color, emblem: p.emblem }))}
            you={view.you}
            showLabels={false}
            ariaLabel="Final board"
          />
        </section>

        <section className="panel panel-pad results-highlights">
          <h2>Highlights</h2>
          <div className="highlight-grid">
            {r.highlights.map((h, i) => {
              const p = r.players.find((x) => x.id === h.playerId);
              return (
                <motion.div
                  key={h.title}
                  className="highlight"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.8 + i * 0.08 }}
                >
                  {p ? <Avatar color={p.color} emblem={p.emblem} size={34} /> : <Award size={30} />}
                  <div>
                    <strong>{h.title}</strong>
                    <span className="muted tiny">{h.text}</span>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </section>

        <section className="panel panel-pad results-chart">
          <h2>Influence by round</h2>
          <RoundChart results={r} />
        </section>

        <section className="panel panel-pad results-rematch">
          <Rematch view={view} send={send} onLeave={onLeave} />
        </section>
      </div>
    </div>
  );
}

function RoundChart({ results }: { results: MatchResults }) {
  const series = useMemo(
    () =>
      results.players.map((p) => {
        let acc = 0;
        const pts = [0, ...results.rounds.map((rd) => (acc += rd.gains[p.id] ?? 0))];
        return { p, pts };
      }),
    [results],
  );
  const max = Math.max(4, ...series.flatMap((s) => s.pts));
  const n = results.rounds.length;
  const W = 520;
  const H = 220;
  const pad = { l: 34, r: 12, t: 12, b: 28 };
  const x = (i: number) => pad.l + (i / Math.max(1, n)) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - (v / max) * (H - pad.t - pad.b);
  const ticks = [0, Math.round(max / 2), max];
  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="round-chart"
        role="img"
        aria-label="Cumulative board Influence by round"
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="grid" />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="axis">
              {t}
            </text>
          </g>
        ))}
        {results.rounds.map((rd, i) => (
          <text key={rd.round} x={x(i + 1)} y={H - 8} textAnchor="middle" className="axis">
            R{rd.round}
            <title>{EVENTS[rd.event].name}</title>
          </text>
        ))}
        {series.map(({ p, pts }, si) => (
          <g key={p.id}>
            <motion.polyline
              points={pts.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
              fill="none"
              stroke={COLORS[p.color].hex}
              strokeWidth={3}
              strokeLinejoin="round"
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ delay: 0.6 + si * 0.1, duration: 1.2, ease: "easeOut" }}
            />
            <circle
              cx={x(n)}
              cy={y(pts[pts.length - 1] ?? 0)}
              r={4.5}
              fill={COLORS[p.color].hex}
              stroke="#fff"
              strokeWidth={2}
            />
          </g>
        ))}
      </svg>
      <div className="chart-legend">
        {results.players.map((p) => (
          <span key={p.id}>
            <i style={{ background: COLORS[p.color].hex }} /> {p.name}
          </span>
        ))}
      </div>
      <p className="muted tiny">Board Influence only. Mission bonuses are added at the end.</p>
    </div>
  );
}

function Rematch({
  view,
  send,
  onLeave,
}: {
  view: RoomView;
  send: (c: ClientCommand) => void;
  onLeave: () => void;
}) {
  const rm = view.rematch;
  const remaining = useRemaining(rm?.endsAt ?? null);
  if (!rm) {
    return (
      <div className="rematch">
        <h2>Thanks for playing</h2>
        <Btn className="btn btn--ghost btn--block" onClick={onLeave}>
          <HomeIcon size={18} /> Back to home
        </Btn>
      </div>
    );
  }
  const need = Math.floor(rm.eligible / 2) + 1;
  return (
    <div className="rematch">
      <div className="rematch-head">
        <div>
          <h2>Play again?</h2>
          <p className="muted tiny">
            Rematch starts in the same room if more than half vote yes ({need} of {rm.eligible}). Not voting
            counts as no.
          </p>
        </div>
        <Ring fraction={remaining / 30000} size={58}>
          {Math.ceil(remaining / 1000)}
        </Ring>
      </div>
      <div className="vote-bar" aria-label={`${rm.yes} yes votes`}>
        {Array.from({ length: rm.eligible }, (_, i) => (
          <span key={i} className={i < rm.yes ? "yes" : i < rm.yes + rm.no ? "no" : ""} />
        ))}
      </div>
      <div className="row-gap">
        <Btn
          className={`btn ${rm.myVote === true ? "btn--green" : "btn--primary"}`}
          onClick={() => send({ t: "rematch", yes: true })}
          aria-pressed={rm.myVote === true}
        >
          <RefreshCw size={18} /> {rm.myVote === true ? "You voted yes" : "Rematch"}
        </Btn>
        <Btn className="btn btn--ghost" onClick={onLeave}>
          <HomeIcon size={18} /> Leave
        </Btn>
      </div>
    </div>
  );
}

function Confetti({ colors }: { colors: string[] }) {
  const pieces = useMemo(() => {
    const palette = colors.length ? [...colors, "#ffd54a", "#ffffff"] : ["#ffd54a", "#19c3e6", "#ff6b4a"];
    return Array.from({ length: 70 }, (_, i) => ({
      left: Math.random() * 100,
      delay: Math.random() * 1.2,
      dur: 2.6 + Math.random() * 2.2,
      rot: Math.random() * 360,
      color: palette[i % palette.length],
      w: 6 + Math.random() * 6,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <i
          key={i}
          style={{
            left: `${p.left}%`,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.dur}s`,
            background: p.color,
            width: p.w,
            height: p.w * 0.45,
            transform: `rotate(${p.rot}deg)`,
          }}
        />
      ))}
    </div>
  );
}
