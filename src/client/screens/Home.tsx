import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, BookOpen, GraduationCap, Plus, ShieldCheck, Users, Zap } from "lucide-react";
import { getLayout } from "../../domain/hex/layout.ts";
import { hexDistance } from "../../domain/hex/coords.ts";
import type { Territory } from "../../domain/conquest/targets.ts";
import { type SeatStyle } from "../map/HexMap.tsx";
import { Board } from "../board3d/Board.tsx";
import { seatStyle } from "../play/describe.ts";
import { Btn } from "../components/ui.tsx";
import { SoundToggle } from "../components/SoundToggle.tsx";
import { ROOM_CODE_ALPHABET } from "../../shared/protocol.ts";
import type { Route } from "../App.tsx";
import { sfx } from "../lib/sfx.ts";
import { useAutoFit } from "../lib/useAutoFit.ts";
import { usePhoneLandscape } from "../components/OrientationGate.tsx";

const DEMO_LAYOUT = getLayout(4);
const DEMO_SEATS: SeatStyle[] = [
  seatStyle({ name: "Aries", color: "aries", emblem: "aries" }),
  seatStyle({ name: "Aquarius", color: "aquarius", emblem: "aquarius" }),
  seatStyle({ name: "Taurus", color: "taurus", emblem: "taurus" }),
  seatStyle({ name: "Leo", color: "leo", emblem: "leo" }),
];

/** Attract mode: each faction's territory spreads outward from its Home Base, then the loop restarts. */
function demoFrame(step: number): Territory[] {
  const reach = step % 5;
  const homes = DEMO_LAYOUT.homes.map((id) => DEMO_LAYOUT.tiles[id]!.hex);
  return DEMO_LAYOUT.tiles.map((t) => {
    if (t.kind === "core") return { owner: null, troops: 6 };
    const d = homes.map((h) => hexDistance(h, t.hex));
    const best = Math.min(...d);
    const seat = d.indexOf(best);
    if (best > reach || d.filter((x) => x === best).length > 1) return { owner: null, troops: 0 };
    return { owner: seat, troops: t.kind === "home" ? 6 : 3 };
  });
}

export function Home({ go, onHowTo }: { go: (r: Route) => void; onHowTo: () => void }) {
  const [tick, setTick] = useState(0);
  const [code, setCode] = useState("");
  // a phone held sideways never scrolls: the title and tagline shrink a little if they must
  const fitCopy = useAutoFit<HTMLElement>(usePhoneLandscape(), 0.72);
  const territories = useMemo(() => demoFrame(tick), [tick]);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 2600);
    return () => window.clearInterval(id);
  }, []);

  const clean = (v: string) =>
    v
      .toUpperCase()
      .split("")
      .filter((c) => ROOM_CODE_ALPHABET.includes(c))
      .join("")
      .slice(0, 6);

  const join = () => {
    if (code.length === 6) {
      sfx.play("select");
      go({ name: "room", code });
    }
  };

  return (
    <div className="home">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          CONFLUENCE
        </div>
        <SoundToggle />
      </header>

      <main className="home-grid">
        <section ref={fitCopy} className="home-copy">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.6 }}
          >
            <span className="eyebrow">A private strategy game for 2–6 players</span>
            <h1 className="title">
              <span>CONFLUENCE</span>
            </h1>
            <p className="tagline">
              Three orders a turn. Everyone plans at once, and every move lands at the same moment.{" "}
              <strong>Grow your territory and race for the CORE.</strong>
            </p>
          </motion.div>

          <motion.div
            className="home-actions"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25, duration: 0.6 }}
          >
            <Btn className="btn btn--primary btn--lg" sound="select" onClick={() => go({ name: "create" })}>
              <Plus size={22} strokeWidth={2.6} /> Create Room
            </Btn>
            <form
              className="join-inline"
              onSubmit={(e) => {
                e.preventDefault();
                join();
              }}
            >
              <label className="sr-only" htmlFor="home-code">
                Room code
              </label>
              <input
                id="home-code"
                className="input code-input code-input--inline"
                placeholder="ROOM CODE"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={code}
                onChange={(e) => setCode(clean(e.target.value))}
                aria-describedby="home-code-hint"
              />
              <Btn className="btn btn--sky" type="submit" disabled={code.length !== 6} aria-label="Join room">
                Join <ArrowRight size={18} />
              </Btn>
            </form>
            <span id="home-code-hint" className="sr-only">
              Six letters or numbers from your host
            </span>
            <div className="row-gap home-learn">
              <Btn className="btn btn--ghost" onClick={onHowTo}>
                <BookOpen size={18} /> How to Play
              </Btn>
              <Btn className="btn btn--ghost" onClick={() => go({ name: "tutorial" })}>
                <GraduationCap size={18} /> Tutorial
              </Btn>
            </div>
          </motion.div>

          <motion.ul
            className="home-points"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.45 }}
          >
            <li>
              <Users size={18} /> Private rooms: share a code or link
            </li>
            <li>
              <Zap size={18} /> 60-second turns, a 20-turn match, then overtime: take and hold the CORE to win
            </li>
            <li>
              <ShieldCheck size={18} /> No accounts, nothing stored
            </li>
          </motion.ul>
        </section>

        <motion.section
          className="home-board"
          initial={{ opacity: 0, scale: 0.92, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          aria-hidden="true"
        >
          <Board layout={DEMO_LAYOUT} territories={territories} seats={DEMO_SEATS} />
        </motion.section>
      </main>
    </div>
  );
}
