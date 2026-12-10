/**
 * The Gate Lab's view of the boards. The boards themselves now live in the engine
 * (src/domain/hex/layout.ts, version 2); this file only adds the spec the analysis tools read.
 */
import {
  GATE_BOARDS,
  buildGateLayout as buildEngineLayout,
  getLayout,
  routeDistances,
  type BoardLayout,
  type GateBoardSpec,
} from "../../domain/hex/layout.ts";

export { GATE_BOARDS, type GateBoardSpec };

export interface GateLayout extends BoardLayout {
  readonly spec: GateBoardSpec;
}

const cache = new Map<number, GateLayout>();

export function getGateLayout(players: number): GateLayout {
  let l = cache.get(players);
  if (!l) {
    l = { ...getLayout(players, 2), spec: GATE_BOARDS[players]! };
    cache.set(players, l);
  }
  return l;
}

/** Builds a board from a spec. Used by the search tool. */
export const buildGateLayout = (spec: GateBoardSpec): GateLayout => ({ ...buildEngineLayout(spec), spec });

/** Walking distance from a seat's Home Base (undefined where unreachable), as the rules allow a route. */
export function walk(l: Pick<BoardLayout, "tiles" | "adjacency" | "coreId" | "homes">, seat: number) {
  return routeDistances(l, seat).map((d) => (Number.isFinite(d) ? d : undefined));
}
