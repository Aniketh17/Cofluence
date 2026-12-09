/**
 * The public event (SPEC §12): this turn's event while planning, and the next turn's event once it
 * is revealed with the turn report. Everyone sees the same card; the rest of the deck is never sent.
 */
import { CloudSun } from "lucide-react";
import { EVENTS, FIRST_EVENT_TURN, type EventId } from "../../domain/conquest/events.ts";
import type { MatchView } from "../../shared/view.ts";

export function EventCard({ m }: { m: MatchView }) {
  const resolving = m.phase === "resolution";
  const shown: EventId | null = resolving ? m.nextEvent : m.event;
  if (m.phase === "ended") return null;
  if (!shown) {
    if (m.turn < FIRST_EVENT_TURN && !resolving)
      return (
        <section className="card event event--quiet" aria-label="Event">
          <CloudSun size={18} aria-hidden="true" />
          <p className="muted tiny">No event on turn 1. From turn 2, one public event changes each turn.</p>
        </section>
      );
    return null;
  }
  const e = EVENTS[shown];
  return (
    <section className={`card event${resolving ? " event--next" : ""}`} aria-label="Event" aria-live="polite">
      <div className="event-head">
        <CloudSun size={18} aria-hidden="true" />
        <span className="event-when">{resolving ? `Next turn (${m.turn + 1})` : "This turn"}</span>
      </div>
      <h3 className="event-name">{e.name}</h3>
      <p className="event-text">{e.text}</p>
    </section>
  );
}
