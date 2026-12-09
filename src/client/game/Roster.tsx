import { motion } from "motion/react";
import { Check, Crown, Handshake, LogOut, WifiOff } from "lucide-react";
import { COLORS } from "../../domain/constants.ts";
import { controlledNodes } from "../../domain/board.ts";
import type { MatchView } from "../../shared/view.ts";
import { Avatar } from "../components/Avatar.tsx";
import { AnimatedNumber } from "../components/ui.tsx";
import { serverNow } from "../lib/clock.ts";

export function Roster({
  match,
  you,
  hostId,
  compact,
}: {
  match: MatchView;
  you: string;
  hostId: string;
  compact?: boolean;
}) {
  const sorted = [...match.players].sort(
    (a, b) =>
      Number(a.status === "departed") - Number(b.status === "departed") ||
      b.influence - a.influence ||
      a.seat - b.seat,
  );
  const leader = sorted[0]?.influence ?? 0;
  const pactOf = (id: string) => match.pacts.find((p) => p.a === id || p.b === id);
  const gains = match.phase === "scoring" ? (match.lastScoring?.gains ?? {}) : {};
  return (
    <ul className={`roster${compact ? " roster--compact" : ""}`} aria-label="Players and Influence">
      {sorted.map((p) => {
        const nodes = controlledNodes(match.presence, p.id).length;
        const pact = pactOf(p.id);
        const graceLeft = p.graceUntil ? Math.max(0, Math.ceil((p.graceUntil - serverNow()) / 1000)) : 0;
        return (
          <motion.li
            key={p.id}
            layout
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
            className={`roster-row${p.id === you ? " me" : ""}${p.status === "departed" ? " departed" : ""}`}
            style={{ "--c": COLORS[p.color].hex } as React.CSSProperties}
          >
            <div className="roster-avatar">
              <Avatar
                color={p.color}
                emblem={p.emblem}
                size={compact ? 34 : 40}
                dim={!p.connected || p.status === "departed"}
              />
              {match.phase === "actions" && p.status === "active" && (
                <span
                  className={`lock-dot${p.locked ? " on" : ""}`}
                  title={p.locked ? "Locked in" : "Choosing…"}
                >
                  {p.locked && <Check size={10} strokeWidth={4} />}
                </span>
              )}
            </div>
            <div className="roster-main">
              <div className="roster-name">
                <span className="nm">{p.name}</span>
                {p.id === you && <span className="you-tag">you</span>}
                {p.id === hostId && <Crown size={13} className="host-ico" aria-label="Host" />}
                {pact && <Handshake size={14} className="pact-ico" aria-label="In a PACT" />}
              </div>
              {!compact && (
                <div className="roster-meta">
                  {p.status === "departed" ? (
                    <span className="pill pill--red">
                      <LogOut size={11} /> Departed
                    </span>
                  ) : !p.connected ? (
                    <span className="pill pill--orange">
                      <WifiOff size={11} /> {graceLeft}s
                    </span>
                  ) : (
                    <>
                      <span title="Nodes controlled">⬢ {nodes}</span>
                      <span title="Presence in reserve">◌ {p.reserve}</span>
                    </>
                  )}
                  <span
                    className="beacon-pips"
                    title={`Beacon streak ${p.beaconStreak}/3`}
                    aria-label={`Beacon ${p.beaconStreak} of 3`}
                  >
                    {[0, 1, 2].map((i) => (
                      <i key={i} className={i < p.beaconStreak ? "on" : ""} />
                    ))}
                  </span>
                </div>
              )}
            </div>
            <div className="roster-score">
              <AnimatedNumber
                value={p.influence}
                className={`score${p.influence === leader && leader > 0 ? " lead" : ""}`}
              />
              {gains[p.id] ? (
                <motion.span className="gain" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
                  +{gains[p.id]}
                </motion.span>
              ) : null}
            </div>
          </motion.li>
        );
      })}
    </ul>
  );
}
