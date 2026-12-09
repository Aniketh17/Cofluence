import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Crosshair,
  Flag,
  Handshake,
  MoveRight,
  ScrollText,
  Shield,
  Swords,
} from "lucide-react";
import { Modal, Btn } from "../components/ui.tsx";
import { getLayout } from "../../domain/hex/layout.ts";
import { createGame } from "../../domain/conquest/game.ts";
import { EVENTS, EVENT_IDS } from "../../domain/conquest/events.ts";
import { HexMap } from "../map/HexMap.tsx";
import { seatStyle } from "../play/describe.ts";

const KEY = "confluence.onboarded.v2";
export const onboardingSeen = () => localStorage.getItem(KEY) === "1";

const DEMO_SEATS = [
  seatStyle({ name: "You", color: "coral", emblem: "star" }),
  seatStyle({ name: "Rival", color: "azure", emblem: "bolt" }),
];

const SLIDES = [
  {
    title: "An island of hexes",
    body: "Every player starts with a Home Base on the shore holding 4 troops. The CORE sits in the middle, reachable only across bridges from the Gates around it.",
    art: "board",
  },
  {
    title: "Three orders, all at once",
    body: "Each turn everyone has 30 seconds to place up to three orders, in secret, then lock them. When everyone has locked, or time runs out, every order resolves at the same moment.",
    art: "orders",
  },
  {
    title: "Four commands",
    body: "CONQUER moves 1 troop into an empty neighbouring territory. ATTACK sends troops at a rival's territory. FORTIFY adds +2 defence to one of yours. REINFORCE moves troops up to 3 steps through your own land.",
    art: "commands",
  },
  {
    title: "How battles work",
    body: "Reinforcements arrive first. Then the side with strictly the most troops wins, keeping the difference to the next largest. On a tie, the defender holds. Rival attacks never combine. Home Bases can't be attacked, so nobody is eliminated.",
    art: "battle",
  },
  {
    title: "The road to the CORE",
    body: "Own 9 territories with an unbroken chain from your Home Base to a Gate, then, from turn 5, attack the CORE from that Gate: its guardian has 6 troops. Hold it with your chain intact for 3 turns and you win. Otherwise, after the last turn, the most Influence wins.",
    art: "core",
  },
  {
    title: "Missions and PACTs",
    body: "At the start you pick one of two secret missions: complete it for +3 Influence and +3 troops. During planning you can propose PACTs: a Joint Strike combines two players' attacks on a third player's territory, and a Truce promises two turns of peace. Breaking a Truce is a public Betrayal. From turn 2, a public event changes one rule each turn.",
    art: "pacts",
  },
];

function Art({ kind }: { kind: string }) {
  const layout = useMemo(() => getLayout(2), []);
  const board = useMemo(() => createGame(2, 12, 0, 1).territories, []);
  if (kind === "board")
    return <HexMap layout={layout} territories={board} seats={DEMO_SEATS} focusSeat={0} />;
  const icons = {
    orders: [Flag, Swords, Shield],
    commands: [Flag, Swords, Shield, MoveRight],
    battle: [Swords, Shield],
    core: [Crosshair],
    pacts: [ScrollText, Handshake],
  }[kind] ?? [Flag];
  return (
    <div className="ob-icons">
      {icons.map((I, i) => (
        <motion.span
          key={i}
          className="ob-icon"
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.1 * i, type: "spring", stiffness: 260, damping: 18 }}
        >
          <I size={40} />
        </motion.span>
      ))}
    </div>
  );
}

