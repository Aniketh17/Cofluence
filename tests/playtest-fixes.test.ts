/**
 * Fixes from the first multiplayer playtest (DECISIONS H-44 to H-46, I-54 to I-58): independent
 * planning, the 60-second window with early resolution, turn-stamped orders, the round popup, the
 * narrator, audio settings and the 3D board's quality tiers.
 */
import { describe, expect, it } from "vitest";
import {
  advance,
  createGame,
  maybeResolveEarly,
  setLocked,
  setOrder,
  PLANNING_MS,
} from "../src/domain/conquest/game.ts";
import { getLayout } from "../src/domain/hex/layout.ts";
import { validTargets } from "../src/domain/conquest/targets.ts";
import { parseClientMessage, PROTOCOL_VERSION } from "../src/shared/protocol.ts";
import type { TurnReport } from "../src/domain/conquest/resolve.ts";
import { cue, details, headline, summarize, tone } from "../src/client/play/roundSummary.ts";
import { LINE_KINDS, linesOf, pickLine } from "../src/client/lib/announcer.ts";
import { detectTier, isSoftware, TIERS } from "../src/client/board3d/qualityRules.ts";
import { DEFAULT_PREFS, loadPrefs } from "../src/client/lib/audioPrefs.ts";

const T0 = 1_000_000;

describe("planning window (H-44)", () => {
  it("is 60 seconds", () => {
    expect(PLANNING_MS).toBe(60_000);
    const g = createGame(2, T0, 1, () => 0.5);
    expect(g.phaseEndsAt - g.phaseStartedAt).toBe(60_000);
  });

  it("ends early only when every connected player has locked", () => {
    const g = createGame(3, T0, 1, () => 0.5);
    const all = new Set([0, 1, 2]);
    setLocked(g, 0, true);
    expect(maybeResolveEarly(g, all, T0 + 1000)).toBe(false);
    setLocked(g, 1, true);
    expect(maybeResolveEarly(g, all, T0 + 2000)).toBe(false);
    // locking doesn't move the deadline for anyone else
    expect(g.phaseEndsAt).toBe(T0 + PLANNING_MS);
    setLocked(g, 2, true);
    expect(maybeResolveEarly(g, all, T0 + 3000)).toBe(true);
    expect(g.phase).toBe("resolution");
  });

  it("refuses orders after the deadline even before the alarm has run", () => {
    const g = createGame(2, T0, 1, () => 0.5);
    const home = getLayout(2).homes[0]!;
    // the server runs advance() before reading each message
    advance(g, T0 + PLANNING_MS);
    expect(setOrder(g, 0, 0, { kind: "fortify", at: home }).ok).toBe(false);
  });
});

describe("independent planning", () => {
  it("one player's orders and lock never touch another's", () => {
    const g = createGame(2, T0, 1, () => 0.5);
    const board = { layout: getLayout(2), territories: g.territories, turn: g.turn, event: null };
    const a = validTargets(board, 0, "fortify")[0]!,
      b = validTargets(board, 1, "fortify")[0]!;
    expect(setOrder(g, 0, 0, { kind: "fortify", at: a }).ok).toBe(true);
    expect(setOrder(g, 1, 0, { kind: "fortify", at: b }).ok).toBe(true);
    expect(setOrder(g, 1, 1, null).ok).toBe(true);
    setLocked(g, 1, true);
    expect(g.orders[0]).toEqual([{ kind: "fortify", at: a }, null, null]);
    expect(g.orders[1]).toEqual([{ kind: "fortify", at: b }, null, null]);
    expect(g.locked).toEqual([false, true]);
    // a seat can't order on another's behalf: its own slots are checked against its own territory
    expect(setOrder(g, 0, 1, { kind: "fortify", at: b }).ok).toBe(false);
    expect(g.orders[1]).toEqual([{ kind: "fortify", at: b }, null, null]);
  });
});

describe("turn-stamped commands", () => {
  const env = { v: PROTOCOL_VERSION, seq: 1 };
  const parse = (o: object) => parseClientMessage(JSON.stringify(o));
  it("accepts orders and locks with or without a turn", () => {
    expect(parse({ ...env, t: "order", slot: 0, order: null, turn: 4 })).toMatchObject({
      t: "order",
      turn: 4,
    });
    expect(parse({ ...env, t: "order", slot: 0, order: null })).not.toHaveProperty("turn");
    expect(parse({ ...env, t: "lock", locked: true, turn: 2 })).toMatchObject({ turn: 2 });
  });
  it("rejects a malformed turn", () => {
    expect(parse({ ...env, t: "order", slot: 0, order: null, turn: -1 })).toBeNull();
    expect(parse({ ...env, t: "lock", locked: true, turn: "3" })).toBeNull();
  });
});

const report = (r: Partial<TurnReport>): TurnReport => ({
  dropped: [],
  fortified: [],
  reinforcements: [],
  battles: [],
  conquests: [],
  growth: [],
  recovery: [],
  event: null,
  rally: [],
  ...r,
});
const side = (seat: number, strength = 3) => ({ seats: [seat], strength, sent: strength, from: [0] });
const battle = (target: number, defender: number | null, captor: number | null, attackers: number[]) => ({
  target,
  defender,
  garrison: 2,
  fortified: false,
  defence: 2,
  sides: attackers.map((s) => side(s)),
  captor,
  after: 1,
});

