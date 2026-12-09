/**
 * Canonical, versioned WebSocket protocol shared by client and server.
 * Every inbound message is parsed and validated here before it reaches game logic.
 */
import {
  COLOR_IDS,
  EMBLEM_IDS,
  MATCH_CONFIGS,
  NAME_MAX,
  OBJECTIVE_IDS,
  QUICK_MESSAGES,
  type ColorId,
  type EmblemId,
  type MatchConfig,
  type ObjectiveId,
} from "../domain/constants.ts";
import { isValidNode } from "../domain/board.ts";
import type { ActionCommand, MatchResults, NodeId, PlayerId } from "../domain/types.ts";
import type { RoomView } from "./view.ts";

export const PROTOCOL_VERSION = 1;

export type ClientCommand =
  | { t: "auth"; token: string }
  | { t: "identity"; name: string; color: ColorId; emblem: EmblemId }
  | { t: "ready"; ready: boolean }
  | { t: "config"; config: MatchConfig }
  | { t: "start" }
  | { t: "objective"; objective: ObjectiveId }
  | { t: "pact.propose"; to: PlayerId; node: NodeId }
  | { t: "pact.respond"; id: string; accept: boolean }
  | { t: "pact.cancel"; id: string }
  | { t: "quick"; msg: number; to: PlayerId | null }
  | { t: "action"; action: ActionCommand | null }
  | { t: "lock"; locked: boolean }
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

function parseAction(a: unknown): ActionCommand | null | undefined {
  if (a === null) return null;
  if (!a || typeof a !== "object") return undefined;
  const o = a as Record<string, unknown>;
  switch (o.kind) {
    case "expand":
      return isValidNode(o.to) ? { kind: "expand", to: o.to } : undefined;
    case "shift":
      return isValidNode(o.from) &&
        isValidNode(o.to) &&
        Number.isInteger(o.count) &&
        (o.count as number) >= 1 &&
        (o.count as number) <= 3
        ? { kind: "shift", from: o.from, to: o.to, count: o.count as number }
        : undefined;
    case "disrupt":
      return isValidNode(o.node) && isId(o.target)
        ? { kind: "disrupt", node: o.node, target: o.target }
        : undefined;
    case "fortify":
      return isValidNode(o.node) ? { kind: "fortify", node: o.node } : undefined;
    default:
      return undefined;
  }
}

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
      return name && isColor(o.color) && isEmblem(o.emblem)
        ? { ...env, t: "identity", name, color: o.color, emblem: o.emblem }
        : null;
    }
    case "ready":
      return isBool(o.ready) ? { ...env, t: "ready", ready: o.ready } : null;
    case "config":
      return typeof o.config === "string" && o.config in MATCH_CONFIGS
        ? { ...env, t: "config", config: o.config as MatchConfig }
        : null;
    case "start":
      return { ...env, t: "start" };
    case "objective":
      return OBJECTIVE_IDS.includes(o.objective as ObjectiveId)
        ? { ...env, t: "objective", objective: o.objective as ObjectiveId }
        : null;
    case "pact.propose":
      return isId(o.to) && isValidNode(o.node) ? { ...env, t: "pact.propose", to: o.to, node: o.node } : null;
    case "pact.respond":
      return isId(o.id) && isBool(o.accept)
        ? { ...env, t: "pact.respond", id: o.id, accept: o.accept }
        : null;
    case "pact.cancel":
      return isId(o.id) ? { ...env, t: "pact.cancel", id: o.id } : null;
    case "quick":
      return Number.isInteger(o.msg) &&
        (o.msg as number) >= 0 &&
        (o.msg as number) < QUICK_MESSAGES.length &&
        (o.to === null || isId(o.to))
        ? { ...env, t: "quick", msg: o.msg as number, to: (o.to as string | null) ?? null }
        : null;
    case "action": {
      const a = parseAction(o.action);
      return a === undefined ? null : { ...env, t: "action", action: a };
    }
    case "lock":
      return isBool(o.locked) ? { ...env, t: "lock", locked: o.locked } : null;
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