export function Onboarding({
  open,
  onClose,
  onTutorial,
}: {
  open: boolean;
  onClose: () => void;
  onTutorial?: () => void;
}) {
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
            {onTutorial && (
              <button
                className="link-btn"
                onClick={() => {
                  localStorage.setItem(KEY, "1");
                  onTutorial();
                }}
              >
                Play the guided tutorial →
              </button>
            )}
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
        <h3>A turn</h3>
        <ol>
          <li>
            <b>Planning (30s):</b> place up to three orders. Any slot may stay empty. Lock when you're done;
            you can unlock and change your mind until the turn resolves.
          </li>
          <li>
            <b>Resolution:</b> everyone's orders are checked against the board as it stood at the start of the
            turn, then resolve together: fortifications, reinforcements, battles, conquests, then growth.
          </li>
          <li>
            <b>Event:</b> from turn 2, each turn's public event can change these numbers for that turn (see
            Events below).
          </li>
        </ol>
      </section>
      <section>
        <h3>Commands</h3>
        <ul>
          <li>
            <b>CONQUER:</b> move 1 troop from one of your territories into an empty neighbouring territory. If
            two players conquer the same territory, both are turned back.
          </li>
          <li>
            <b>ATTACK:</b> send troops from one of your territories at a neighbouring rival territory. A
            territory always keeps at least 1 troop.
          </li>
          <li>
            <b>FORTIFY:</b> +2 defence for one of your territories this turn.
          </li>
          <li>
            <b>REINFORCE:</b> move troops up to 3 steps through your own connected territory. They arrive
            before battles, and can be used by an attack in the same turn, but can't be passed on again that
            turn.
          </li>
          <li>
            A territory holds at most 8 troops. Captured territory doesn't attack again in the same turn.
          </li>
        </ul>
      </section>
      <section>
        <h3>Battles</h3>
        <ul>
          <li>
            Every attacker is a separate side, and the defenders count as a side too. Only the strictly
            largest side wins; its survivors are its strength minus the next largest.
          </li>
          <li>If no side is strictly largest, the defender holds and always keeps at least 1 troop.</li>
          <li>Attackers' troops that leave never come back, win or lose.</li>
        </ul>
      </section>
      <section>
        <h3>Growth</h3>
        <ul>
          <li>After each turn, territories below 3 troops gain 1. Home Bases gain 2, up to 6.</li>
          <li>
            <b>Recovery:</b> if you own 3 territories or fewer (Home Base included), your Home Base gains 3,
            up to 8, instead.
          </li>
          <li>The CORE's guardian goes back to 6 every turn while nobody holds it.</li>
        </ul>
      </section>
      <section>
        <h3>Secret missions</h3>
        <ul>
          <li>
            You are dealt 2 missions from different categories and choose 1 before the end of turn 1 (or you
            keep the first). Only you can see it until the results.
          </li>
          <li>
            Completing it once gives <b>+3 Influence</b> and <b>+3 troops</b> on your Home Base (up to 8).
          </li>
          <li>
            Pathfinder: conquer 5 neutral territories. Heartland: a connected group of 8 including your Home
            Base. Raider: capture 2 territories from opponents. Breaker: win an attack on a fortified
            territory. Bulwark: repel 2 attacks. Avenger: recapture a territory an opponent took from you.
            Vanguard: be qualified for the CORE at a turn end. Diplomat: 2 successful Joint Strikes (not in
            2-player games).
          </li>
        </ul>
      </section>
      <section>
        <h3>PACTs</h3>
        <ul>
          <li>
            <b>Joint Strike:</b> propose to one player against one enemy territory of a third player (never
            the CORE). If accepted, both of you must place your own ATTACK on it, and your forces combine. On
            a capture the proposer takes it and the partner gains +2 Influence. If one of you doesn't attack,
            nothing combines and everyone sees it. The same pair can't strike together two turns in a row.
          </li>
          <li>
            <b>Truce:</b> no attacks between the two of you for this turn and the next. It isn't enforced:
            attacking your Truce partner is a public <b>Betrayal</b>, −2 Influence and a marker for 3 turns.
          </li>
          <li>
            At most one accepted Joint Strike and one Truce per player per turn. A PACT never adds orders or
            moves troops.
          </li>
        </ul>
      </section>
      <section>
        <h3>Events</h3>
        <ul>
          <li>
            From turn 2, every turn has one public <b>event</b>, shown at the start of planning and lasting
            that turn only. The next one is revealed with the turn results. No event repeats in a match.
          </li>
          <li>
            Events never add orders, move troops on their own, touch Home Bases' protection or change the
            CORE's Hold count. Core Tremor and Sealed Bridges only appear from turn 5.
          </li>
        </ul>
        <dl className="rules-events">
          {EVENT_IDS.map((id) => (
            <div key={id}>
              <dt>{EVENTS[id].name}</dt>
              <dd>{EVENTS[id].text}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h3>Winning</h3>
        <ul>
          <li>
            <b>CORE victory:</b> qualify (9 territories and an unbroken chain from your Home Base to a Gate),
            take the CORE from your Gate (it opens to attack on turn 5), then keep it, your 9 territories and
            your chain for 3 turn ends in a row. Hold 3/3 wins at once. If any condition breaks, Hold goes
            back to 0.
          </li>
          <li>
            Otherwise, after the last turn, the most <b>Influence</b> wins: +1 per territory, +5 for holding
            the CORE, +3 for your completed mission, +2 per Joint Strike you joined as the partner that
            captured its target, −2 per betrayal. Ties go to more territories, then more troops, then a shared
            win.
          </li>
          <li>Home Bases can never be attacked, so nobody is eliminated by play.</li>
          <li>
            <b>Leaving is a forfeit.</b> Your land becomes neutral, your Home Base is abandoned, you can't
            rejoin and you rank last. If you lose connection you have 2 minutes to come back first. If only
            one player is left, they win by forfeit.
          </li>
        </ul>
      </section>
    </div>
  );
}
