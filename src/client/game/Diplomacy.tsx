import { AnimatePresence, motion } from "motion/react";
import { Check, Send, X } from "lucide-react";
import { COLORS, QUICK_MESSAGES } from "../../domain/constants.ts";
import type { NodeId, PlayerId } from "../../domain/types.ts";
import type { ClientCommand } from "../../shared/protocol.ts";
import type { MatchView } from "../../shared/view.ts";
import { Avatar } from "../components/Avatar.tsx";
import { ActionIcon } from "../components/ActionIcon.tsx";
import { Btn } from "../components/ui.tsx";
import { nodeName } from "./describe.ts";
import { sfx } from "../lib/sfx.ts";

export interface PactDraft {
  to?: PlayerId;
  node?: NodeId;
}

export function Diplomacy({
  match,
  you,
  send,
  draft,
  setDraft,
  canNegotiate,
}: {
  match: MatchView;
  you: PlayerId;
  send: (c: ClientCommand) => void;
  draft: PactDraft;
  setDraft: (d: PactDraft) => void;
  canNegotiate: boolean;
}) {
  const me = match.me!;
  const p = (id: string) => match.players.find((x) => x.id === id)!;
  const inPact = match.pacts.find((x) => x.a === you || x.b === you);
  const incoming = match.proposals.filter((x) => x.to === you && x.status === "pending");
  const mine = match.proposals.find((x) => x.from === you);
  const busy = new Set(match.pacts.flatMap((x) => [x.a, x.b]));
  const others = match.players.filter((x) => x.id !== you && x.status === "active");

  return (
    <div className="diplomacy">
      {match.pacts.length > 0 && (
        <section>
          <h4 className="section-title">Active PACTs (public)</h4>
          <ul className="pact-list">
            {match.pacts.map((pc) => (
              <motion.li
                key={pc.id}
                className="pact-item"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
              >
                <Avatar color={p(pc.a).color} emblem={p(pc.a).emblem} size={28} />
                <ActionIcon kind="pact" size={18} />
                <Avatar color={p(pc.b).color} emblem={p(pc.b).emblem} size={28} />
                <span>
                  <b>{p(pc.a).name}</b> & <b>{p(pc.b).name}</b> → {nodeName(pc.node)}
                </span>
              </motion.li>
            ))}
          </ul>
          {inPact && (
            <p className="hint-gold">
              Your PACT bonus needs <b>both of you</b> to EXPAND or SHIFT into {nodeName(inPact.node)} this
              round.
            </p>
          )}
        </section>
      )}

      <AnimatePresence>
        {incoming.map((pr) => (
          <motion.div
            key={pr.id}
            className="proposal proposal--in"
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
          >
            <Avatar color={p(pr.from).color} emblem={p(pr.from).emblem} size={38} />
            <div className="proposal-text">
              <b>{p(pr.from).name}</b> offers a PACT on <b>{nodeName(pr.node)}</b>
              <span className="muted tiny">
                Both move in → +{match.event === "treaty" ? 2 : 1} Presence each
              </span>
            </div>
            <div className="proposal-actions">
              <Btn
                className="btn btn--green btn--sm"
                sound="pactAccept"
                disabled={!canNegotiate || Boolean(inPact)}
                onClick={() => send({ t: "pact.respond", id: pr.id, accept: true })}
                aria-label={`Accept ${p(pr.from).name}'s PACT`}
              >
                <Check size={16} /> Accept
              </Btn>
              <Btn
                className="btn btn--sm"
                sound="pactReject"
                disabled={!canNegotiate}
                onClick={() => send({ t: "pact.respond", id: pr.id, accept: false })}
                aria-label="Reject"
              >
                <X size={16} />
              </Btn>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>

      {mine ? (
        <div className={`proposal proposal--out status-${mine.status}`}>
          <Avatar color={p(mine.to).color} emblem={p(mine.to).emblem} size={34} />
          <div className="proposal-text">
            Your offer to <b>{p(mine.to).name}</b> on <b>{nodeName(mine.node)}</b>
            <span className="tiny">
              {mine.status === "pending" && "Waiting for an answer…"}
              {mine.status === "accepted" && "Accepted! 🤝"}
              {mine.status === "rejected" && "Declined."}
              {mine.status === "cancelled" && "Closed."}
              {mine.status === "expired" && "Expired."}
            </span>
          </div>
          {mine.status === "pending" && (
            <Btn className="btn btn--sm btn--ghost" onClick={() => send({ t: "pact.cancel", id: mine.id })}>
              Withdraw
            </Btn>
          )}
        </div>
      ) : (
        !inPact &&
        canNegotiate &&
        !me.proposalSent && (
          <section className="pact-builder">
            <h4 className="section-title">Offer a PACT (one per round)</h4>
            <div className="partner-row" role="radiogroup" aria-label="Choose a partner">
              {others.map((o) => (
                <button
                  key={o.id}
                  role="radio"
                  aria-checked={draft.to === o.id}
                  disabled={busy.has(o.id)}
                  className={`partner${draft.to === o.id ? " on" : ""}`}
                  style={{ "--c": COLORS[o.color].hex } as React.CSSProperties}
                  onClick={() => {
                    sfx.play("select");
                    setDraft({ ...draft, to: o.id });
                  }}
                  title={busy.has(o.id) ? `${o.name} is already in a PACT` : o.name}
                >
                  <Avatar color={o.color} emblem={o.emblem} size={36} dim={busy.has(o.id)} />
                  <span>{o.name}</span>
                </button>
              ))}
            </div>
            <p className="muted tiny">
              {draft.to
                ? draft.node === undefined
                  ? "Now tap the node you both move into."
                  : `Target: ${nodeName(draft.node)}`
                : "Pick a partner, then tap the target node on the board."}
            </p>
            <Btn
              className="btn btn--sky btn--block"
              sound="pactSend"
              disabled={!draft.to || draft.node === undefined}
              onClick={() =>
                draft.to &&
                draft.node !== undefined &&
                send({ t: "pact.propose", to: draft.to, node: draft.node })
              }
            >
              <Send size={16} /> Send PACT offer
            </Btn>
          </section>
        )
      )}

      <section>
        <h4 className="section-title">
          Quick messages{draft.to ? ` · to ${p(draft.to).name}` : " · to everyone"}
        </h4>
        <div className="quick-grid">
          {QUICK_MESSAGES.map((m, i) => (
            <button
              key={i}
              className="quick"
              onClick={() => send({ t: "quick", msg: i, to: draft.to ?? null })}
            >
              {m}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
