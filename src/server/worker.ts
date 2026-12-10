import { cleanName, isColor, isRoomCode, type IdentityInput, type JoinResponse } from "../shared/protocol.ts";
import { factionEmblem } from "../domain/constants.ts";
import { registryStub, roomStub, timeScale, type Env } from "./env.ts";

export { RoomObject } from "./room.ts";
export { RegistryObject } from "./registry.ts";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
const fail = (status: number, error: string, message: string) => json({ error, message }, status);

async function readIdentity(req: Request): Promise<IdentityInput | null> {
  if (req.headers.get("content-type")?.includes("application/json") !== true) return null;
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > 2048) return null;
  try {
    const b = (await req.json()) as Record<string, unknown>;
    const name = cleanName(b.name);
    if (!name || !isColor(b.color)) return null;
    return { name, color: b.color, emblem: factionEmblem(b.color) };
  } catch {
    return null;
  }
}

/** Same-origin check for state-changing requests (defence against cross-site form posts). */
function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  return new URL(origin).host === new URL(req.url).host;
}

/** Free-plan quota exhaustion surfaces as an exception: turn it into a friendly message, never a bill. */
function quotaAware(e: unknown): Response {
  const msg = String((e as Error)?.message ?? e);
  if (/limit|exceeded|quota|overloaded/i.test(msg))
    return fail(
      503,
      "QUOTA",
      "CONFLUENCE has reached today's free-tier limit. New rooms will be available again after the daily reset.",
    );
  return fail(500, "SERVER", "Something went wrong on our side. Please try again.");
}

async function handleApi(req: Request, env: Env, url: URL): Promise<Response> {
  const parts = url.pathname.split("/").filter(Boolean); // ["api", "rooms", CODE?, "join"|"ws"?]
  const ip = req.headers.get("cf-connecting-ip") ?? "local";
  const registry = registryStub(env);

  if (parts[1] === "health") return json({ ok: true });

  if (parts[1] !== "rooms") return fail(404, "NOT_FOUND", "Not found.");

  // POST /api/rooms → create a room and join as host
  if (parts.length === 2 && req.method === "POST") {
    if (!sameOrigin(req)) return fail(403, "ORIGIN", "Cross-site request refused.");
    const identity = await readIdentity(req);
    if (!identity) return fail(400, "BAD_INPUT", "Please choose a name (1–16 characters) and a faction.");
    const created = await registry.createRoom();
    if (!created.ok)
      return fail(
        503,
        "GLOBAL_CAP",
        "CONFLUENCE is at its 12-player limit right now. Please try again when a room finishes.",
      );
    const room = roomStub(env, created.code);
    await room.init(created.code, timeScale(env));
    const joined = await room.join(identity);
    await registry.settle(created.code, joined.ok ? joined.seats : 0);
    if (!joined.ok) return fail(409, joined.error, joined.message);
    return json({
      code: created.code,
      playerId: joined.playerId,
      token: joined.token,
      color: joined.color,
      emblem: joined.emblem,
    } satisfies JoinResponse);
  }

  const code = (parts[2] ?? "").toUpperCase();
  if (!isRoomCode(code)) return fail(404, "ROOM_NOT_FOUND", "Room codes are 6 letters or numbers.");

  if (!(await registry.allowLookup(ip)))
    return fail(429, "RATE_LIMIT", "Too many incorrect room codes. Please wait a few minutes.");

  const exists = await registry.exists(code);
  if (!exists) {
    await registry.recordFailedLookup(ip);
    return fail(404, "ROOM_NOT_FOUND", "That room doesn't exist or has closed.");
  }
  const room = roomStub(env, code);

  // GET /api/rooms/:code → public lobby summary (for the join screen)
  if (parts.length === 3 && req.method === "GET") return json(await room.info(code));

  // POST /api/rooms/:code/join
  if (parts[3] === "join" && req.method === "POST") {
    if (!sameOrigin(req)) return fail(403, "ORIGIN", "Cross-site request refused.");
    const identity = await readIdentity(req);
    if (!identity) return fail(400, "BAD_INPUT", "Please choose a name (1–16 characters) and a faction.");
    const reserved = await registry.reserveSeat(code);
    if (!reserved.ok) {
      if (reserved.error === "GLOBAL_CAP")
        return fail(
          503,
          "GLOBAL_CAP",
          "CONFLUENCE is at its 12-player limit right now. Please try again soon.",
        );
      return fail(404, "ROOM_NOT_FOUND", "That room doesn't exist or has closed.");
    }
    const joined = await room.join(identity);
    await registry.settle(code, joined.ok ? joined.seats : null);
    if (!joined.ok) return fail(409, joined.error, joined.message);
    return json({
      code,
      playerId: joined.playerId,
      token: joined.token,
      color: joined.color,
      emblem: joined.emblem,
    } satisfies JoinResponse);
  }

  // GET /api/rooms/:code/ws → WebSocket upgrade, forwarded to the room object
  if (parts[3] === "ws") {
    if (req.headers.get("Upgrade") !== "websocket") return fail(426, "UPGRADE", "Expected a WebSocket.");
    if (!sameOrigin(req)) return fail(403, "ORIGIN", "Cross-site request refused.");
    return room.fetch(req);
  }

  return fail(404, "NOT_FOUND", "Not found.");
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(req, env, url);
      } catch (e) {
        return quotaAware(e);
      }
    }
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
