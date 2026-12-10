/** The board analysis now lives in the engine (src/domain/hex/fairness.ts); re-exported for the Gate Lab tools. */
export {
  analyse,
  disjointRoutes,
  type BoardAnalysis,
  type GateOption,
  type SeatAnalysis,
} from "../../domain/hex/fairness.ts";
