/**
 * End-to-end multiplayer test against a running Worker (wrangler dev) with real WebSocket clients.
 * Proves what only a live server can: per-player privacy of orders, simultaneous submission and
 * locking, early resolution, the planning deadline, refused exploits, disconnect and reconnect,
 * departure, results and rematch. Every client here is a test harness driven by this script;
 * nothing in it is shipped as gameplay.
 *
 *   npm run e2e:server          (wrangler dev on :8788 with TIME_SCALE 0.08)
 *   npm run e2e                 (this script)
 */
import WebSocket from "ws";
import { COLORS, EMBLEM_IDS, type ColorId } from "../src/domain/constants.ts";
import { getLayout } from "../src/domain/hex/layout.ts";
import { checkOrders, maxCount, type Order, type OrderSlots } from "../src/domain/conquest/orders.ts";
import { validTargets, type BoardState } from "../src/domain/conquest/targets.ts";
import { PROTOCOL_VERSION } from "../src/shared/protocol.ts";
import type { MatchResults, RoomView } from "../src/shared/view.ts";

const BASE = process.argv[2] ?? "http://127.0.0.1:8788";
const WS_BASE = BASE.replace(/^http/, "ws");
const colors = Object.keys(COLORS) as ColorId[];
let failures = 0;
let checks = 0;
const ok = (cond: unknown, msg: string) => {
  checks++;
  if (cond) console.log(`  ✓ ${msg}`);
  else {
    failures++;
    console.log(`  ✗ ${msg}`);
  }
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Seat {
  name: string;
  code: string;
  playerId: string;
  token: string;
}

class Client {
  ws!: WebSocket;
  view: RoomView | null = null;
  raw: string[] = [];
  errors: string[] = [];
  results: MatchResults | null = null;
  closed: string | null = null;
  seq = Date.now() * 1000;
  seat: Seat;
  constructor(seat: Seat) {
    this.seat = seat;
  }
  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(`${WS_BASE}/api/rooms/${this.seat.code}/ws`);
      this.ws.on("open", () => {
        this.send({ t: "auth", token: this.seat.token });
        resolve();
      });
      this.ws.on("error", reject);
      this.ws.on("message", (d) => {
        const s = d.toString();
        if (s === "pong") return;
        this.raw.push(s);
        const m = JSON.parse(s);
        if (m.t === "state") this.view = m.view;
        if (m.t === "results") this.results = m.results;
        if (m.t === "error") this.errors.push(m.message);
        if (m.t === "closed") this.closed = m.reason;
      });
    });
  }
  send(cmd: Record<string, unknown>) {
    this.ws.send(JSON.stringify({ v: PROTOCOL_VERSION, seq: ++this.seq, ...cmd }));
  }
  get seatNo() {
    return this.view?.match?.me?.seat ?? -1;
  }
  async until(pred: (v: RoomView) => boolean, ms = 30000, label = "condition") {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (this.view && pred(this.view)) return this.view;
      await sleep(20);
    }
    throw new Error(`timeout waiting for ${label} (${this.seat.name})`);
  }
}

