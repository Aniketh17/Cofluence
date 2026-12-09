import { AnimatePresence, motion } from "motion/react";
import { Check, Eye, Lock, Target, X } from "lucide-react";
import {
  EVENTS,
  OBJECTIVES,
  OBJECTIVE_REWARD,
  type EventId,
  type ObjectiveId,
} from "../../domain/constants.ts";
import type { MatchView } from "../../shared/view.ts";
import { Btn, Ring } from "../components/ui.tsx";
import { EventGlyph, eventTint } from "./EventGlyph.tsx";
import { useRemaining } from "../lib/clock.ts";

export function ObjectivePick({ match, onPick }: { match: MatchView; onPick: (o: ObjectiveId) => void }) {
  const me = match.me!;
  const remaining = useRemaining(match.phaseEndsAt);
  const total = match.phaseEndsAt - match.phaseStartedAt;
  const chosen = match.players.filter((p) => p.status === "active" && p.hasObjective).length;
  const active = match.players.filter((p) => p.status === "active").length;
  return (
    <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div
        className="overlay-card objective-pick"
        initial={{ y: 40, scale: 0.95 }}
        animate={{ y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 26 }}
      >
        <div className="overlay-head">
          <div>
            <span className="eyebrow">
              <Lock size={12} /> Private · only you can see this
            </span>
            <h2>Choose your secret mission</h2>
            <p className="muted">
              Complete it for +{OBJECTIVE_REWARD} Influence. Nobody learns your mission until the results
              screen.
            </p>
          </div>
          <Ring fraction={remaining / Math.max(1, total)} size={62}>
            {Math.ceil(remaining / 1000)}
          </Ring>
        </div>
        <div className="objective-options">
          {me.objectiveOptions.map((o, i) => (
            <motion.button
              key={o}
              className={`objective-card${me.objective === o ? " on" : ""}`}
              onClick={() => onPick(o)}
              initial={{ opacity: 0, rotateY: -70 }}
              animate={{ opacity: 1, rotateY: 0 }}
              transition={{ delay: 0.15 + i * 0.15, type: "spring", stiffness: 200, damping: 20 }}
              whileHover={{ y: -4 }}
              aria-pressed={me.objective === o}
            >
              <span className="objective-badge">
                <Target size={22} />
              </span>
              <strong>{OBJECTIVES[o].name}</strong>
              <span className="objective-goal">{OBJECTIVES[o].goal}</span>
              <span className="muted tiny">{OBJECTIVES[o].how}</span>
              <span className="objective-reward">+{OBJECTIVE_REWARD} Influence</span>
              {me.objective === o && (
                <span className="objective-check">
                  <Check size={18} strokeWidth={3} />
                </span>
              )}
            </motion.button>
          ))}
        </div>
        <p className="muted tiny center">
          {me.objective
            ? `Locked in. Waiting for others (${chosen}/${active} chosen)…`
            : "If time runs out, one of these two will be picked for you."}
        </p>
      </motion.div>
    </motion.div>
  );
}

export function MissionCard({
  match,
  onClose,
  briefing,
}: {
  match: MatchView;
  onClose: () => void;
  briefing: boolean;
}) {
  const me = match.me!;
  const remaining = useRemaining(briefing ? match.phaseEndsAt : null);
  const total = match.phaseEndsAt - match.phaseStartedAt;
  if (!me.objective) return null;
  const o = OBJECTIVES[me.objective];
  return (
    <motion.div
      className="overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="overlay-card mission"
        initial={{ y: 40, scale: 0.92, rotateX: 20 }}
        animate={{ y: 0, scale: 1, rotateX: 0 }}
        exit={{ y: 30, opacity: 0 }}
        transition={{ type: "spring", stiffness: 240, damping: 24 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Your secret mission"
      >
        <button className="icon-btn modal-close" onClick={onClose} aria-label="Close mission card">
          <X size={20} />
        </button>
        <span className="eyebrow">
          <Eye size={12} /> {briefing ? "Mission briefing · private" : "Your secret mission"}
        </span>
        <div className="mission-head">
          <span className="mission-emblem">
            <Target size={34} />
          </span>
          <div>
            <h2>{o.name}</h2>
            <p className="mission-goal">{o.goal}</p>
          </div>
        </div>
        <p>{o.how}</p>
        <div className="mission-facts">
          <span className="pill pill--gold">+{OBJECTIVE_REWARD} Influence</span>
          <span className="pill pill--sky">{o.timing}</span>
          {me.objectiveAuto && <span className="pill">Picked for you</span>}
        </div>
        {me.progressText && (
          <div className="mission-progress">
            <span className="field-label">Progress</span>
            <strong>{me.progress.completed ? "✓ Completed!" : me.progressText}</strong>
          </div>
        )}
        {briefing ? (
          <div className="mission-foot">
            <Ring fraction={remaining / Math.max(1, total)} size={52} stroke={5}>
              {Math.ceil(remaining / 1000)}
            </Ring>
            <span className="muted tiny">
              Round 1 begins when the shared briefing ends. You can reopen this card at any time.
            </span>
            <Btn className="btn btn--sky" onClick={onClose}>
              Got it
            </Btn>
          </div>
        ) : (
          <Btn className="btn btn--sky btn--block" onClick={onClose}>
            Close
          </Btn>
        )}
      </motion.div>
    </motion.div>
  );
}

export function EventReveal({ event, round, total }: { event: EventId; round: number; total: number }) {
  const e = EVENTS[event];
  return (
    <motion.div
      className="event-reveal"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.35 } }}
    >
      <motion.div
        className="event-card-big"
        style={{ "--tint": eventTint(event) } as React.CSSProperties}
        initial={{ rotateY: 180, scale: 0.6, y: 40 }}
        animate={{ rotateY: 0, scale: 1, y: 0 }}
        exit={{ scale: 0.4, y: -200, opacity: 0 }}
        transition={{ type: "spring", stiffness: 160, damping: 18 }}
      >
        <span className="eyebrow">
          Round {round} of {total} · Event
        </span>
        <span className="event-icon-big">
          <EventGlyph id={event} size={56} />
        </span>
        <h2>{e.name}</h2>
        <p>{e.detail}</p>
      </motion.div>
    </motion.div>
  );
}

export function PhaseBanner({ text, sub }: { text: string; sub?: string }) {
  return (
    <motion.div
      className="phase-banner"
      initial={{ opacity: 0, x: -80, skewX: -8 }}
      animate={{ opacity: 1, x: 0, skewX: 0 }}
      exit={{ opacity: 0, x: 80 }}
      transition={{ type: "spring", stiffness: 300, damping: 28 }}
    >
      <strong>{text}</strong>
      {sub && <span>{sub}</span>}
    </motion.div>
  );
}

export function BeaconBanner({ name }: { name: string }) {
  return (
    <motion.div
      className="beacon-banner"
      initial={{ opacity: 0, scale: 0.6 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0 }}
      transition={{ type: "spring", stiffness: 200, damping: 16 }}
    >
      <span className="eyebrow">Confluence Beacon</span>
      <h2>{name} lit the Beacon!</h2>
    </motion.div>
  );
}

export { AnimatePresence };
