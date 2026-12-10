/**
 * Board Lab: the Phase 1 visual prototype of the hex conquest map.
 * Lets the product owner inspect every layout (2–6 players), territory state, adjacency and the
 * valid targets of each command on fixed example boards. No opponents, no simulation.
 */
import { useMemo, useState } from "react";
import { COLORS, type ColorId, type EmblemId } from "../../domain/constants.ts";
import { MAX_PLAYERS, MIN_PLAYERS } from "../../domain/hex/layout.ts";
import { measure } from "../../domain/hex/fairness.ts";
import {
  CORE_OPENS_TURN,
  MAX_TROOPS,
  available,
  qualification,
  sourcesFor,
  validTargets,
  type BoardState,
  type Command,
} from "../../domain/conquest/targets.ts";
import { HexMap, TONE_COLOR, type HighlightTone, type SeatStyle } from "../map/HexMap.tsx";
import { FACILITY_NAMES } from "../map/TileArt.tsx";
import { SCENARIOS, buildScenario, type ScenarioId } from "./scenarios.ts";
import "./lab.css";

const SEAT_COLORS: ColorId[] = ["coral", "azure", "lime", "violet", "amber", "teal"];
const SEAT_EMBLEMS: EmblemId[] = ["star", "wave", "leaf", "moon", "crown", "diamond"];
const SEATS: SeatStyle[] = SEAT_COLORS.map((c, i) => ({
  name: COLORS[c].name,
  color: COLORS[c].hex,
  deep: COLORS[c].deep,
  soft: COLORS[c].soft,
  emblem: SEAT_EMBLEMS[i]!,
}));

type Mode = "inspect" | Command;
const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "inspect", label: "Inspect", hint: "Tap any territory to see what it is and what touches it." },
  {
    id: "conquer",
    label: "Conquer",
    hint: "Claim an empty neighbouring territory. Costs 1 troop from the territory next to it.",
  },
  {
    id: "attack",
    label: "Attack",
    hint: "Take an enemy territory next to yours. The biggest force wins; ties go to the defender.",
  },
  { id: "fortify", label: "Fortify", hint: "+2 defence on one of your territories for this turn." },
  {
    id: "reinforce",
    label: "Reinforce",
    hint: "Move troops through your own territory, up to 3 steps. Pick a source, then a destination.",
  },
];

/** Deterministic combat preview (approved formula): attacker must be strictly bigger. */
function duel(attack: number, troops: number, fortified: boolean) {
  const defence = troops + (fortified ? 2 : 0);
  if (attack > defence) return `${attack} vs ${defence}: captured, ${attack - defence} move in`;
  const lost = Math.max(0, attack - (fortified ? 2 : 0));
  return `${attack} vs ${defence}: repelled. Defender keeps ${Math.max(1, troops - lost)}`;
}

