import { useState } from "react";
import { motion } from "motion/react";
import { BookOpen, LogOut, Target } from "lucide-react";
import { EVENTS } from "../../domain/constants.ts";
import type { Phase } from "../../domain/types.ts";
import type { MatchView } from "../../shared/view.ts";
import { SoundToggle } from "../components/SoundToggle.tsx";
import { Btn, Modal } from "../components/ui.tsx";
import { EventGlyph, eventTint } from "./EventGlyph.tsx";

export const PHASE_LABEL: Record<Phase, string> = {
  objectives: "Choose mission",
  briefing: "Mission briefing",
  event: "Event",
  negotiation: "Negotiate",
  actions: "Secret action",
  reveal: "Reveal",
  scoring: "Scoring",
  ended: "Match over",
};

const PHASE_COLOR: Record<Phase, string> = {
  objectives: "#7b61ff",
  briefing: "#7b61ff",
  event: "#19c3e6",
  negotiation: "#ffb020",
  actions: "#ff6b4a",
  reveal: "#2f8bff",
  scoring: "#19b26b",
  ended: "#56698f",
};

export function Hud({
  match,
  remaining,
  onMission,
  onHowTo,
  onLeave,
}: {
  match: MatchView;
  remaining: number;
  onMission: () => void;
  onHowTo: () => void;
  onLeave: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [eventInfo, setEventInfo] = useState(false);
  const total = Math.max(1, match.phaseEndsAt - match.phaseStartedAt);
  const secs = Math.ceil(remaining / 1000);
  const urgent = match.phase === "actions" && secs <= 5;
  return (
    <header className="hud">
      <div className="hud-left">
        <div className="brand brand--sm">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-text">CONFLUENCE</span>
        </div>
        <div className="round-chip" aria-label={`Round ${match.round} of ${match.totalRounds}`}>
          <span className="muted tiny">Round</span>
          <strong>
            {Math.max(1, match.round)}
            <span className="muted">/{match.totalRounds}</span>
          </strong>
        </div>
      </div>

      <div
        className={`phase-pill${urgent ? " urgent" : ""}`}
        style={{ "--pc": PHASE_COLOR[match.phase] } as React.CSSProperties}
        aria-live="polite"
      >
        <motion.span
          key={match.phase}
          className="phase-name"
          initial={{ y: 12, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
        >
          {PHASE_LABEL[match.phase]}
        </motion.span>
        <span className="phase-time">{secs}s</span>
        <span className="phase-bar" aria-hidden="true">
          <span style={{ width: `${(remaining / total) * 100}%` }} />
        </span>
      </div>

      <div className="hud-right">
        {match.event && (
          <button
            className="event-chip"
            style={{ "--tint": eventTint(match.event) } as React.CSSProperties}
            onClick={() => setEventInfo(true)}
            title={EVENTS[match.event].detail}
          >
            <EventGlyph id={match.event} size={20} />
            <span className="event-chip-text">
              <strong>{EVENTS[match.event].name}</strong>
              <span>{EVENTS[match.event].short}</span>
            </span>
          </button>
        )}
        {match.me?.objective && (
          <button
            className="icon-btn mission-btn"
            onClick={onMission}
            aria-label="Open your secret mission"
            title="Your secret mission"
          >
            <Target size={19} />
            {match.me.progress.completed && <span className="dot-done" />}
          </button>
        )}
        <button className="icon-btn hide-sm" onClick={onHowTo} aria-label="Rules" title="Rules">
          <BookOpen size={19} />
        </button>
        <SoundToggle />
        <button
          className="icon-btn"
          onClick={() => setConfirm(true)}
          aria-label="Leave match"
          title="Leave match"
        >
          <LogOut size={19} />
        </button>
      </div>

      <Modal open={confirm} onClose={() => setConfirm(false)} label="Leave the match?">
        <h2>Leave the match?</h2>
        <p className="muted" style={{ margin: "10px 0 20px" }}>
          Leaving is immediate: your Presence leaves the board, your Influence stays on the scoreboard, and
          you can't win this match.
        </p>
        <div className="row-gap">
          <Btn className="btn btn--ghost" onClick={() => setConfirm(false)}>
            Stay
          </Btn>
          <Btn className="btn btn--danger" onClick={onLeave}>
            <LogOut size={17} /> Leave match
          </Btn>
        </div>
      </Modal>
      <Modal open={eventInfo} onClose={() => setEventInfo(false)} label="Current event">
        {match.event && (
          <div className="event-info">
            <span
              className="event-icon-big"
              style={{ "--tint": eventTint(match.event) } as React.CSSProperties}
            >
              <EventGlyph id={match.event} size={44} />
            </span>
            <h2>{EVENTS[match.event].name}</h2>
            <p>{EVENTS[match.event].detail}</p>
            {match.pastEvents.length > 0 && (
              <p className="muted tiny">
                Already played: {match.pastEvents.map((e) => EVENTS[e].name).join(", ")}. Events never repeat
                in a match.
              </p>
            )}
          </div>
        )}
      </Modal>
    </header>
  );
}
