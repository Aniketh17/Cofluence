/**
 * Fixed example board states for the Board Lab prototype. They are static snapshots for
 * previewing the map; nothing here plays or makes decisions.
 */
import { getLayout, routeTo, usableGatesByDistance, type BoardLayout } from "../../domain/hex/layout.ts";
import { walkDistances } from "../../domain/hex/fairness.ts";
import type { Territory } from "../../domain/conquest/targets.ts";

export type ScenarioId = "opening" | "midgame" | "siege";

export const SCENARIOS: { id: ScenarioId; label: string; blurb: string }[] = [
  { id: "opening", label: "Opening", blurb: "Turn 1: every player has only a Home Base with 4 troops." },
  {
    id: "midgame",
    label: "Mid-game",
    blurb: "Empires have met. Seat 1 is qualified for the CORE with an 8-stack on its Gate.",
  },
  {
    id: "siege",
    label: "CORE held",
    blurb: "Seat 2 holds the CORE (hold 2/3). Others must break its route or storm the bridge.",
  },
];

export interface Scenario {
  layout: BoardLayout;
  territories: Territory[];
  fortified: Set<number>;
  coreHold: { seat: number; hold: number } | null;
}

const h3 = (id: number) => ((Math.imul(id + 1, 2654435761) >>> 0) % 3) + 1;

/** Tiles strictly nearest to each seat's Home Base. */
function exclusiveRegions(layout: BoardLayout) {
  const d = layout.homes.map((h) => walkDistances(layout, h));
  return layout.tiles.map((t) => {
    if (t.id === layout.coreId) return null;
    const ds = d.map((x) => x[t.id]!);
    const best = Math.min(...ds);
    const w = ds.flatMap((x, i) => (x === best ? [i] : []));
    return w.length === 1 ? w[0]! : null;
  });
}

/** The route from a seat's Home Base to its nearest usable Gate (never its own region's). */
function pathHomeToGate(layout: BoardLayout, seat: number): number[] {
  return routeTo(layout, seat, entryGate(layout, seat));
}

const entryGate = (layout: BoardLayout, seat: number): number => usableGatesByDistance(layout, seat)[0]!;

export function buildScenario(players: number, id: ScenarioId): Scenario {
  const layout = getLayout(players);
  const territories: Territory[] = layout.tiles.map(() => ({ owner: null, troops: 0 }));
  territories[layout.coreId] = { owner: null, troops: 6 };
  const fortified = new Set<number>();
  let coreHold: Scenario["coreHold"] = null;

  if (id === "opening") {
    layout.homes.forEach((h, s) => (territories[h] = { owner: s, troops: 4 }));
    // Each seat starts with its own region's Gate (G-3); Free Gates stay neutral.
    layout.gates.forEach((g, i) => {
      const origin = layout.gateOrigin[i];
      if (origin !== null && origin !== undefined) territories[g] = { owner: origin, troops: 2 };
    });
    return { layout, territories, fortified, coreHold };
  }

  const region = exclusiveRegions(layout);
  layout.homes.forEach((home, s) => {
    const d = walkDistances(layout, home);
    for (const t of layout.tiles) {
      if (region[t.id] === s && d[t.id]! <= 2) territories[t.id] = { owner: s, troops: h3(t.id) };
    }
    territories[home] = { owner: s, troops: 6 };
  });

  // Seat 1 has pushed to its Gate and is qualified (>= 9 territories, connected route).
  const lead = Math.min(1, players - 1);
  for (const id2 of pathHomeToGate(layout, lead))
    territories[id2] = { owner: lead, troops: Math.max(territories[id2]!.troops, 2) };
  const dLead = walkDistances(layout, layout.homes[lead]!);
  const extra = layout.tiles
    .filter((t) => region[t.id] === lead && territories[t.id]!.owner === null)
    .sort((a, b) => dLead[a.id]! - dLead[b.id]!);
  for (const t of extra) {
    if (territories.filter((x, i) => x.owner === lead && i !== layout.coreId).length >= 10) break;
    territories[t.id] = { owner: lead, troops: h3(t.id) };
  }
  territories[entryGate(layout, lead)] = { owner: lead, troops: 8 };

  // Seat 0 fortified two territories; a few borders already show shields in this snapshot.
  const seat0 = layout.tiles.filter((t) => territories[t.id]!.owner === 0 && t.kind === "land");
  seat0.slice(-2).forEach((t) => fortified.add(t.id));

  if (id === "siege" && players >= 3) {
    const holder = 2;
    for (const id2 of pathHomeToGate(layout, holder)) territories[id2] = { owner: holder, troops: 3 };
    const dH = walkDistances(layout, layout.homes[holder]!);
    const more = layout.tiles
      .filter((t) => region[t.id] === holder && territories[t.id]!.owner === null)
      .sort((a, b) => dH[a.id]! - dH[b.id]!);
    for (const t of more) {
      if (territories.filter((x, i) => x.owner === holder && i !== layout.coreId).length >= 10) break;
      territories[t.id] = { owner: holder, troops: 2 };
    }
    territories[layout.coreId] = { owner: holder, troops: 5 };
    fortified.add(layout.coreId);
    coreHold = { seat: holder, hold: 2 };
  }
  return { layout, territories, fortified, coreHold };
}
