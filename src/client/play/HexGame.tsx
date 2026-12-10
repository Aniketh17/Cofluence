/**
 * The match screen: shared 60-second planning with three order slots, then the resolved turn.
 *
 * The server is the only authority. This screen proposes orders and shows the server's answer:
 * the slots always display `view.match.me.orders` as the server stored them. Valid targets and
 * troop limits come from the same domain functions the server validates with, so a choice the
 * player can make here is a choice the server accepts.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  Crosshair,
  Crown,
  Sprout,
  Flag,
  Handshake,
  Lock,
  LogOut,
  MoveRight,
  Shield,
  ScrollText,
  Swords,
  TriangleAlert,
  Unlock,
  WifiOff,
  X,
} from "lucide-react";
import { CloudSun, Scale, Target, Users } from "lucide-react";
import { getLayout, orientLayout } from "../../domain/hex/layout.ts";
import {
  checkOrders,
  checkSingle,
  maxCount,
  sourceBudget,
  type Order,
  type SourceBudget,
  type OrderKind,
  type OrderSlots,
} from "../../domain/conquest/orders.ts";
import {
  CORE_OPENS_TURN,
  available,
  gateAccess,
  qualification,
  validTargets,
  type BoardState,
} from "../../domain/conquest/targets.ts";
import { jointTargetProblem, leadOf } from "../../domain/conquest/pacts.ts";
import { MISSIONS } from "../../domain/conquest/missions.ts";
import { matchStage, startsOvertimeBlock, STANDARD_TURNS } from "../../domain/conquest/stage.ts";
import type { ClientCommand } from "../../shared/protocol.ts";
import { MissionCard, PactPanel } from "./Diplomacy.tsx";
import { EventCard } from "./EventCard.tsx";
import { EVENTS, fortifyBonusFor, sideModifierFor } from "../../domain/conquest/events.ts";
import { FORTIFY_BONUS, fight } from "../../domain/conquest/resolve.ts";
import type { MatchView, RoomView, SeatView } from "../../shared/view.ts";
import { type MapArrow, type MapPin } from "../map/HexMap.tsx";
import { Board } from "../board3d/Board.tsx";
import { Avatar } from "../components/Avatar.tsx";
import { Btn, Modal, Ring } from "../components/ui.tsx";
import { SoundToggle } from "../components/SoundToggle.tsx";
import { FullscreenButton } from "../components/OrientationGate.tsx";
import { useRemaining } from "../lib/clock.ts";
import { sfx } from "../lib/sfx.ts";
import { pickLine } from "../lib/announcer.ts";
import { RoundBanner } from "./RoundBanner.tsx";
import {
  COMMAND_HINT,
  COMMAND_LABEL,
  battleOutlook,
  describeBattle,
  describeOrder,
  roman,
  seatStyle,
  tileName,
} from "./describe.ts";
import "./play.css";
import "./hud.css";

const COMMANDS: OrderKind[] = ["conquer", "attack", "fortify", "reinforce"];
const ICON: Record<OrderKind, typeof Flag> = {
  conquer: Flag,
  attack: Swords,
  fortify: Shield,
  reinforce: MoveRight,
};

interface Draft {
  kind: OrderKind;
  /** REINFORCE source, or an ATTACK/CONQUER source the player picked by hand. */
  from: number | null;
  to: number | null;
  count: number;
}

