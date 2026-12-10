/**
 * The round popup (H-46): when a turn resolves, each player sees their own outcome at the top of
 * the screen ("You conquered 2 territories and lost 1"), with the turn's one sound cue and, for the
 * bigger moments, one narrator line. Built from the public report, so it can't disagree with the
 * board. It closes itself after a few seconds, or on tap; the full report stays one tap away.
 */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Crown, ScrollText, X } from "lucide-react";
import type { MatchView } from "../../shared/view.ts";
import { sfx } from "../lib/sfx.ts";
import { cue, details, headline, summarize, tone } from "./roundSummary.ts";

const SHOW_MS = 7000;

export function RoundBanner({
  m,
  coreId,
  onReport,
  shift = 0,
}: {
  m: MatchView;
  coreId: number;
  onReport: () => void;
  /** Horizontal offset of the map's free area from the screen centre (a docked panel), px. */
  shift?: number;
}) {
  const seat = m.me?.seat ?? null;
  const show = m.phase === "resolution" && m.lastReport !== null && seat !== null;
  const [closed, setClosed] = useState<number | null>(null);
  // Only a resolution this screen watched happen gets the sound: rejoining mid-resolution is quiet.
  const sawPlanning = useRef(m.phase === "planning");
  if (m.phase === "planning") sawPlanning.current = true;
  const played = useRef<number | null>(null);

  const names = m.seats.map((s) => s.name);
  const sum =
    show && m.lastReport
      ? summarize(m.lastReport, seat!, m.lastBoard, coreId, m.core, !!m.me?.missionJustDone)
      : null;

  useEffect(() => {
    if (!show || !sum || played.current === m.turn || !sawPlanning.current) return;
    played.current = m.turn;
    const c = cue(sum, names);
    sfx.play("resolve");
    const t1 = window.setTimeout(() => sfx.play(c.sfx), 380);
    const t2 = c.line ? window.setTimeout(() => sfx.say(c.line, c.priority), 700) : 0;
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
    // Once per resolved turn: the summary is derived from the turn's report.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, m.turn]);

  useEffect(() => {
    if (!show) return;
    const t = window.setTimeout(() => setClosed(m.turn), SHOW_MS);
    return () => window.clearTimeout(t);
  }, [show, m.turn]);

  const visible = show && sum !== null && closed !== m.turn;
  const extra = sum ? details(sum, names) : [];
  const t = sum ? tone(sum) : "neutral";
  return (
    <AnimatePresence>
      {visible && sum && (
        <motion.div
          key={m.turn}
          className={`round-pop round-pop--${t}`}
          style={{ left: `calc(50% + ${Math.round(shift)}px)` }}
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -18, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.98 }}
          transition={{ type: "spring", stiffness: 420, damping: 32 }}
        >
          {t === "core" && <Crown size={20} className="round-pop__crown" aria-hidden="true" />}
          <div className="round-pop__body">
            <span className="round-pop__turn">Turn {m.turn}</span>
            <strong className="round-pop__head">{headline(sum)}</strong>
            {extra.length > 0 && (
              <span className="round-pop__chips">
                {extra.map((x) => (
                  <span key={x} className="round-pop__chip">
                    {x}
                  </span>
                ))}
              </span>
            )}
          </div>
          <button
            type="button"
            className="round-pop__btn"
            onClick={() => {
              setClosed(m.turn);
              onReport();
            }}
            aria-label="Open the full turn report"
            title="Full report"
          >
            <ScrollText size={16} />
          </button>
          <button
            type="button"
            className="round-pop__btn"
            onClick={() => setClosed(m.turn)}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
