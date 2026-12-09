import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Modal, Btn } from "../components/ui.tsx";
import { ActionIcon, ACTION_META } from "../components/ActionIcon.tsx";
import { Board } from "../board/Board.tsx";
import { emptyPresence } from "../../domain/board.ts";
import { EVENTS, EVENT_IDS, OBJECTIVES, OBJECTIVE_IDS } from "../../domain/constants.ts";
import type { ActionKind } from "../../domain/types.ts";
import { EventGlyph } from "../game/EventGlyph.tsx";

const KEY = "confluence.onboarded.v1";
export const onboardingSeen = () => localStorage.getItem(KEY) === "1";

const demoPresence = (() => {
  const p = emptyPresence();
  p[0] = { a: 3, b: 1 };
  p[1] = { b: 2 };
  p[8] = { a: 2, b: 2 };
  p[7] = { a: 2 };
  return p;
})();
const demoPlayers = [
  { id: "a", name: "You", color: "coral" as const, emblem: "star" as const },
  { id: "b", name: "Rival", color: "azure" as const, emblem: "bolt" as const },
];

const SLIDES = [
  {
    title: "Welcome to the Shattered World",
    body: "Nine floating facilities are linked by bridges and energy routes. Eight sit in a ring; the CORE sits in the middle and links to all of them.",
    art: "board",
  },
  {
    title: "Presence means control",
    body: "You have 12 Presence tokens: 2 start on your home facility, 10 wait in reserve. Have strictly the most Presence at a node to control it. A tie means it's contested and scores nothing.",
    art: "control",
  },
  {
    title: "One secret action per round",
    body: "Everyone picks one action in secret, then all actions are revealed together. DISRUPT happens first, then EXPAND and SHIFT in a rotating priority order.",
    art: "actions",
  },
  {
    title: "PACTs and events",
    body: "Each round reveals a public event that bends the rules. During negotiation you can offer one player a PACT: both move into the same node and you each get +1 bonus Presence. PACTs expire after the round.",
    art: "pacts",
  },
  {
    title: "Two ways to win",
    body: "Score Influence each round: +1 per outer node and +2 for the CORE. Hold the CORE plus 2 outer nodes for 3 scorings in a row to light the Confluence Beacon and win instantly. Otherwise, the highest Influence wins. Your secret mission is worth +3.",
    art: "win",
  },
];

function Art({ kind }: { kind: string }) {
  switch (kind) {
    case "board":
    case "control":
      return (
        <div className="ob-board">
          <Board presence={demoPresence} players={demoPlayers} showLabels={false} />
        </div>
      );
    case "actions":
      return (
        <div className="ob-actions">
          {(Object.keys(ACTION_META) as ActionKind[]).map((k, i) => (
            <motion.div
              key={k}
              className="ob-action"
              style={{ "--tint": ACTION_META[k].tint } as React.CSSProperties}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.08 * i }}
            >
              <span className="ob-action-icon">
                <ActionIcon kind={k} size={30} />
              </span>
              <strong>{ACTION_META[k].label}</strong>
              <span>{ACTION_META[k].summary}</span>
            </motion.div>
          ))}
        </div>
      );
    case "pacts":
      return (
        <div className="ob-events">
          {EVENT_IDS.slice(0, 6).map((e, i) => (
            <motion.div
              key={e}
              className="ob-event"
              initial={{ opacity: 0, rotateY: 90 }}
              animate={{ opacity: 1, rotateY: 0 }}
              transition={{ delay: 0.07 * i }}
            >
              <EventGlyph id={e} size={26} />
              <strong>{EVENTS[e].name}</strong>
            </motion.div>
          ))}
        </div>
      );
    case "win":
      return (
        <div className="ob-win">
          <div className="ob-beacon">
            <div className="ob-beacon-pips">
              {[0, 1, 2].map((i) => (
                <motion.span
                  key={i}
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ delay: 0.25 * i + 0.2, type: "spring" }}
                />
              ))}
            </div>
            <strong>Confluence Beacon</strong>
            <span>CORE + 2 outer nodes, 3 scorings in a row</span>
          </div>
          <div className="ob-beacon ob-beacon--alt">
            <span className="ob-big">+3</span>
            <strong>Secret mission</strong>
            <span>Pick 1 of 2 private objectives before Round 1</span>
          </div>
        </div>
      );
  }
  return null;
}