describe("round popup (H-46)", () => {
  const names = ["Mira", "Theo", "Ines"];
  const CORE = 99;
  const none = { holder: null, hold: 0 };

  it("says what happened to this player: 2 conquered and 1 lost", () => {
    const r = report({
      battles: [battle(5, 1, 0, [0]), battle(7, 0, 2, [2])],
      conquests: [{ target: 9, seats: [0], winner: 0 }],
    });
    const s = summarize(r, 0, null, CORE, none, false);
    expect(s.conquered).toBe(2);
    expect(s.lost).toBe(1);
    expect(headline(s)).toBe("You conquered 2 territories and lost 1.");
    expect(tone(s)).toBe("mixed");
    // the other players get their own outcome from the same report
    expect(headline(summarize(r, 1, null, CORE, none, false))).toBe("You lost 1 territory.");
    expect(headline(summarize(r, 2, null, CORE, none, false))).toBe("You conquered 1 territory.");
  });

  it("reports defence, failed attacks and a Pincer partner's capture", () => {
    const pincer = { ...battle(4, 2, 0, []), sides: [{ seats: [0, 1], strength: 6, sent: 6, from: [0] }] };
    const r = report({ battles: [battle(3, 0, null, [1]), battle(8, 2, null, [0]), pincer] });
    const s = summarize(r, 1, null, CORE, none, false);
    expect(s.assisted).toBe(1);
    expect(s.failed).toBe(1);
    const me = summarize(r, 0, null, CORE, none, false);
    expect(me.defended).toBe(1);
    expect(me.failed).toBe(1);
    expect(me.conquered).toBe(1);
    expect(details(s, names)).toContain("1 Pincer capture supported");
  });

  it("puts the CORE first, for the taker, the loser and everyone else", () => {
    const r = report({ battles: [battle(CORE, 1, 2, [2])] });
    const held = { holder: 2, hold: 0 };
    expect(headline(summarize(r, 2, null, CORE, held, false))).toBe("You captured the CORE!");
    expect(headline(summarize(r, 1, null, CORE, held, false))).toBe("You lost the CORE.");
    const other = summarize(r, 0, null, CORE, held, false);
    expect(details(other, names)).toContain("Ines took the CORE");
    expect(cue(other, names)).toMatchObject({ sfx: "coreLost", priority: 3 });
    expect(cue(summarize(r, 2, null, CORE, held, false), names)).toMatchObject({
      sfx: "coreTake",
      priority: 3,
    });
  });

  it("shows the holder's Hold progress from the server's count", () => {
    const s = summarize(report({}), 1, null, CORE, { holder: 1, hold: 2 }, false);
    expect(s.hold).toBe(2);
    expect(details(s, names)).toContain("CORE Hold 2/3");
    expect(cue(s, names).sfx).toBe("coreHold");
  });

  it("is quiet on a quiet turn", () => {
    const s = summarize(report({}), 0, null, CORE, none, false);
    expect(headline(s)).toBe("A quiet turn for you.");
    expect(cue(s, names)).toMatchObject({ sfx: "resolve", line: "" });
  });
});

describe("narrator", () => {
  it("fills names and never repeats a line twice running", () => {
    for (const k of LINE_KINDS) {
      if (linesOf(k).length < 2) continue;
      let last = "";
      for (let i = 0; i < 12; i++) {
        const line = pickLine(k, { name: "Ines", n: 2, hold: 1, event: "Fog" }, () => 0.5);
        expect(line).not.toBe(last);
        expect(line).not.toMatch(/\{\w+\}/);
        last = line;
      }
    }
  });
  it("keeps lines short", () => {
    for (const k of LINE_KINDS)
      for (const l of linesOf(k)) expect(l.split(" ").length).toBeLessThanOrEqual(10);
  });
});

describe("audio settings", () => {
  it("defaults to everything on, music quiet", () => {
    const p = loadPrefs(null, null);
    expect(p).toEqual(DEFAULT_PREFS);
    expect(p.music.volume).toBeLessThan(p.sfx.volume);
  });
  it("keeps saved levels and ignores nonsense", () => {
    const p = loadPrefs(
      JSON.stringify({ muted: true, music: { on: false, volume: 0.1 }, voice: { volume: 7 } }),
      null,
    );
    expect(p.muted).toBe(true);
    expect(p.music).toEqual({ on: false, volume: 0.1 });
    expect(p.voice.volume).toBe(DEFAULT_PREFS.voice.volume);
  });
  it("carries over the old effects switch", () => {
    expect(loadPrefs(null, JSON.stringify({ sfx: false })).sfx.on).toBe(false);
    expect(loadPrefs(null, "{broken").sfx.on).toBe(true);
  });
});

describe("3D quality tiers", () => {
  it("gives desktops with a GPU the full board", () => {
    expect(
      detectTier({ gpu: "ANGLE (NVIDIA GeForce RTX 3060)", memory: 16, cores: 12, shortSide: 1080 }),
    ).toBe("high");
  });
  it("gives phones and small-memory devices the medium tier", () => {
    expect(detectTier({ coarse: true, gpu: "Apple GPU" })).toBe("medium");
    expect(detectTier({ memory: 4, cores: 8 })).toBe("medium");
  });
  it("drops software rendering to the low tier", () => {
    expect(isSoftware("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))")).toBe(true);
    expect(isSoftware("Microsoft Basic Render Driver")).toBe(true);
    expect(detectTier({ gpu: "llvmpipe (LLVM 15.0.7, 256 bits)" })).toBe("low");
  });
  it("honours a remembered or requested tier", () => {
    expect(detectTier({ stored: "low", gpu: "RTX" })).toBe("low");
    expect(detectTier({ search: "?quality=high", stored: "low" })).toBe("high");
  });
  it("never removes the board: every tier still draws it", () => {
    for (const t of Object.values(TIERS)) {
      expect(t.dpr[0]).toBeGreaterThanOrEqual(1);
      expect(t.texDir === "" || t.texDir === "512/").toBe(true);
    }
  });
});
