/** Plain-language names and descriptions for the planning screen and the turn report. */
import { faction } from "../../domain/constants.ts";
import { gateOriginOf, type BoardLayout } from "../../domain/hex/layout.ts";
import type { Order } from "../../domain/conquest/orders.ts";
import { FORTIFY_BONUS, fight, type BattleReport } from "../../domain/conquest/resolve.ts";
import { EVENTS, fortifyBonusFor, sideModifierFor, type EventId } from "../../domain/conquest/events.ts";
import type { MatchEvent } from "../../domain/conquest/game.ts";
import type { SeatView } from "../../shared/view.ts";
import type { SeatStyle } from "../map/HexMap.tsx";
import { FACILITY_NAMES } from "../map/TileArt.tsx";

export const seatStyle = (s: Pick<SeatView, "name" | "color" | "emblem">): SeatStyle => ({
  name: s.name,
  color: faction(s.color).hex,
  deep: faction(s.color).deep,
  soft: faction(s.color).soft,
  emblem: s.emblem,
});

export function tileName(layout: BoardLayout, id: number, seats?: readonly { name: string }[]): string {
  const t = layout.tiles[id];
  if (!t) return `#${id}`;
  if (t.kind === "core") return "the CORE";
  if (t.kind === "home") return `${seats?.[t.seat!]?.name ?? "a"}'s Home Base`;
  if (t.kind === "gate") {
    const origin = gateOriginOf(layout, id);
    if (origin === null) return `Free Gate #${id}`;
    const region = origin === undefined ? null : seats?.[origin]?.name;
    return region ? `Gate #${id} (${region}'s region)` : `Gate #${id}`;
  }
  return `${FACILITY_NAMES[t.facility!]} #${id}`;
}

export const COMMAND_LABEL: Record<Order["kind"], string> = {
  conquer: "Conquer",
  attack: "Attack",
  fortify: "Fortify",
  reinforce: "Reinforce",
};

export const COMMAND_HINT: Record<Order["kind"], string> = {
  conquer: "Claim an empty neighbouring territory. 1 troop moves in from next door.",
  attack: "Take an enemy territory next to yours. The bigger force wins; ties go to the defender.",
  fortify: "+2 defence on one of your territories for this turn. Rivals only see it at the reveal.",
  reinforce: "Move troops through your own territory, up to 3 steps. Arrives before any battle.",
};

export function describeOrder(o: Order, layout: BoardLayout, seats: readonly { name: string }[]): string {
  const n = (id: number) => tileName(layout, id, seats);
  switch (o.kind) {
    case "conquer":
      return `Conquer ${n(o.to)} from ${n(o.from)}`;
    case "attack":
      return `Attack ${n(o.to)} with ${o.count} from ${n(o.from)}`;
    case "fortify":
      return `Fortify ${n(o.at)}`;
    case "reinforce":
      return `Move ${o.count} from ${n(o.from)} to ${n(o.to)}`;
  }
}

/**
 * What happens if this force hits this garrison alone, with and without a shield, under this turn's
 * event. Uses the engine's own battle function.
 */
export function battleOutlook(
  send: number,
  garrison: number,
  event: EventId | null = null,
  atCore = false,
): { open: string; shielded: string } {
  const strength = Math.max(0, send + sideModifierFor(event, atCore));
  const shield = fortifyBonusFor(event, FORTIFY_BONUS);
  const vs = strength === send ? `${send}` : `${send} (strength ${strength})`;
  const line = (bonus: number) => {
    const r = fight(strength, 0, garrison, bonus, event);
    return r.captured ? `captured, ${r.after} move in` : `repelled, they keep ${r.after}`;
  };
  return {
    open: `${vs} vs ${garrison}: ${line(0)}`,
    shielded: `${vs} vs ${garrison + shield}: ${line(shield)}`,
  };
}

export function describeBattle(
  b: BattleReport,
  layout: BoardLayout,
  seats: readonly { name: string }[],
): string {
  const who = (s: number[]) => s.map((x) => seats[x]?.name ?? "?").join(" + ");
  const sides = b.sides.map((s) => `${who(s.seats)} ${s.strength}`).join(", ");
  const def =
    b.defender === null
      ? `guardian ${b.garrison}`
      : `${seats[b.defender]?.name ?? "?"} ${b.garrison}${b.fortified ? `+${b.defence - b.garrison}` : ""}`;
  const place = tileName(layout, b.target, seats);
  if (b.captor !== null)
    return `${seats[b.captor]?.name} captured ${place} (${sides} vs ${def}), ${b.after} moved in.`;
  return `${place} held (${sides} vs ${def}).`;
}

/** Roman numerals for turn counts and Hold progress (1 to 3999; anything else as digits). */
export function roman(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 3999) return String(n);
  const table: [number, string][] = [
    [1000, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ];
  let out = "";
  for (const [v, s] of table)
    while (n >= v) {
      out += s;
      n -= v;
    }
  return out;
}

/** One line of the public match timeline (SPEC §15), in plain language. */
export function describeTimeline(
  e: MatchEvent,
  layout: BoardLayout,
  seats: readonly { name: string }[],
): string {
  const who = (s: number) => seats[s]?.name ?? `Player ${s + 1}`;
  switch (e.kind) {
    case "event":
      return `Event: ${EVENTS[e.event].name}`;
    case "gate":
      return `${who(e.seat)} took ${tileName(layout, e.tile, seats)}${e.from !== null ? ` from ${who(e.from)}` : ""}`;
    case "core-capture":
      return `${who(e.seat)} captured the CORE${e.from !== null ? ` from ${who(e.from)}` : ""}`;
    case "core-hold":
      return `${who(e.seat)} held the CORE: Hold ${e.hold} of 3`;
    case "core-reset":
      return `${who(e.seat)}'s Hold reset to 0`;
    case "pincer":
      return `Pincer: ${who(e.lead)} took ${tileName(layout, e.tile, seats)} with ${who(e.supporter)}'s support`;
    case "betrayal":
      return `${who(e.seat)} broke their Truce with ${who(e.against)}`;
    case "mission":
      return `${who(e.seat)} completed their mission`;
    case "depart":
      return `${who(e.seat)} left the match`;
    case "draw-rejected":
      return `A draw proposed by ${who(e.seat)} was not agreed`;
  }
}
