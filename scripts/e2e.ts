/**
 * End-to-end multiplayer test against a running Worker (wrangler dev).
 * Plays complete matches with real WebSocket clients and checks the things only a live server can
 * prove: privacy of per-player views, reconnection, departure, results and rematch.
 *
 *   npx wrangler dev --port 8788 --var TIME_SCALE:0.08   (fast phases)
 *   node --experimental-strip-types scripts/e2e.ts http://127.0.0.1:8788
 */
import WebSocket from "ws";
import {
  expandTargets,
  shiftSources,
  shiftDestinations,
  fortifyNodes,
  disruptNodes,
  disruptTargets,
  expandAmount,
  checkAction,
} from "../src/domain/actions.ts";
import { COLORS, EMBLEM_IDS, type ColorId } from "../src/domain/constants.ts";
import type { ActionCommand } from "../src/domain/types.ts";
import type { RoomView } from "../src/shared/view.ts";

const BASE = process.argv[2] ?? "http://127.0.0.1:8788";
const WS_BASE = BASE.replace(/^http/, "ws");
const colors = Object.keys(COLORS) as ColorId[];
let failures = 0;
const ok = (cond: unknown, msg: string) => {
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
  results: unknown = null;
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
        if (m.t === "closed") this.closed = m.reason;
      });
    });
  }
  send(cmd: Record<string, unknown>) {
    this.ws.send(JSON.stringify({ v: 1, seq: ++this.seq, ...cmd }));
  }
  async until(pred: (v: RoomView) => boolean, ms = 30000, label = "condition") {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (this.view && pred(this.view)) return this.view;
      await sleep(40);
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

function pickAction(v: RoomView, rnd: () => number): ActionCommand | null {
  const m = v.match!;
  const me = m.players.find((p) => p.id === v.you)!;
  const ctx = { event: m.event, recovery: m.me!.recovery };
  const p = m.presence;
  const active = new Set(m.players.filter((x) => x.status === "active").map((x) => x.id));
  const c: ActionCommand[] = [];
  if (me.reserve >= expandAmount(m.event))
    for (const to of expandTargets(p, v.you, me.reserve, ctx)) c.push({ kind: "expand", to });
  for (const from of shiftSources(p, v.you, ctx))
    for (const to of shiftDestinations(p, v.you, from, ctx)) c.push({ kind: "shift", from, to, count: 1 });
  for (const node of disruptNodes(p, v.you))
    for (const target of disruptTargets(p, v.you, node))
      if (active.has(target)) c.push({ kind: "disrupt", node, target });
  for (const node of fortifyNodes(p, v.you)) c.push({ kind: "fortify", node });
  const legal = c.filter((a) => checkAction(p, v.you, me.reserve, a, ctx).ok);
  return legal.length ? legal[Math.floor(rnd() * legal.length)]! : null;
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
  ok(/^[A-Z2-9]{6}$/.test(host.code!), `room code ${host.code} is 6 chars from the safe alphabet`);
  const clients = seats.map((s) => new Client(s));
  for (const c of clients) await c.connect();
  for (const c of clients) await c.until((v) => v.members.length === n, 10000, "lobby full");
  ok(
    clients.every((c) => c.view!.stage === "lobby"),
    "everyone sees the lobby",
  );

  // a stranger cannot authenticate with a bad token
  const bad = new Client({ ...seats[1]!, token: "x".repeat(43) });
  await bad.connect();
  await sleep(500);
  ok(bad.view === null, "a forged token gets no room state");
  bad.ws.close();

  // host cannot start before everyone is ready
  clients[0]!.send({ t: "start" });
  await sleep(300);
  ok(clients[0]!.view!.stage === "lobby", "start is refused until all players are ready");
  for (const c of clients.slice(1)) c.send({ t: "ready", ready: true });
  await clients[0]!.until((v) => v.members.filter((m) => !m.isHost).every((m) => m.ready), 5000, "ready");
  clients[0]!.send({ t: "config", config: "quick" });
  await sleep(150);
  clients[0]!.send({ t: "start" });
  for (const c of clients) await c.until((v) => v.stage === "match", 5000, "match start");
  ok(true, "match started");

  // privacy: every view carries only its own secrets
  for (const c of clients) {
    const m = c.view!.match!;
    ok(
      m.me && m.me.objectiveOptions.length === 2,
      `${c.seat.name} sees exactly their own two objective options`,
    );
    const others = clients.filter((o) => o !== c);
    const text = c.raw.join("\n");
    ok(
      !others.some((o) => text.includes(o.seat.token)),
      `${c.seat.name} never receives another player's token`,
    );
    ok(
      !m.players.some((p) => "objective" in p || "objectiveOptions" in p),
      `${c.seat.name} sees no one else's objective`,
    );
  }
  for (const c of clients.slice(0, n - 1))
    c.send({ t: "objective", objective: c.view!.match!.me!.objectiveOptions[0] });
  // the last player times out → auto-pick
  const rnd = mulberry(7);
  let reconnected = false;
  let departed = false;
  let lastRound = 0;
  while (true) {
    const v = await clients[0]!.until(
      (x) =>
        x.stage !== "match" ||
        (x.match!.phase !== "objectives" && x.match!.phase !== "briefing" && x.match!.round > lastRound),
      120000,
      "next round",
    );
    if (v.stage !== "match") break;
    const round = v.match!.round;
    lastRound = round;
    // negotiation: host proposes a pact to P1 and P1 accepts
    await clients[0]!.until(
      (x) => x.stage !== "match" || x.match!.phase === "negotiation",
      30000,
      "negotiation",
    );
    if (clients[0]!.view!.stage !== "match") break;
    if (round === 1 && n >= 3) {
      clients[0]!.send({ t: "pact.propose", to: seats[1]!.playerId, node: 8 });
      await clients[1]!.until(
        (x) => x.match!.proposals.some((p) => p.status === "pending"),
        5000,
        "proposal",
      );
      ok(!clients[2]!.view!.match!.proposals.length, "a third player cannot see a private PACT proposal");
      const pr = clients[1]!.view!.match!.proposals.find((p) => p.status === "pending")!;
      clients[1]!.send({ t: "pact.respond", id: pr.id, accept: true });
      await clients[2]!.until((x) => x.match!.pacts.length === 1, 5000, "pact public");
      ok(true, "accepted PACT becomes public to everyone");
    }
    await clients[0]!.until((x) => x.stage !== "match" || x.match!.phase === "actions", 30000, "actions");
    if (clients[0]!.view!.stage !== "match") break;
    const acting = clients.filter(
      (c) => c.view!.match?.players.find((p) => p.id === c.view!.you)?.status === "active",
    );
    const sent = new Map<Client, string>();
    acting.forEach((c, i) => {
      const a = pickAction(c.view!, rnd);
      if (!a) return;
      sent.set(c, JSON.stringify(a));
      c.send({ t: "action", action: a });
      if (i < acting.length - 1) c.send({ t: "lock", locked: true });
    });
    await sleep(250);
    if (round === 1) {
      // the last player has not locked yet, so the phase is still "actions": nothing may leak
      for (const c of acting) {
        if (c.view!.match!.phase !== "actions") continue;
        const txt = JSON.stringify(c.view);
        const leaked = [...sent].some(([o, a]) => o !== c && txt.includes(a) && sent.get(c) !== a);
        ok(!leaked, `${c.seat.name} cannot see others' chosen actions before reveal`);
        ok(
          c.view!.match!.me?.action?.action !== undefined || !sent.has(c),
          `${c.seat.name} sees their own pending action`,
        );
      }
    }
    acting[acting.length - 1]?.send({ t: "lock", locked: true });
    if (opts.reconnect && !reconnected && round === 2) {
      reconnected = true;
      const c = clients[1]!;
      c.ws.terminate();
      await sleep(400);
      await clients[0]!.until(
        (x) => x.match?.players.find((p) => p.id === c.seat.playerId)?.connected === false,
        5000,
        "disconnect seen",
      );
      ok(true, "others see the disconnected player");
      c.view = null;
      await c.connect();
      await c.until((x) => x.stage !== "lobby", 5000, "rejoin");
      ok(c.view!.you === c.seat.playerId, "reconnecting with the stored token restores the same seat");
    }
    if (opts.depart && !departed && round === 2) {
      departed = true;
      clients[n - 1]!.send({ t: "leave" });
      await clients[0]!.until(
        (x) =>
          x.stage !== "match" ||
          x.match!.players.find((p) => p.id === seats[n - 1]!.playerId)?.status === "departed",
        5000,
        "departure",
      );
      const pres = clients[0]!.view!.match?.presence ?? [];
      ok(
        pres.every((cell) => !(seats[n - 1]!.playerId in cell) || cell[seats[n - 1]!.playerId] === 0),
        "a departed player's Presence leaves the board",
      );
    }
  }
  const final = await clients[0]!.until((x) => x.stage === "results", 30000, "results");
  ok(final.stage === "results", "match ends on the results screen");
  await sleep(300);
  const res = (clients[0]!.results ?? final.results) as {
    players: { objective: string | null }[];
    winners: string[];
  } | null;
  ok(
    res && res.players.every((p) => p.objective),
    "objectives (incl. timed-out auto-picks) are revealed in results",
  );
  ok(res && res.winners.length >= 1, `winner(s): ${res?.winners.length}`);
  // rematch: everyone votes yes → back to lobby
  const live = clients.filter((c) => c.view?.stage === "results");
  for (const c of live) c.send({ t: "rematch", yes: true });
  await clients[0]!.until((x) => x.stage === "lobby", 10000, "rematch lobby");
  ok(
    clients[0]!.view!.match === null && clients[0]!.view!.results === null,
    "rematch returns to the lobby with match data deleted",
  );
  for (const c of clients) {
    c.send({ t: "leave" });
    c.ws.close();
  }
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
await playMatch(3, { reconnect: true });
await playMatch(4, { depart: true });
await playMatch(2, {});
console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll e2e checks passed");
process.exit(failures ? 1 : 0);
