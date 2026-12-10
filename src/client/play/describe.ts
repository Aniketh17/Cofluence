/** Plain-language names and descriptions for the planning screen and the turn report. */
import { COLORS } from "../../domain/constants.ts";
import { gateOriginOf, type BoardLayout } from "../../domain/hex/layout.ts";
import type { Order } from "../../domain/conquest/orders.ts";
import { FORTIFY_BONUS, fight, type BattleReport } from "../../domain/conquest/resolve.ts";
import { fortifyBonusFor, sideModifierFor, type EventId } from "../../domain/conquest/events.ts";
import type { SeatView } from "../../shared/view.ts";
import type { SeatStyle } from "../map/HexMap.tsx";
import { FACILITY_NAMES } from "../map/TileArt.tsx";

export const seatStyle = (s: Pick<SeatView, "name" | "color" | "emblem">): SeatStyle => ({
  name: s.name,
  color: COLORS[s.color].hex,
  deep: COLORS[s.color].deep,
  soft: COLORS[s.color].soft,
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