async function post(path: string, body: unknown) {
  const r = await fetch(BASE + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = (await r.json()) as Record<string, string>;
  if (!r.ok) throw new Error(`${path} → ${r.status} ${JSON.stringify(j)}`);
  return j;
}

const boardOf = (v: RoomView): BoardState => ({
  layout: getLayout(v.match!.players, v.match!.boardVersion),
  territories: v.match!.territories,
  turn: v.match!.turn,
  event: v.match!.event,
});

/** Up to three random orders that are legal together, chosen with the same rules the server uses. */
function pickOrders(v: RoomView, rnd: () => number): OrderSlots {
  const board = boardOf(v);
  const seat = v.match!.me!.seat;
  const slots: OrderSlots = [null, null, null];
  for (let slot = 0; slot < 3; slot++) {
    if (rnd() < 0.15) continue; // sometimes leave a slot empty
    const c: Order[] = [];
    for (const to of validTargets(board, seat, "conquer"))
      for (const from of board.layout.adjacency[to]!)
        if (board.territories[from]!.owner === seat) c.push({ kind: "conquer", from, to });
    for (const to of validTargets(board, seat, "attack"))
      for (const from of board.layout.adjacency[to]!)
        if (board.territories[from]!.owner === seat) {
          const max = maxCount(board, seat, slots, slot, { kind: "attack", from, to, count: 1 });
          if (max > 0) c.push({ kind: "attack", from, to, count: max });
        }
    for (const at of validTargets(board, seat, "fortify")) c.push({ kind: "fortify", at });
    for (const from of validTargets(board, seat, "reinforce"))
      for (const to of validTargets(board, seat, "reinforce", from)) {
        const max = maxCount(board, seat, slots, slot, { kind: "reinforce", from, to, count: 1 });
        if (max > 0) c.push({ kind: "reinforce", from, to, count: Math.max(1, Math.ceil(max * rnd())) });
      }
    const legal = c.filter((o) => {
      const next = slots.slice();
      next[slot] = o;
      return checkOrders(board, seat, next).ok;
    });
    if (legal.length) slots[slot] = legal[Math.floor(rnd() * legal.length)]!;
  }
  return slots;
}

/** A CONQUER from the Home Base into a neighbouring empty territory. */
type Conquer = Extract<Order, { kind: "conquer" }>;
function homeConquer(v: RoomView): Conquer | null {
  const board = boardOf(v);
  const seat = v.match!.me!.seat;
  const home = board.layout.homes[seat]!;
  const to = validTargets(board, seat, "conquer").find((t) => board.layout.adjacency[t]!.includes(home));
  return to === undefined ? null : { kind: "conquer", from: home, to };
}

async function playMatch(n: number, opts: { reconnect?: boolean; depart?: boolean }) {
  console.log(`\n▶ Match with ${n} players ${JSON.stringify(opts)}`);
  const seats: Seat[] = [];
  const host = await post("/api/rooms", { name: "Host", color: colors[0], emblem: EMBLEM_IDS[0] });
  seats.push({ name: "Host", code: host.code!, playerId: host.playerId!, token: host.token! });
  for (let i = 1; i < n; i++) {
    const j = await post(`/api/rooms/${host.code}/join`, {
      name: `P${i}`,
      color: colors[i],
      emblem: EMBLEM_IDS[i],
    });
    seats.push({ name: `P${i}`, code: host.code!, playerId: j.playerId!, token: j.token! });
  }
  const clients = seats.map((s) => new Client(s));
  for (const c of clients) await c.connect();
  for (const c of clients) await c.until((v) => v.members.length === n, 10000, "lobby full");
  ok(true, `${n} players joined room ${host.code}`);

  const bad = new Client({ ...seats[1]!, token: "x".repeat(43) });
  await bad.connect();
  await sleep(400);
  ok(bad.view === null, "a forged token gets no room state");
  bad.ws.close();

  clients[0]!.send({ t: "start" });
  await sleep(250);
  ok(clients[0]!.view!.stage === "lobby", "start is refused until everyone is ready");
  for (const c of clients.slice(1)) c.send({ t: "ready", ready: true });
  await clients[0]!.until((v) => v.members.filter((m) => !m.isHost).every((m) => m.ready), 5000, "ready");
  clients[0]!.send({ t: "start" });
  for (const c of clients) await c.until((v) => v.stage === "match" && !!v.match?.me, 5000, "match start");
  const m0 = clients[0]!.view!.match!;
  ok(
    m0.players === n && m0.seats.length === n && !("totalTurns" in m0) && m0.draw === null,
    `match started on the ${n}-player board, with no turn limit`,
  );
  ok(new Set(clients.map((c) => c.seatNo)).size === n, "every player has their own seat");
  const layout = getLayout(n);
  ok(
    clients.every((c) => {
      const t = c.view!.match!.territories[layout.homes[c.seatNo]!]!;
      return t.owner === c.seatNo && t.troops === 4;
    }),
    "every player starts on their Home Base with 4 troops",
  );
  ok(
    clients.every((c) => {
      const t = c.view!.match!.territories[layout.gates[c.seatNo]!]!;
      return t.owner === c.seatNo && t.troops === 2 && c.view!.match!.boardVersion === 2;
    }) && layout.gates.slice(n).every((g) => clients[0]!.view!.match!.territories[g]!.owner === null),
    "every player also starts with their own Gate (2 troops); Free Gates start neutral",
  );

  // ── Turn 1: placement, privacy, locking, refused edits, early resolution ─────────────────────
  const planned = new Map<Client, Conquer>();
  for (const c of clients) {
    const o = homeConquer(c.view!)!;
    planned.set(c, o);
    c.send({ t: "order", slot: 0, order: o });
  }
  for (const c of clients) await c.until((v) => v.match!.me!.orders[0] !== null, 3000, "order stored");
  ok(
    clients.every((c) => JSON.stringify(c.view!.match!.me!.orders[0]) === JSON.stringify(planned.get(c))),
    "each player's order is stored exactly as sent",
  );
  // edit: replace slot 0 with the same order, then clear and re-place: the server keeps the last
  clients[0]!.send({ t: "order", slot: 1, order: planned.get(clients[0]!) });
  await sleep(250);
  ok(
    clients[0]!.view!.match!.me!.orders[1] === null,
    "the same CONQUER twice in one turn is refused (duplicate order)",
  );
  clients[0]!.send({ t: "order", slot: 0, order: null });
  await clients[0]!.until((v) => v.match!.me!.orders[0] === null, 3000, "cleared");
  clients[0]!.send({ t: "order", slot: 0, order: planned.get(clients[0]!) });
  await clients[0]!.until((v) => v.match!.me!.orders[0] !== null, 3000, "re-placed");
  ok(true, "an order can be cleared and placed again");

  // exploits: troops that don't exist, someone else's territory, malformed slot
  const c0 = clients[0]!;
  const home0 = layout.homes[c0.seatNo]!;
  const errsBefore = c0.errors.length;
  c0.send({
    t: "order",
    slot: 1,
    order: { kind: "reinforce", from: home0, to: planned.get(c0)!.to, count: 8 },
  });
  c0.send({ t: "order", slot: 1, order: { kind: "fortify", at: layout.homes[clients[1]!.seatNo]! } });
  c0.send({ t: "order", slot: 3, order: { kind: "fortify", at: home0 } });
  c0.send({ t: "order", slot: 1, order: { kind: "attack", from: home0, to: 0, count: 99 } });
  await sleep(300);
  ok(
    c0.view!.match!.me!.orders[1] === null && c0.errors.length - errsBefore >= 4,
    "invalid, foreign and malformed orders are all refused",
  );

  // privacy: no view carries another player's orders
  await sleep(150);
  for (const c of clients) {
    const text = JSON.stringify(c.view);
    const leak = clients.some((o) => o !== c && text.includes(JSON.stringify(planned.get(o))));
    ok(!leak, `${c.seat.name} cannot see anyone else's orders during planning`);
  }
  ok(
    clients.every((c) => !clients.some((o) => o !== c && c.raw.join("\n").includes(o.seat.token))),
    "no client ever receives another player's session token",
  );

  // lock everyone but the last; the turn must wait
  for (const c of clients.slice(0, -1)) c.send({ t: "lock", locked: true });
  await clients[0]!.until(
    (v) => v.match!.seats.filter((s) => s.locked).length === n - 1,
    3000,
    "locks visible",
  );
  ok(clients[0]!.view!.match!.phase === "planning", "the turn waits while one player is still planning");
  ok(
    clients[n - 1]!.view!.match!.seats.filter((s) => s.locked).length === n - 1,
    "everyone can see who has locked (but not what they ordered)",
  );
  const locked = clients[0]!;
  locked.send({ t: "order", slot: 2, order: { kind: "fortify", at: planned.get(locked)!.to } });
  await sleep(250);
  ok(locked.view!.match!.me!.orders[2] === null, "a locked player cannot change orders");
  locked.send({ t: "lock", locked: false });
  await locked.until((v) => !v.match!.me!.locked, 3000, "unlock");
  ok(true, "a player can unlock during planning");
  locked.send({ t: "lock", locked: true });
  await locked.until((v) => v.match!.me!.locked, 3000, "relock");

  const deadline = clients[0]!.view!.match!.phaseEndsAt;
  const t0 = Date.now();
  clients[n - 1]!.send({ t: "lock", locked: true });
  await clients[0]!.until((v) => v.match!.phase === "resolution", 5000, "early resolution");
  ok(Date.now() - t0 < 1000 && Date.now() < deadline, "the turn resolves as soon as everyone has locked");
  const after = clients[0]!.view!.match!;
  ok(
    clients.every((c) => after.territories[planned.get(c)!.to]!.owner === c.seatNo),
    "every player's CONQUER landed and changed ownership",
  );
  ok(after.lastReport !== null && after.turn === 1, "the turn report is shared after resolution");
  for (const c of clients)
    await c.until((v) => v.match!.phase === "planning" && v.match!.turn === 2, 10000, "turn 2");
  ok(
    clients.every((c) => c.view!.match!.me!.orders.every((o) => o === null) && !c.view!.match!.me!.locked),
    "a new turn starts with empty, unlocked slots",
  );

  // ── Turn 2: simultaneous submission + deadline without locks ────────────────────────────────
  const rnd = mulberry(n * 101);
  for (const c of clients) {
    const slots = pickOrders(c.view!, rnd);
    slots.forEach((o, i) => o && c.send({ t: "order", slot: i, order: o }));
  }
  await sleep(200);
  const t2 = clients[0]!.view!.match!;
  ok(t2.phase === "planning" && t2.turn === 2, "nobody locked: the turn keeps waiting for the deadline");
  await clients[0]!.until(
    (v) => v.match!.turn === 3 && v.match!.phase === "planning",
    15000,
    "turn 3 via deadline",
  );
  ok(true, "the deadline resolves unlocked orders and the match moves on");

  // ── Disconnect / reconnect / departure, then random play to the end ─────────────────────────
  let reconnected = false;
  let departed = false;
  let drawTried = false;
  let drawCalled = false;
  while (true) {
    const v = await clients[0]!.until(
      (x) => x.stage !== "match" || x.match!.phase === "planning",
      20000,
      "planning",
    );
    if (v.stage !== "match") break;
    const turn = v.match!.turn;
    // Seat status from the host's up-to-date view: a departed client's own view is stale.
    const live = clients.filter(
      (c) =>
        c.view?.stage === "match" &&
        c.ws.readyState === WebSocket.OPEN &&
        v.match!.seats[c.seatNo]?.status === "active",
    );

    if (opts.reconnect && !reconnected && turn === 4) {
      reconnected = true;
      const c = clients[1]!;
      const seatBefore = c.seatNo;
      const o = pickOrders(c.view!, rnd).find(Boolean)!;
      c.send({ t: "order", slot: 0, order: o });
      await c.until((x) => x.match!.me!.orders[0] !== null, 3000, "pre-disconnect order");
      c.ws.terminate();
      await clients[0]!.until(
        (x) => x.match!.seats[seatBefore]!.connected === false,
        5000,
        "disconnect seen",
      );
      ok(true, "others see the disconnected player as reconnecting");
      // the connected players lock: the turn must not wait for the disconnected one
      for (const k of live.filter((k) => k !== c)) k.send({ t: "lock", locked: true });
      const r = await clients[0]!.until(
        (x) => x.match!.turn > turn || x.match!.phase === "resolution",
        5000,
        "resolve without them",
      );
      ok(
        r.match!.phase === "resolution" || r.match!.turn > turn,
        "a disconnected player doesn't hold up the turn",
      );
      c.view = null;
      await c.connect();
      await c.until((x) => x.stage !== "lobby" && !!x.match?.me, 5000, "rejoin");
      ok(
        c.view!.you === c.seat.playerId && c.seatNo === seatBefore,
        "reconnecting with the stored token restores the same seat",
      );
      ok(c.view!.match!.seats[seatBefore]!.connected, "the seat shows as connected again");
      continue;
    }
    if (opts.depart && !departed && turn === 5) {
      departed = true;
      const leaver = clients[n - 1]!;
      const seatL = leaver.seatNo;
      leaver.send({ t: "leave" });
      await clients[0]!.until(
        (x) => x.stage !== "match" || x.match!.seats[seatL]!.status === "departed",
        5000,
        "departure",
      );
      // a departed player cannot rejoin the match
      const back = new Client(leaver.seat);
      await back.connect();
      await sleep(400);
      ok(
        back.view === null && back.errors.some((e) => e.startsWith("You left this match")),
        "a departed player cannot rejoin the match (refused with SEAT_GONE)",
      );
      back.ws.close();
      const terr = clients[0]!.view!.match?.territories ?? [];
      ok(
        terr.every((t, id) => t.owner !== seatL || id === layout.homes[seatL]),
        "a departed player's land turns neutral; only the Home Base remains",
      );
      continue;
    }
    if (turn === 6 && !drawTried && live.length >= 2) {
      // FINAL LOCK §4: one decline rejects a draw; the match continues; the proposer waits 3 turns
      drawTried = true;
      const [p, q] = live as [Client, Client];
      p.send({ t: "draw", action: "propose" });
      await q.until((x) => !!x.match?.draw, 3000, "draw vote open");
      ok(
        live.every((c) => c.view!.match!.draw?.by === p.seatNo),
        "every player sees the draw proposal and who made it",
      );
      q.send({ t: "draw", action: "decline" });
      await p.until((x) => x.match?.draw === null, 3000, "draw declined");
      ok(p.view!.stage === "match", "one decline rejects the draw and the match continues");
      ok(
        p.view!.match!.me!.drawAllowedFrom === turn + 3,
        "after a rejected draw the proposer waits 3 turns to propose again",
      );
      p.send({ t: "draw", action: "propose" });
      await sleep(250);
      ok(p.view!.match!.draw === null, "a proposal during the cooldown is refused");
    }
    if (turn === 22 && !drawCalled) {
      // FINAL LOCK §1: no turn limit; the match only ends by the CORE, a draw, forfeit or departure
      drawCalled = true;
      ok(true, "the match continues past turns 12, 16 and 20 with no turn limit");
      const [p, ...rest] = live as Client[];
      p!.send({ t: "draw", action: "propose" });
      for (const c of rest) {
        await c.until((x) => x.stage !== "match" || !!x.match?.draw, 3000, "draw vote");
        c.send({ t: "draw", action: "accept" });
      }
      continue;
    }
    // simultaneous: every live client sends its orders and locks in the same tick
    for (const c of live) {
      const slots = pickOrders(c.view!, rnd);
      slots.forEach((o, i) => o && c.send({ t: "order", slot: i, order: o }));
      c.send({ t: "lock", locked: true });
    }
    await clients[0]!.until(
      (x) => x.stage !== "match" || x.match!.turn > turn || x.match!.phase !== "planning",
      15000,
      "resolution",
    );
    const dropped = clients[0]!.view!.match?.lastReport?.dropped.length ?? 0;
    if (turn === 3) ok(dropped === 0, "orders built from the shared rules are never dropped by the server");
  }

  const final = await clients[0]!.until((x) => x.stage === "results", 30000, "results");
  await sleep(300);
  const res = clients[0]!.results ?? final.results;
  ok(
    res &&
      res.standings.length === n &&
      ((res.endReason === "draw" && res.turnsPlayed === 22) || res.endReason === "core"),
    `match ended by ${res?.endReason} after ${res?.turnsPlayed} turns with ${res?.standings.length} standings`,
  );
  ok(
    res &&
      (res.endReason === "draw"
        ? res.standings.every((s) => !s.winner)
        : res.standings.filter((s) => s.winner).length === 1) &&
      !res.standings.some((s) => s.winner && s.departed) &&
      res.standings.every((s) => !("influence" in s) && !("rank" in s)),
    "a draw has no winner, a CORE win exactly one; no score or ranking is sent",
  );
  ok(
    !!res && Array.isArray(res.timeline) && res.timeline.some((e) => e.kind === "event"),
    "the results carry the public match timeline",
  );
  if (res?.endReason === "core")
    ok(
      res.core.hold === 3 && res.standings.find((s) => s.winner)!.seat === res.core.holder,
      "a CORE win means Hold 3/3",
    );
  ok(
    clients.every((c) =>
      c.raw.every((r) => !r.includes('"t":"state"') || !r.includes('"match":{') || r.includes('"core":{')),
    ),
    "every match view carries the public CORE tracker",
  );
  ok(res && res.board.length === layout.tiles.length, "results include the final board");
  {
    // SPEC §12: one public event per turn from turn 2, the same for everyone, never repeated; the next
    // one only with the turn report; the deck itself never sent to any client.
    const byTurn = new Map<number, Set<string>>();
    const next = new Map<number, Set<string>>();
    let leaked = false;
    for (const c of clients)
      for (const r of c.raw) {
        if (!r.includes('"t":"state"') || !r.includes('"match":{')) continue;
        if (/"events":\[/.test(r)) leaked = true;
        const v = JSON.parse(r) as { view?: RoomView };
        const mv = v.view?.match;
        if (!mv) continue;
        if (!byTurn.has(mv.turn)) byTurn.set(mv.turn, new Set());
        byTurn.get(mv.turn)!.add(String(mv.event));
        if (mv.phase === "planning" && mv.nextEvent !== null) leaked = true;
        if (mv.phase === "resolution") {
          if (!next.has(mv.turn)) next.set(mv.turn, new Set());
          next.get(mv.turn)!.add(String(mv.nextEvent));
        }
      }
    const per = [...byTurn.entries()].sort((x, y) => x[0] - y[0]);
    ok(
      per.every(([turn, set]) => set.size === 1 && (turn === 1) === set.has("null")),
      "every player sees the same event each turn, and none on turn 1",
    );
    const dealt = per.filter(([t]) => t >= 2).map(([, set]) => [...set][0]!);
    const cycle1 = dealt.slice(0, 19);
    ok(
      new Set(cycle1).size === cycle1.length && dealt.every((e, i) => i === 0 || e !== dealt[i - 1]),
      `no event repeats within a cycle of 19, nor twice in a row (${dealt.length} seen)`,
    );
    ok(
      per.every(([turn, set]) => turn >= 5 || (!set.has("coreTremor") && !set.has("sealedBridges"))),
      "Core Tremor and Sealed Bridges never appear before turn 5",
    );
    ok(
      [...next.entries()].every(([turn, set]) => {
        const shown = [...set].filter((x) => x !== "null");
        const actual = byTurn.get(turn + 1);
        return set.size === 1 && (!actual || shown.length === 0 || actual.has(shown[0]!));
      }),
      "the next event is revealed with the turn report, and it is the event that follows",
    );
    ok(!leaked, "the event deck is never sent, and the next event is never shown during planning");
  }
  {
    // H-22: one random orientation per match, the same in every view and in the results
    const seen = new Set<number>();
    for (const c of clients)
      for (const r of c.raw) {
        const m = /"orientation":(-?\d+(?:\.\d+)?)/.exec(r);
        if (m) seen.add(Number(m[1]));
      }
    const [o] = [...seen];
    ok(
      seen.size === 1 && Number.isInteger(o) && o! >= 0 && o! < 12 && res?.orientation === o,
      "every player sees the map in the same orientation (one of 12), kept in the results",
    );
  }
  if (opts.depart)
    ok(
      res && res.standings.find((s) => s.id === seats[n - 1]!.playerId)?.departed,
      "the departed player is marked in the standings",
    );

  const live = clients.filter((c) => c.view?.stage === "results");
  for (const c of live) c.send({ t: "rematch", yes: true });
  await clients[0]!.until((x) => x.stage === "lobby", 10000, "rematch lobby");
  ok(
    clients[0]!.view!.match === null && clients[0]!.view!.results === null,
    "rematch returns to the lobby with match data deleted",
  );
  for (const c of clients) {
    if (c.ws.readyState === WebSocket.OPEN) c.send({ t: "leave" });
    c.ws.close();
  }
}

/** Two players: one forfeits (by Leave, or by not returning within the grace period); the other wins. */
async function forfeitMatch(n: number, mode: "leave" | "timeout") {
  console.log(`\n▶ Forfeit with ${n} players by ${mode}`);
  const host = await post("/api/rooms", { name: "Host", color: colors[0], emblem: EMBLEM_IDS[0] });
  const seats: Seat[] = [{ name: "Host", code: host.code!, playerId: host.playerId!, token: host.token! }];
  for (let i = 1; i < n; i++) {
    const j = await post(`/api/rooms/${host.code}/join`, {
      name: `P${i}`,
      color: colors[i],
      emblem: EMBLEM_IDS[i],
    });
    seats.push({ name: `P${i}`, code: host.code!, playerId: j.playerId!, token: j.token! });
  }
  const clients = seats.map((x) => new Client(x));
  for (const c of clients) await c.connect();
  for (const c of clients) await c.until((v) => v.members.length === n, 10000, "lobby full");
  for (const c of clients.slice(1)) c.send({ t: "ready", ready: true });
  await clients[0]!.until((v) => v.members.filter((m) => !m.isHost).every((m) => m.ready), 5000, "ready");
  clients[0]!.send({ t: "start" });
  for (const c of clients) await c.until((v) => v.stage === "match" && !!v.match?.me, 5000, "start");
  const quitter = clients[n - 1]!;
  const stayers = clients.slice(0, -1);
  const seatQ = quitter.seatNo;
  if (mode === "leave") quitter.send({ t: "leave" });
  else quitter.ws.terminate();
  if (n === 2) {
    const v = await stayers[0]!.until((x) => x.stage === "results", 30000, "forfeit results");
    await sleep(300);
    const res = stayers[0]!.results ?? v.results;
    ok(res?.endReason === "forfeit", `${mode}: the match ends as a forfeit`);
    const w = res?.standings.find((x) => x.winner);
    ok(w?.id === stayers[0]!.seat.playerId, `${mode}: the remaining player wins by forfeit`);
    const q = res?.standings.find((x) => x.seat === seatQ);
    ok(q?.departed && !q.winner && q.territories === 0, `${mode}: the forfeiting player is marked as gone`);
  } else {
    await stayers[0]!.until((x) => x.match?.seats[seatQ]?.status === "departed", 30000, "departed");
    ok(stayers[0]!.view!.stage === "match", `${mode}: with ${n - 1} players left the match continues`);
    const t = stayers[0]!.view!.match!;
    ok(
      t.seats[seatQ]!.territories === 0 && t.seats[seatQ]!.troops === 0,
      `${mode}: an abandoned Home Base counts for nothing`,
    );
  }
  if (mode === "timeout") {
    const back = new Client(quitter.seat);
    await back.connect();
    await sleep(400);
    ok(
      back.view === null ||
        back.view.stage !== "match" ||
        back.view.match?.me === null ||
        back.closed !== null,
      "timeout: returning after the grace period does not restore the seat",
    );
    back.ws.close();
  }
  for (const c of clients) if (c.ws.readyState === WebSocket.OPEN) c.ws.close();
}

/** Secret missions and PACTs over real sockets: privacy, choice, proposals, a Truce, refusals. */
async function diplomacyMatch(n: number) {
  console.log(`\n▶ Missions and PACTs with ${n} players`);
  const host = await post("/api/rooms", { name: "Host", color: colors[0], emblem: EMBLEM_IDS[0] });
  const seats: Seat[] = [{ name: "Host", code: host.code!, playerId: host.playerId!, token: host.token! }];
  for (let i = 1; i < n; i++) {
    const j = await post(`/api/rooms/${host.code}/join`, {
      name: `P${i}`,
      color: colors[i],
      emblem: EMBLEM_IDS[i],
    });
    seats.push({ name: `P${i}`, code: host.code!, playerId: j.playerId!, token: j.token! });
  }
  const clients = seats.map((x) => new Client(x));
  for (const c of clients) await c.connect();
  for (const c of clients) await c.until((v) => v.members.length === n, 10000, "lobby full");
  for (const c of clients.slice(1)) c.send({ t: "ready", ready: true });
  await clients[0]!.until((v) => v.members.filter((m) => !m.isHost).every((m) => m.ready), 5000, "ready");
  clients[0]!.send({ t: "start" });
  for (const c of clients) await c.until((v) => v.stage === "match" && !!v.match?.me, 5000, "start");
  const [a, b, c3] = clients as [Client, Client, Client];

  // ── missions: dealt privately ───────────────────────────────────────────────────────────────
  ok(
    clients.every((c) => {
      const mm = c.view!.match!.me!.mission;
      return mm.offered.length === 2 && mm.chosen === null && mm.offered[0] !== mm.offered[1];
    }),
    "every player is dealt 2 different missions and has not chosen yet",
  );
  ok(
    clients.every((c) => (JSON.stringify(c.view).match(/"offered"/g) ?? []).length === 1),
    "a view holds only its own player's missions, never a rival's",
  );
  if (n === 2)
    ok(
      clients.every((c) => !c.view!.match!.me!.mission.offered.includes("diplomat")),
      "Diplomat is not dealt in a 2-player game",
    );
  a.send({ t: "mission", pick: 1 });
  await a.until((v) => v.match!.me!.mission.chosen !== null, 3000, "mission chosen");
  ok(
    a.view!.match!.me!.mission.chosen === a.view!.match!.me!.mission.offered[1],
    "a player chooses a mission",
  );
  a.send({ t: "mission", pick: 0 });
  await sleep(250);
  ok(a.errors.at(-1) === "Your mission is already chosen.", "the mission choice is final");

  // ── PACTs: a Truce proposal is private to the two players, its acceptance public ─────────────
  if (n >= 3) {
    const rawBefore = c3.raw.length;
    a.send({ t: "pact", kind: "truce", to: b.seatNo, target: null, lead: null });
    await b.until((v) => v.match!.me!.pacts.proposals.some((p) => p.to === b.seatNo), 3000, "truce offer");
    await sleep(200);
    ok(a.view!.match!.me!.pacts.proposals.length === 1, "the proposer sees their open proposal");
    ok(
      c3.view!.match!.me!.pacts.proposals.length === 0 &&
        !c3.raw.slice(rawBefore).some((r) => r.includes('"proposals":[{')),
      "a third player never sees a proposal between two others",
    );
    const id = b.view!.match!.me!.pacts.proposals[0]!.id;
    b.send({ t: "pactAnswer", id, accept: true });
    for (const c of clients) await c.until((v) => v.match!.truces.length === 1, 3000, "truce public");
    const t = c3.view!.match!.truces[0]!;
    ok(
      [t.a, t.b].sort().join() === [a.seatNo, b.seatNo].sort().join() && t.until === t.from + 1,
      "an accepted Truce is public to everyone and lasts 2 turns",
    );
    a.send({ t: "pact", kind: "truce", to: c3.seatNo, target: null, lead: null });
    await sleep(250);
    ok(a.errors.at(-1) === "You already made a Truce this turn.", "one Truce per player per turn");
    const L = getLayout(n);
    a.send({ t: "pact", kind: "joint", to: b.seatNo, target: L.coreId, lead: null });
    await sleep(250);
    ok(a.errors.at(-1) === "A Pincer can never target the CORE.", "a Pincer on the CORE is refused");
    a.send({ t: "pact", kind: "joint", to: b.seatNo, target: L.homes[c3.seatNo], lead: null });
    await sleep(250);
    ok(a.errors.at(-1) === "Home Bases can never be attacked.", "a Pincer on a Home Base is refused");
    const gateC = L.gates[c3.seatNo]!;
    a.send({ t: "pact", kind: "joint", to: b.seatNo, target: gateC, lead: c3.seatNo });
    await sleep(250);
    ok(a.errors.at(-1) === "The lead must be one of the two partners.", "a Pincer's lead must be a partner");
    a.send({ t: "pact", kind: "joint", to: b.seatNo, target: gateC, lead: b.seatNo });
    await sleep(250);
    const ringOf = (seat: number) => [(seat + n - 1) % n, (seat + 1) % n];
    const neighbours = ringOf(c3.seatNo).includes(a.seatNo) && ringOf(c3.seatNo).includes(b.seatNo);
    ok(
      a.errors.at(-1) ===
        (neighbours
          ? "You need your own territory next to the target, with troops to send."
          : "Only the target owner's two neighbours in the seating ring can form a Pincer against it."),
      "the server checks the seating ring and the real adjacency of a Pincer",
    );
  } else {
    a.send({ t: "pact", kind: "joint", to: b.seatNo, target: getLayout(2).gates[b.seatNo], lead: null });
    await sleep(250);
    ok(
      a.errors.at(-1) === "A Pincer needs at least three players in the match.",
      "a 2-player game has no Pincer",
    );
  }

  // ── end of turn 1: whoever didn't choose keeps the first mission; proposals expire ───────────
  for (const c of clients) c.send({ t: "lock", locked: true });
  for (const c of clients)
    await c.until((v) => v.match!.turn === 2 && v.match!.phase === "planning", 30000, "turn 2");
  ok(
    clients
      .slice(1)
      .every((c) => c.view!.match!.me!.mission.chosen === c.view!.match!.me!.mission.offered[0]),
    "a player who didn't choose by the end of turn 1 keeps the first mission",
  );
  ok(
    clients.every((c) => c.view!.match!.me!.pacts.proposals.length === 0),
    "unanswered proposals expire at the turn's end",
  );

  // ── results reveal every mission ─────────────────────────────────────────────────────────────
  for (const c of clients.slice(1)) c.send({ t: "leave" });
  await a.until((v) => v.stage === "results", 30000, "results");
  await sleep(300);
  const res = a.results ?? a.view!.results;
  ok(
    !!res && res.standings.every((r) => r.mission !== null && typeof r.missionDone === "boolean"),
    "the results reveal every player's mission",
  );
  for (const c of clients) if (c.ws.readyState === WebSocket.OPEN) c.ws.close();
}

function mulberry(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const health = await fetch(BASE + "/api/health").then((r) => r.json());
console.log("health", health);
await playMatch(2, {});
await playMatch(3, { reconnect: true });
await playMatch(4, { depart: true });
await playMatch(5, {});
await playMatch(6, { reconnect: true, depart: true });
await diplomacyMatch(2);
await diplomacyMatch(3);
await diplomacyMatch(5);
await forfeitMatch(2, "leave");
await forfeitMatch(2, "timeout");
await forfeitMatch(3, "leave");
await forfeitMatch(4, "timeout");
console.log(failures ? `\n${failures} of ${checks} check(s) FAILED` : `\nAll ${checks} e2e checks passed`);
process.exit(failures ? 1 : 0);
