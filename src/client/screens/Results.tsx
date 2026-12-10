import { useEffect, useMemo, useRef } from "react";
import { motion } from "motion/react";
import { Crown, Home as HomeIcon, RefreshCw } from "lucide-react";
import { COLORS } from "../../domain/constants.ts";
import { getLayout, orientLayout } from "../../domain/hex/layout.ts";
import type { ClientCommand } from "../../shared/protocol.ts";
import type { MatchResults, RoomView } from "../../shared/view.ts";
import { HexMap } from "../map/HexMap.tsx";
import { seatStyle, tileName } from "../play/describe.ts";
import { Avatar } from "../components/Avatar.tsx";
import { AnimatedNumber, Btn, Ring } from "../components/ui.tsx";
import { useRemaining } from "../lib/clock.ts";
import { MISSIONS } from "../../domain/conquest/missions.ts";
import { sfx } from "../lib/sfx.ts";

const END_TEXT: Record<MatchResults["endReason"], string> = {
  core: "CORE victory: held for 3 turns",
  turns: "All turns played: highest Influence wins",
  forfeit: "Won by forfeit: every other player left",
  players: "Ended: every player left",
};

/** Where a player's Influence came from (SPEC §14), from the server's standings. */
function Breakdown({ p }: { p: MatchResults["standings"][number] }) {
  const pincers = p.pincerWins ?? 0;
  const betrayals = p.betrayals ?? 0;
  const otherPact = p.pactInfluence - 2 * pincers + 2 * betrayals;
  const parts: [string, number][] = [
    [`${p.territories} territories`, p.territories],
    ["CORE", p.holdsCore ? 5 : 0],
    ["Mission", p.missionInfluence],
    [`${pincers} Pincer${pincers === 1 ? "" : "s"} supported`, 2 * pincers],
    [`${betrayals} betrayal${betrayals === 1 ? "" : "s"}`, -2 * betrayals],
    ["PACTs", otherPact],
  ];
  return (
    <span className="res-breakdown" aria-label="Influence breakdown">
      {parts
        .filter(([, v], i) => i === 0 || v !== 0)
        .map(([label, v]) => (
          <span key={label} className={`chip${v < 0 ? " is-neg" : ""}`}>
            {label} {v >= 0 ? "+" : "−"}
            {Math.abs(v)}
          </span>
        ))}
    </span>
  );
}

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

  const layout = useMemo(
    () => (r ? orientLayout(getLayout(r.players, r.boardVersion ?? 2), r.orientation) : null),
    [r],
  );

  if (!r || !layout) {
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

  const ranked = [...r.standings].sort((a, b) => a.rank - b.rank || a.seat - b.seat);
  const winners = ranked.filter((p) => p.winner);
  const iWon = winners.some((w) => w.id === view.you);
  const seats = [...r.standings]
    .sort((a, b) => a.seat - b.seat)
    .map((p) => ({ ...seatStyle(p), faded: p.departed }));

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
                ? "You share first place!"
                : "You win!"
              : `${winners.map((w) => w.name).join(" & ")} ${winners.length > 1 ? "share first place" : "wins"}!`}
        </h1>
        {r.endReason === "core" && winners[0] && (
          <p className="core-why">
            <b>{winners[0].name}</b> took the CORE and kept it for 3 turn ends in a row while still qualified:
            at least 9 territories
            {r.coreGate !== null && r.coreGate !== undefined ? (
              <>
                {" "}
                and <b>{tileName(layout, r.coreGate, seats)}</b>, a captured Gate joined to their Home Base
              </>
            ) : (
              " and a usable Gate joined to their Home Base"
            )}
            .
          </p>
        )}
        <p className="muted">
          {r.turnsPlayed} of {r.totalTurns} turns · {r.players} players · Influence: +1 per territory, +5 for
          the CORE, +3 for a mission, +2 per Pincer supported, −2 per betrayal
        </p>
      </motion.section>

      <div className="results-grid">
        <section className="panel panel-pad results-rank">
          <h2>Final standings</h2>
          <ol>
            {ranked.map((p, i) => (
              <motion.li
                key={p.id}
                className={`${p.winner ? "is-winner" : ""}${p.id === view.you ? " is-you" : ""}${p.departed ? " is-out" : ""}`}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.5 + i * 0.08 }}
              >
                <span className="rank-no">{p.departed ? "–" : p.rank}</span>
                <Avatar color={p.color} emblem={p.emblem} size={40} />
                <div className="rank-main">
                  <strong>
                    {p.name}
                    {p.id === view.you && <span className="muted"> (you)</span>}
                  </strong>
                  <span className="rank-break">
                    {p.territories} territories · {p.troops} troops
                    {p.holdsCore && <b className="gold"> · holds the CORE</b>}
                    {p.departed && <span className="muted"> · forfeited</span>}
                    {p.mission && (
                      <span className={`res-mission${p.missionDone ? " is-done" : ""}`}>
                        <br />
                        Mission: {MISSIONS[p.mission].name} {p.missionDone ? "✓ +3" : "(not completed)"}
                      </span>
                    )}
                  </span>
                  {!p.departed && <Breakdown p={p} />}
                </div>
                <span className="rank-score" style={{ color: COLORS[p.color].deep }} title="Influence">
                  <AnimatedNumber value={p.influence} />
                </span>
              </motion.li>
            ))}
          </ol>
        </section>

        <section className="panel panel-pad results-board">
          <h2>Final board</h2>
          <HexMap
            layout={layout}
            territories={r.board}
            seats={seats}
            coreHold={r.core.holder !== null ? { seat: r.core.holder, hold: r.core.hold } : null}
          />
        </section>

        <section className="panel panel-pad results-rematch">
          <Rematch view={view} send={send} onLeave={onLeave} />
        </section>
      </div>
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