export function Onboarding({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [rules, setRules] = useState(false);
  const close = () => {
    localStorage.setItem(KEY, "1");
    setI(0);
    setRules(false);
    onClose();
  };
  const s = SLIDES[i]!;
  return (
    <Modal open={open} onClose={close} wide label="How to play CONFLUENCE">
      {!rules ? (
        <div className="onboarding">
          <div className="ob-art">
            <AnimatePresence mode="wait">
              <motion.div
                key={i}
                initial={{ opacity: 0, x: 40 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -40 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              >
                <Art kind={s.art} />
              </motion.div>
            </AnimatePresence>
          </div>
          <div className="ob-text">
            <span className="eyebrow">
              How to play · {i + 1} / {SLIDES.length}
            </span>
            <AnimatePresence mode="wait">
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.25 }}
              >
                <h2>{s.title}</h2>
                <p>{s.body}</p>
              </motion.div>
            </AnimatePresence>
            <div className="ob-dots" role="tablist" aria-label="Slides">
              {SLIDES.map((_, k) => (
                <button
                  key={k}
                  role="tab"
                  aria-selected={k === i}
                  aria-label={`Slide ${k + 1}`}
                  className={k === i ? "on" : ""}
                  onClick={() => setI(k)}
                />
              ))}
            </div>
            <div className="ob-nav">
              {i > 0 ? (
                <Btn className="btn btn--ghost" onClick={() => setI(i - 1)}>
                  <ArrowLeft size={18} /> Back
                </Btn>
              ) : (
                <Btn className="btn btn--ghost" onClick={close}>
                  Skip
                </Btn>
              )}
              {i < SLIDES.length - 1 ? (
                <Btn className="btn btn--sky" onClick={() => setI(i + 1)}>
                  Next <ArrowRight size={18} />
                </Btn>
              ) : (
                <Btn className="btn btn--primary" sound="select" onClick={close}>
                  <Check size={18} /> Let's play
                </Btn>
              )}
            </div>
            <button className="link-btn" onClick={() => setRules(true)}>
              Full rules reference →
            </button>
          </div>
        </div>
      ) : (
        <RulesReference onBack={() => setRules(false)} />
      )}
    </Modal>
  );
}

export function RulesReference({ onBack }: { onBack?: () => void }) {
  return (
    <div className="rules">
      {onBack && (
        <button className="back-link" onClick={onBack}>
          <ArrowLeft size={16} /> Back to the tour
        </button>
      )}
      <h2>Rules reference</h2>
      <section>
        <h3>Round (about 60 seconds)</h3>
        <ol>
          <li>
            <b>Event (5s):</b> a public modifier for this round only.
          </li>
          <li>
            <b>Negotiation (25s):</b> send at most one PACT proposal; accept or reject offers; quick messages.
          </li>
          <li>
            <b>Secret action (15s):</b> choose and <b>lock</b> one action. Unlocked choices count as passing.
          </li>
          <li>
            <b>Reveal (10s):</b> FORTIFY shields go up, then DISRUPTs, then EXPAND/SHIFT, then PACT bonuses,
            all in rotating priority order.
          </li>
          <li>
            <b>Scoring (5s):</b> sole controllers score: outer +1, CORE +2.
          </li>
        </ol>
      </section>
      <section>
        <h3>Actions</h3>
        <ul>
          <li>
            <b>EXPAND:</b> +2 Presence from reserve onto a node next to one you control. You can hold at most
            4 Presence on any one node.
          </li>
          <li>
            <b>SHIFT:</b> move 1–2 Presence from a node you control to a neighbour, leaving at least 1 behind.
          </li>
          <li>
            <b>DISRUPT:</b> remove 1 opponent Presence at a node where you both have Presence. You can never
            take a player's last Presence on the board.
          </li>
          <li>
            <b>FORTIFY:</b> blocks the first DISRUPT against your Presence at one node this round.
          </li>
          <li>
            <b>Comeback rule:</b> if you control no node when actions open, you may EXPAND or SHIFT from any
            node holding your Presence.
          </li>
          <li>Every action is all-or-nothing: if it's no longer legal when it resolves, nothing happens.</li>
        </ul>
      </section>
      <section>
        <h3>Events</h3>
        <ul>
          {EVENT_IDS.map((e) => (
            <li key={e}>
              <b>{EVENTS[e].name}:</b> {EVENTS[e].detail}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3>Secret missions (+3 Influence, revealed at the end)</h3>
        <ul>
          {OBJECTIVE_IDS.map((o) => (
            <li key={o}>
              <b>{OBJECTIVES[o].name}:</b> {OBJECTIVES[o].goal}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3>Winning</h3>
        <ul>
          <li>
            <b>Confluence Beacon:</b> solely control the CORE and at least 2 outer nodes at 3 scorings in a
            row and you win immediately.
          </li>
          <li>
            Otherwise, after the last round, the highest Influence (including mission bonuses) wins. Ties
            share the victory.
          </li>
          <li>
            Nobody is ever eliminated. If you disconnect you have 2 minutes to return; after that your
            Presence leaves the board and you can't win.
          </li>
        </ul>
      </section>
    </div>
  );
}