export function HexGame({
  view,
  send,
  onLeave,
}: {
  view: RoomView;
  send: (c: ClientCommand) => void;
  onLeave: () => void;
}) {
  const m = view.match!;
  const layout = useMemo(
    () => orientLayout(getLayout(m.players, m.boardVersion ?? 2), m.orientation),
    [m.players, m.orientation, m.boardVersion],
  );
  const board: BoardState = useMemo(
    () => ({ layout, territories: m.territories, turn: m.turn, event: m.event }),
    [layout, m.territories, m.turn, m.event],
  );
  const seats = useMemo(
    () => m.seats.map((s) => ({ ...seatStyle(s), faded: s.status === "departed" })),
    [m.seats],
  );
  const me = m.me;
  const mySeat = me?.seat ?? null;
  const gateMarks = useMemo(() => (mySeat === null ? null : gateAccess(board, mySeat)), [board, mySeat]);
  const slots: OrderSlots = useMemo(() => me?.orders ?? [null, null, null], [me?.orders]);
  const planning = m.phase === "planning" && me !== null && m.seats[me.seat]?.status === "active";
  const locked = !!me?.locked;
  const editable = planning && !locked;

  const [slot, setSlot] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmDraw, setConfirmDraw] = useState(false);
  const wide = useWide();
  /** The side panel: docked beside the map on wide screens, sliding over it on phones. */
  const [panel, setPanel] = useState<PanelId | null>(() =>
    typeof window !== "undefined" && window.matchMedia("(min-width: 1100px) and (min-height: 560px)").matches
      ? "core"
      : null,
  );
  const docked = wide && panel !== null;
  const stage = matchStage(m.turn);
  const openPanel = (p: PanelId) => {
    if (panel !== p) sfx.play("open");
    setPanel(p);
  };
  const playRef = useRef<HTMLDivElement>(null);
  const insets = useHudInsets(playRef, panel, docked);
  const togglePanel = (p: PanelId) => {
    sfx.play(panel === p ? "close" : "open");
    setPanel((cur) => (cur === p ? null : p));
  };
  // Wide screens show the turn report as soon as a turn resolves, then go back for planning.
  // The turn's outcome now appears in the round popup at the top (H-46); the full report stays one
  // tap away. A report left open goes back to the CORE panel when planning starts.
  useEffect(() => {
    if (!wide) return;
    if (m.phase === "planning") setPanel((cur) => (cur === "report" ? "core" : cur));
  }, [m.phase, m.turn, wide]);
  // Turn 1: the secret mission must be chosen, so its panel opens once on every screen.
  const missionShown = useRef(false);
  const mustChoose = !!me && me.mission.chosen === null && m.seats[me.seat]?.status === "active";
  useEffect(() => {
    if (mustChoose && !missionShown.current) {
      missionShown.current = true;
      setPanel("mission");
    }
  }, [mustChoose]);
  /** Partner seat while choosing a Pincer target on the map. */
  const [pactPick, setPactPick] = useState<number | null>(null);
  /** The Pincer lead chosen in the PACT panel (the proposer by default, G-7). */
  const [pactLead, setPactLead] = useState<number | null>(null);
  /** Why the last tapped territory can't take the chosen command (H-14: always explain a refusal). */
  const [refusal, setRefusal] = useState<string | null>(null);
  useEffect(() => setRefusal(null), [draft?.kind, draft?.from, draft?.to, slot]);

  // New turn or phase: reset the draft and start at the first slot. Keyed on the turn number and
  // phase alone: every server broadcast (another player placing or locking an order) delivers a new
  // view object, and keying on any object in it would wipe this player's half-made selection.
  const advanceFrom = useRef<number | null>(null);
  useEffect(() => {
    sfx.setScene("match");
    return () => sfx.setScene("menu");
  }, []);
  // Sound and narration for a new phase. Not on the first render (joining mid-turn is silent).
  const phaseKey = useRef(`${m.turn}|${m.phase}`);
  useEffect(() => {
    const key = `${m.turn}|${m.phase}`;
    if (phaseKey.current === key) return;
    phaseKey.current = key;
    if (m.phase === "planning") {
      sfx.play("phase");
      if (m.event && EVENTS[m.event]) {
        sfx.play("event");
        sfx.say(pickLine("event", { event: EVENTS[m.event]!.name }), 1);
      }
    }
  }, [m.turn, m.phase, m.event]);
  useEffect(() => {
    setDraft(null);
    setPactPick(null);
    setSlot(0);
    advanceFrom.current = null;
  }, [m.turn, m.phase]);

  // A confirmed order moves the selection to the next empty slot, once the server has accepted it
  // (a refused order stays in its slot so it can be fixed).
  useEffect(() => {
    const from = advanceFrom.current;
    if (from === null || !slots[from]) return;
    advanceFrom.current = null;
    const next = [1, 2, 3].map((d) => (from + d) % 3).find((i) => !slots[i]);
    if (next !== undefined) setSlot(next);
  }, [slots]);

  const remaining = useRemaining(m.phaseEndsAt);
  const total = m.phaseEndsAt - m.phaseStartedAt;
  const lastTick = useRef(0);
  const mapRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const s = Math.ceil(remaining / 1000);
    if (m.phase === "planning" && s <= 5 && s > 0 && s !== lastTick.current) {
      lastTick.current = s;
      sfx.play("tick");
    }
  }, [remaining, m.phase]);

  // ── candidates for the draft, from the same rules the server uses ──────────────────────────
  const withSlot = (o: Order): OrderSlots => {
    const next = slots.slice();
    next[slot] = o;
    return next;
  };
  const fits = (o: Order) => mySeat !== null && checkOrders(board, mySeat, withSlot(o)).ok;

  /** For a target, the best source the player owns next to it (most troops it can still send). */
  const bestSource = (
    kind: "conquer" | "attack",
    to: number,
    prefer?: number | null,
  ): { from: number; max: number } | null => {
    if (mySeat === null) return null;
    const options = layout.adjacency[to]!.filter((x) => m.territories[x]!.owner === mySeat);
    let best: { from: number; max: number } | null = null;
    for (const from of options) {
      const max =
        kind === "conquer"
          ? fits({ kind, from, to })
            ? 1
            : 0
          : maxCount(board, mySeat, slots, slot, { kind, from, to, count: 1 });
      if (max <= 0) continue;
      if (from === prefer) return { from, max };
      if (!best || max > best.max) best = { from, max };
    }
    return best;
  };

  const targets = useMemo(() => {
    if (!draft || mySeat === null || !editable) return null;
    const ids = new Set<number>();
    if (draft.kind === "fortify") {
      for (const id of validTargets(board, mySeat, "fortify"))
        if (fits({ kind: "fortify", at: id })) ids.add(id);
    } else if (draft.kind === "reinforce") {
      if (draft.from === null) {
        for (const id of validTargets(board, mySeat, "reinforce"))
          if (
            validTargets(board, mySeat, "reinforce", id).some(
              (to) => maxCount(board, mySeat, slots, slot, { kind: "reinforce", from: id, to, count: 1 }) > 0,
            )
          )
            ids.add(id);
      } else {
        for (const to of validTargets(board, mySeat, "reinforce", draft.from))
          if (maxCount(board, mySeat, slots, slot, { kind: "reinforce", from: draft.from, to, count: 1 }) > 0)
            ids.add(to);
      }
    } else {
      for (const id of validTargets(board, mySeat, draft.kind)) if (bestSource(draft.kind, id)) ids.add(id);
    }
    return ids;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.kind, draft?.from, board, mySeat, slots, slot, editable]);

  /** Valid Pincer targets while picking one, from the rules the server checks (§A7). */
  const pactCtx = () => ({
    board,
    turn: m.turn,
    players: m.players,
    active: m.seats.map((x) => x.status === "active"),
    ring: m.ring ?? m.seats.map((x) => x.status === "active"),
  });
  const pactTargets = useMemo(() => {
    if (pactPick === null || mySeat === null || !editable) return null;
    const ids = new Set<number>();
    for (const t of layout.tiles)
      if (jointTargetProblem(pactCtx(), mySeat, pactPick, t.id) === null) ids.add(t.id);
    return ids;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pactPick, board, mySeat, editable]);

  /** Starts an ATTACK aimed at a territory (the Pincer target), if one is possible. */
  const attackTarget = (to: number) => {
    if (!editable) return;
    setPactPick(null);
    const src = bestSource("attack", to);
    if (!src) {
      setDraft({ kind: "attack", from: null, to: null, count: 8 });
      setRefusal("You have no troops next to the target that can attack it.");
      return;
    }
    setDraft({ kind: "attack", from: src.from, to, count: src.max });
  };

  /** The order the draft describes right now, or null if it's incomplete. */
  const pending: Order | null = useMemo(() => {
    if (!draft || draft.to === null) return null;
    if (draft.kind === "fortify") return { kind: "fortify", at: draft.to };
    if (draft.kind === "reinforce")
      return draft.from === null
        ? null
        : { kind: "reinforce", from: draft.from, to: draft.to, count: draft.count };
    const src = bestSource(draft.kind, draft.to, draft.from);
    if (!src) return null;
    return draft.kind === "conquer"
      ? { kind: "conquer", from: src.from, to: draft.to }
      : { kind: "attack", from: src.from, to: draft.to, count: Math.min(draft.count, src.max) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, board, slots, slot]);

  const pendingMax = useMemo(() => {
    if (!pending || mySeat === null || (pending.kind !== "attack" && pending.kind !== "reinforce")) return 0;
    return maxCount(board, mySeat, slots, slot, pending);
  }, [pending, board, mySeat, slots, slot]);

  // ── interactions ────────────────────────────────────────────────────────────────────────────
  const pickCommand = (kind: OrderKind) => {
    if (!editable) return;
    sfx.play("select");
    setPactPick(null);
    setDraft({ kind, from: null, to: null, count: 8 });
    // A panel sliding over the map would hide the highlighted targets.
    if (!docked) setPanel(null);
  };

  /** The reason a tapped, non-highlighted territory can't take the current command. */
  const explain = (id: number): string => {
    if (mySeat === null || !draft) return "";
    const t = m.territories[id]!;
    let probe: Order;
    if (draft.kind === "fortify") probe = { kind: "fortify", at: id };
    else if (draft.kind === "reinforce") {
      if (draft.from === null) {
        if (t.owner !== mySeat) return "Troops can only move out of your own territory.";
        return "That territory has no troops it can move: one must always stay behind, and your other orders may already use the rest.";
      }
      probe = { kind: "reinforce", from: draft.from, to: id, count: 1 };
    } else {
      const own = layout.adjacency[id]!.find((n) => m.territories[n]!.owner === mySeat);
      if (own === undefined)
        return `${COMMAND_LABEL[draft.kind]} only reaches a territory next to one you own.`;
      probe =
        draft.kind === "conquer"
          ? { kind: "conquer", from: own, to: id }
          : { kind: "attack", from: own, to: id, count: 1 };
    }
    const single = checkSingle(board, mySeat, probe);
    if (single) return single;
    const set = checkOrders(board, mySeat, withSlot(probe));
    if (!set.ok) return set.reason;
    return "Your other orders already use the troops this would need.";
  };

  const onTileTap = (id: number) => {
    if (pactPick !== null && editable && mySeat !== null) {
      const why = jointTargetProblem(pactCtx(), mySeat, pactPick, id);
      if (why) {
        sfx.play("blocked");
        setRefusal(why);
        return;
      }
      sfx.play("select");
      send({ t: "pact", kind: "joint", to: pactPick, target: id, lead: pactLead ?? mySeat });
      setPactPick(null);
      setRefusal(null);
      return;
    }
    if (!draft || !editable || mySeat === null) return;
    const refuse = () => {
      sfx.play("blocked");
      setRefusal(explain(id));
    };
    if (draft.kind === "reinforce") {
      if (draft.from === null || id === draft.from) {
        if (targets?.has(id) && draft.from === null) {
          sfx.play("tap");
          setDraft({ ...draft, from: id, to: null });
        } else if (id === draft.from) setDraft({ ...draft, from: null, to: null });
        else refuse();
        return;
      }
      if (targets?.has(id)) {
        sfx.play("tap");
        const max = maxCount(board, mySeat, slots, slot, {
          kind: "reinforce",
          from: draft.from,
          to: id,
          count: 1,
        });
        setDraft({ ...draft, to: id, count: max });
      } else refuse();
      return;
    }
    if (targets?.has(id)) {
      sfx.play("tap");
      const src = draft.kind === "fortify" ? null : bestSource(draft.kind, id);
      setDraft({ ...draft, to: id, from: src?.from ?? null, count: src?.max ?? 1 });
      return;
    }
    // Tapping one of your own territories next to the chosen target switches the source.
    if (
      (draft.kind === "attack" || draft.kind === "conquer") &&
      draft.to !== null &&
      m.territories[id]!.owner === mySeat
    ) {
      const src = bestSource(draft.kind, draft.to, id);
      if (src && src.from === id) setDraft({ ...draft, from: id, count: src.max });
      else refuse();
      return;
    }
    refuse();
  };

  const confirm = () => {
    if (!pending || !fits(pending)) return;
    sfx.play(
      pending.kind === "fortify"
        ? "fortify"
        : pending.kind === "reinforce"
          ? "reinforce"
          : pending.kind === "attack"
            ? "attack"
            : "confirm",
    );
    send({ t: "order", slot, order: pending, turn: m.turn });
    setDraft(null);
    advanceFrom.current = slot;
  };

  const editSlot = (i: number) => {
    if (!editable) return;
    setSlot(i);
    advanceFrom.current = null;
    const o = slots[i];
    if (!o) return setDraft(null);
    if (o.kind === "fortify") setDraft({ kind: "fortify", from: null, to: o.at, count: 1 });
    else setDraft({ kind: o.kind, from: o.from, to: o.to, count: "count" in o ? o.count : 1 });
  };

  const clearSlot = (i: number) => {
    if (!editable) return;
    sfx.play("cancel");
    send({ t: "order", slot: i, order: null, turn: m.turn });
    if (i === slot) setDraft(null);
  };

  const toggleLock = () => {
    if (!planning) return;
    sfx.play(locked ? "unlock" : "lock");
    setDraft(null);
    send({ t: "lock", locked: !locked, turn: m.turn });
  };

  // Keyboard: C / A / F / R pick a command, 1–3 pick a slot, Enter confirms, Esc cancels, L locks.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || confirmLeave) return;
    const el = e.target as HTMLElement | null;
    if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
    const k = e.key.toLowerCase();
    const cmd = ({ c: "conquer", a: "attack", f: "fortify", r: "reinforce" } as const)[k as "c"];
    if (cmd && editable) pickCommand(cmd);
    else if (["1", "2", "3"].includes(k) && editable) editSlot(Number(k) - 1);
    else if (k === "escape" && pactPick !== null) setPactPick(null);
    else if (k === "escape" && draft) {
      sfx.play("cancel");
      setDraft(null);
    } else if (k === "escape" && panel && !docked) setPanel(null);
    else if (k === "enter" && pending && el?.tagName !== "BUTTON") confirm();
    else if (k === "l" && planning) toggleLock();
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // ── map decorations ─────────────────────────────────────────────────────────────────────────
  const resolving = m.phase !== "planning";
  const report = resolving ? m.lastReport : null;

  const pins: MapPin[] = [];
  const arrows: MapArrow[] = [];
  const myShields = new Set<number>();
  if (!resolving) {
    slots.forEach((o, i) => {
      if (!o) return;
      const label = String(i + 1);
      if (o.kind === "fortify") {
        myShields.add(o.at);
        pins.push({ id: o.at, text: label, tone: "fortify" });
      } else arrows.push({ from: o.from, to: o.to, tone: o.kind, label });
    });
    if (pending && pending.kind !== "fortify")
      arrows.push({ from: pending.from, to: pending.to, tone: pending.kind });
  } else if (report) {
    // The replay, in the order the engine resolves a turn: moves, then battles, then outcomes.
    const colorOf = (seat: number) => seats[seat]?.color;
    for (const r of report.reinforcements)
      arrows.push({
        from: r.from,
        to: r.to,
        tone: "reinforce",
        stage: 0,
        troops: r.count,
        color: colorOf(r.seat),
      });
    for (const b of report.battles) {
      const kind = layout.tiles[b.target]!.kind;
      for (const side of b.sides) {
        const pincer = side.seats.length > 1;
        side.from.forEach((from) => {
          const owner = m.territories[from]!.owner;
          const seat = owner !== null && side.seats.includes(owner) ? owner : side.seats[0]!;
          arrows.push({
            from,
            to: b.target,
            tone: "attack",
            color: colorOf(seat),
            stage: 1,
            troops: pincer || side.from.length > 1 ? undefined : side.sent,
          });
        });
        if (pincer) pins.push({ id: b.target, text: `Pincer ${side.strength}`, tone: "attack", stage: 1 });
      }
      const taken = b.captor !== null;
      pins.push({
        id: b.target,
        text: taken
          ? kind === "gate"
            ? "Gate taken"
            : kind === "core"
              ? "CORE taken"
              : "Taken"
          : kind === "core"
            ? "CORE held"
            : "Held",
        tone: taken ? "capture" : "hold",
        stage: 2,
      });
    }
    for (const c of report.conquests)
      pins.push({ id: c.target, text: c.winner !== null ? "New" : "Standoff", tone: "conquer", stage: 2 });
  }

  const marked = new Set<number>();
  if (draft?.kind === "reinforce" && draft.from !== null) marked.add(draft.from);
  if (pending && pending.kind !== "fortify") marked.add(pending.from);

  const lockedCount = m.seats.filter((s) => s.status === "active" && s.locked).length;
  const activeCount = m.seats.filter((s) => s.status === "active").length;
  const placed = slots.filter(Boolean).length;
  const incoming = me?.pacts.proposals.filter((p) => p.to === me.seat).length ?? 0;
  const needMission = !!me && m.seats[me.seat]?.status === "active" && me.mission.chosen === null;
  const drawAt = me?.drawAllowedFrom ?? 1;
  const canDraw = planning && !m.draw && m.turn >= drawAt;
  const tabBadge: Partial<Record<PanelId, string>> = {
    pacts: incoming ? String(incoming) : undefined,
    mission: needMission ? "!" : undefined,
    report: resolving ? "•" : undefined,
  };

  return (
    <div
      ref={playRef}
      className={`play hud${wide ? " is-wide" : " is-compact"}${docked ? " is-docked" : ""}`}
      style={insets.bottom ? ({ "--hud-cmd": `${insets.bottom}px` } as React.CSSProperties) : undefined}
    >
      <section className="play-map" ref={mapRef} aria-label="Game map">
        <Board
          layout={layout}
          territories={m.territories}
          seats={seats}
          fortified={resolving ? new Set(report?.fortified ?? []) : myShields}
          highlight={
            pactTargets
              ? { ids: pactTargets, tone: "attack" }
              : targets
                ? { ids: targets, tone: draft!.kind }
                : null
          }
          dimOthers={!!draft || pactTargets !== null}
          selected={draft?.to ?? null}
          marked={marked}
          pins={pins}
          arrows={arrows}
          coreHold={m.core.holder !== null ? { seat: m.core.holder, hold: m.core.hold } : null}
          gateMarks={gateMarks}
          onTileTap={onTileTap}
          cameraKey={`${view.code}.${m.players}.${m.orientation}`}
          insets={insets}
          tileLabel={(id) => {
            const t = m.territories[id]!;
            return `${tileName(layout, id, m.seats)}, ${t.owner === null ? "neutral" : (m.seats[t.owner]?.name ?? "")}, ${t.troops} troops`;
          }}
        />
      </section>

      <RoundBanner
        m={m}
        coreId={layout.coreId}
        onReport={() => openPanel("report")}
        shift={(insets.left - insets.right) / 2}
      />
      <header className="hud-top">
        <div className="brand brand--sm hud-brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="hud-brand__name">CONFLUENCE</span>
        </div>
        <div
          className={`hud-turn${stage.overtime ? " hud-turn--ot" : ""}`}
          aria-label={
            stage.overtime
              ? `Turn ${m.turn}, overtime ${stage.overtime}, turns ${stage.first} to ${stage.last}`
              : `Turn ${m.turn} of the ${STANDARD_TURNS}-turn standard match`
          }
          title={
            stage.overtime
              ? `Overtime ${roman(stage.overtime)}: turns ${roman(stage.first)}–${roman(stage.last)}. The rules don't change.`
              : `Standard match: turn ${m.turn} of ${STANDARD_TURNS}, then overtime in blocks of 5 until the CORE is won.`
          }
        >
          <span className="hud-turn__label">Turn</span>
          <b aria-hidden="true">{roman(m.turn)}</b>
          {stage.overtime ? (
            <span className="hud-ot" aria-hidden="true">
              OT {roman(stage.overtime)}
            </span>
          ) : (
            <span className="hud-turn__of" aria-hidden="true">
              /{roman(STANDARD_TURNS)}
            </span>
          )}
        </div>
        <div className={`play-phase play-phase--${m.phase}`}>
          <Ring
            fraction={total > 0 ? remaining / total : 0}
            size={32}
            stroke={4}
            color={
              m.phase === "planning" ? (remaining < 10000 ? "var(--danger)" : "var(--gold)") : "var(--sun)"
            }
          >
            {Math.ceil(remaining / 1000)}
          </Ring>
          <span className="hud-phase__label">
            {m.phase === "planning" ? "Planning" : m.phase === "resolution" ? "Resolving" : "Match over"}
          </span>
        </div>
        {m.core.holder !== null && m.seats[m.core.holder] && (
          <button
            type="button"
            className="hud-corechip"
            style={{ "--holder": seats[m.core.holder]?.color } as React.CSSProperties}
            onClick={() => openPanel("core")}
            aria-label={`CORE held by ${m.seats[m.core.holder]!.name}, Hold ${m.core.hold} of 3`}
            title={`${m.seats[m.core.holder]!.name} holds the CORE. Hold ${m.core.hold}/3: three turns wins.`}
          >
            <Avatar color={m.seats[m.core.holder]!.color} emblem={m.seats[m.core.holder]!.emblem} size={22} />
            <span className="hud-corechip__text">
              <Crown size={12} aria-hidden="true" />{" "}
              <span className="hud-corechip__name">{m.seats[m.core.holder]!.name}</span>
            </span>
            <span className="hud-corechip__hold" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <i key={i} className={i < m.core.hold ? "on" : ""} />
              ))}
            </span>
          </button>
        )}
        {(m.event || m.nextEvent) && (
          <button
            type="button"
            className="hud-event"
            onClick={() => openPanel("event")}
            title={resolving ? "Next turn's event" : "This turn's event"}
          >
            <CloudSun size={15} aria-hidden="true" />
            <span>
              {resolving && m.nextEvent ? "Next: " : ""}
              {EVENTS[(resolving ? m.nextEvent : m.event) ?? m.event!]?.name}
            </span>
          </button>
        )}
        <div className="hud-top__right">
          <span className="play-locks" title="Players who have locked their orders">
            <Lock size={14} /> {lockedCount}/{activeCount}
          </span>
          <button
            type="button"
            className="hud-icon"
            onClick={() => setConfirmDraw(true)}
            disabled={!canDraw}
            title={
              m.draw
                ? "A draw vote is open"
                : m.turn < drawAt
                  ? `You can propose a draw again on turn ${drawAt}`
                  : planning
                    ? "Propose a draw"
                    : "Draws can be proposed during planning"
            }
            aria-label="Propose a draw"
          >
            <Scale size={17} />
          </button>
          <FullscreenButton />
          <SoundToggle />
          <button
            type="button"
            className="hud-icon"
            onClick={() => setConfirmLeave(true)}
            aria-label="Leave match"
          >
            <LogOut size={17} />
          </button>
        </div>
      </header>

      {m.draw && <DrawBanner m={m} send={send} />}
      <OvertimeNotice turn={m.turn} planning={planning} hidden={!!m.draw} />

      {(pactPick !== null || draft) && editable && (
        <div className="play-hint hud-hint" role="status">
          {pactPick !== null ? (
            <>
              Tap a highlighted rival territory to strike together with {m.seats[pactPick]?.name}.
              {pactTargets && pactTargets.size === 0 && <b> No territory qualifies right now.</b>}
              <button type="button" className="hud-hint__x" onClick={() => setPactPick(null)}>
                Cancel
              </button>
            </>
          ) : draft ? (
            <>
              {draft.kind === "reinforce" && draft.from === null
                ? "Tap one of your highlighted territories to move troops from."
                : draft.to === null
                  ? `Tap a highlighted territory to ${COMMAND_LABEL[draft.kind].toLowerCase()}.`
                  : draft.kind === "attack" || draft.kind === "conquer"
                    ? "Tap another of your territories next to the target to send from there instead."
                    : null}
              {targets && targets.size === 0 && <b> No valid targets for this command right now.</b>}
              {!pending && (
                <button type="button" className="hud-hint__x" onClick={() => setDraft(null)}>
                  Cancel
                </button>
              )}
            </>
          ) : null}
          {refusal && (
            <span className="play-hint__why" role="alert">
              {refusal}
            </span>
          )}
        </div>
      )}

      <nav className="hud-tabs" aria-label="Panels">
        {PANELS.map((p) => {
          const I = p.icon;
          if (p.id === "report" && !m.lastReport) return null;
          return (
            <button
              key={p.id}
              type="button"
              className={`hud-tab${panel === p.id ? " is-on" : ""}`}
              aria-pressed={panel === p.id}
              aria-controls="hud-panel"
              onClick={() => togglePanel(p.id)}
              title={p.label}
            >
              <I size={19} aria-hidden="true" />
              <span className="hud-tab__label">{p.label}</span>
              {tabBadge[p.id] && <i className="hud-badge">{tabBadge[p.id]}</i>}
            </button>
          );
        })}
      </nav>

      <AnimatePresence>
        {panel && (
          <motion.aside
            key="panel"
            id="hud-panel"
            className="hud-panel"
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ duration: 0.18 }}
            aria-label={PANELS.find((p) => p.id === panel)?.label}
          >
            <div className="hud-panel__head">
              <h2>{PANELS.find((p) => p.id === panel)?.label}</h2>
              <button
                type="button"
                className="hud-icon"
                onClick={() => setPanel(null)}
                aria-label="Close panel"
              >
                <X size={18} />
              </button>
            </div>
            <div className="hud-panel__body">
              {panel === "event" && (
                <>
                  <EventCard m={m} />
                  {!m.event && !m.nextEvent && m.turn > 1 && <p className="muted">No event this turn.</p>}
                </>
              )}
              {panel === "report" &&
                (m.lastReport ? (
                  <TurnReportPanel m={m} layout={layout} />
                ) : (
                  <p className="muted">No turn has resolved yet.</p>
                ))}
              {panel === "mission" && (
                <>
                  <MissionCard m={m} send={send} />
                  {(!me || m.seats[me.seat]?.status !== "active") && <p className="muted">No mission.</p>}
                </>
              )}
              {panel === "pacts" && (
                <PactPanel
                  m={m}
                  layout={layout}
                  send={send}
                  editable={editable}
                  picking={pactPick}
                  onPickTarget={(p, lead) => {
                    setDraft(null);
                    setRefusal(null);
                    setPactPick(p);
                    setPactLead(lead ?? null);
                    if (p !== null && !docked) setPanel(null);
                  }}
                  onAttack={(to) => {
                    attackTarget(to);
                    if (!docked) setPanel(null);
                  }}
                />
              )}
              {panel === "core" && <CoreTracker m={m} board={board} you={mySeat} />}
              {panel === "players" && (
                <Roster seats={m.seats} you={mySeat} planning={m.phase === "planning"} truces={m.truces} />
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {draft && pending && editable && (
        <div className="hud-preview">
          <Preview
            order={pending}
            budget={
              pending.kind !== "fortify" && mySeat !== null
                ? sourceBudget(board, mySeat, slots, slot, pending.from)
                : null
            }
            max={pendingMax}
            m={m}
            layout={layout}
            onCount={(c) => setDraft({ ...draft, count: c })}
            onConfirm={confirm}
            onCancel={() => {
              sfx.play("cancel");
              setDraft(null);
            }}
          />
        </div>
      )}

      <footer className={`hud-command${editable && placed === 3 ? " is-complete" : ""}`} aria-label="Orders">
        {editable && placed === 3 && !draft && (
          <p className="hud-ready" role="status">
            All three orders placed. Review them, then lock.
          </p>
        )}
        <ol className="hud-slots" aria-label={`Your orders, ${placed} of 3 placed`}>
          {slots.map((o, i) => (
            <li
              key={i}
              className={`hud-slot${i === slot && editable && (placed < 3 || !!draft) ? " is-active" : ""}${o ? " is-filled" : ""}`}
              onClick={() => editSlot(i)}
              tabIndex={editable ? 0 : undefined}
              role={editable ? "button" : undefined}
              aria-label={`Order ${roman(i + 1)}: ${o ? describeOrder(o, layout, m.seats) : "empty"}`}
              title={o ? describeOrder(o, layout, m.seats) : "Empty: holds"}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  editSlot(i);
                }
              }}
            >
              <span className="hud-slot__n" aria-hidden="true">
                {roman(i + 1)}
              </span>
              {o ? (
                <>
                  <span className={`slot__icon tone-${o.kind}`} aria-hidden="true">
                    {(() => {
                      const I = ICON[o.kind];
                      return <I size={14} />;
                    })()}
                  </span>
                  <span className="hud-slot__text">{describeOrder(o, layout, m.seats)}</span>
                  {editable && (
                    <button
                      type="button"
                      className="slot__x"
                      aria-label={`Clear order ${i + 1}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        clearSlot(i);
                      }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </>
              ) : (
                <span className="hud-slot__text muted">{i === slot && editable ? "Choose" : "Holds"}</span>
              )}
            </li>
          ))}
        </ol>

        {planning ? (
          <>
            <div className="hud-commands" role="group" aria-label="Commands">
              {COMMANDS.map((k) => {
                const I = ICON[k];
                return (
                  <button
                    key={k}
                    type="button"
                    className={`cmd tone-${k}${draft?.kind === k ? " is-on" : ""}`}
                    onClick={() => pickCommand(k)}
                    disabled={!editable}
                    aria-keyshortcuts={k[0]!.toUpperCase()}
                    aria-pressed={draft?.kind === k}
                    title={COMMAND_HINT[k]}
                  >
                    <I size={18} aria-hidden="true" />
                    <span className="cmd__label">{COMMAND_LABEL[k]}</span>
                  </button>
                );
              })}
            </div>
            <Btn
              className={`btn hud-lock ${locked ? "btn--ghost" : "btn--primary"}`}
              sound={null}
              onClick={toggleLock}
              aria-label={locked ? "Unlock to change orders" : `Lock orders, ${placed} of 3 placed`}
            >
              {locked ? <Unlock size={18} /> : <Lock size={18} />}
              <span>{locked ? "Unlock" : "Lock"}</span>
            </Btn>
          </>
        ) : (
          <div className="hud-resolving">
            {me && m.seats[me.seat]?.status === "departed" ? (
              <span className="muted">You left this match.</span>
            ) : resolving ? (
              <>
                <span>
                  Turn {roman(m.turn)} resolved.{" "}
                  {startsOvertimeBlock(m.turn + 1)
                    ? `Overtime ${roman(matchStage(m.turn + 1).overtime)} starts next turn.`
                    : "The next turn starts shortly."}
                </span>
                {panel !== "report" && (
                  <button type="button" className="btn btn--sky btn--sm" onClick={() => openPanel("report")}>
                    <ScrollText size={16} /> Report
                  </button>
                )}
              </>
            ) : (
              <span className="muted">Waiting for the match…</span>
            )}
          </div>
        )}
      </footer>

      <Modal open={confirmDraw} label="Propose a draw" onClose={() => setConfirmDraw(false)}>
        <div className="closed-modal">
          <h2>Propose a draw?</h2>
          <p className="muted">
            Every active player must accept before this turn's planning ends. If anyone declines or doesn't
            answer, the match continues and you can propose again on turn {m.turn + 3}. An accepted draw ends
            the match with no winner.
          </p>
          <div className="row-gap">
            <Btn className="btn btn--ghost" onClick={() => setConfirmDraw(false)} autoFocus>
              Cancel
            </Btn>
            <Btn
              className="btn btn--primary"
              onClick={() => {
                send({ t: "draw", action: "propose" });
                setConfirmDraw(false);
              }}
            >
              <Scale size={18} /> Propose a draw
            </Btn>
          </div>
        </div>
      </Modal>

      <Modal open={confirmLeave} label="Leave match" onClose={() => setConfirmLeave(false)}>
        <div className="closed-modal">
          <h2>Forfeit the match?</h2>
          <p className="muted">
            Leaving now is a <b>forfeit</b>. You can't rejoin this match. Your territory becomes neutral and
            your Home Base is abandoned.
          </p>
          <div className="row-gap">
            <Btn className="btn btn--primary" onClick={() => setConfirmLeave(false)} autoFocus>
              Keep playing
            </Btn>
            <Btn className="btn btn--danger" onClick={onLeave}>
              <LogOut size={18} /> Forfeit and leave
            </Btn>
          </div>
        </div>
      </Modal>
    </div>
  );
}

type PanelId = "event" | "report" | "pacts" | "core" | "mission" | "players";
const PANELS: { id: PanelId; label: string; icon: typeof Flag }[] = [
  { id: "report", label: "Turn report", icon: ScrollText },
  { id: "event", label: "Event", icon: CloudSun },
  { id: "pacts", label: "PACTs", icon: Handshake },
  { id: "core", label: "CORE", icon: Crown },
  { id: "mission", label: "Mission", icon: Target },
  { id: "players", label: "Players", icon: Users },
];

/**
 * Screen space the floating HUD covers, measured from the DOM, so the map fits the board into the
 * rest. A panel that slides over the map (phones) is not counted: it is temporary.
 */
function useHudInsets(root: React.RefObject<HTMLDivElement | null>, panel: string | null, docked: boolean) {
  const [ins, setIns] = useState({ top: 0, right: 0, bottom: 0, left: 0 });
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      const r = (sel: string) => el.querySelector(sel)?.getBoundingClientRect() ?? null;
      const top = r(".hud-top");
      const cmd = r(".hud-command");
      const tabs = r(".hud-tabs");
      const pane = docked ? r(".hud-panel") : null;
      const right = Math.max(tabs ? box.right - tabs.left : 0, pane ? box.right - pane.left : 0);
      const next = {
        top: top ? Math.round(top.bottom - box.top) + 6 : 0,
        bottom: cmd ? Math.round(box.bottom - cmd.top) + 6 : 0,
        right: Math.round(right) + 4,
        left: 6,
      };
      setIns((p) =>
        p.top === next.top && p.bottom === next.bottom && p.right === next.right && p.left === next.left
          ? p
          : next,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.querySelectorAll(".hud-top, .hud-command, .hud-tabs").forEach((x) => ro.observe(x));
    const t = window.setTimeout(measure, 260); // after the panel's slide-in
    return () => {
      ro.disconnect();
      window.clearTimeout(t);
    };
  }, [root, panel, docked]);
  return ins;
}

/** Wide screens dock the side panel beside the map; phones slide it over the map. */
function useWide(): boolean {
  const q = "(min-width: 1100px) and (min-height: 560px)";
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

/** The open draw vote (FINAL LOCK §4): every active player must accept; one decline ends it. */
function DrawBanner({ m, send }: { m: MatchView; send: (c: ClientCommand) => void }) {
  const d = m.draw!;
  const active = m.seats.filter((s) => s.status === "active");
  const yes = active.filter((s) => d.votes[s.seat] === true).length;
  const mine = m.me ? d.votes[m.me.seat] : undefined;
  const proposer = m.seats[d.by]?.name ?? "A player";
  return (
    <div className="hud-draw" role="alertdialog" aria-label="Draw vote">
      <Scale size={18} aria-hidden="true" />
      <span>
        <b>{m.me?.seat === d.by ? "You" : proposer}</b> proposed a draw · {yes}/{active.length} accepted
      </span>
      {mine === null && m.phase === "planning" ? (
        <span className="row-gap">
          <Btn className="btn btn--green btn--sm" onClick={() => send({ t: "draw", action: "accept" })}>
            <Check size={16} /> Accept
          </Btn>
          <Btn className="btn btn--danger btn--sm" onClick={() => send({ t: "draw", action: "decline" })}>
            <X size={16} /> Decline
          </Btn>
        </span>
      ) : (
        <span className="muted tiny">
          {mine === true ? "Waiting for every player. No answer by the end of planning means no." : ""}
        </span>
      )}
    </div>
  );
}

/** Announces each overtime block on its first planning phase (turns 21, 26, 31, …). */
function OvertimeNotice({ turn, planning, hidden }: { turn: number; planning: boolean; hidden: boolean }) {
  const [closed, setClosed] = useState<number | null>(null);
  const show = planning && !hidden && startsOvertimeBlock(turn) && closed !== turn;
  useEffect(() => {
    if (!show) return;
    const t = window.setTimeout(() => setClosed(turn), 9000);
    return () => window.clearTimeout(t);
  }, [show, turn]);
  const s = matchStage(turn);
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="hud-hint hud-overtime"
          role="status"
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
        >
          <span className="hud-ot hud-ot--lg">OT {roman(s.overtime)}</span>
          <span>
            {s.overtime === 1 ? "The standard 20 turns are over. " : ""}
            <b>
              Overtime {roman(s.overtime)}: turns {roman(s.first)}–{roman(s.last)}.
            </b>{" "}
            Same rules, three orders each. Only the CORE wins, or a draw everyone accepts.
          </span>
          <button type="button" className="hud-hint__x" onClick={() => setClosed(turn)}>
            OK
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Preview({
  order,
  budget,
  max,
  m,
  layout,
  onCount,
  onConfirm,
  onCancel,
}: {
  order: Order;
  budget: SourceBudget | null;
  max: number;
  m: MatchView;
  layout: ReturnType<typeof getLayout>;
  onCount: (n: number) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const name = (id: number) => tileName(layout, id, m.seats);
  const box = useRef<HTMLDivElement>(null);
  // On a phone the preview opens below the map: bring it (and its Confirm button) on screen once.
  useEffect(() => {
    if (window.matchMedia("(max-width: 900px)").matches)
      box.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);
  let body: React.ReactNode;
  switch (order.kind) {
    case "fortify":
      body = (
        <p>
          <b>Fortify {name(order.at)}</b>: +{fortifyBonusFor(m.event, FORTIFY_BONUS)} defence this turn.
        </p>
      );
      break;
    case "conquer":
      body = (
        <p>
          <b>Conquer {name(order.to)}</b>:{" "}
          {m.event === "landRush"
            ? `it costs no troop this turn (${EVENTS.landRush.name}); 1 troop appears there.`
            : m.event === "frontierFever"
              ? `1 troop leaves ${name(order.from)} and 2 stand there (${EVENTS.frontierFever.name}).`
              : `1 troop moves in from ${name(order.from)}.`}{" "}
          If someone else conquers it at the same time, both are turned back.
        </p>
      );
      break;
    case "reinforce":
      body = (
        <p>
          <b>Move troops</b> from {name(order.from)} ({m.territories[order.from]!.troops}) to {name(order.to)}{" "}
          ({m.territories[order.to]!.troops}). They arrive before any battle.
        </p>
      );
      break;
    case "attack": {
      const t = m.territories[order.to]!;
      const o = battleOutlook(order.count, t.troops, m.event, order.to === layout.coreId);
      const guardian = order.to === layout.coreId && t.owner === null;
      body = (
        <>
          <p>
            <b>Attack {name(order.to)}</b> from {name(order.from)}.
          </p>
          <ul className="outlook">
            <li>{guardian ? `Against the guardian: ${o.open}` : `If not fortified: ${o.open}`}</li>
            {!guardian && <li>If fortified: {o.shielded}</li>}
            <li className="muted">
              Other players may attack the same territory; rival attacks never combine.
            </li>
          </ul>
        </>
      );
      break;
    }
  }
  const hasCount = order.kind === "attack" || order.kind === "reinforce";
  const free = budget ? (order.kind === "reinforce" ? budget.freeToMove : budget.freeToAttack) : 0;
  return (
    <motion.div ref={box} className="preview" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
      {body}
      {budget && order.kind !== "fortify" && (
        <p className="budget" aria-live="polite">
          <b>{name(order.from)}</b>: {budget.troops} troops
          {budget.incoming > 0 && ` + ${budget.incoming} arriving by your REINFORCE`}, 1 must stay
          {budget.committed > 0 && `, ${budget.committed} already used by your other orders`}.{" "}
          <b>{free} free</b>
          {order.kind === "reinforce" &&
            budget.incoming > 0 &&
            " (arriving troops can attack, but not move on)"}
          {order.kind === "reinforce" && max < free && `; the destination can take only ${max} more`}.
        </p>
      )}
      {hasCount && (
        <div className="stepper" role="group" aria-label="Troops">
          <button
            type="button"
            onClick={() => onCount(Math.max(1, order.count - 1))}
            disabled={order.count <= 1}
            aria-label="Fewer troops"
          >
            −
          </button>
          <span>
            <b>{order.count}</b> {order.count === 1 ? "troop" : "troops"} will leave{" "}
            <span className="muted">(max {max})</span>
          </span>
          <button
            type="button"
            onClick={() => onCount(Math.min(max, order.count + 1))}
            disabled={order.count >= max}
            aria-label="More troops"
          >
            +
          </button>
        </div>
      )}
      <div className="row-gap">
        <Btn className="btn btn--ghost btn--sm" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn
          className="btn btn--sky btn--sm"
          sound={null}
          onClick={onConfirm}
          disabled={hasCount && max === 0}
        >
          <Check size={16} /> Confirm order
        </Btn>
      </div>
    </motion.div>
  );
}

function TurnReportPanel({ m, layout }: { m: MatchView; layout: ReturnType<typeof getLayout> }) {
  const r = m.lastReport;
  const name = (id: number) => tileName(layout, id, m.seats);
  if (!r) return null;
  const mine = m.me ? r.dropped.filter((d) => d.seat === m.me!.seat) : [];
  const conquered = r.conquests.filter((c) => c.winner !== null);
  const standoffs = r.conquests.filter((c) => c.winner === null);
  return (
    <section className="card report">
      <h3>Turn {m.turn} results</h3>
      {r.event && (
        <p className="report-event">
          Event: <b>{EVENTS[r.event].name}</b>
        </p>
      )}
      {m.pendingEnd === "core" && m.core.holder !== null && (
        <p className="report-win" role="status">
          <Crown size={18} /> {m.seats[m.core.holder]?.name} held the CORE for 3 turns and wins the match!
        </p>
      )}
      <AnimatePresence>
        <ul className="report-list">
          {r.battles.map((b, i) => (
            <motion.li
              key={`b${i}`}
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.15 * i }}
            >
              <Swords size={14} /> {describeBattle(b, layout, m.seats)}
            </motion.li>
          ))}
          {conquered.length > 0 && (
            <li>
              <Flag size={14} /> {conquered.length} territor{conquered.length === 1 ? "y" : "ies"} conquered:{" "}
              {conquered.map((c) => `${m.seats[c.winner!]?.name} took ${name(c.target)}`).join("; ")}.
            </li>
          )}
          {standoffs.map((c, i) => (
            <li key={`s${i}`}>
              <Flag size={14} /> Standoff at {name(c.target)}:{" "}
              {c.seats.map((s) => m.seats[s]?.name).join(" and ")} both turned back.
            </li>
          ))}
          {r.fortified.length > 0 && (
            <li>
              <Shield size={14} /> {r.fortified.length} territor
              {r.fortified.length === 1 ? "y was" : "ies were"} fortified.
            </li>
          )}
          {r.reinforcements.length > 0 && (
            <li>
              <MoveRight size={14} /> {r.reinforcements.length} reinforcement
              {r.reinforcements.length === 1 ? "" : "s"} moved.
            </li>
          )}
          {r.battles.length === 0 && conquered.length === 0 && standoffs.length === 0 && (
            <li className="muted">A quiet turn: no battles.</li>
          )}
          {m.core.holder !== null && m.pendingEnd !== "core" && (
            <li>
              <Crosshair size={14} /> {m.seats[m.core.holder]?.name} holds the CORE: Hold {m.core.hold}/3.
            </li>
          )}
          {r.recovery.length > 0 && (
            <li>
              <Sprout size={14} /> Recovery growth (+{r.event === "harvest" ? 6 : 3} on the Home Base):{" "}
              {r.recovery.map((s) => m.seats[s]?.name).join(", ")}.
            </li>
          )}
          {r.rally.length > 0 && (
            <li>
              <Sprout size={14} /> {EVENTS.rallyCall.name}:{" "}
              {r.rally.map((x) => `${m.seats[x.seat]?.name} +${x.gain}`).join(", ")} on the Home Base.
            </li>
          )}
          {m.lastPacts?.joint.map((j, i) => {
            const lead = leadOf(j);
            const supporter = lead === j.proposer ? j.partner : j.proposer;
            return (
              <li key={`j${i}`}>
                <Handshake size={14} /> Pincer by {m.seats[lead]?.name} (lead) and {m.seats[supporter]?.name}{" "}
                on {name(j.target)}:{" "}
                {j.outcome === "captured"
                  ? `captured for ${m.seats[lead]?.name}. ${m.seats[supporter]?.name} gains +1 troop on their Home Base.`
                  : j.outcome === "failed"
                    ? "the combined attack failed."
                    : j.outcome === "both-missing"
                      ? "neither partner attacked."
                      : `${m.seats[j.outcome === "partner-missing" ? j.partner : j.proposer]?.name} didn't attack, so the other half fought alone, with no reward.`}
              </li>
            );
          })}
          {m.lastPacts?.betrayals.map((b, i) => (
            <li key={`t${i}`} className="warn">
              <TriangleAlert size={14} /> Betrayal: {m.seats[b.seat]?.name} attacked{" "}
              {m.seats[b.against]?.name} during their Truce: a public Betrayal marker for 3 turns.
            </li>
          ))}
          {m.me?.missionJustDone && m.me.mission.chosen && (
            <li className="report-mission">
              <ScrollText size={14} /> Secret mission complete: {MISSIONS[m.me.mission.chosen].name}! +3
              troops on your Home Base.
            </li>
          )}
          {mine.map((d, i) => (
            <li key={`d${i}`} className="warn">
              Your order {d.slot + 1} was dropped: {d.reason}
            </li>
          ))}
        </ul>
      </AnimatePresence>
      <p className="muted tiny">Territories grew their troops. The next planning turn starts shortly.</p>
    </section>
  );
}

function Roster({
  seats,
  you,
  planning,
  truces,
}: {
  seats: SeatView[];
  you: number | null;
  planning: boolean;
  truces: MatchView["truces"];
}) {
  const truceWith = (seat: number) =>
    truces
      .filter((t) => t.a === seat || t.b === seat)
      .map((t) => seats[t.a === seat ? t.b : t.a]?.name)
      .join(", ");
  const order = [...seats].sort(
    (a, b) =>
      Number(a.status === "departed") - Number(b.status === "departed") ||
      b.territories - a.territories ||
      b.troops - a.troops,
  );
  return (
    <section className="card roster-card">
      <h3>Players</h3>
      <div className="roster-head muted tiny" aria-hidden="true">
        <span />
        <span />
        <span>Land</span>
        <span>Troops</span>
        <span />
      </div>
      <ul className="roster-list">
        {order.map((s) => (
          <li key={s.seat} className={s.status === "departed" ? "is-gone" : ""}>
            <Avatar color={s.color} emblem={s.emblem} size={30} />
            <span className="roster-name">
              {s.name}
              {s.seat === you && <span className="muted"> (you)</span>}
              {truceWith(s.seat) && (
                <span className="tag-pact" title={`Truce with ${truceWith(s.seat)}`}>
                  <Handshake size={12} />
                  <span className="sr-only">Truce with {truceWith(s.seat)}</span>
                </span>
              )}
              {s.traitor && (
                <span className="tag-traitor" title="Broke a Truce: Betrayal marker">
                  <TriangleAlert size={12} />
                  <span className="sr-only">Betrayal marker</span>
                </span>
              )}
              {s.status === "departed" ? (
                <span className="muted tiny"> left</span>
              ) : !s.connected ? (
                <span className="tag-off">
                  <WifiOff size={12} /> reconnecting
                </span>
              ) : null}
            </span>
            <span className="roster-stat" title="Territories">
              <Flag size={12} /> {s.territories}
            </span>
            <span className="roster-stat" title="Total troops">
              {s.troops}
            </span>
            <span
              className={`roster-lock${planning && s.locked ? " on" : ""}`}
              title={s.locked ? "Locked" : "Planning"}
            >
              {planning && s.locked ? <Lock size={13} /> : <span className="dots" />}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The viewer's own path to a CORE assault, step by step (GATE_REDESIGN.md §A3): what is done and
 * what is missing, in the order a player works through it.
 */
function CoreChecklist({ m, board, you }: { m: MatchView; board: BoardState; you: number }) {
  const q = qualification(board, you);
  const access = gateAccess(board, you);
  const held = [...access.values()].some((a) => a === "open" || a === "cut");
  const open = q.gates;
  const armed = open.some((g) => available(board.territories[g]!) > 0);
  const own = board.layout.version !== 1;
  const items: [boolean, string][] = [
    [q.territories >= q.needed, `${q.territories}/${q.needed} territories (Gates count, the CORE doesn't)`],
    [held, own ? "Hold a Gate that isn't your own region's" : "Hold your Gate"],
    [open.length > 0, "That Gate is joined to your Home Base by your territory"],
    [armed, "The Gate has troops to send across its bridge"],
    [m.turn >= CORE_OPENS_TURN, `Turn ${CORE_OPENS_TURN} or later (now turn ${m.turn})`],
  ];
  return (
    <ul className="core-checklist" aria-label="Your CORE assault checklist">
      {items.map(([ok, text]) => (
        <li key={text} className={ok ? "ok" : ""}>
          <span aria-hidden="true">{ok ? "✓" : "○"}</span> {text}
        </li>
      ))}
    </ul>
  );
}

/** Public CORE tracker (SPEC §9): every player's progress to qualification, and the holder's Hold. */
/** The fewest troops a lone attack must send to take an unheld CORE with this guardian and event. */
function guardianNeed(guardian: number, event: MatchView["event"]): number {
  for (let send = 1; send <= 8; send++)
    if (fight(Math.max(0, send + sideModifierFor(event, true)), 0, guardian, 0, event).captured) return send;
  return 9;
}

function CoreTracker({ m, board, you }: { m: MatchView; board: BoardState; you: number | null }) {
  const guardian = m.territories[board.layout.coreId]!.troops;
  const needed = guardianNeed(guardian, m.event);
  const holder = m.core.holder;
  return (
    <section className="card core-card">
      <h3>
        <Crosshair size={16} /> The CORE
      </h3>
      {holder !== null ? (
        <p className="core-holder">
          <b>{m.seats[holder]?.name}</b> holds it: <b>Hold {m.core.hold}/3</b>
          <span className="hold-dots" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <i key={i} className={i < m.core.hold ? "on" : ""} />
            ))}
          </span>
        </p>
      ) : (
        <p className="muted tiny">
          Unheld. Its guardian has {guardian} troops, so an assault needs at least {needed}
          {m.event && guardianNeed(6, null) !== needed ? ` this turn (${EVENTS[m.event].name})` : ""}.
          {m.turn < CORE_OPENS_TURN && (
            <>
              {" "}
              <b className="core-closed">The CORE opens to attack on turn {CORE_OPENS_TURN}.</b>
            </>
          )}
        </p>
      )}
      {you !== null && holder !== you && <CoreChecklist m={m} board={board} you={you} />}
      <ul className="qual-list">
        {m.seats
          .filter((s) => s.status === "active")
          .map((s) => {
            const q = qualification(board, s.seat);
            return (
              <li key={s.seat} className={q.qualified ? "is-q" : ""}>
                <span className="roster-name">
                  {s.name}
                  {s.seat === you && <span className="muted"> (you)</span>}
                </span>
                <span className={q.territories >= q.needed ? "ok" : ""}>
                  {q.territories}/{q.needed}
                </span>
                <span
                  className={q.routeConnected ? "ok" : ""}
                  title="Unbroken route from Home Base to a Gate"
                >
                  {q.routeConnected ? "route ✓" : "no route"}
                </span>
                <span className="qual-flag">{q.qualified ? "Qualified" : ""}</span>
              </li>
            );
          })}
      </ul>
      <p className="muted tiny">
        Qualify with 9 territories and a captured Gate (never your own region's) joined to your Home Base,
        then attack from that Gate across its bridge (from turn {CORE_OPENS_TURN}). Hold the CORE for 3 turns
        while still qualified to win; losing qualification resets the Hold to 0.
      </p>
    </section>
  );
}
