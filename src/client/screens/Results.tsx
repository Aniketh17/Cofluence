import { useEffect, useMemo, useRef } from "react";
import { motion } from "motion/react";
import { Crown, Home as HomeIcon, RefreshCw } from "lucide-react";
import { COLORS } from "../../domain/constants.ts";
import { getLayout, orientLayout } from "../../domain/hex/layout.ts";
import type { ClientCommand } from "../../shared/protocol.ts";
import type { MatchResults, RoomView } from "../../shared/view.ts";
import { HexMap, type MapPin } from "../map/HexMap.tsx";
import { describeTimeline, roman, seatStyle, tileName } from "../play/describe.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Btn, Ring } from "../components/ui.tsx";
import { useRemaining } from "../lib/clock.ts";
import { MISSIONS } from "../../domain/conquest/missions.ts";
import { sfx } from "../lib/sfx.ts";

const END_TEXT: Record<MatchResults["endReason"], string> = {
  core: "CORE victory",
  forfeit: "Won by forfeit",
  draw: "Draw agreed",
  players: "Match abandoned",
};

const WHY_TEXT: Record<Exclude<MatchResults["endReason"], "core">, string> = {
  forfeit: "Every other player left the match, so the last player standing wins by forfeit.",
  draw: "Every active player accepted a draw. The match ended with no winner.",
  players: "Every player left the match. It was closed with no winner.",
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

  const bySeat = [...r.standings].sort((a, b) => a.seat - b.seat);
  const winner = bySeat.find((p) => p.winner) ?? null;
  const iWon = winner?.id === view.you;
  const seats = bySeat.map((p) => ({ ...seatStyle(p), faded: p.departed }));
  const players = [...bySeat].sort((a, b) => Number(b.winner) - Number(a.winner) || a.seat - b.seat);
  const timeline = r.timeline ?? [];
  const captured = winner
    ? [...timeline].reverse().find((e) => e.kind === "core-capture" && e.seat === winner.seat)
    : undefined;
  const route = new Set(r.coreRoute ?? []);
  const pins: MapPin[] =
    r.endReason === "core" && winner
      ? [
          ...(r.coreGate !== null && r.coreGate !== undefined
            ? [{ id: r.coreGate, text: "Gate", tone: "capture" as const }]
            : []),
          { id: layout.coreId, text: "CORE", tone: "hold" as const },
        ]
      : [];

  return (
    <div className="results">
      {winner && <Confetti colors={[COLORS[winner.color].hex]} />}
      <motion.section
        className="results-hero"
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 160, damping: 20 }}
      >
        <span className="eyebrow">{END_TEXT[r.endReason]}</span>
        {winner && (
          <div className="winner-avatars">
            <motion.div
              className="winner-avatar"
              initial={{ scale: 0, rotate: -30 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ delay: 0.3, type: "spring", stiffness: 220, damping: 14 }}
            >
              <Crown className="winner-crown" size={34} />
              <Avatar color={winner.color} emblem={winner.emblem} size={96} />
            </motion.div>
          </div>
        )}
        <h1>
          {!winner
            ? r.endReason === "draw"
              ? "A draw"
              : "No winner"
            : iWon
              ? "You win!"
              : `${winner.name} wins!`}
        </h1>
        {winner && <p className="results-faction">{COLORS[winner.color].name}</p>}
        <p className="core-why">
          {r.endReason === "core" && winner ? (
            <>
              <b>{winner.name}</b> qualified with {r.coreTerritories ?? winner.territories} territories
              {r.coreGate !== null && r.coreGate !== undefined && (
                <>
                  {" "}
                  and <b>{tileName(layout, r.coreGate, seats)}</b>, joined to their Home Base by an unbroken
                  route of {route.size} territories
                </>
              )}
              , stormed the CORE{captured ? ` on turn ${captured.turn}` : ""} and held it for 3 turn ends in a
              row.
            </>
          ) : (
            WHY_TEXT[r.endReason as Exclude<MatchResults["endReason"], "core">]
          )}
        </p>
        <p className="muted">
          {r.turnsPlayed} {r.turnsPlayed === 1 ? "turn" : "turns"} · {r.players} players
        </p>
      </motion.section>

      <div className={`results-grid${r.endReason === "core" && winner ? "" : " results-grid--nocore"}`}>
        {r.endReason === "core" && winner && (
          <section className="panel panel-pad results-core">
            <h2>How the CORE was won</h2>
            <ol className="core-steps">
              <li className="done">
                <b>Territory</b> {r.coreTerritories ?? winner.territories} held (9 needed)
              </li>
              <li className="done">
                <b>Gate</b>{" "}
                {r.coreGate !== null && r.coreGate !== undefined
                  ? tileName(layout, r.coreGate, seats)
                  : "a usable Gate"}
              </li>
              <li className="done">
                <b>Route</b> {route.size} territories from Home Base to the Gate, unbroken
              </li>
              <li className="done">
                <b>Capture</b> {captured ? `turn ${captured.turn}` : "taken from the Gate across its bridge"}
              </li>
              <li className="done">
                <b>Hold</b> III of III turn ends
              </li>
            </ol>
          </section>
        )}

        <section className="panel panel-pad results-board">
          <h2>Final board</h2>
          <HexMap
            layout={layout}
            territories={r.board}
            seats={seats}
            coreHold={r.core.holder !== null ? { seat: r.core.holder, hold: r.core.hold } : null}
            highlight={route.size ? { ids: route, tone: "conquer" } : null}
            pins={pins}
          />
          {route.size > 0 && (
            <p className="muted tiny">Highlighted: the winner's route from Home Base to the Gate.</p>
          )}
        </section>

        <section className="panel panel-pad results-rank">
          <h2>Players</h2>
          <p className="muted tiny">For information only: the CORE alone decides the winner.</p>
          <ol>
            {players.map((p, i) => (
              <motion.li
                key={p.id}
                className={`${p.winner ? "is-winner" : ""}${p.id === view.you ? " is-you" : ""}${p.departed ? " is-out" : ""}`}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.5 + i * 0.08 }}
              >
                <span className="rank-no">{p.winner ? <Crown size={16} /> : ""}</span>
                <Avatar color={p.color} emblem={p.emblem} size={40} />
                <div className="rank-main">
                  <strong>
                    {p.name}
                    {p.id === view.you && <span className="muted"> (you)</span>}
                  </strong>
                  <span className="rank-break">
                    {COLORS[p.color].name} · {p.territories} territories · {p.troops} troops
                    {p.pincerWins > 0 && (
                      <>
                        {" "}
                        · {p.pincerWins} Pincer{p.pincerWins === 1 ? "" : "s"} supported
                      </>
                    )}
                    {p.betrayals > 0 && (
                      <>
                        {" "}
                        · {p.betrayals} betrayal{p.betrayals === 1 ? "" : "s"}
                      </>
                    )}
                    {p.departed && <span className="muted"> · left</span>}
                    {p.mission && (
                      <span className={`res-mission${p.missionDone ? " is-done" : ""}`}>
                        <br />
                        Mission: {MISSIONS[p.mission].name}{" "}
                        {p.missionDone ? "✓ completed" : "(not completed)"}
                      </span>
                    )}
                  </span>
                </div>
              </motion.li>
            ))}
          </ol>
        </section>

        <section className="panel panel-pad results-timeline">
          <h2>Timeline</h2>
          {timeline.length === 0 ? (
            <p className="muted">No notable events.</p>
          ) : (
            <ol className="timeline">
              {timeline.map((e, i) => (
                <li key={i} className={`tl-${e.kind}`}>
                  <span className="tl-turn">{roman(e.turn)}</span>
                  <span>{describeTimeline(e, layout, seats)}</span>
                </li>
              ))}
            </ol>
          )}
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
