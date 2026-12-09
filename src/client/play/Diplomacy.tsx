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
          Complete it once for <b>+3 Influence</b> and <b>+3 troops</b> on your Home Base. Nobody else sees it
          until the results. If you haven't chosen when turn 1 ends, you keep the first.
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
              <>Completed on turn {mission.completedTurn}: +3 Influence and +3 troops on your Home Base.</>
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
  /** Partner seat while the player is choosing a Joint Strike target on the map. */
  picking: number | null;
  onPickTarget: (partner: number | null) => void;
  /** Start an ATTACK on the Joint Strike target. */
  onAttack: (target: number) => void;
}) {
  const me = m.me;
  const [partner, setPartner] = useState<number | null>(null);
  if (!me || m.seats[me.seat]?.status !== "active") return null;
  const mySeat = me.seat;
  const name = (s: number) => m.seats[s]?.name ?? "?";
  const tile = (id: number) => tileName(layout, id, m.seats);
  const others = m.seats.filter((s) => s.seat !== mySeat && s.status === "active");
  const canJoint = m.seats.filter((s) => s.status === "active").length >= 3;
  const incoming = me.pacts.proposals.filter((p) => p.to === mySeat);
  const outgoing = me.pacts.proposals.filter((p) => p.from === mySeat);
  const joint = me.pacts.joint;
  const myTruces = m.truces.filter((t) => t.a === mySeat || t.b === mySeat);
  const planning = m.phase === "planning";

  return (
    <section className="card pact-card">
      <h3>
        <Handshake size={16} /> PACTs
      </h3>

      {joint && (
        <div className="pact-joint" role="status">
          <p className="small">
            <b>Joint Strike</b> with {name(joint.proposer === mySeat ? joint.partner : joint.proposer)} on{" "}
            <b>{tile(joint.target)}</b>. Both of you must place an ATTACK on it; your forces combine.{" "}
            {joint.proposer === mySeat
              ? "You take the territory if it falls."
              : `${name(joint.proposer)} takes it; you gain +2 Influence if it falls.`}
          </p>
          {editable && (
            <button type="button" className="btn btn--sm btn--ghost" onClick={() => onAttack(joint.target)}>
              <Swords size={14} /> Attack the target
            </button>
          )}
        </div>
      )}

      {incoming.map((p) => (
        <div key={p.id} className="pact-offer" role="alert">
          <p className="small">
            {p.kind === "truce" ? (
              <>
                <b>{name(p.from)}</b> proposes a <b>Truce</b> for this turn and the next: no attacks between
                you. It is not enforced, but breaking it is a public Betrayal (−2 Influence).
              </>
            ) : (
              <>
                <b>{name(p.from)}</b> proposes a <b>Joint Strike</b> on <b>{tile(p.target!)}</b> (
                {name(m.territories[p.target!]!.owner ?? -1)}). If you accept, you both place an ATTACK on it
                and your forces combine; {name(p.from)} takes it and you gain +2 Influence.
                {!layout.adjacency[p.target!]!.some((n) => m.territories[n]!.owner === mySeat) && (
                  <b> You have no territory next to it.</b>
                )}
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
            Waiting for {name(p.to)}: {p.kind === "truce" ? "Truce" : `Joint Strike on ${tile(p.target!)}`}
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
            Tap the enemy territory to strike together with <b>{name(picking)}</b>. It must belong to a third
            player, and you must be able to attack it.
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
            <div className="row-gap">
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                disabled={partner === null}
                onClick={() =>
                  partner !== null && send({ t: "pact", kind: "truce", to: partner, target: null })
                }
              >
                <Handshake size={14} /> Truce ({TRUCE_TURNS} turns)
              </button>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                disabled={partner === null || !canJoint || joint !== null}
                title={!canJoint ? "A Joint Strike needs a third player to target" : undefined}
                onClick={() => partner !== null && onPickTarget(partner)}
              >
                <Swords size={14} /> Joint Strike…
              </button>
            </div>
          </div>
        )
      )}
      <p className="muted tiny">
        PACTs never add orders or move troops. A Joint Strike can't target the CORE, and the same pair can't
        strike together two turns in a row.
      </p>
    </section>
  );
}
