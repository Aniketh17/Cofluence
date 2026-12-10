import { useMemo, useState } from "react";
import { usePhoneLandscape } from "../components/OrientationGate.tsx";
import { useAutoFit } from "../lib/useAutoFit.ts";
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
import { getLayout, type BoardLayout } from "../../domain/hex/layout.ts";
import { createGame } from "../../domain/conquest/game.ts";
import { EVENTS, EVENT_IDS } from "../../domain/conquest/events.ts";
import { MISSIONS, MISSION_IDS } from "../../domain/conquest/missions.ts";
import { HexMap as Board, type HighlightTone } from "../map/HexMap.tsx";
import { seatStyle } from "../play/describe.ts";

const KEY = "confluence.onboarded.v2";
export const onboardingSeen = () => localStorage.getItem(KEY) === "1";

const DEMO_SEATS = [
  seatStyle({ name: "You", color: "aquarius", emblem: "aquarius" }),
  seatStyle({ name: "Rival", color: "cancer", emblem: "cancer" }),
];

const SLIDES = [
  {
    title: "An island of hexes",
    body: "Every player starts with a Home Base holding 4 troops and the Gate of their own region. The CORE sits in the middle, reachable only across bridges from the Gates around it, and your own region's Gate is closed to you: you must capture another.",
    art: "board",
  },
  {
    title: "Three orders, all at once",
    body: "Each turn everyone has 60 seconds to place up to three orders, in secret, then lock them. When everyone has locked, or time runs out, every order resolves at the same moment.",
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
    body: "Own 9 territories and capture a Gate that isn't your own region's, joined to your Home Base by your land. From turn 5, attack the CORE from that Gate across its bridge: its guardian has 6 troops. Hold it, still qualified, for 3 turns and you win. A match is 20 turns, then overtime in blocks of 5 with the same rules: the CORE is the only way to win.",
    art: "core",
  },
  {
    title: "Missions and PACTs",
    body: "At the start you pick one of two secret missions: complete it for +3 troops on your Home Base. During planning you can propose PACTs: a Pincer lets the two neighbours of a player in the seating ring combine their attacks on one of that player's territories, and a Truce promises two turns of peace. Breaking a Truce is a public Betrayal. From turn 2, a public event changes one rule each turn.",
    art: "pacts",
  },
];

const ICONS: Record<string, (typeof Flag)[]> = {
  orders: [Flag, Swords, Shield],
  commands: [Flag, Swords, Shield, MoveRight],
  battle: [Swords, Shield],
  core: [Crosshair],
  pacts: [ScrollText, Handshake],
};

/** What each slide lights up on the island (phones show the island on every slide, as the tutorial does). */
function litFor(kind: string, l: BoardLayout): { ids: ReadonlySet<number>; tone: HighlightTone } | null {
  const home = l.homes[0]!;
  switch (kind) {
    case "orders":
      return { ids: new Set([home, ...l.adjacency[home]!]), tone: "inspect" };
    case "commands":
      return { ids: new Set(l.adjacency[home]), tone: "conquer" };
    case "battle": {
      const rival = l.homes[1]!;
      return { ids: new Set([rival, ...l.adjacency[rival]!]), tone: "attack" };
    }
    case "core":
      return { ids: new Set([l.coreId, ...l.gates]), tone: "inspect" };
    case "pacts":
      return { ids: new Set(l.homes), tone: "reinforce" };
    default:
      return null;
  }
}

