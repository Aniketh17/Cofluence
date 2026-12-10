/**
 * Guided tutorial (SPEC §15): fixed example boards, one taught move per step, no time pressure and
 * no opponents (H-08). Outcomes come from the real rules engine.
 */
import { useMemo, useState, type ReactNode } from "react";
import { usePhoneLandscape } from "../components/OrientationGate.tsx";
import { useAutoFit } from "../lib/useAutoFit.ts";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Crown,
  Flag,
  GraduationCap,
  Handshake,
  Home as HomeIcon,
  MoveRight,
  Shield,
  Swords,
} from "lucide-react";
import { gateOriginOf, getLayout } from "../../domain/hex/layout.ts";
import type { OrderKind } from "../../domain/conquest/orders.ts";
import { emptySlots } from "../../domain/conquest/orders.ts";
import { resolveTurn, type TurnReport } from "../../domain/conquest/resolve.ts";
import { gateAccess, type Territory } from "../../domain/conquest/targets.ts";
import {
  advance,
  createGame,
  resolveNow,
  setOrder,
  RESOLUTION_MS,
  type GameState,
} from "../../domain/conquest/game.ts";
import { type MapArrow, type MapPin } from "../map/HexMap.tsx";
import { Board } from "../board3d/Board.tsx";
import { Btn } from "../components/ui.tsx";
import { sfx } from "../lib/sfx.ts";
import { COMMAND_LABEL, describeBattle, seatStyle, tileName } from "../play/describe.ts";
import { buildLessons, TUTORIAL_PLAYERS, YOU, type Lesson } from "./lessons.ts";
import type { Route } from "../App.tsx";
import "../play/play.css";
import "./tutorial.css";

const SEATS = [
  seatStyle({ name: "You", color: "aquarius", emblem: "aquarius" }),
  seatStyle({ name: "Ally", color: "cancer", emblem: "cancer" }),
  seatStyle({ name: "Rival", color: "aries", emblem: "aries" }),
];
const ICON: Record<OrderKind, typeof Flag> = {
  conquer: Flag,
  attack: Swords,
  fortify: Shield,
  reinforce: MoveRight,
};
const COMMANDS: OrderKind[] = ["conquer", "attack", "fortify", "reinforce"];

type Stage = "command" | "propose" | "source" | "target" | "done";

export function Tutorial({ go }: { go: (r: Route) => void }) {
  const layout = useMemo(() => getLayout(TUTORIAL_PLAYERS), []);
  const lessons = useMemo(() => buildLessons(), []);
  // ?step=N opens a lesson directly on the dev server only (layout QA); production always starts at 1.
  const [i, setI] = useState(() => {
    if (!import.meta.env.DEV || typeof location === "undefined") return 0;
    const n = Number(new URLSearchParams(location.search).get("step"));
    return Number.isInteger(n) && n >= 1 && n <= lessons.length ? n - 1 : 0;
  });
  const lesson = lessons[i]!;
  const phone = usePhoneLandscape();
  const progress = (
    <div className="tut-progress" aria-label={`Step ${i + 1} of ${lessons.length}`}>
      {lessons.map((l, k) => (
        <i key={l.id} className={k < i ? "done" : k === i ? "on" : ""} />
      ))}
    </div>
  );
  // A phone held sideways has no room for a top bar: Exit and the progress join Back and Next.
  const phoneBar = phone ? (
    <>
      <Btn
        className="btn btn--ghost tut-exit"
        onClick={() => go({ name: "home" })}
        aria-label="Exit the tutorial"
      >
        <HomeIcon size={18} />
      </Btn>
      {progress}
    </>
  ) : null;
  return (
    <div className={`tut${phone ? " tut--phone" : ""}`}>
      {!phone && (
        <header className="play-top">
          <div className="brand brand--sm">
            <span className="brand-mark" aria-hidden="true" />
            CONFLUENCE
          </div>
          <div className="play-turn">
            <GraduationCap size={18} /> Tutorial
          </div>
          {progress}
          <div className="play-top__right">
            <Btn className="btn btn--ghost btn--sm" onClick={() => go({ name: "home" })}>
              <HomeIcon size={16} /> Exit
            </Btn>
          </div>
        </header>
      )}
      {/* A fresh step component per lesson resets its state. */}
      <Step
        key={lesson.id}
        lesson={lesson}
        layout={layout}
        index={i}
        total={lessons.length}
        onBack={i > 0 ? () => setI(i - 1) : null}
        onNext={i < lessons.length - 1 ? () => setI(i + 1) : null}
        onFinish={() => go({ name: "create" })}
        onHome={() => go({ name: "home" })}
        phoneBar={phoneBar}
      />
    </div>
  );
}