export function BoardLab() {
  const [players, setPlayers] = useState(6);
  const [scenarioId, setScenarioId] = useState<ScenarioId>("midgame");
  const [you, setYou] = useState(1);
  const [mode, setMode] = useState<Mode>("attack");
  const [selected, setSelected] = useState<number | null>(null);
  const [source, setSource] = useState<number | null>(null);
  const [showRegions, setShowRegions] = useState(false);
  const [showIds, setShowIds] = useState(false);

  const effectiveScenario: ScenarioId = scenarioId === "siege" && players < 3 ? "midgame" : scenarioId;
  const scenario = useMemo(() => buildScenario(players, effectiveScenario), [players, effectiveScenario]);
  const state: BoardState = useMemo(
    // The lab shows mid-game scenarios, so it plans as if on the first turn the CORE is open.
    () => ({ layout: scenario.layout, territories: scenario.territories, turn: CORE_OPENS_TURN }),
    [scenario],
  );
  const seat = Math.min(you, players - 1);
  const fairness = useMemo(() => measure(scenario.layout), [scenario.layout]);
  const regions = useMemo(() => {
    if (!showRegions) return null;
    const { layout } = scenario;
    // nearest Home Base by walking distance (ties left blank)
    const d = layout.homes.map((h) => {
      const dist = new Array<number>(layout.tiles.length).fill(Infinity);
      dist[h] = 0;
      const q = [h];
      for (let i = 0; i < q.length; i++)
        for (const n of layout.adjacency[q[i]!]!)
          if (n !== layout.coreId && dist[n] === Infinity) {
            dist[n] = dist[q[i]!]! + 1;
            q.push(n);
          }
      return dist;
    });
    return layout.tiles.map((t) => {
      if (t.id === layout.coreId) return null;
      const ds = d.map((x) => x[t.id]!);
      const m = Math.min(...ds);
      const w = ds.flatMap((x, i) => (x === m ? [i] : []));
      return w.length === 1 ? w[0]! : null;
    });
  }, [showRegions, scenario]);

  const targets = useMemo(() => {
    if (mode === "inspect") return null;
    if (mode === "reinforce") return new Set(validTargets(state, seat, "reinforce", source ?? undefined));
    return new Set(validTargets(state, seat, mode));
  }, [mode, state, seat, source]);

  const marked = useMemo(() => {
    if (mode === "reinforce" && source !== null) return new Set([source]);
    if (mode === "inspect" && selected !== null) return new Set(scenario.layout.adjacency[selected]);
    return undefined;
  }, [mode, source, selected, scenario.layout]);

  const tone: HighlightTone = mode;
  const reset = () => {
    setSelected(null);
    setSource(null);
  };

  const onTap = (id: number) => {
    if (mode === "reinforce") {
      if (source === null) {
        if (targets?.has(id)) setSource(id);
        setSelected(id);
        return;
      }
      if (id === source) return reset();
      if (targets?.has(id)) return setSelected(id);
      setSource(null);
      setSelected(id);
      return;
    }
    setSelected(id === selected ? null : id);
  };

  const q = qualification(state, seat);
  const tile = selected !== null ? scenario.layout.tiles[selected]! : null;
  const terr = selected !== null ? scenario.territories[selected]! : null;

  return (
    <div className="lab">
      <div className="lab__map">
        <HexMap
          layout={scenario.layout}
          territories={scenario.territories}
          seats={SEATS}
          fortified={scenario.fortified}
          highlight={targets ? { ids: targets, tone } : null}
          dimOthers={mode !== "inspect"}
          selected={selected}
          marked={marked}
          regions={regions}
          coreHold={scenario.coreHold}
          focusSeat={seat}
          showIds={showIds}
          onTileTap={onTap}
        />
        <div className="lab__badge">
          <b>CONFLUENCE</b> Board Lab · Phase 1 prototype
        </div>
      </div>

      <aside className="lab__panel">
        <section className="lab__card">
          <h3>Board</h3>
          <div className="seg" role="group" aria-label="Players">
            {Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => i + MIN_PLAYERS).map((n) => (
              <button
                key={n}
                type="button"
                className={n === players ? "on" : ""}
                onClick={() => {
                  setPlayers(n);
                  reset();
                }}
              >
                {n}P
              </button>
            ))}
          </div>
          <div className="seg seg--wide" role="group" aria-label="Scenario">
            {SCENARIOS.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={s.id === "siege" && players < 3}
                className={s.id === effectiveScenario ? "on" : ""}
                onClick={() => {
                  setScenarioId(s.id);
                  reset();
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
          <p className="muted">{SCENARIOS.find((s) => s.id === effectiveScenario)!.blurb}</p>
          <div className="seats">
            <span className="muted">You are</span>
            {SEATS.slice(0, players).map((s, i) => (
              <button
                key={i}
                type="button"
                className={`seat${i === seat ? " on" : ""}`}
                style={{ ["--c" as string]: s.color }}
                onClick={() => {
                  setYou(i);
                  reset();
                }}
                title={s.name}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <div className="toggles">
            <label>
              <input
                type="checkbox"
                checked={showRegions}
                onChange={(e) => setShowRegions(e.target.checked)}
              />{" "}
              Natural regions
            </label>
            <label>
              <input type="checkbox" checked={showIds} onChange={(e) => setShowIds(e.target.checked)} /> Tile
              ids
            </label>
          </div>
        </section>

        <section className="lab__card">
          <h3>Command preview</h3>
          <div className="modes">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                className={m.id === mode ? "on" : ""}
                style={{
                  ["--t" as string]:
                    TONE_COLOR[m.id as HighlightTone] === "#ffffff"
                      ? "#56698f"
                      : TONE_COLOR[m.id as HighlightTone],
                }}
                onClick={() => {
                  setMode(m.id);
                  reset();
                }}
              >
                {m.label}
              </button>
            ))}
          </div>
          <p className="muted">{MODES.find((m) => m.id === mode)!.hint}</p>
          {targets && (
            <p className="count">
              {mode === "reinforce" && source === null ? "Sources available" : "Valid targets"}:{" "}
              <b>{targets.size}</b>
            </p>
          )}
          <Preview
            mode={mode}
            state={state}
            seat={seat}
            selected={selected}
            source={source}
            fortified={scenario.fortified}
            targets={targets}
          />
        </section>

        <section className="lab__card">
          <h3>Your CORE qualification</h3>
          <div className="qual">
            <span className={q.territories >= q.needed ? "ok" : ""}>
              Territories {q.territories}/{q.needed}
            </span>
            <span className={q.routeConnected ? "ok" : ""}>
              Route Home → Gate {q.routeConnected ? "connected" : "not connected"}
            </span>
            <span className={q.qualified ? "ok big" : "big"}>
              {q.qualified ? "Qualified: may attack the CORE" : "Not yet qualified"}
            </span>
          </div>
          {scenario.coreHold && (
            <p className="muted">
              CORE held by {SEATS[scenario.coreHold.seat]!.name}: hold {scenario.coreHold.hold}/3.
            </p>
          )}
        </section>

        {tile && terr && (
          <section className="lab__card">
            <h3>Territory #{tile.id}</h3>
            <dl className="info">
              <dt>Type</dt>
              <dd>
                {tile.kind === "home"
                  ? `Home Base of ${SEATS[tile.seat!]!.name} (cannot be attacked)`
                  : tile.kind === "gate"
                    ? `Gate of ${SEATS[tile.seat!]!.name}: bridge to the CORE`
                    : tile.kind === "core"
                      ? "The CORE"
                      : `${FACILITY_NAMES[tile.facility!]} · ${tile.terrain}`}
              </dd>
              <dt>Owner</dt>
              <dd>
                {terr.owner === null
                  ? tile.kind === "core"
                    ? "Unheld (guardian)"
                    : "Neutral"
                  : SEATS[terr.owner]!.name}
              </dd>
              <dt>Troops</dt>
              <dd>
                {terr.troops} {scenario.fortified.has(tile.id) ? "· fortified (+2)" : ""}
              </dd>
              <dt>Touches</dt>
              <dd>
                {scenario.layout.adjacency[tile.id]!.length} territories
                {tile.kind === "gate" ? " + the CORE bridge" : ""}
              </dd>
            </dl>
          </section>
        )}

        <section className="lab__card">
          <h3>Fairness check · {players} players</h3>
          <p className={fairness.ok ? "pass" : "fail"}>
            {fairness.ok ? "Passes every check" : `Fails: ${fairness.failures.join("; ")}`} ·{" "}
            {fairness.landCount} territories
          </p>
          <table className="fair">
            <thead>
              <tr>
                <th>Seat</th>
                <th title="Steps to the nearest usable Gate + bridge">To CORE</th>
                <th title="Territories nearer this Home Base than any other">Room</th>
                <th title="Steps to own Gate / from the nearest rival">Own Gate</th>
                <th title="Own-region territories within 3 steps">Near</th>
                <th title="Rivals sharing a border">Borders</th>
              </tr>
            </thead>
            <tbody>
              {fairness.seats.map((s) => (
                <tr key={s.seat}>
                  <td>
                    <i style={{ background: SEATS[s.seat]!.color }} />
                    {s.seat + 1}
                  </td>
                  <td>{s.coreSteps}</td>
                  <td>{+s.share.toFixed(1)}</td>
                  <td>
                    {s.ownGate} / {s.ownGateRival}
                  </td>
                  <td>{s.nearby3}</td>
                  <td>{s.borders.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="lab__card legend">
          <h3>Reading the map</h3>
          <ul>
            <li>
              <b>Coloured band + banner</b>: who owns a territory. Thick lines mark borders between owners.
            </li>
            <li>
              <b>Number badge</b>: troops on that territory (max {MAX_TROOPS}).
            </li>
            <li>
              <b>Tower with a tall flag</b>: a Home Base. It can never be attacked.
            </li>
            <li>
              <b>Arch + bridge</b>: a Gate. Its bridge is the only way onto the CORE island.
            </li>
            <li>
              <b>Glass dome</b>: fortified this turn (+2 defence).
            </li>
          </ul>
        </section>
      </aside>
    </div>
  );
}

function Preview({
  mode,
  state,
  seat,
  selected,
  source,
  fortified,
  targets,
}: {
  mode: Mode;
  state: BoardState;
  seat: number;
  selected: number | null;
  source: number | null;
  fortified: ReadonlySet<number>;
  targets: ReadonlySet<number> | null;
}) {
  if (mode === "inspect" || selected === null) return null;
  const { layout, territories } = state;
  const t = territories[selected]!;
  const tile = layout.tiles[selected]!;
  const ok = targets?.has(selected);

  if (mode === "reinforce") {
    if (source === null)
      return <p className="why">Pick one of your highlighted territories with troops to spare.</p>;
    if (selected === source) return <p className="why">Source chosen. Now tap a highlighted destination.</p>;
    if (!ok)
      return (
        <p className="why">
          Not reachable: destinations must be yours, within 3 steps through your own land, and below{" "}
          {MAX_TROOPS} troops.
        </p>
      );
    const send = Math.min(available(territories[source]!), MAX_TROOPS - t.troops);
    return (
      <p className="preview">
        Move up to <b>{send}</b> troops from #{source} to #{selected}. Arrives before any battle this turn.
      </p>
    );
  }

  if (!ok) {
    let why: string;
    if (tile.kind === "home" && mode === "attack") why = "Home Bases can never be attacked.";
    else if (tile.kind === "home" && mode === "fortify")
      why = "Home Bases cannot be attacked, so fortifying one would waste an order.";
    else if (mode === "conquer" && t.owner !== null)
      why = "Only empty, neutral territories can be conquered.";
    else if (mode === "attack" && t.owner === seat) why = "You already own this territory.";
    else if (mode === "attack" && t.owner === null && selected !== layout.coreId)
      why = "Neutral territory: use CONQUER instead.";
    else if (mode === "attack" && selected === layout.coreId) {
      const q = qualification(state, seat);
      why = q.qualified
        ? "The CORE is reached only across a bridge from a Gate you own with troops to spare."
        : `Not qualified yet: ${q.territories}/${q.needed} territories, route ${q.routeConnected ? "connected" : "not connected"}.`;
    } else if (mode === "fortify") why = "You can only fortify your own territories.";
    else why = "None of your territories next to it has troops to spare (a territory always keeps 1).";
    return <p className="why">{why}</p>;
  }

  if (mode === "conquer") {
    return (
      <p className="preview">
        <b>CONQUER</b> #{selected}: 1 troop moves in from next door. You own it with 1 troop; it grows next
        turn. If another player conquers it at the same time, both are turned back.
      </p>
    );
  }
  if (mode === "fortify") {
    return (
      <p className="preview">
        <b>FORTIFY</b> #{selected}: +2 defence this turn. Rivals only see the shield after the reveal.
      </p>
    );
  }
  // attack
  const srcs = sourcesFor(state, seat, selected);
  const send = srcs.reduce((sum, s) => sum + available(territories[s]!), 0);
  const best = Math.max(...srcs.map((s) => available(territories[s]!)));
  return (
    <div className="preview">
      <p>
        <b>ATTACK</b> #{selected} ({t.owner === null ? "CORE guardian" : `held by seat ${t.owner + 1}`},{" "}
        {t.troops} troops
        {fortified.has(selected) ? ", shield visible in this snapshot" : ""}).
      </p>
      <p>
        From your strongest neighbour: <b>{best}</b>. If not fortified: {duel(best, t.troops, false)}. If
        fortified: {duel(best, t.troops, true)}.
      </p>
      {srcs.length > 1 && (
        <p className="muted">
          Using all {srcs.length} neighbouring territories ({send} troops, 1 order each):{" "}
          {duel(send, t.troops, true)} even if fortified.
        </p>
      )}
    </div>
  );
}
