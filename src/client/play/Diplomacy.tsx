/**
 * The secret mission card (SPEC §11) and the PACT panel (SPEC §10) of the match screen.
 * Both only send requests: the server validates every proposal, answer and choice again.
 */
import { useState } from "react";
import { Check, ChevronDown, ChevronUp, EyeOff, Handshake, ScrollText, Swords, X } from "lucide-react";
import type { BoardLayout } from "../../domain/hex/layout.ts";
import { MISSIONS, type MissionId } from "../../domain/conquest/missions.ts";
import { TRUCE_TURNS } from "../../domain/conquest/pacts.ts";
import type { ClientCommand } from "../../shared/protocol.ts";
import type { MatchView } from "../../shared/view.ts";
import { tileName } from "./describe.ts";

const CATEGORY: Record<string, string> = {
  expansion: "Expansion",
  aggression: "Aggression",
  defence: "Defence",
  core: "CORE",
  pact: "PACT",
};

export function MissionCard({ m, send }: { m: MatchView; send: (c: ClientCommand) => void }) {
  const me = m.me;
  const [open, setOpen] = useState(true);
  if (!me || m.seats[me.seat]?.status !== "active") return null;
  const { mission } = me;

  if (mission.chosen === null) {
    return (
      <section className="card mission-card mission-card--choose" aria-label="Choose your secret mission">
        <h3>
          <ScrollText size={16} /> Choose your secret mission
        </h3>
        <p className="muted tiny">
          Complete it once for <b>+3 troops</b> on your Home Base (up to 8). It is an optional challenge, not
          a way to win. Nobody else sees it until the results. If you haven't chosen when turn 1 ends, you
          keep the first.
        </p>
        <div className="mission-options">
          {mission.offered.map((id, i) => (
            <button
              key={id}
              type="button"
              className="mission-option"
              onClick={() => send({ t: "mission", pick: i })}
            >
              <span className="mission-cat">{CATEGORY[MISSIONS[id].category]}</span>
              <b>{MISSIONS[id].name}</b>
              <span className="small">{MISSIONS[id].text}</span>
            </button>
          ))}
        </div>
      </section>
    );
  }

  const id: MissionId = mission.chosen;
  const def = MISSIONS[id];
  const value = mission.progress[id] ?? 0;
  const done = mission.completedTurn !== null;
  return (
    <section className={`card mission-card${done ? " is-done" : ""}`}>
      <button type="button" className="mission-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <ScrollText size={16} />
        <span>
          Secret mission: <b>{def.name}</b>
        </span>
        <span className="mission-count">{done ? <Check size={15} /> : `${value}/${def.target}`}</span>
        {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>
      {open && (
        <>
          <p className="small">{def.text}</p>
          <div className="mission-bar" aria-hidden="true">
            <i style={{ width: `${(100 * value) / def.target}%` }} />
          </div>
          <p className="muted tiny">
            {done ? (
              <>Completed on turn {mission.completedTurn}: +3 troops on your Home Base.</>
            ) : (
              <>
                <EyeOff size={12} /> Hidden from the other players until the results.
              </>
            )}
          </p>
        </>
      )}
    </section>
  );
}

/** A tile's hex coordinates as drawn on this player's map, e.g. "(2, −1)". */
export const coords = (layout: BoardLayout, id: number) => {
  const h = layout.tiles[id]?.hex;
  return h ? `(${h.q}, ${h.r})`.replace(/-/g, "−") : "";
};

export function PactPanel({
  m,
  layout,
  send,
  editable,
  picking,
  onPickTarget,
  onAttack,
}: {
  m: MatchView;
  layout: BoardLayout;
  send: (c: ClientCommand) => void;
  /** Planning, active and not locked. */
  editable: boolean;
  /** Partner seat while the player is choosing a Pincer target on the map. */
  picking: number | null;
  onPickTarget: (partner: number | null, lead?: number) => void;
  /** Start an ATTACK on the Pincer target. */
  onAttack: (target: number) => void;
}) {
  const me = m.me;
  const [partner, setPartner] = useState<number | null>(null);
  const [partnerLeads, setPartnerLeads] = useState(false);
  if (!me || m.seats[me.seat]?.status !== "active") return null;
  const mySeat = me.seat;
  const name = (s: number) => m.seats[s]?.name ?? "?";
  const tile = (id: number) => `${tileName(layout, id, m.seats)} ${coords(layout, id)}`;
  const others = m.seats.filter((s) => s.seat !== mySeat && s.status === "active");
  const ring = m.ring ?? m.seats.map((s) => s.status === "active");
  const canPincer =
    ring.filter(Boolean).length >= 3 && m.seats.filter((s) => s.status === "active").length >= 3;
  const incoming = me.pacts.proposals.filter((p) => p.to === mySeat);
  const outgoing = me.pacts.proposals.filter((p) => p.from === mySeat);
  const joint = me.pacts.joint;
  const ready = me.pacts.pincerReady;
  const myTruces = m.truces.filter((t) => t.a === mySeat || t.b === mySeat);
  const planning = m.phase === "planning";
  /** Own territories next to a target that could attack it: the actual source tiles. */
  const sourcesOf = (seat: number, target: number) =>
    layout.adjacency[target]!.filter((n) => m.territories[n]!.owner === seat && m.territories[n]!.troops > 1);
  const leadOf = (j: { proposer: number; lead?: number }) => j.lead ?? j.proposer;

  return (
    <section className="card pact-card">
      <h3>
        <Handshake size={16} /> PACTs
      </h3>

      {joint &&
        (() => {
          const other = joint.proposer === mySeat ? joint.partner : joint.proposer;
          const lead = leadOf(joint);
          const mine = sourcesOf(mySeat, joint.target);
          const theirs = sourcesOf(other, joint.target);
          return (
            <div className="pact-joint" role="status">
              <p className="small">
                <b>Pincer</b> with {name(other)} on <b>{tile(joint.target)}</b>.{" "}
                {lead === mySeat
                  ? "You lead: you take the territory if it falls."
                  : `${name(lead)} leads and takes it; you gain +1 troop on your Home Base if it falls.`}
              </p>
              <p className="tiny">
                Your sources: {mine.length ? mine.map((x) => coords(layout, x)).join(", ") : "none"} ·{" "}
                {name(other)}'s: {theirs.length ? theirs.map((x) => coords(layout, x)).join(", ") : "none"}
              </p>
              {ready && (
                <ul className="pincer-status" aria-label="Pincer orders">
                  <li className={ready.me ? "ok" : "wait"}>
                    {ready.me ? <Check size={13} /> : <X size={13} />} You:{" "}
                    {ready.me ? "ATTACK placed" : "no ATTACK on the target yet"}
                  </li>
                  <li className={ready.partner ? "ok" : "wait"}>
                    {ready.partner ? <Check size={13} /> : <X size={13} />} {name(other)}:{" "}
                    {ready.partner ? "ATTACK placed" : "no ATTACK on the target yet"}
                  </li>
                </ul>
              )}
              <p className="muted tiny">
                Your forces combine only if both ATTACKs are valid when the turn resolves. Otherwise each
                attacks alone, with no bonus.
              </p>
              {editable && !ready?.me && (
                <button
                  type="button"
                  className="btn btn--sm btn--ghost"
                  onClick={() => onAttack(joint.target)}
                >
                  <Swords size={14} /> Attack the target
                </button>
              )}
            </div>
          );
        })()}

      {incoming.map((p) => (
        <div key={p.id} className="pact-offer" role="alert">
          <p className="small">
            {p.kind === "truce" ? (
              <>
                <b>{name(p.from)}</b> proposes a <b>Truce</b> for this turn and the next: no attacks between
                you. It is not enforced, but breaking it is a public Betrayal marker for 3 turns. It gives no
                access to each other's Gates.
              </>
            ) : (
              <>
                <b>{name(p.from)}</b> proposes a <b>Pincer</b> on <b>{tile(p.target!)}</b> (
                {name(m.territories[p.target!]!.owner ?? -1)}). If you accept, you both place an ATTACK on it
                and your forces combine.{" "}
                {(p.lead ?? p.from) === mySeat
                  ? "You lead: you take it, and they gain +1 troop on their Home Base."
                  : `${name(p.from)} leads and takes it; you gain +1 troop on your Home Base.`}
                {sourcesOf(mySeat, p.target!).length === 0 && <b> You have no territory next to it.</b>}
              </>
            )}
          </p>
          {planning && (
            <div className="row-gap">
              <button
                type="button"
                className="btn btn--sm btn--primary"
                onClick={() => send({ t: "pactAnswer", id: p.id, accept: true })}
              >
                <Check size={14} /> Accept
              </button>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                onClick={() => send({ t: "pactAnswer", id: p.id, accept: false })}
              >
                Decline
              </button>
            </div>
          )}
        </div>
      ))}

      {outgoing.map((p) => (
        <div key={p.id} className="pact-out">
          <span className="small">
            Waiting for {name(p.to)}:{" "}
            {p.kind === "truce"
              ? "Truce"
              : `Pincer on ${tile(p.target!)}, ${(p.lead ?? p.from) === mySeat ? "you lead" : `${name(p.to)} leads`}`}
          </span>
          {planning && (
            <button
              type="button"
              className="slot__x"
              aria-label="Withdraw proposal"
              onClick={() => send({ t: "pactWithdraw", id: p.id })}
            >
              <X size={14} />
            </button>
          )}
        </div>
      ))}

      {myTruces.map((t) => (
        <p key={`${t.a}-${t.b}`} className="small pact-truce">
          <Handshake size={13} /> Truce with <b>{name(t.a === mySeat ? t.b : t.a)}</b> until the end of turn{" "}
          {t.until}.
        </p>
      ))}

      {picking !== null ? (
        <div className="pact-picking">
          <p className="small">
            Tap the rival territory to strike together with <b>{name(picking)}</b>. Its owner must have you
            both as seating neighbours, and you both need a territory next to it.
          </p>
          <button type="button" className="btn btn--sm btn--ghost" onClick={() => onPickTarget(null)}>
            Cancel
          </button>
        </div>
      ) : (
        editable &&
        others.length > 0 && (
          <div className="pact-propose">
            <label className="tiny muted" htmlFor="pact-partner">
              Propose to
            </label>
            <select
              id="pact-partner"
              value={partner ?? ""}
              onChange={(e) => setPartner(e.target.value === "" ? null : Number(e.target.value))}
            >
              <option value="">Choose a player…</option>
              {others.map((s) => (
                <option key={s.seat} value={s.seat}>
                  {s.name}
                </option>
              ))}
            </select>
            {canPincer && partner !== null && (
              <div className="pact-lead" role="radiogroup" aria-label="Who leads the Pincer">
                <span className="tiny muted">Pincer lead (takes the territory):</span>
                <label className="tiny">
                  <input type="radio" checked={!partnerLeads} onChange={() => setPartnerLeads(false)} /> You
                </label>
                <label className="tiny">
                  <input type="radio" checked={partnerLeads} onChange={() => setPartnerLeads(true)} />{" "}
                  {name(partner)}
                </label>
              </div>
            )}
            <div className="row-gap">
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                disabled={partner === null}
                onClick={() =>
                  partner !== null &&
                  send({ t: "pact", kind: "truce", to: partner, target: null, lead: null })
                }
              >
                <Handshake size={14} /> Truce ({TRUCE_TURNS} turns)
              </button>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                disabled={partner === null || !canPincer || joint !== null}
                title={!canPincer ? "A Pincer needs at least three players" : undefined}
                onClick={() => partner !== null && onPickTarget(partner, partnerLeads ? partner : mySeat)}
              >
                <Swords size={14} /> Pincer…
              </button>
            </div>
          </div>
        )
      )}
      <p className="muted tiny">
        PACTs never add orders or move troops. A Pincer is formed by the target owner's two seating
        neighbours; it can't target the CORE, a Home Base or neutral land, and the same pair can't strike
        together two turns in a row.
      </p>
    </section>
  );
}
