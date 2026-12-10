import { DurableObject } from "cloudflare:workers";
import {
  COLOR_IDS,
  GRACE_MS,
  factionEmblem,
  MAX_PLAYERS,
  MIN_PLAYERS,
  REMATCH_MS,
  ROOM_IDLE_EXPIRY_MS,
  type ColorId,
  type EmblemId,
} from "../domain/constants.ts";
import {
  advance,
  boardOf,
  answerPact,
  chooseMission,
  createGame,
  depart,
  maybeResolveEarly,
  proposePact,
  setLocked,
  setOrder,
  seatStats,
  proposeDraw,
  voteDraw,
  pincerReadiness,
  turnRing,
  versionOf,
  withdrawPact,
  type GameState,
  type Result,
  currentEvent,
  nextEvent,
} from "../domain/conquest/game.ts";
import {
  PROTOCOL_VERSION,
  parseClientMessage,
  type ClientEnvelope,
  type IdentityInput,
  type RoomInfo,
  type ServerMessage,
} from "../shared/protocol.ts";
import type { MatchResults, MatchView, PlayerId, RoomView } from "../shared/view.ts";
import { missionProgress } from "../domain/conquest/missions.ts";
import { qualification, routeWithin, territoryCount } from "../domain/conquest/targets.ts";
import { markedTraitors, truceInForce } from "../domain/conquest/pacts.ts";
import { ORIENTATIONS } from "../domain/hex/layout.ts";

/** A running match: the pure game state plus which player sits in which seat. */
interface RoomMatch {
  game: GameState;
  /** seatIds[seat] = player id. Seats are shuffled at start; the board layout is fixed per count. */
  seatIds: PlayerId[];
  /** How the map is drawn for this match (H-22): presentation only, never read by the rules. */
  orientation?: number;
}
import { registryStub, type Env } from "./env.ts";

interface Member {
  id: PlayerId;
  tokenHash: string;
  name: string;
  color: ColorId;
  emblem: EmblemId;
  ready: boolean;
  joinedAt: number;
  graceUntil: number | null;
  lastSeq: number;
  departed: boolean;
}

interface RoomState {
  v: 4;
  code: string;
  createdAt: number;
  lastActivity: number;
  timeScale: number;
  hostId: PlayerId;
  members: Member[];
  stage: "lobby" | "match" | "results";
  match: RoomMatch | null;
  rematch: { endsAt: number; votes: Record<PlayerId, boolean> } | null;
}

interface Attachment {
  pid: PlayerId | null;
}

export type JoinResult =
  | { ok: true; playerId: PlayerId; token: string; color: ColorId; emblem: EmblemId; seats: number }
  | { ok: false; error: string; message: string };

