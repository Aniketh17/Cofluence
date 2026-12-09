import { DurableObject } from "cloudflare:workers";
import { GLOBAL_SEAT_CAP } from "../domain/constants.ts";
import { ROOM_CODE_ALPHABET } from "../shared/protocol.ts";
import type { Env } from "./env.ts";

/**
 * Room Registry: one global, tiny Durable Object.
 *  - Maps active room codes (unique).
 *  - Enforces the APPROVED 12-seat global cap atomically. A Durable Object processes one request
 *    at a time between awaits, and these methods never await, so check-and-reserve is atomic.
 *  - Rate-limits failed room-code lookups per client IP (in memory; resets on eviction, which is fine).
 * State is ephemeral room bookkeeping only; nothing about matches or players is stored here.
 */

interface RoomRow {
  code: string;
  seats: number;
  pending: number;
  updated: number;
}

const STALE_MS = 30 * 60_000;
const FAIL_WINDOW_MS = 10 * 60_000;
const FAIL_LIMIT = 25;

export type ReserveResult = { ok: true } | { ok: false; error: "ROOM_NOT_FOUND" | "GLOBAL_CAP" };

export class RegistryObject extends DurableObject<Env> {
  private rooms = new Map<string, RoomRow>();
  private failures = new Map<string, { n: number; resetAt: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, seats INTEGER NOT NULL, pending INTEGER NOT NULL, updated INTEGER NOT NULL)",
    );
    for (const r of this.ctx.storage.sql.exec<Record<string, number | string>>("SELECT * FROM rooms")) {
      this.rooms.set(String(r.code), {
        code: String(r.code),
        seats: Number(r.seats),
        pending: Number(r.pending),
        updated: Number(r.updated),
      });
    }
  }

  private write(r: RoomRow) {
    this.rooms.set(r.code, r);
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO rooms (code, seats, pending, updated) VALUES (?, ?, ?, ?)",
      r.code,
      r.seats,
      r.pending,
      r.updated,
    );
  }

  private used(): number {
    this.purgeStale();
    let t = 0;
    for (const r of this.rooms.values()) t += r.seats + r.pending;
    return t;
  }

  private purgeStale() {
    const now = Date.now();
    for (const r of [...this.rooms.values()]) if (now - r.updated > STALE_MS) this.removeRoom(r.code);
  }

  /** Create a room code and reserve the host's seat. */
  createRoom(): { ok: true; code: string } | { ok: false; error: "GLOBAL_CAP" } {
    if (this.used() >= GLOBAL_SEAT_CAP) return { ok: false, error: "GLOBAL_CAP" };
    let code: string;
    do {
      const bytes = crypto.getRandomValues(new Uint8Array(6));
      code = [...bytes].map((b) => ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length]).join("");
    } while (this.rooms.has(code));
    this.write({ code, seats: 0, pending: 1, updated: Date.now() });
    this.ensureAlarm();
    return { ok: true, code };
  }

  reserveSeat(code: string): ReserveResult {
    const r = this.rooms.get(code);
    if (!r) return { ok: false, error: "ROOM_NOT_FOUND" };
    if (this.used() >= GLOBAL_SEAT_CAP) return { ok: false, error: "GLOBAL_CAP" };
    this.write({ ...r, pending: r.pending + 1, updated: Date.now() });
    return { ok: true };
  }

  /** Settle a reservation after the room accepted/refused the join. */
  settle(code: string, seats: number | null) {
    const r = this.rooms.get(code);
    if (!r) return;
    this.write({ ...r, pending: Math.max(0, r.pending - 1), seats: seats ?? r.seats, updated: Date.now() });
  }

  /** Room reports its authoritative seat count (members not departed, including grace). */
  sync(code: string, seats: number) {
    const r = this.rooms.get(code);
    if (!r) return;
    this.write({ ...r, seats, updated: Date.now() });
  }

  exists(code: string): boolean {
    return this.rooms.has(code);
  }

  removeRoom(code: string) {
    this.rooms.delete(code);
    this.ctx.storage.sql.exec("DELETE FROM rooms WHERE code = ?", code);
  }

  seatsInUse(): { used: number; cap: number } {
    return { used: this.used(), cap: GLOBAL_SEAT_CAP };
  }

  /** Returns false when the IP has made too many failed code lookups recently. */
  allowLookup(ip: string): boolean {
    const now = Date.now();
    const f = this.failures.get(ip);
    if (!f || f.resetAt < now) return true;
    return f.n < FAIL_LIMIT;
  }

  recordFailedLookup(ip: string) {
    const now = Date.now();
    const f = this.failures.get(ip);
    if (!f || f.resetAt < now) this.failures.set(ip, { n: 1, resetAt: now + FAIL_WINDOW_MS });
    else f.n++;
    if (this.failures.size > 5000) this.failures.clear();
  }

  private ensureAlarm() {
    void this.ctx.storage.getAlarm().then((a) => {
      if (a === null) void this.ctx.storage.setAlarm(Date.now() + STALE_MS);
    });
  }

  override async alarm() {
    this.purgeStale();
    // Rows are deleted individually as rooms close; only re-arm while rooms exist.
    if (this.rooms.size > 0) await this.ctx.storage.setAlarm(Date.now() + STALE_MS);
  }
}
