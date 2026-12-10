/**
 * Gate Lab: the playable prototype of the Contested Gates redesign (docs/GATE_REDESIGN.md).
 * Dev server only (like the Board Lab). Pick a board, view it as any player, paint ownership to
 * try positions, and step through the strategic examples, each resolved by the real engine.
 * There are no opponents: nothing here plays on its own.
 */
import { useMemo, useState } from "react";
import type { Territory } from "../../domain/conquest/targets.ts";
import { available, CORE_OPENS_TURN, type BoardState } from "../../domain/conquest/targets.ts";
import { getGateLayout } from "../../proto/gates/boards.ts";
import { analyse } from "../../proto/gates/analysis.ts";
import { FACTIONS } from "../../proto/gates/factions.ts";
import {
  coreAttackSources,
  gateQualification,
  gateValidTargets,
  mayUseGate,
  pincerPartners,
} from "../../proto/gates/rules.ts";
import {
  SCENARIO_LIST,
  buildScenario,
  startTerritories,
  type ScenarioId,
  type Step,
} from "../../proto/gates/scenarios.ts";
import { GateBoard, type BoardMarks } from "./GateBoard.tsx";
import "./gatelab.css";

const P = (s: number) => `P${s + 1}`;

type Tool = "inspect" | "paint";

export function GateLab() {
  const [players, setPlayers] = useState(6);
  const layout = getGateLayout(players);
  const [focus, setFocus] = useState(0);
  const [turn, setTurn] = useState(5);
  const [tool, setTool] = useState<Tool>("inspect");
  const [brush, setBrush] = useState<number | null>(0);
  const [troops, setTroops] = useState(3);
  const [regions, setRegions] = useState(true);
  const [selected, setSelected] = useState<number | null>(null);
  const [terr, setTerr] = useState<Territory[]>(() => startTerritories(getGateLayout(6)));
  const [story, setStory] = useState<{ id: ScenarioId; steps: Step[]; at: number } | null>(null);

  const step = story ? story.steps[story.at]! : null;
  const territories = step ? step.territories : terr;
  const boardTurn = step ? step.turn : turn;
  const viewer = step ? step.focus : Math.min(focus, players - 1);
  const board: BoardState = { layout, territories, turn: boardTurn, event: null };
  const analysis = useMemo(() => analyse(layout), [layout]);

  const pickPlayers = (n: number) => {
    setPlayers(n);
    setTerr(startTerritories(getGateLayout(n)));
    setStory(null);
    setSelected(null);
    setFocus(0);
  };

  const q = gateQualification(board, viewer);
  const sources = coreAttackSources(board, viewer);
  const ownGate = layout.gates[viewer]!;
  const pincers = pincerOptions(board, viewer);
  const marks: BoardMarks = {
    usable: q.gates,
    closed: ownGate,
    coreOpen: sources.length > 0,
    pincer: pincers.flatMap((p) => p.tiles),
  };

  const onTile = (id: number) => {
    setSelected(id);
    if (tool !== "paint" || story) return;
    const t = layout.tiles[id]!;
    if (t.kind === "home") return; // Home Bases never change hands
    const next = terr.slice();
    next[id] = brush === null ? { owner: null, troops: t.kind === "core" ? 6 : 0 } : { owner: brush, troops };
    setTerr(next);
  };

  const sel = selected !== null ? layout.tiles[selected] : null;

  return (
    <div className="gl">
      <div className="gl__map">
        <div className="gl__title">
          <b>CONFLUENCE</b>
          <span>Contested Gates · prototype · {players} players</span>
        </div>
        <GateBoard
          layout={layout}
          territories={territories}
          marks={marks}
          arrows={step?.arrows ?? []}
          selected={selected}
          showRegions={regions}
          onTile={onTile}
        />
        <div className="gl__legend">
          <span>
            <i className="gl-dot gl-dot--usable" /> Gate you can use now
          </span>
          <span>
            <i className="gl-dot gl-dot--closed" /> your own region's Gate (closed to you)
          </span>
          <span>
            <i className="gl-dot gl-dot--pincer" /> Pincer target
          </span>
          <span>Plaque on the arch = original region · banner on the pole = current controller</span>
        </div>
      </div>

      <aside className="gl__panel">
        <section className="gl-card">
          <h3>Board</h3>
          <div className="gl-row">
            {[2, 3, 4, 5, 6].map((n) => (
              <button
                key={n}
                type="button"
                className={n === players ? "is-on" : ""}
                onClick={() => pickPlayers(n)}
              >
                {n}P
              </button>
            ))}
          </div>
          <p className="gl-muted">
            {layout.landCount} territories, radius {layout.spec.radius}
            {players === 2 ? ", 2 Free Gates" : ""}. Not the live game: a dev-only prototype for approval.
          </p>
          <label className="gl-check">
            <input type="checkbox" checked={regions} onChange={(e) => setRegions(e.target.checked)} /> Tint
            starting regions
          </label>
        </section>

        <section className="gl-card">
          <h3>Strategic examples</h3>
          <div className="gl-col">
            {SCENARIO_LIST.filter((s) => players >= s.min).map((s) => (
              <button
                key={s.id}
                type="button"
                className={story?.id === s.id ? "is-on" : ""}
                onClick={() => setStory({ id: s.id, steps: buildScenario(s.id, players), at: 0 })}
              >
                {s.title}
              </button>
            ))}
          </div>
          {story && step && (
            <div className="gl-story">
              <p>
                <b>
                  Step {story.at + 1}/{story.steps.length} · turn {step.turn}
                </b>
              </p>
              <p>{step.caption}</p>
              {step.report && <BattleNotes step={step} />}
              <div className="gl-row">
                <button
                  type="button"
                  disabled={story.at === 0}
                  onClick={() => setStory({ ...story, at: story.at - 1 })}
                >
                  ← Back
                </button>
                <button
                  type="button"
                  disabled={story.at === story.steps.length - 1}
                  onClick={() => setStory({ ...story, at: story.at + 1 })}
                >
                  Next →
                </button>
                <button type="button" onClick={() => setStory(null)}>
                  Close
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="gl-card">
          <h3>View as</h3>
          <div className="gl-row">
            {layout.homes.map((_, s) => (
              <button
                key={s}
                type="button"
                className={`gl-seat${s === viewer ? " is-on" : ""}`}
                style={{ ["--seat" as string]: FACTIONS[s]!.color }}
                disabled={!!story}
                onClick={() => setFocus(s)}
              >
                {P(s)} {FACTIONS[s]!.name}
              </button>
            ))}
          </div>
          {!story && (
            <div className="gl-row">
              <span className="gl-muted">Turn</span>
              <button type="button" onClick={() => setTurn(Math.max(1, turn - 1))}>
                −
              </button>
              <b>{turn}</b>
              <button type="button" onClick={() => setTurn(turn + 1)}>
                +
              </button>
              <span className="gl-muted">(the CORE opens on turn {CORE_OPENS_TURN})</span>
            </div>
          )}
          <ul className="gl-list">
            <Check ok={q.territories >= q.needed}>
              {q.territories} of {q.needed} territories
            </Check>
            <Check ok={q.gates.length > 0}>
              {q.gates.length > 0
                ? `Usable Gate: ${q.gates.map((g) => gateName(layout, g)).join(", ")}`
                : "No usable Gate yet: own a rival's Gate (or a Free Gate) joined to your Home Base"}
            </Check>
            <Check ok={boardTurn >= CORE_OPENS_TURN}>Turn {CORE_OPENS_TURN} or later</Check>
            <Check ok={sources.length > 0}>
              {sources.length > 0
                ? `Can ATTACK the CORE across the bridge of ${sources.map((g) => gateName(layout, g)).join(" or ")}`
                : "Can't attack the CORE this turn"}
            </Check>
          </ul>
          <p className="gl-muted">
            Your own region's Gate ({gateName(layout, ownGate)}) never opens the CORE for you.
          </p>
          <h4>Pincer options</h4>
          {pincers.length === 0 ? (
            <p className="gl-muted">
              {players === 2
                ? "No Pincer in 2-player games."
                : "None right now: you and your partner both need a territory next to the same target."}
            </p>
          ) : (
            <ul className="gl-list">
              {pincers.map((p) => (
                <li key={p.target}>
                  With <b>{P(p.partner)}</b> against <b>{P(p.target)}</b>: {p.tiles.length} target
                  {p.tiles.length === 1 ? "" : "s"}
                </li>
              ))}
            </ul>
          )}
        </section>

        {!story && (
          <section className="gl-card">
            <h3>Try a position</h3>
            <div className="gl-row">
              <button
                type="button"
                className={tool === "inspect" ? "is-on" : ""}
                onClick={() => setTool("inspect")}
              >
                Inspect
              </button>
              <button
                type="button"
                className={tool === "paint" ? "is-on" : ""}
                onClick={() => setTool("paint")}
              >
                Paint ownership
              </button>
              <button type="button" onClick={() => setTerr(startTerritories(layout))}>
                Reset
              </button>
            </div>
            {tool === "paint" && (
              <>
                <div className="gl-row">
                  {layout.homes.map((_, s) => (
                    <button
                      key={s}
                      type="button"
                      className={`gl-seat${brush === s ? " is-on" : ""}`}
                      style={{ ["--seat" as string]: FACTIONS[s]!.color }}
                      onClick={() => setBrush(s)}
                    >
                      {P(s)}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={brush === null ? "is-on" : ""}
                    onClick={() => setBrush(null)}
                  >
                    Neutral
                  </button>
                </div>
                <div className="gl-row">
                  <span className="gl-muted">Troops</span>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={troops === n ? "is-on" : ""}
                      onClick={() => setTroops(n)}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <p className="gl-muted">
                  Tap territories to give them to the chosen player. Home Bases never change hands.
                </p>
              </>
            )}
          </section>
        )}

        {sel && (
          <section className="gl-card">
            <h3>{tileName(layout, sel.id)}</h3>
            <TileInfo id={sel.id} board={board} viewer={viewer} />
          </section>
        )}

        <section className="gl-card">
          <h3>Fairness on this board</h3>
          <table className="gl-table">
            <thead>
              <tr>
                <th>Seat</th>
                <th>Room</th>
                <th>Own Gate</th>
                <th>Usable Gates (steps)</th>
                <th>Pincer</th>
              </tr>
            </thead>
            <tbody>
              {analysis.seats.map((s) => (
                <tr key={s.seat}>
                  <td>{P(s.seat)}</td>
                  <td>{s.share.toFixed(1)}</td>
                  <td>
                    {s.ownGate}/{s.ownGateRival}
                  </td>
                  <td>
                    {s.options
                      .map((o) => `${o.origin === null ? "F" : `G${o.origin + 1}`} ${o.steps}`)
                      .join(", ")}
                  </td>
                  <td>{s.pincerOnGate ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="gl-muted">Full report: docs/gates/ANALYSIS.md</p>
        </section>
      </aside>
    </div>
  );
}

function Check({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <li className={ok ? "is-ok" : "is-no"}>{children}</li>;
}

function BattleNotes({ step }: { step: Step }) {
  const r = step.report!;
  return (
    <ul className="gl-list">
      {r.battles.map((b, i) => (
        <li key={i}>
          Battle: {b.sides.map((s) => `${s.seats.map(P).join("+")} ${s.strength}`).join(" vs ")} against{" "}
          {b.defence} → {b.captor === null ? "held" : `${P(b.captor)} captures (${b.after} survive)`}
        </li>
      ))}
      {r.conquests.map((c, i) => (
        <li key={`c${i}`}>{c.winner === null ? "CONQUER standoff" : `${P(c.winner)} conquers`}</li>
      ))}
    </ul>
  );
}

const gateName = (l: ReturnType<typeof getGateLayout>, id: number) => {
  const o = l.gateOrigin[l.gates.indexOf(id)];
  return o === null || o === undefined ? "a Free Gate" : `the Gate of ${P(o)}`;
};

function tileName(l: ReturnType<typeof getGateLayout>, id: number) {
  const t = l.tiles[id]!;
  if (t.kind === "core") return "The CORE";
  if (t.kind === "home") return `${P(t.seat!)}'s Home Base`;
  if (t.kind === "gate") {
    const o = l.gateOrigin[l.gates.indexOf(id)];
    return o === null || o === undefined ? "Free Gate" : `Gate of ${P(o)} (${FACTIONS[o]!.name})`;
  }
  const r = l.region[id];
  return r === null || r === undefined ? "Border territory" : `Territory in ${P(r)}'s region`;
}

function TileInfo({ id, board, viewer }: { id: number; board: BoardState; viewer: number }) {
  const l = board.layout as ReturnType<typeof getGateLayout>;
  const t = l.tiles[id]!;
  const tr = board.territories[id]!;
  const lines: string[] = [];
  lines.push(
    tr.owner === null
      ? t.kind === "core"
        ? `Unheld: guardian ${tr.troops}`
        : "Neutral"
      : `Controlled by ${P(tr.owner)}, ${tr.troops} troops`,
  );
  if (t.kind === "gate") {
    const o = l.gateOrigin[l.gates.indexOf(id)];
    lines.push(
      o === null || o === undefined
        ? "Free Gate: anyone who controls it may use it."
        : `Original region: ${P(o)}. ${P(o)} can never use it; anyone else who controls it can.`,
    );
    lines.push(
      mayUseGate(board, viewer, id)
        ? `${P(viewer)} could use it once controlled and connected.`
        : `Closed to ${P(viewer)}.`,
    );
  }
  const atk = gateValidTargets(board, viewer, "attack");
  if (atk.includes(id)) lines.push(`${P(viewer)} can ATTACK it this turn.`);
  return (
    <ul className="gl-list">
      {lines.map((x) => (
        <li key={x}>{x}</li>
      ))}
    </ul>
  );
}

/** Pincer targets for `seat`: rival tiles next to both this seat and the other ring neighbour. */
function pincerOptions(board: BoardState, seat: number) {
  const l = board.layout;
  const out: { target: number; partner: number; tiles: number[] }[] = [];
  for (let target = 0; target < l.players; target++) {
    const pair = pincerPartners(l.players, target);
    if (!pair || !pair.includes(seat)) continue;
    const partner = pair[0] === seat ? pair[1] : pair[0];
    const near = (who: number, id: number) =>
      l.adjacency[id]!.some(
        (n) => board.territories[n]!.owner === who && available(board.territories[n]!) > 0,
      );
    const tiles = l.tiles
      .filter(
        (t) =>
          t.kind !== "home" &&
          t.kind !== "core" &&
          board.territories[t.id]!.owner === target &&
          near(seat, t.id) &&
          near(partner, t.id),
      )
      .map((t) => t.id);
    if (tiles.length) out.push({ target, partner, tiles });
  }
  return out;
}