const enc = new TextEncoder();
async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const randomHex = (bytes: number) =>
  [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");

/**
 * One Room Durable Object per room code. Authoritative for lobby, match, timers and rematch.
 * - WebSockets use the Hibernation API (ctx.acceptWebSocket); per-socket data lives in attachments.
 * - All critical state is one JSON row in this object's SQLite storage, written after every change,
 *   and reloaded in the constructor after hibernation/eviction.
 * - Phase deadlines are driven by a single Durable Object alarm; `advance()` is idempotent.
 * - When the room closes, storage is explicitly deleted (deleteAlarm + deleteAll).
 */
export class RoomObject extends DurableObject<Env> {
  private state: RoomState | null = null;
  /** Results of the just-finished match: memory only, never persisted (no match history). */
  private results: MatchResults | null = null;
  private quickAt = new Map<PlayerId, number>();
  private msgBudget = new Map<WebSocket, { n: number; reset: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    this.load();
  }

  // ───────────── persistence ─────────────
  private ensureTable() {
    this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
  }
  private load() {
    this.ensureTable();
    const row = this.ctx.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'room'").toArray()[0];
    const parsed = row ? (JSON.parse(row.v) as RoomState) : null;
    // A room stored by the old nine-node build can't be resumed by this one.
    this.state = parsed && parsed.v === 4 ? parsed : null;
    // Members stored before the factions existed get a free faction (their match keeps its board).
    if (this.state)
      for (const m of this.state.members)
        if (!COLOR_IDS.includes(m.color)) {
          const used = this.state.members.filter((x) => x !== m && !x.departed).map((x) => x.color);
          m.color = COLOR_IDS.find((c) => !used.includes(c)) ?? COLOR_IDS[0]!;
          m.emblem = factionEmblem(m.color);
        }
  }
  private save() {
    if (!this.state) return;
    this.ensureTable();
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO kv (k, v) VALUES ('room', ?)",
      JSON.stringify(this.state),
    );
  }

  // ───────────── RPC from the Worker ─────────────
  async init(code: string, timeScale: number): Promise<boolean> {
    if (this.state) return false;
    const now = Date.now();
    this.state = {
      v: 4,
      code,
      createdAt: now,
      lastActivity: now,
      timeScale,
      hostId: "",
      members: [],
      stage: "lobby",
      match: null,
      rematch: null,
    };
    this.save();
    await this.schedule();
    return true;
  }

  info(code: string): RoomInfo {
    const s = this.state;
    if (!s)
      return {
        code,
        exists: false,
        stage: "lobby",
        players: 0,
        maxPlayers: MAX_PLAYERS,
        takenColors: [],
        takenEmblems: [],
        takenNames: [],
        joinable: false,
      };
    const live = s.members.filter((m) => !m.departed);
    return {
      code: s.code,
      exists: true,
      stage: s.stage,
      players: live.length,
      maxPlayers: MAX_PLAYERS,
      takenColors: live.map((m) => m.color),
      takenEmblems: live.map((m) => m.emblem),
      takenNames: live.map((m) => m.name),
      joinable: s.stage === "lobby" && live.length < MAX_PLAYERS,
    };
  }

  async join(input: IdentityInput): Promise<JoinResult> {
    const s = this.state;
    if (!s) return { ok: false, error: "ROOM_NOT_FOUND", message: "That room doesn't exist or has closed." };
    if (s.stage !== "lobby")
      return {
        ok: false,
        error: "IN_PROGRESS",
        message: "That room is in a match. Ask the host to invite you after it ends.",
      };
    const live = s.members.filter((m) => !m.departed);
    if (live.length >= MAX_PLAYERS)
      return { ok: false, error: "ROOM_FULL", message: `That room is full (${MAX_PLAYERS} players).` };
    if (live.some((m) => m.name.toLowerCase() === input.name.toLowerCase()))
      return { ok: false, error: "NAME_TAKEN", message: "Someone in this room already has that name." };
    // One unique faction per player (G-11); its emblem is fixed. A taken faction gets the first free one.
    const color = live.some((m) => m.color === input.color)
      ? COLOR_IDS.find((c) => !live.some((m) => m.color === c))!
      : input.color;
    const emblem = factionEmblem(color);
    const token = randomHex(32);
    const id = `p${randomHex(6)}`;
    const now = Date.now();
    s.members.push({
      id,
      tokenHash: await sha256(token),
      name: input.name,
      color,
      emblem,
      ready: false,
      joinedAt: now,
      // a fresh member has not connected its socket yet: give it the grace window to do so
      graceUntil: now + GRACE_MS,
      lastSeq: 0,
      departed: false,
    });
    if (!s.hostId) s.hostId = id;
    s.lastActivity = now;
    this.save();
    this.broadcast();
    await this.schedule();
    return { ok: true, playerId: id, token, color, emblem, seats: this.seatCount() };
  }

  // ───────────── WebSocket lifecycle ─────────────
  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket")
      return new Response("Expected WebSocket", { status: 426 });
    if (!this.state) return new Response("Room not found", { status: 404 });
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ pid: null } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (!this.allowMessage(ws)) return;
    const msg = parseClientMessage(typeof raw === "string" ? raw : "");
    if (!msg) return this.send(ws, { v: PROTOCOL_VERSION, t: "error", message: "Invalid message." });
    const att = (ws.deserializeAttachment() ?? { pid: null }) as Attachment;
    if (msg.t === "auth") return this.auth(ws, msg.token);
    if (!att.pid)
      return this.send(ws, { v: PROTOCOL_VERSION, t: "error", message: "Not authenticated.", code: "AUTH" });
    await this.handle(ws, att.pid, msg);
  }

  override async webSocketClose(ws: WebSocket) {
    await this.onSocketGone(ws);
  }
  override async webSocketError(ws: WebSocket) {
    await this.onSocketGone(ws);
  }

  private async onSocketGone(ws: WebSocket) {
    this.msgBudget.delete(ws);
    const att = ws.deserializeAttachment() as Attachment | null;
    const s = this.state;
    if (!s || !att?.pid) return;
    const m = s.members.find((x) => x.id === att.pid);
    if (!m || m.departed) return;
    if (this.socketsFor(m.id, ws).length > 0) return;
    // APPROVED: two-minute reconnection grace; the seat stays reserved meanwhile.
    m.graceUntil = Date.now() + Math.round(GRACE_MS * s.timeScale); // TIME_SCALE is 1 in production
    this.resolveIfAllLocked(Date.now());
    this.save();
    this.broadcast();
    await this.schedule();
  }

  private async auth(ws: WebSocket, token: string) {
    const s = this.state;
    if (!s) return this.closeWith(ws, "This room has closed.");
    const hash = await sha256(token);
    const m = s.members.find((x) => x.tokenHash === hash);
    if (!m) return this.closeWith(ws, "Your seat in this room is no longer available.", "SEAT_GONE");
    if (m.departed)
      return this.closeWith(ws, "You left this match. You can rejoin the room after it ends.", "SEAT_GONE");
    // one live socket per player: replace older tabs/connections
    for (const other of this.socketsFor(m.id)) {
      if (other !== ws) {
        other.serializeAttachment({ pid: null } satisfies Attachment);
        try {
          other.close(4000, "Opened in another tab");
        } catch {
          /* already closed */
        }
      }
    }
    ws.serializeAttachment({ pid: m.id } satisfies Attachment);
    m.graceUntil = null;
    s.lastActivity = Date.now();
    this.save();
    this.broadcast();
    if (this.results && s.stage === "results")
      this.send(ws, { v: PROTOCOL_VERSION, t: "results", results: this.results });
    await this.schedule();
  }

  private allowMessage(ws: WebSocket): boolean {
    const now = Date.now();
    const b = this.msgBudget.get(ws);
    if (!b || b.reset < now) {
      this.msgBudget.set(ws, { n: 1, reset: now + 5000 });
      return true;
    }
    b.n++;
    return b.n <= 60;
  }

  // ───────────── commands ─────────────
  private async handle(ws: WebSocket, pid: PlayerId, msg: ClientEnvelope) {
    const s = this.state!;
    const m = s.members.find((x) => x.id === pid);
    if (!m || m.departed) return this.closeWith(ws, "You are no longer in this room.", "SEAT_GONE");
    // Duplicate / replayed commands are ignored (sequence numbers strictly increase per player).
    if (msg.seq <= m.lastSeq) return;
    m.lastSeq = msg.seq;
    const now = Date.now();
    s.lastActivity = now;
    let r: Result = { ok: true };
    // A deadline that has passed closes planning before this message is read, even if the alarm
    // hasn't fired yet: late orders are refused, never slipped into the resolved turn.
    if (s.match) advance(s.match.game, now);

    switch (msg.t) {
      case "identity": {
        if (s.stage !== "lobby") r = { ok: false, error: "You can only change identity in the lobby." };
        else {
          const others = s.members.filter((x) => x.id !== pid && !x.departed);
          if (others.some((x) => x.name.toLowerCase() === msg.name.toLowerCase()))
            r = { ok: false, error: "That name is taken." };
          else if (others.some((x) => x.color === msg.color))
            r = { ok: false, error: "That faction is taken." };
          else Object.assign(m, { name: msg.name, color: msg.color, emblem: factionEmblem(msg.color) });
        }
        break;
      }
      case "ready":
        if (s.stage !== "lobby") r = { ok: false, error: "Not in the lobby." };
        else m.ready = msg.ready;
        break;
      case "start":
        r = this.startMatch(pid, now);
        break;
      case "order": {
        if (s.match && msg.turn !== undefined && msg.turn !== s.match.game.turn) {
          r = { ok: false, error: "That turn has already ended." };
          break;
        }
        const seat = this.seatOf(pid);
        r =
          s.match && seat >= 0
            ? setOrder(s.match.game, seat, msg.slot, msg.order)
            : { ok: false, error: "No match." };
        break;
      }
      case "lock": {
        if (s.match && msg.turn !== undefined && msg.turn !== s.match.game.turn) {
          r = { ok: false, error: "That turn has already ended." };
          break;
        }
        const seat = this.seatOf(pid);
        r =
          s.match && seat >= 0
            ? setLocked(s.match.game, seat, msg.locked)
            : { ok: false, error: "No match." };
        break;
      }
      case "mission": {
        const seat = this.seatOf(pid);
        r =
          s.match && seat >= 0
            ? chooseMission(s.match.game, seat, msg.pick)
            : { ok: false, error: "No match." };
        break;
      }
      case "pact": {
        const seat = this.seatOf(pid);
        r =
          s.match && seat >= 0
            ? proposePact(s.match.game, seat, msg.kind, msg.to, msg.target, msg.lead ?? undefined)
            : { ok: false, error: "No match." };
        break;
      }
      case "pactAnswer": {
        const seat = this.seatOf(pid);
        r =
          s.match && seat >= 0
            ? answerPact(s.match.game, seat, msg.id, msg.accept)
            : { ok: false, error: "No match." };
        break;
      }
      case "draw": {
        const seat = this.seatOf(pid);
        const g = s.match?.game;
        r =
          !g || seat < 0
            ? { ok: false, error: "No match." }
            : msg.action === "propose"
              ? proposeDraw(g, seat, now)
              : voteDraw(g, seat, msg.action === "accept", now);
        break;
      }
      case "pactWithdraw": {
        const seat = this.seatOf(pid);
        r =
          s.match && seat >= 0 ? withdrawPact(s.match.game, seat, msg.id) : { ok: false, error: "No match." };
        break;
      }
      case "quick": {
        const last = this.quickAt.get(pid) ?? 0;
        if (now - last < 1500) return;
        if (msg.to && !s.members.some((x) => x.id === msg.to)) return;
        this.quickAt.set(pid, now);
        this.broadcastRaw({ v: PROTOCOL_VERSION, t: "quick", from: pid, to: msg.to, msg: msg.msg, at: now });
        this.save();
        return;
      }
      case "rematch":
        if (s.stage !== "results" || !s.rematch)
          r = { ok: false, error: "There is no rematch vote right now." };
        else s.rematch.votes[pid] = msg.yes;
        break;
      case "leave":
        await this.leave(pid, ws);
        return;
    }
    if (!r.ok) this.send(ws, { v: PROTOCOL_VERSION, t: "error", message: r.error });
    this.resolveIfAllLocked(now);
    await this.tick(now);
  }

  private startMatch(pid: PlayerId, now: number): Result {
    const s = this.state!;
    if (s.stage !== "lobby") return { ok: false, error: "A match is already running." };
    if (s.hostId !== pid) return { ok: false, error: "Only the host can start the match." };
    const live = s.members.filter((m) => !m.departed);
    if (live.length < MIN_PLAYERS || live.length > MAX_PLAYERS)
      return { ok: false, error: `You need ${MIN_PLAYERS} to ${MAX_PLAYERS} players to start.` };
    const connected = this.connectedIds();
    if (live.some((m) => !connected.has(m.id)))
      return { ok: false, error: "Wait for everyone to reconnect." };
    // D-06: every player except the host must be Ready.
    if (live.some((m) => m.id !== s.hostId && !m.ready))
      return { ok: false, error: "Everyone needs to be Ready." };
    // Seats are assigned at random (fairness: every seat on a layout is equivalent; SPEC §2.2).
    const seatIds = live.map((m) => m.id);
    for (let i = seatIds.length - 1; i > 0; i--) {
      const j = crypto.getRandomValues(new Uint32Array(1))[0]! % (i + 1);
      [seatIds[i], seatIds[j]] = [seatIds[j]!, seatIds[i]!];
    }
    s.match = {
      game: createGame(live.length, now, s.timeScale, () => {
        return crypto.getRandomValues(new Uint32Array(1))[0]! / 4294967296;
      }),
      seatIds,
      // H-22 / SPEC §2.2: a random rotation or mirroring of the map, the same for every player.
      orientation: crypto.getRandomValues(new Uint32Array(1))[0]! % ORIENTATIONS,
    };
    s.stage = "match";
    this.results = null;
    for (const m of live) m.ready = false;
    return { ok: true };
  }

  private async leave(pid: PlayerId, ws: WebSocket | null) {
    const s = this.state!;
    const m = s.members.find((x) => x.id === pid);
    if (!m) return;
    const now = Date.now();
    // D-07: voluntary Leave is an immediate departure.
    if (s.stage === "match" && s.match) {
      depart(s.match.game, this.seatOf(pid), now);
      m.departed = true;
    } else {
      s.members = s.members.filter((x) => x.id !== pid);
    }
    if (ws) {
      ws.serializeAttachment({ pid: null } satisfies Attachment);
      this.send(ws, { v: PROTOCOL_VERSION, t: "closed", reason: "You left the room." });
      try {
        ws.close(1000, "Left");
      } catch {
        /* closed */
      }
    }
    this.transferHostIfNeeded();
    await this.tick(now);
  }

  /** D-11: host passes to the earliest-joined remaining member, preferring connected players. */
  private transferHostIfNeeded() {
    const s = this.state!;
    const live = s.members.filter((m) => !m.departed);
    if (live.some((m) => m.id === s.hostId)) return;
    const connected = this.connectedIds();
    const sorted = [...live].sort(
      (a, b) => Number(connected.has(b.id)) - Number(connected.has(a.id)) || a.joinedAt - b.joinedAt,
    );
    s.hostId = sorted[0]?.id ?? "";
  }

  // ───────────── clock ─────────────
  override async alarm() {
    if (!this.state) return;
    await this.tick(Date.now());
  }

  /** Apply every time-based transition that is due, persist, broadcast and re-arm the alarm. */
  private async tick(now: number) {
    const s = this.state;
    if (!s) return;
    const connected = this.connectedIds();

    // grace expiries
    for (const m of s.members) {
      if (m.departed || connected.has(m.id) || m.graceUntil === null || now < m.graceUntil) continue;
      if (s.stage === "match" && s.match) {
        depart(s.match.game, this.seatOf(m.id), now);
        m.departed = true;
      } else {
        s.members = s.members.filter((x) => x.id !== m.id);
      }
    }
    this.transferHostIfNeeded();

    if (s.stage === "match" && s.match) {
      advance(s.match.game, now);
      if (s.match.game.phase === "ended") this.finishMatch(now);
    }

    if (s.stage === "results" && s.rematch) {
      const voters = s.members.filter((m) => connected.has(m.id));
      const allVoted = voters.length > 0 && voters.every((m) => s.rematch!.votes[m.id] !== undefined);
      if (now >= s.rematch.endsAt || allVoted) {
        const yes = voters.filter((m) => s.rematch!.votes[m.id] === true).length;
        // D-10: strictly more than half of connected players; non-voters count as no.
        if (voters.length > 0 && yes * 2 > voters.length) {
          s.stage = "lobby";
          s.rematch = null;
          this.results = null;
          for (const m of s.members) m.ready = false;
        } else {
          return this.closeRoom("The rematch vote didn't pass, so the room has closed. Thanks for playing!");
        }
      }
    }

    const live = s.members.filter((m) => !m.departed);
    if (live.length === 0) return this.closeRoom("Everyone has left. The room has closed.");
    if (s.stage !== "match" && now - s.lastActivity > ROOM_IDLE_EXPIRY_MS)
      return this.closeRoom("The room closed after 15 minutes of inactivity.");

    this.save();
    this.broadcast();
    this.syncRegistry();
    await this.schedule();
  }

  private finishMatch(now: number) {
    const s = this.state!;
    const results = this.computeResults(s.match!);
    this.results = results;
    // APPROVED: delete match-specific state at match end; keep only minimal room membership.
    s.match = null;
    s.stage = "results";
    s.members = s.members.filter((m) => !m.departed);
    s.rematch = { endsAt: now + Math.round(REMATCH_MS * s.timeScale), votes: {} };
    this.transferHostIfNeeded();
    this.broadcastRaw({ v: PROTOCOL_VERSION, t: "results", results });
  }

  private async schedule() {
    const s = this.state;
    if (!s) return;
    const times: number[] = [];
    if (s.match && s.match.game.phase !== "ended") times.push(s.match.game.phaseEndsAt);
    if (s.rematch) times.push(s.rematch.endsAt);
    const connected = this.connectedIds();
    for (const m of s.members)
      if (!m.departed && !connected.has(m.id) && m.graceUntil) times.push(m.graceUntil);
    if (s.stage !== "match") times.push(s.lastActivity + ROOM_IDLE_EXPIRY_MS + 1000);
    if (!times.length) return;
    const next = Math.max(Date.now() + 10, Math.min(...times));
    const current = await this.ctx.storage.getAlarm();
    if (current !== next) await this.ctx.storage.setAlarm(next);
  }

  private async closeRoom(reason: string) {
    const s = this.state;
    if (!s) return;
    this.broadcastRaw({ v: PROTOCOL_VERSION, t: "closed", reason });
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(1000, "Room closed");
      } catch {
        /* closed */
      }
    }
    const code = s.code;
    this.state = null;
    this.results = null;
    // Explicit deletion: no room or match data outlives the room.
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    try {
      await registryStub(this.env).removeRoom(code);
    } catch {
      /* registry purges stale rooms on its own */
    }
  }

  private seatCount(): number {
    return this.state ? this.state.members.filter((m) => !m.departed).length : 0;
  }

  private syncRegistry() {
    const s = this.state;
    if (!s) return;
    registryStub(this.env)
      .sync(s.code, this.seatCount())
      .catch(() => {});
  }

  // ───────────── views ─────────────
  private socketsFor(pid: PlayerId, except?: WebSocket): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => {
      if (ws === except) return false;
      const a = ws.deserializeAttachment() as Attachment | null;
      return a?.pid === pid && ws.readyState === WebSocket.OPEN;
    });
  }

  private connectedIds(): Set<PlayerId> {
    const out = new Set<PlayerId>();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment | null;
      if (a?.pid && ws.readyState === WebSocket.OPEN) out.add(a.pid);
    }
    return out;
  }

  private buildView(pid: PlayerId, connected: Set<PlayerId>): RoomView {
    const s = this.state!;
    const now = Date.now();
    const match: MatchView | null = s.match ? this.matchView(s.match, pid, connected) : null;
    let rematch: RoomView["rematch"] = null;
    if (s.rematch) {
      const voters = s.members.filter((m) => connected.has(m.id));
      rematch = {
        endsAt: s.rematch.endsAt,
        yes: voters.filter((m) => s.rematch!.votes[m.id] === true).length,
        no: voters.filter((m) => s.rematch!.votes[m.id] === false).length,
        eligible: voters.length,
        myVote: s.rematch.votes[pid] ?? null,
      };
    }
    return {
      code: s.code,
      you: pid,
      hostId: s.hostId,
      stage: s.stage,
      serverNow: now,
      members: s.members
        .filter((m) => !m.departed)
        .map((m) => ({
          id: m.id,
          name: m.name,
          color: m.color,
          emblem: m.emblem,
          ready: m.ready,
          connected: connected.has(m.id),
          graceUntil: connected.has(m.id) ? null : m.graceUntil,
          isHost: m.id === s.hostId,
          joinedAt: m.joinedAt,
        })),
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      match,
      rematch,
      results: null,
    };
  }

  private seatOf(pid: PlayerId): number {
    return this.state?.match ? this.state.match.seatIds.indexOf(pid) : -1;
  }

  /** Resolves the turn early once every connected, active player has locked. */
  private resolveIfAllLocked(now: number) {
    const m = this.state?.match;
    if (!m) return;
    const connected = this.connectedIds();
    const seats = new Set(m.seatIds.flatMap((id, seat) => (connected.has(id) ? [seat] : [])));
    maybeResolveEarly(m.game, seats, now);
  }

  private matchView(m: RoomMatch, pid: PlayerId, connected: Set<PlayerId>): MatchView {
    const s = this.state!;
    const g = m.game;
    const rows = seatStats(g);
    const mySeat = m.seatIds.indexOf(pid);
    const traitors = markedTraitors(g.pacts, g.turn);
    const mine = mySeat >= 0 ? g.missions[mySeat]! : null;
    return {
      players: g.players,
      boardVersion: versionOf(g),
      ring: turnRing(g),
      orientation: m.orientation ?? 0,
      event: currentEvent(g),
      nextEvent: nextEvent(g),
      turn: g.turn,
      phase: g.phase,
      phaseStartedAt: g.phaseStartedAt,
      phaseEndsAt: g.phaseEndsAt,
      territories: g.territories,
      seats: m.seatIds.map((id, seat) => {
        const mem = s.members.find((x) => x.id === id)!;
        return {
          seat,
          id,
          name: mem.name,
          color: mem.color,
          emblem: mem.emblem,
          status: g.departed[seat] ? "departed" : "active",
          locked: g.phase === "planning" && g.locked[seat]!,
          connected: connected.has(id),
          graceUntil: connected.has(id) ? null : mem.graceUntil,
          territories: rows[seat]!.territories,
          troops: rows[seat]!.troops,
          traitor: traitors.includes(seat),
        };
      }),
      lastReport: g.lastReport,
      lastBoard: g.lastBoard,
      core: g.core,
      pendingEnd: g.pendingEnd,
      truces: g.pacts.truces.filter((t) => truceInForce(g.pacts, t.a, t.b, g.turn) === t),
      lastPacts: g.lastPacts,
      draw: g.draw ? { by: g.draw.by, votes: g.draw.votes.slice() } : null,
      // PRIVATE: only the viewer's own orders, mission and PACT business, never anyone else's.
      me:
        mySeat >= 0 && mine
          ? {
              seat: mySeat,
              orders: g.orders[mySeat]!,
              locked: g.locked[mySeat]!,
              mission: {
                offered: mine.offered,
                chosen: mine.chosen,
                completedTurn: mine.completedTurn,
                progress: Object.fromEntries(mine.offered.map((id) => [id, missionProgress(id, mine.stats)])),
              },
              missionJustDone: g.lastMissionDone.includes(mySeat),
              pacts: {
                proposals: g.pacts.proposals.filter((x) => x.from === mySeat || x.to === mySeat),
                joint: g.pacts.joint.find((j) => j.proposer === mySeat || j.partner === mySeat) ?? null,
                pincerReady: pincerReadiness(g, mySeat),
              },
              drawAllowedFrom: g.drawAllowedFrom?.[mySeat] ?? 1,
            }
          : null,
    };
  }

  private computeResults(m: RoomMatch): MatchResults {
    const s = this.state!;
    const g = m.game;
    const board = boardOf(g);
    const winner = g.endReason === "core" ? (g.winners[0] ?? null) : null;
    const coreGate = winner !== null ? (qualification(board, winner).gates[0] ?? null) : null;
    return {
      players: g.players,
      boardVersion: versionOf(g),
      orientation: m.orientation ?? 0,
      turnsPlayed: g.turn,
      endReason: g.endReason ?? "players",
      board: g.territories,
      core: g.core,
      coreGate,
      coreRoute: coreGate !== null ? routeWithin(board, winner!, coreGate) : [],
      coreTerritories: winner !== null && g.endReason === "core" ? territoryCount(board, winner) : null,
      timeline: g.log ?? [],
      standings: seatStats(g).map((r) => {
        const mem = s.members.find((x) => x.id === m.seatIds[r.seat])!;
        const mission = g.missions[r.seat]!;
        return {
          ...r,
          id: mem.id,
          name: mem.name,
          color: mem.color,
          emblem: mem.emblem,
          mission: mission.chosen,
          missionDone: mission.completedTurn !== null,
        };
      }),
    };
  }

  private broadcast() {
    if (!this.state) return;
    const connected = this.connectedIds();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment | null;
      if (!a?.pid) continue;
      this.send(ws, { v: PROTOCOL_VERSION, t: "state", view: this.buildView(a.pid, connected) });
    }
  }

  private broadcastRaw(msg: ServerMessage) {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment | null;
      if (!a?.pid) continue;
      try {
        ws.send(data);
      } catch {
        /* socket gone */
      }
    }
  }

  private send(ws: WebSocket, msg: ServerMessage) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* socket gone */
    }
  }

  private closeWith(ws: WebSocket, reason: string, code?: string) {
    this.send(ws, { v: PROTOCOL_VERSION, t: "error", message: reason, code });
    try {
      ws.close(4001, "Unauthorised");
    } catch {
      /* closed */
    }
  }
}
