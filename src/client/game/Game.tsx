import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { COLORS, EVENTS, FACILITIES, CORE, type ColorId, type EmblemId } from "../../domain/constants.ts";
import { controller, controlOf, neighbors } from "../../domain/board.ts";
import { nodeValue } from "../../domain/scoring.ts";
import type { NodeId } from "../../domain/types.ts";
import type { ClientCommand } from "../../shared/protocol.ts";
import type { RoomView } from "../../shared/view.ts";
import { Board, type BoardPlayer } from "../board/Board.tsx";
import { Avatar } from "../components/Avatar.tsx";
import { useRemaining } from "../lib/clock.ts";
import { sfx } from "../lib/sfx.ts";
import { ActionPanel } from "./ActionPanel.tsx";
import { clickNode, fromCommand, targetsFor, toCommand, type Draft, type DraftEnv } from "./actionDraft.ts";
import { Diplomacy, type PactDraft } from "./Diplomacy.tsx";
import { RevealFeed, ScoringPanel } from "./Feeds.tsx";
import { Hud, PHASE_LABEL } from "./Hud.tsx";
import { BeaconBanner, EventReveal, MissionCard, ObjectivePick, PhaseBanner } from "./Overlays.tsx";
import { Roster } from "./Roster.tsx";
import { useReveal } from "./useReveal.ts";
import { EventGlyph, eventTint } from "./EventGlyph.tsx";

const PHASE_SUB: Partial<Record<string, string>> = {
  negotiation: "Propose PACTs and send quick messages",
  actions: "Pick one action in secret, then lock it in",
  reveal: "All actions resolve in priority order",
  scoring: "Controlled nodes pay out Influence",
};