function Step({
  lesson,
  layout,
  index,
  total,
  onBack,
  onNext,
  onFinish,
  onHome,
  phoneBar,
}: {
  lesson: Lesson;
  layout: ReturnType<typeof getLayout>;
  index: number;
  total: number;
  onBack: (() => void) | null;
  onNext: (() => void) | null;
  onFinish: () => void;
  onHome: () => void;
  /** On a phone held sideways: Exit and progress, shown in the nav row. */
  phoneBar: ReactNode;
}) {
  const fitRef = useAutoFit<HTMLDivElement>(phoneBar != null, 0.72);
  const reading = lesson.command === null;
  const [stage, setStage] = useState<Stage>(lesson.joint ? "propose" : "command");
  const [proposed, setProposed] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [board, setBoard] = useState<Territory[]>(lesson.board);
  const [report, setReport] = useState<TurnReport | null>(null);
  /** The CORE lesson plays on the real game state so Hold and victory follow the real rules. */
  const [game, setGame] = useState<GameState | null>(null);
  const [won, setWon] = useState(false);
  const o = lesson.order;
  const target = o ? (o.kind === "fortify" ? o.at : o.to) : null;
  const name = (id: number) => tileName(layout, id, SEATS);

  const pick = (k: OrderKind) => {
    if (stage === "done" || reading) return;
    if (stage === "propose") return setHint("First propose the Pincer to Ally.");
    if (k !== lesson.command) {
      sfx.play("blocked");
      return setHint(`This step teaches ${COMMAND_LABEL[lesson.command!]}.`);
    }
    sfx.play("select");
    setHint(null);
    setStage(k === "reinforce" ? "source" : "target");
  };

  const lit = new Set<number>();
  if (!reading && o) {
    if (stage === "propose" && proposed === false && hint === "pick") lit.add(lesson.joint!.target);
    else if (stage === "source" && o.kind === "reinforce") lit.add(o.from);
    else if (stage === "target") lit.add(target!);
  }

  const resolve = () => {
    if (!o) return;
    if (lesson.id === "core") {
      const g = createGame(TUTORIAL_PLAYERS, 0);
      g.turn = lesson.turn;
      g.territories = lesson.board.map((t) => ({ ...t }));
      setOrder(g, YOU, 0, o);
      resolveNow(g, 1);
      setGame(g);
      setBoard(g.territories.map((t) => ({ ...t })));
      setReport(g.lastReport);
    } else {
      const orders = [emptySlots(), emptySlots(), emptySlots()];
      orders[YOU]![0] = o;
      for (const e of lesson.example) orders[e.seat]![0] = e.order;
      const r = resolveTurn({
        board: { layout, territories: lesson.board, turn: lesson.turn },
        orders,
        active: [true, true, true],
        jointStrikes: lesson.joint ? [lesson.joint] : [],
      });
      setBoard(r.territories);
      setReport(r.report);
    }
    sfx.play(lesson.order?.kind === "fortify" ? "fortify" : "capture");
    setStage("done");
  };

  const onTap = (id: number) => {
    if (reading || stage === "done") return;
    if (stage === "propose") {
      if (hint !== "pick") return;
      if (id !== lesson.joint!.target) return setHint("pick");
      sfx.play("select");
      setProposed(true);
      setHint(null);
      setStage("command");
      return;
    }
    if (stage === "command") return setHint("Choose the command first.");
    if (!lit.has(id)) {
      sfx.play("blocked");
      return setHint("Tap the highlighted territory.");
    }
    sfx.play("tap");
    if (stage === "source") return setStage("target");
    resolve();
  };

  /** CORE lesson: end a quiet turn and let the real game count Hold. */
  const endTurn = () => {
    if (!game) return;
    const g = game;
    const now = g.phaseEndsAt + 1;
    advance(g, now + RESOLUTION_MS);
    if (g.phase === "planning") resolveNow(g, now + RESOLUTION_MS + 1);
    if (g.pendingEnd === "core") {
      advance(g, g.phaseEndsAt + 1);
      setWon(true);
      sfx.play("victory");
    } else sfx.play("phase");
    setGame({ ...g });
    setBoard(g.territories.map((t) => ({ ...t })));
  };

  // Map decorations: the example moves and your order before the turn; battles after it.
  const arrows: MapArrow[] = [];
  const pins: MapPin[] = [];
  if (stage !== "done") {
    for (const e of lesson.example)
      if (e.order.kind !== "fortify") arrows.push({ from: e.order.from, to: e.order.to, tone: "attack" });
    if (stage === "target" && o && o.kind !== "fortify")
      arrows.push({ from: o.from, to: o.to, tone: o.kind });
  } else if (report && !game) {
    for (const b of report.battles) {
      for (const side of b.sides)
        for (const from of side.from) arrows.push({ from, to: b.target, tone: "attack" });
      pins.push({
        id: b.target,
        text: b.captor !== null ? "Taken" : "Held",
        tone: b.captor !== null ? "capture" : "hold",
      });
    }
    for (const c of report.conquests) pins.push({ id: c.target, text: "New", tone: "conquer" });
    for (const r of report.reinforcements) arrows.push({ from: r.from, to: r.to, tone: "reinforce" });
  }
  if (reading)
    for (const id of lesson.spotlight)
      pins.push({
        id,
        text:
          id === layout.coreId
            ? "CORE"
            : layout.tiles[id]!.kind === "gate"
              ? gateOriginOf(layout, id) === YOU
                ? "Your Gate: closed"
                : "Rival's Gate"
              : "Home",
        tone: "inspect",
      });
  if (proposed && stage !== "done") pins.push({ id: lesson.joint!.target, text: "Pincer", tone: "attack" });

  const hold = game?.core.holder != null ? { seat: game.core.holder, hold: game.core.hold } : null;

  return (
    <div className="play-body tut-body">
      <section className="play-map">
        <Board
          layout={layout}
          territories={board}
          seats={SEATS}
          fortified={stage === "done" && report ? new Set(report.fortified) : new Set()}
          highlight={lit.size ? { ids: lit, tone: o?.kind ?? "inspect" } : null}
          dimOthers={lit.size > 0}
          focusSeat={YOU}
          pins={pins}
          arrows={arrows}
          coreHold={hold}
          gateMarks={gateAccess({ layout, territories: board, turn: lesson.turn }, YOU)}
          onTileTap={onTap}
          tileLabel={(id) => {
            const t = board[id]!;
            return `${name(id)}, ${t.owner === null ? "neutral" : SEATS[t.owner]!.name}, ${t.troops} troops`;
          }}
        />
        {lit.size > 0 && <div className="play-hint">Tap the highlighted territory.</div>}
      </section>

      <aside className="play-side">
        <AnimatePresence mode="wait">
          <motion.section
            key={stage === "done" ? "after" : "before"}
            className="card tut-card"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            <div className="tut-content" ref={fitRef}>
              <span className="eyebrow">
                Step {index + 1} of {total}
              </span>
              <h2>{lesson.title}</h2>
              {stage !== "done" ? (
                <>
                  <p>{lesson.task}</p>
                  {(!lesson.joint ? lesson.example : []).map((e) => (
                    <p key={e.note} className="tut-example">
                      <span className="tut-tag">Example</span> {e.note}
                    </p>
                  ))}
                  {stage === "propose" && (
                    <div className="pact-offer">
                      <p className="small">
                        <Handshake size={14} /> A Pincer: you and Ally, Rival's two neighbours in the seating
                        ring, both ATTACK one of Rival's territories from your own land and your forces
                        combine. You lead, so the territory will be yours.
                      </p>
                      <button
                        type="button"
                        className="btn btn--sm btn--primary"
                        onClick={() => setHint("pick")}
                      >
                        <Handshake size={14} /> Propose a Pincer to Ally (you lead)
                      </button>
                      {hint === "pick" && (
                        <p className="small tut-hint" role="status">
                          Now tap Rival's highlighted territory.
                        </p>
                      )}
                    </div>
                  )}
                  {proposed && (
                    <p className="tut-example" role="status">
                      <span className="tut-tag">Example</span> Ally accepted and will attack with 4. Now place
                      your own ATTACK on the target.
                    </p>
                  )}
                  {!reading && (
                    <div className="commands" role="group" aria-label="Commands">
                      {COMMANDS.map((k) => {
                        const I = ICON[k];
                        return (
                          <button
                            key={k}
                            type="button"
                            className={`cmd tone-${k}${stage !== "command" && stage !== "propose" && k === lesson.command ? " is-on" : ""}`}
                            onClick={() => pick(k)}
                            aria-pressed={stage !== "command" && stage !== "propose" && k === lesson.command}
                          >
                            <I size={18} />
                            {COMMAND_LABEL[k]}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {stage === "source" && (
                    <p className="small">Tap your highlighted Home Base to move troops from it.</p>
                  )}
                  {hint && hint !== "pick" && (
                    <p className="play-hint__why" role="alert">
                      {hint}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <ul className="report-list">
                    {report?.battles.map((b, k) => (
                      <li key={k}>
                        <Swords size={14} /> {describeBattle(b, layout, SEATS)}
                      </li>
                    ))}
                    {report?.conquests.map((c, k) => (
                      <li key={`c${k}`}>
                        <Flag size={14} /> You took {name(c.target)}.
                      </li>
                    ))}
                    {report?.reinforcements.map((r, k) => (
                      <li key={`r${k}`}>
                        <MoveRight size={14} /> {r.count} troops moved to {name(r.to)}.
                      </li>
                    ))}
                  </ul>
                  <p>{lesson.after}</p>
                  {game && !won && (
                    <div className="tut-hold">
                      <p className="small">
                        <b>Hold {game.core.hold}/3.</b> End quiet turns to see Hold count up. In a real match
                        rivals would try to storm the CORE or cut your chain.
                      </p>
                      <Btn className="btn btn--sky btn--sm" onClick={endTurn}>
                        End turn <ArrowRight size={16} />
                      </Btn>
                    </div>
                  )}
                  {won && (
                    <p className="report-win" role="status">
                      <Crown size={18} /> Hold 3/3: you win the match!
                    </p>
                  )}
                </>
              )}
            </div>
            <div className="ob-nav">
              {phoneBar}
              {onBack ? (
                <Btn className="btn btn--ghost" onClick={onBack}>
                  <ArrowLeft size={18} /> Back
                </Btn>
              ) : phoneBar ? null : (
                <Btn className="btn btn--ghost" onClick={onHome}>
                  Exit
                </Btn>
              )}
              {onNext ? (
                <Btn
                  className="btn btn--sky"
                  onClick={onNext}
                  disabled={!reading && (stage !== "done" || (!!game && !won))}
                >
                  Next <ArrowRight size={18} />
                </Btn>
              ) : (
                <Btn className="btn btn--primary" sound="select" onClick={onFinish}>
                  <Check size={18} /> Create a room
                </Btn>
              )}
            </div>
          </motion.section>
        </AnimatePresence>
      </aside>
    </div>
  );
}
