/**
 * Canonical, versioned WebSocket protocol shared by client and server.
 * Every inbound message is parsed and validated here before it reaches game logic.
 */
import {
  COLORS,
  COLOR_IDS,
  EMBLEM_IDS,
  NAME_MAX,
  QUICK_MESSAGES,
  type ColorId,
  type EmblemId,
} from "../domain/constants.ts";
import { ORDER_SLOTS, parseOrder, type Order } from "../domain/conquest/orders.ts";
import type { PactKind } from "../domain/conquest/pacts.ts";
import type { MatchResults, PlayerId, RoomView } from "./view.ts";

/**
 * v3: Contested Gates (factions, Pincer lead). v4: unlimited matches with the CORE as the only win
 * and the draw vote (no match lengths). Older clients are refused rather than misunderstood.
 */
export const PROTOCOL_VERSION = 4;

export type ClientCommand =
  | { t: "auth"; token: string }
  | { t: "identity"; name: string; color: ColorId; emblem: EmblemId }
  | { t: "ready"; ready: boolean }
  | { t: "start" }
  | { t: "quick"; msg: number; to: PlayerId | null }
  /** Place, replace or clear (order: null) one of the player's three order slots. */
  | { t: "order"; slot: number; order: Order | null; turn?: number }
  | { t: "lock"; locked: boolean; turn?: number }
  /** Choose one of the two dealt missions (0 or 1). */
  | { t: "mission"; pick: number }
  /**
   * Propose a PACT to the player in seat `to`. A Pincer ("joint") names its target and its lead
   * (proposer or partner; null = the proposer).
   */
  | { t: "pact"; kind: PactKind; to: number; target: number | null; lead: number | null }
  | { t: "pactAnswer"; id: number; accept: boolean }
  | { t: "pactWithdraw"; id: number }
  /** Propose a draw, or answer the open draw vote (every active player must accept). */
  | { t: "draw"; action: "propose" | "accept" | "decline" }
  | { t: "rematch"; yes: boolean }
  | { t: "leave" };

export type ClientEnvelope = ClientCommand & { v: number; seq: number };

export type ServerMessage =
  | { v: number; t: "state"; view: RoomView }
  | { v: number; t: "error"; message: string; code?: string }
  | { v: number; t: "quick"; from: PlayerId; to: PlayerId | null; msg: number; at: number }
  | { v: number; t: "results"; results: MatchResults }
  | { v: number; t: "closed"; reason: string };

const isStr = (x: unknown, max = 200): x is string => typeof x === "string" && x.length <= max;
const isBool = (x: unknown): x is boolean => typeof x === "boolean";
const isSmallInt = (x: unknown, max = 1000): x is number =>
  Number.isInteger(x) && (x as number) >= 0 && (x as number) <= max;
const isId = (x: unknown): x is string => isStr(x, 64) && /^[A-Za-z0-9_-]+$/.test(x as string);

export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  // strip control characters and collapse whitespace
  const s = raw
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (s.length < 1 || [...s].length > NAME_MAX) return null;
  return s;
}

export const isColor = (x: unknown): x is ColorId => COLOR_IDS.includes(x as ColorId);
export const isEmblem = (x: unknown): x is EmblemId => EMBLEM_IDS.includes(x as EmblemId);

/** Returns a validated command or null. Unknown fields are dropped. */
export function parseClientMessage(raw: unknown): ClientEnvelope | null {
  if (typeof raw !== "string" || raw.length > 4096) return null;
  let o: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    o = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  if (o.v !== PROTOCOL_VERSION) return null;
  const seq = o.seq;
  if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq < 0) return null;
  const env = { v: PROTOCOL_VERSION, seq };
  switch (o.t) {
    case "auth":
      return isStr(o.token, 128) ? { ...env, t: "auth", token: o.token } : null;
    case "identity": {
      const name = cleanName(o.name);
      // A faction's emblem is fixed: the emblem sent is ignored and the faction's own is used.
      return name && isColor(o.color)
        ? { ...env, t: "identity", name, color: o.color, emblem: COLORS[o.color].emblem }
        : null;
    }
    case "ready":
      return isBool(o.ready) ? { ...env, t: "ready", ready: o.ready } : null;
    case "draw":
      return o.action === "propose" || o.action === "accept" || o.action === "decline"
        ? { ...env, t: "draw", action: o.action }
        : null;
    case "start":
      return { ...env, t: "start" };
    case "quick":
      return Number.isInteger(o.msg) &&
        (o.msg as number) >= 0 &&
        (o.msg as number) < QUICK_MESSAGES.length &&
        (o.to === null || isId(o.to))
        ? { ...env, t: "quick", msg: o.msg as number, to: (o.to as string | null) ?? null }
        : null;
    case "order": {
      const order = parseOrder(o.order);
      return order !== undefined &&
        Number.isInteger(o.slot) &&
        (o.slot as number) >= 0 &&
        (o.slot as number) < ORDER_SLOTS &&
        (o.turn === undefined || isSmallInt(o.turn, 100_000))
        ? {
            ...env,
            t: "order",
            slot: o.slot as number,
            order,
            ...(o.turn === undefined ? {} : { turn: o.turn as number }),
          }
        : null;
    }
    case "lock":
      return isBool(o.locked) && (o.turn === undefined || isSmallInt(o.turn, 100_000))
        ? { ...env, t: "lock", locked: o.locked, ...(o.turn === undefined ? {} : { turn: o.turn as number }) }
        : null;
    case "mission":
      return o.pick === 0 || o.pick === 1 ? { ...env, t: "mission", pick: o.pick } : null;
    case "pact": {
      const kind = o.kind === "joint" || o.kind === "truce" ? o.kind : null;
      const target =
        o.target === null || o.target === undefined ? null : isSmallInt(o.target) ? o.target : -1;
      const lead = o.lead === null || o.lead === undefined ? null : isSmallInt(o.lead, 16) ? o.lead : -1;
      return kind && isSmallInt(o.to) && target !== -1 && lead !== -1
        ? {
            ...env,
            t: "pact",
            kind,
            to: o.to,
            target: kind === "joint" ? target : null,
            lead: kind === "joint" ? lead : null,
          }
        : null;
    }
    case "pactAnswer":
      return isSmallInt(o.id, 1e9) && isBool(o.accept)
        ? { ...env, t: "pactAnswer", id: o.id, accept: o.accept }
        : null;
    case "pactWithdraw":
      return isSmallInt(o.id, 1e9) ? { ...env, t: "pactWithdraw", id: o.id } : null;
    case "rematch":
      return isBool(o.yes) ? { ...env, t: "rematch", yes: o.yes } : null;
    case "leave":
      return { ...env, t: "leave" };
    default:
      return null;
  }
}

/** HTTP API shapes */
export interface IdentityInput {
  name: string;
  color: ColorId;
  emblem: EmblemId;
}
export interface JoinResponse {
  code: string;
  playerId: PlayerId;
  token: string;
  color: ColorId;
  emblem: EmblemId;
}
export interface RoomInfo {
  code: string;
  exists: boolean;
  stage: "lobby" | "match" | "results";
  players: number;
  maxPlayers: number;
  takenColors: ColorId[];
  takenEmblems: EmblemId[];
  takenNames: string[];
  joinable: boolean;
}

export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const isRoomCode = (x: unknown): x is string =>
  typeof x === "string" && x.length === 6 && [...x].every((c) => ROOM_CODE_ALPHABET.includes(c));