export function Game({
  view,
  send,
  onLeave,
  onHowTo,
}: {
  view: RoomView;
  send: (c: ClientCommand) => void;
  onLeave: () => void;
  onHowTo: () => void;
  quick?: unknown;
}) {
  const match = view.match!;
  const me = match.me;
  const you = view.you;
  const remaining = useRemaining(match.phaseEndsAt);
  const self = match.players.find((p) => p.id === you);
  const spectator = !me || self?.status !== "active";

  const colorOf = useCallback(
    (id: string): { color: ColorId; emblem: EmblemId } => {
      const p = match.players.find((x) => x.id === id);
      return { color: p?.color ?? "azure", emblem: p?.emblem ?? "star" };
    },
    [match.players],
  );
  const reveal = useReveal(match, colorOf);

  const boardPlayers: BoardPlayer[] = useMemo(
    () => match.players.map((p) => ({ id: p.id, name: p.name, color: p.color, emblem: p.emblem })),
    [match.players],
  );

  // ---- drafts ----
  const [draft, setDraftRaw] = useState<Draft>({ kind: null });
  const [pactDraft, setPactDraft] = useState<PactDraft>({});
  const [missionOpen, setMissionOpen] = useState(false);
  const [briefingClosed, setBriefingClosed] = useState(false);
  const [inspect, setInspect] = useState<NodeId | null>(null);
  const [banner, setBanner] = useState<{ key: string; text: string; sub?: string } | null>(null);
  const [beaconName, setBeaconName] = useState<string | null>(null);

  const setDraft = (d: Draft) => {
    if (me?.action?.locked) return;
    setDraftRaw(d);
  };

  // restore a draft from a server-held action (e.g. after reconnect)
  useEffect(() => {
    if (match.phase === "actions" && me?.action && draft.kind === null)
      setDraftRaw(fromCommand(me.action.action));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match.phase, me?.action]);

  // reset drafts on phase change + phase sounds/banners
  const lastPhase = useRef(match.phase);
  useEffect(() => {
    if (lastPhase.current === match.phase) return;
    lastPhase.current = match.phase;
    if (match.phase === "event") {
      setDraftRaw({ kind: null });
      setPactDraft({});
      sfx.play("event");
    } else if (
      match.phase === "negotiation" ||
      match.phase === "actions" ||
      match.phase === "reveal" ||
      match.phase === "scoring"
    ) {
      sfx.play(match.phase === "reveal" ? "whoosh" : "phase");
      const key = `${match.round}-${match.phase}`;
      setBanner({ key, text: PHASE_LABEL[match.phase], sub: PHASE_SUB[match.phase] });
      window.setTimeout(() => setBanner((b) => (b?.key === key ? null : b)), 1700);
    }
    if (match.phase !== "actions") setDraftRaw((d) => (match.phase === "negotiation" ? { kind: null } : d));
    setInspect(null);
  }, [match.phase, match.round]);

  // countdown ticks in the last seconds of the action phase
  const secs = Math.ceil(remaining / 1000);
  const lastTick = useRef(0);
  useEffect(() => {
    if (match.phase !== "actions" || me?.action?.locked || spectator) return;
    if (secs <= 5 && secs > 0 && lastTick.current !== secs) {
      lastTick.current = secs;
      sfx.play("tick");
    }
  }, [secs, match.phase, me?.action?.locked, spectator]);

  // beacon winner
  useEffect(() => {
    const w = match.lastScoring?.beaconWinner;
    if (match.phase === "scoring" && w) {
      setBeaconName(match.players.find((p) => p.id === w)?.name ?? "A player");
      sfx.play("victory");
    } else setBeaconName(null);
  }, [match.phase, match.lastScoring, match.players]);

  // ---- derived ----
  const env: DraftEnv | null = me
    ? {
        presence: match.presence,
        me: you,
        reserve: self?.reserve ?? 0,
        ctx: { event: match.event, recovery: me.recovery },
        active: new Set(match.players.filter((p) => p.status === "active").map((p) => p.id)),
      }
    : null;

  const pactPicking = match.phase === "negotiation" && Boolean(pactDraft.to) && !spectator;
  const actionPicking = match.phase === "actions" && !spectator && !me?.action?.locked && draft.kind !== null;

  let highlight: Set<NodeId> | undefined;
  if (actionPicking && env) highlight = new Set(targetsFor(draft, env));
  else if (pactPicking) highlight = new Set(Array.from({ length: 9 }, (_, i) => i));

  const selected: NodeId[] = [];
  let arrow: { from: NodeId | null; to: NodeId; color: ColorId } | null = null;
  const myColor = self?.color ?? "azure";
  if (match.phase === "actions" && !spectator) {
    const d = draft;
    if (d.kind === "expand" && d.to !== undefined) selected.push(d.to);
    if (d.kind === "shift") {
      if (d.from !== undefined) selected.push(d.from);
      if (d.from !== undefined && d.to !== undefined) arrow = { from: d.from, to: d.to, color: myColor };
    }
    if (d.kind === "disrupt" && d.node !== undefined) selected.push(d.node);
    if (d.kind === "fortify" && d.node !== undefined) selected.push(d.node);
  }
  if (pactPicking && pactDraft.node !== undefined) selected.push(pactDraft.node);

  const pactNodes = match.pacts.map((p) => ({
    node: p.node,
    colors: [colorOf(p.a).color, colorOf(p.b).color],
  }));
  const shields =
    match.phase === "actions" && me?.action?.action.kind === "fortify"
      ? [{ node: me.action.action.node, color: myColor }]
      : draft.kind === "fortify" && draft.node !== undefined && match.phase === "actions"
        ? [{ node: draft.node, color: myColor }]
        : [];

  const coreOwner = controller(reveal.presence, CORE);
  const beaconPlayer = match.players.find((p) => p.beaconStreak > 0 && p.id === coreOwner);
  const beacon = beaconPlayer
    ? { node: CORE, color: beaconPlayer.color, streak: beaconPlayer.beaconStreak }
    : null;

  const onNodeClick = (n: NodeId) => {
    if (actionPicking && env) {
      const next = clickNode(draft, n, env);
      if (next !== draft) {
        sfx.play("select");
        setDraft(next);
      } else sfx.play("tap");
      return;
    }
    if (pactPicking) {
      sfx.play("select");
      setPactDraft({ ...pactDraft, node: n });
      return;
    }
    sfx.play("tap");
    setInspect((cur) => (cur === n ? null : n));
  };

  const lock = () => {
    const cmd = toCommand(draft);
    send({ t: "action", action: cmd });
    send({ t: "lock", locked: true });
  };
  const unlock = () => send({ t: "lock", locked: false });

  const showObjectivePick = match.phase === "objectives" && !spectator && me !== null;
  const showBriefing = match.phase === "briefing" && !spectator && !briefingClosed && Boolean(me?.objective);
  const showEvent = match.phase === "event" && match.event !== null;

  let panel: React.ReactNode;
  switch (match.phase) {
    case "objectives":
    case "briefing":
      panel = (
        <div className="side-card">
          <span className="eyebrow">{match.phase === "objectives" ? "Missions" : "Briefing"}</span>
          <h3>
            {match.phase === "objectives" ? "Everyone is choosing a secret mission" : "Study the board"}
          </h3>
          <p className="muted">
            {match.phase === "objectives"
              ? "Each player picks one of two private objectives. Completing it is worth +3 Influence at the end."
              : "Round 1 starts soon. Look at where everyone begins and plan which neighbours to reach first."}
          </p>
          {me?.objective && (
            <button className="btn btn--ghost btn--block" onClick={() => setMissionOpen(true)}>
              Review my mission
            </button>
          )}
        </div>
      );
      break;
    case "event":
      panel = match.event ? (
        <div
          className="side-card event-side"
          style={{ "--tint": eventTint(match.event) } as React.CSSProperties}
        >
          <span className="eyebrow">Round {match.round} event</span>
          <div className="event-side-head">
            <span className="event-icon-big sm">
              <EventGlyph id={match.event} size={30} />
            </span>
            <h3>{EVENTS[match.event].name}</h3>
          </div>
          <p>{EVENTS[match.event].detail}</p>
        </div>
      ) : null;
      break;
    case "negotiation":
      panel = (
        <Diplomacy
          match={match}
          you={you}
          send={send}
          draft={pactDraft}
          setDraft={setPactDraft}
          canNegotiate={!spectator}
        />
      );
      break;
    case "actions":
      panel =
        spectator || !env ? (
          <SpectatorNote />
        ) : (
          <ActionPanel
            match={match}
            draft={draft}
            setDraft={setDraft}
            env={env}
            players={match.players}
            onLock={lock}
            onUnlock={unlock}
            remainingMs={remaining}
          />
        );
      break;
    case "reveal":
      panel = <RevealFeed match={match} steps={reveal.visibleSteps} />;
      break;
    case "scoring":
      panel = (
        <>
          <ScoringPanel match={match} />
        </>
      );
      break;
    default:
      panel = (
        <div className="side-card">
          <h3>Tallying the final scores…</h3>
        </div>
      );
  }

  return (
    <div className={`game phase-${match.phase}`}>
      <Hud
        match={match}
        remaining={remaining}
        onMission={() => setMissionOpen(true)}
        onHowTo={onHowTo}
        onLeave={onLeave}
      />
      <div className="game-grid">
        <aside className="game-roster">
          <Roster match={match} you={you} hostId={view.hostId} />
        </aside>
        <div className="game-roster-strip">
          <Roster match={match} you={you} hostId={view.hostId} compact />
        </div>
        <main className="game-board">
          <Board
            presence={reveal.presence}
            players={boardPlayers}
            you={you}
            event={match.event}
            highlight={highlight}
            selected={selected}
            arrow={arrow}
            pactNodes={pactNodes}
            shields={shields}
            effects={reveal.effects}
            beacon={beacon}
            onNodeClick={onNodeClick}
            dimUnhighlighted={Boolean(highlight)}
            ariaLabel="Game board"
          />
          <AnimatePresence>
            {banner && <PhaseBanner key={banner.key} text={banner.text} sub={banner.sub} />}
          </AnimatePresence>
          <AnimatePresence>{beaconName && <BeaconBanner key="beacon" name={beaconName} />}</AnimatePresence>
          <AnimatePresence>
            {inspect !== null && (
              <NodeInfo
                key={inspect}
                node={inspect}
                view={view}
                presence={reveal.presence}
                onClose={() => setInspect(null)}
              />
            )}
          </AnimatePresence>
          {spectator && <div className="spectator-chip">You left this match · watching</div>}
        </main>
        <section className="game-panel" aria-live="polite">
          <AnimatePresence mode="wait">
            <motion.div
              key={match.phase}
              className="game-panel-inner"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.25 }}
            >
              {panel}
            </motion.div>
          </AnimatePresence>
        </section>
      </div>

      <AnimatePresence>
        {showObjectivePick && (
          <ObjectivePick key="pick" match={match} onPick={(o) => send({ t: "objective", objective: o })} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {(showBriefing || missionOpen) && match.phase !== "objectives" && (
          <MissionCard
            key="mission"
            match={match}
            briefing={showBriefing}
            onClose={() => (showBriefing ? setBriefingClosed(true) : setMissionOpen(false))}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showEvent && (
          <EventReveal
            key={`ev-${match.round}`}
            event={match.event!}
            round={match.round}
            total={match.totalRounds}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function SpectatorNote() {
  return (
    <div className="side-card">
      <h3>Players are choosing actions</h3>
      <p className="muted">Everything resolves at once in the reveal.</p>
    </div>
  );
}

function NodeInfo({
  node,
  view,
  presence,
  onClose,
}: {
  node: NodeId;
  view: RoomView;
  presence: import("../../domain/types.ts").Presence;
  onClose: () => void;
}) {
  const match = view.match!;
  const f = FACILITIES[node]!;
  const state = controlOf(presence, node).kind;
  const ctl = controller(presence, node);
  const entries = Object.entries(presence[node] ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  const value = nodeValue(node, match.event);
  return (
    <motion.div
      className="node-info"
      initial={{ opacity: 0, y: 12, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ type: "spring", stiffness: 320, damping: 28 }}
      role="dialog"
      aria-label={f.name}
    >
      <button className="icon-btn icon-btn--sm node-info-close" onClick={onClose} aria-label="Close">
        ×
      </button>
      <span className="eyebrow">{node === CORE ? "Central node" : "Outer node"}</span>
      <h3>{f.name}</h3>
      <div className="node-info-meta">
        <span className="pill pill--gold">Worth {value} Influence</span>
        <span className="pill">
          {state === "neutral" ? "Neutral" : state === "contested" ? "Contested" : "Controlled"}
        </span>
      </div>
      {entries.length ? (
        <ul className="node-info-list">
          {entries.map(([pid, n]) => {
            const p = match.players.find((x) => x.id === pid);
            if (!p) return null;
            return (
              <li key={pid}>
                <Avatar color={p.color} emblem={p.emblem} size={24} />
                <span>{pid === view.you ? "You" : p.name}</span>
                <strong style={{ color: COLORS[p.color].deep }}>{n}</strong>
                {pid === ctl && <span className="pill pill--sm pill--green">controls</span>}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted tiny">No Presence here yet.</p>
      )}
      <p className="muted tiny">
        Connects to{" "}
        {neighbors(node)
          .map((n) => FACILITIES[n]!.name)
          .join(", ")}
        .
      </p>
    </motion.div>
  );
}