function Art({ kind, phone }: { kind: string; phone: boolean }) {
  const layout = useMemo(() => getLayout(2), []);
  const board = useMemo(() => createGame(2, 0, 1).territories, []);
  const lit = useMemo(() => (phone ? litFor(kind, layout) : null), [phone, kind, layout]);
  const icons = ICONS[kind] ?? [];
  if (phone)
    return (
      <div className="ob-map">
        <Board
          layout={layout}
          territories={board}
          seats={DEMO_SEATS}
          focusSeat={0}
          highlight={lit}
          dimOthers={!!lit}
        />
        {icons.length > 0 && (
          <div className="ob-badges" aria-hidden="true">
            {icons.map((I, i) => (
              <span key={i}>
                <I size={18} />
              </span>
            ))}
          </div>
        )}
      </div>
    );
  if (kind === "board") return <Board layout={layout} territories={board} seats={DEMO_SEATS} focusSeat={0} />;
  return (
    <div className="ob-icons">
      {(icons.length ? icons : [Flag]).map((I, i) => (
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
  const phone = usePhoneLandscape();
  const fitRef = useAutoFit<HTMLDivElement>(phone);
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
                <Art kind={s.art} phone={phone} />
              </motion.div>
            </AnimatePresence>
          </div>
          <div className="ob-text" ref={fitRef}>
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
            <div className="ob-links">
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
        </div>
      ) : (
        <RulesReference onBack={() => setRules(false)} />
      )}
    </Modal>
  );
}

function MissionList({ ids }: { ids: readonly (typeof MISSION_IDS)[number][] }) {
  return (
    <dl className="rules-events">
      {ids.map((id) => (
        <div key={id}>
          <dt>{MISSIONS[id].name}</dt>
          <dd>
            {MISSIONS[id].text}
            {id === "diplomat" && " Not dealt in 2-player games."}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function EventList({ ids }: { ids: readonly (typeof EVENT_IDS)[number][] }) {
  return (
    <dl className="rules-events">
      {ids.map((id) => (
        <div key={id}>
          <dt>{EVENTS[id].name}</dt>
          <dd>{EVENTS[id].text}</dd>
        </div>
      ))}
    </dl>
  );
}

const RULE_SECTIONS: { title: string; body: React.ReactNode }[] = [
  {
    title: "A turn",
    body: (
      <>
        <ol>
          <li>
            <b>Planning (60s):</b> place up to three orders. Any slot may stay empty. Lock when you're done;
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
      </>
    ),
  },
  {
    title: "Commands",
    body: (
      <>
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
      </>
    ),
  },
  {
    title: "Battles",
    body: (
      <>
        <ul>
          <li>
            Every attacker is a separate side, and the defenders count as a side too. Only the strictly
            largest side wins; its survivors are its strength minus the next largest.
          </li>
          <li>If no side is strictly largest, the defender holds and always keeps at least 1 troop.</li>
          <li>Attackers' troops that leave never come back, win or lose.</li>
        </ul>
      </>
    ),
  },
  {
    title: "Growth",
    body: (
      <>
        <ul>
          <li>After each turn, territories below 3 troops gain 1. Home Bases gain 2, up to 6.</li>
          <li>
            <b>Recovery:</b> if you own 3 territories or fewer (Home Base included), your Home Base gains 3,
            up to 8, instead.
          </li>
          <li>The CORE's guardian goes back to 6 every turn while nobody holds it.</li>
        </ul>
      </>
    ),
  },
  {
    title: "Secret missions",
    body: (
      <>
        <ul>
          <li>
            You are dealt 2 missions from different categories and choose 1 before the end of turn 1 (or you
            keep the first). Only you can see it until the results.
          </li>
          <li>
            Completing it once gives <b>+3 troops</b> on your Home Base (up to 8). Missions are optional
            challenges and never decide the winner.
          </li>
        </ul>
      </>
    ),
  },
  {
    title: "Missions I",
    body: <MissionList ids={MISSION_IDS.slice(0, 4)} />,
  },
  {
    title: "Missions II",
    body: <MissionList ids={MISSION_IDS.slice(4)} />,
  },
  {
    title: "Gates",
    body: (
      <>
        <ul>
          <li>
            Each Gate's round <b>plaque</b> shows the region it belongs to and never changes; its{" "}
            <b>banner</b> shows who holds it now and changes the moment it is captured. Free Gates (2-player
            boards) have a plain "F" plaque.
          </li>
          <li>
            You start holding your own region's Gate, but you can never enter the CORE through it, even after
            losing and retaking it, and your troops can't cross its bridge.
          </li>
          <li>
            A Gate is <b>usable</b> by you when you hold it, it isn't your region's, and your territory joins
            it to your Home Base without a break. A CORE attack must start from a usable Gate.
          </li>
          <li>
            The ribbon under each Gate shows what it means for you: <b>OPEN</b> (usable now), <b>CUT OFF</b>{" "}
            (yours, but the route is broken), <b>CLOSED</b> (your own region's) or <b>IN REACH</b> (next to
            your connected land).
          </li>
        </ul>
      </>
    ),
  },
  {
    title: "PACTs: the Pincer",
    body: (
      <>
        <ul>
          <li>
            <b>Pincer:</b> only the two players either side of a rival in the seating ring can form one,
            against one of that rival's territories (never a Home Base, the CORE or neutral land), and each
            needs their own territory next to it with troops. You agree who leads when it is accepted. Both
            place an ATTACK on it from their own land, using one order each, and the forces combine into one
            side. On a capture the lead takes the territory and the supporter gains +1 troop on their Home
            Base (up to 8); both count it for missions. If either half is missing, the other fights alone with
            no reward. One Pincer per player per turn, never the same pair two turns in a row, and none in
            2-player matches.
          </li>
        </ul>
      </>
    ),
  },
  {
    title: "Truces",
    body: (
      <>
        <ul>
          <li>
            <b>Truce:</b> no attacks between the two of you for this turn and the next. It isn't enforced:
            attacking your Truce partner is a public <b>Betrayal</b>, shown as a marker for 3 turns.
          </li>
          <li>
            At most one accepted Pincer and one Truce per player per turn; a Truce partner can't use your
            Gates or troops. A PACT never adds orders or moves troops.
          </li>
        </ul>
      </>
    ),
  },
  {
    title: "Events",
    body: (
      <>
        <ul>
          <li>
            From turn 2, every turn has one public <b>event</b>, shown at the start of planning and lasting
            that turn only. The next one is revealed with the turn results. Events run in cycles of 19: each
            appears once per cycle, and never on two turns in a row.
          </li>
          <li>
            Events never add orders, move troops on their own, touch Home Bases' protection or change the
            CORE's Hold count. Core Tremor and Sealed Bridges only appear from turn 5.
          </li>
        </ul>
      </>
    ),
  },
  {
    title: "Events I–V",
    body: <EventList ids={EVENT_IDS.slice(0, 5)} />,
  },
  {
    title: "Events VI–X",
    body: <EventList ids={EVENT_IDS.slice(5, 10)} />,
  },
  {
    title: "Events XI–XV",
    body: <EventList ids={EVENT_IDS.slice(10, 15)} />,
  },
  {
    title: "Events XVI–XIX",
    body: <EventList ids={EVENT_IDS.slice(15)} />,
  },
  {
    title: "Winning",
    body: (
      <>
        <ul>
          <li>
            <b>CORE victory:</b> qualify (9 territories, Gates included, and a captured Gate that isn't your
            own region's, joined to your Home Base by your territory), attack the CORE from that Gate across
            its bridge (it opens on turn 5), then keep the CORE and your qualification for 3 turn ends in a
            row. Hold 3/3 wins at once. If any condition breaks, Hold goes back to 0.
          </li>
          <li>
            <b>20 turns, then overtime.</b> A match is planned for 20 turns. If nobody has won by then, it
            goes into overtime in blocks of 5 turns, with the same rules and three orders each, until someone
            wins at the CORE. Territory and troop counts are shown for information only and never decide a
            winner.
          </li>
          <li>Home Bases can never be attacked, so nobody is eliminated by play.</li>
          <li>
            <b>Leaving is a forfeit.</b> Your land becomes neutral, your Home Base is abandoned, you can't
            rejoin and you rank last. If you lose connection you have 2 minutes to come back first. If only
            one player is left, they win by forfeit.
          </li>
        </ul>
      </>
    ),
  },
];

/**
 * The full rules. On a phone held sideways it is paged, one section at a time with tabs, so nothing
 * ever scrolls (SPEC §17); elsewhere it is one page.
 */
export function RulesReference({ onBack }: { onBack?: () => void }) {
  const phone = usePhoneLandscape();
  const [page, setPage] = useState(0);
  const fitRef = useAutoFit<HTMLElement>(phone);
  const back = onBack && (
    <button className="back-link" onClick={onBack}>
      <ArrowLeft size={16} /> Back to the tour
    </button>
  );
  if (phone) {
    const sec = RULE_SECTIONS[page]!;
    return (
      <div className="rules rules--paged">
        <div className="rules-head">
          {back}
          <h2>
            Rules <span className="muted">· {sec.title}</span>
          </h2>
          <span className="muted tiny rules-count">
            {page + 1} / {RULE_SECTIONS.length}
          </span>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
            aria-label="Previous section"
          >
            <ArrowLeft size={16} />
          </button>
          <button
            type="button"
            className="btn btn--sky btn--sm"
            disabled={page === RULE_SECTIONS.length - 1}
            onClick={() => setPage(page + 1)}
            aria-label="Next section"
          >
            <ArrowRight size={16} />
          </button>
        </div>
        <section ref={fitRef} className="rules-page" role="tabpanel" aria-label={sec.title}>
          {sec.body}
        </section>
      </div>
    );
  }
  return (
    <div className="rules">
      {back}
      <h2>Rules reference</h2>
      {RULE_SECTIONS.map((r) => (
        <section key={r.title}>
          <h3>{r.title}</h3>
          {r.body}
        </section>
      ))}
    </div>
  );
}
