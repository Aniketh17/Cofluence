import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, BookOpen, Plus, ShieldCheck, Users, Zap } from "lucide-react";
import { Board, type BoardPlayer } from "../board/Board.tsx";
import { emptyPresence } from "../../domain/board.ts";
import type { Presence } from "../../domain/types.ts";
import { Btn } from "../components/ui.tsx";
import { SoundToggle } from "../components/SoundToggle.tsx";
import { ROOM_CODE_ALPHABET } from "../../shared/protocol.ts";
import type { Route } from "../App.tsx";
import { sfx } from "../lib/sfx.ts";

const DEMO_PLAYERS: BoardPlayer[] = [
  { id: "a", name: "Coral", color: "coral", emblem: "star" },
  { id: "b", name: "Azure", color: "azure", emblem: "bolt" },
  { id: "c", name: "Lime", color: "lime", emblem: "leaf" },
  { id: "d", name: "Violet", color: "violet", emblem: "moon" },
];

/** A short looping "attract mode" so the home board feels alive. */
const FRAMES: Record<number, Record<string, number>>[] = [
  { 0: { a: 2 }, 2: { b: 2 }, 4: { c: 2 }, 6: { d: 2 } },
  { 0: { a: 2 }, 1: { a: 2 }, 2: { b: 2 }, 4: { c: 2 }, 6: { d: 2 } },
  { 0: { a: 2 }, 1: { a: 2 }, 2: { b: 2 }, 8: { b: 2 }, 4: { c: 2 }, 6: { d: 2 } },
  { 0: { a: 2 }, 1: { a: 2 }, 2: { b: 2 }, 8: { b: 2 }, 4: { c: 2 }, 5: { c: 2 }, 6: { d: 2 } },
  { 0: { a: 2 }, 1: { a: 2 }, 2: { b: 2 }, 8: { b: 2, d: 2 }, 4: { c: 2 }, 5: { c: 2 }, 6: { d: 2 } },
  {
    0: { a: 2 },
    1: { a: 1, b: 2 },
    2: { b: 1 },
    8: { b: 2, d: 3 },
    4: { c: 2 },
    5: { c: 2 },
    6: { d: 1 },
    7: { d: 2 },
  },
  {
    0: { a: 3 },
    1: { a: 1, b: 2 },
    2: { b: 1 },
    8: { b: 2, d: 3 },
    3: { c: 2 },
    4: { c: 2 },
    5: { c: 1 },
    6: { d: 1 },
    7: { d: 2 },
  },
];
const frame = (i: number): Presence => {
  const p = emptyPresence();
  for (const [n, c] of Object.entries(FRAMES[i % FRAMES.length]!)) p[Number(n)] = { ...c };
  return p;
};

export function Home({ go, onHowTo }: { go: (r: Route) => void; onHowTo: () => void }) {
  const [tick, setTick] = useState(0);
  const [code, setCode] = useState("");
  const presence = useMemo(() => frame(tick), [tick]);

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
        <section className="home-copy">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.6 }}
          >
            <span className="eyebrow">A private strategy game for 2–8 players</span>
            <h1 className="title">
              <span>CONFLUENCE</span>
            </h1>
            <p className="tagline">
              Every round changes the network. Every decision changes the balance of power.{" "}
              <strong>Every alliance has an expiration date.</strong>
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
            <Btn className="btn btn--ghost" onClick={onHowTo}>
              <BookOpen size={18} /> How to Play
            </Btn>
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
              <Zap size={18} /> 6 to 10 minute matches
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
          <Board presence={presence} players={DEMO_PLAYERS} showLabels={false} />
        </motion.section>
      </main>
    </div>
  );
}
