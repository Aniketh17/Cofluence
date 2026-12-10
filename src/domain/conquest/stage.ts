/**
 * Match duration (SPEC §14.1, H-39): turns 1–20 are the standard match; after that the match runs in
 * overtime blocks of five turns (21–25, 26–30, …) without end. This is a display label only: it is a
 * pure function of the turn number, it is never stored, and no rule, reward, event or counter reads
 * it. The match still ends only by a CORE win, a forfeit, a unanimous draw or everyone leaving.
 */
export const STANDARD_TURNS = 20;
export const OVERTIME_BLOCK_TURNS = 5;

export interface MatchStage {
  /** 0 during the standard match, then 1, 2, 3, … for each overtime block. */
  overtime: number;
  /** First and last turn of the current stage (turns 1–20, then each block of five). */
  first: number;
  last: number;
}

export function matchStage(turn: number): MatchStage {
  const t = Math.max(1, Math.floor(turn));
  if (t <= STANDARD_TURNS) return { overtime: 0, first: 1, last: STANDARD_TURNS };
  const overtime = Math.ceil((t - STANDARD_TURNS) / OVERTIME_BLOCK_TURNS);
  const first = STANDARD_TURNS + (overtime - 1) * OVERTIME_BLOCK_TURNS + 1;
  return { overtime, first, last: first + OVERTIME_BLOCK_TURNS - 1 };
}

/** True on the first turn of an overtime block (21, 26, 31, …). */
export const startsOvertimeBlock = (turn: number): boolean => {
  const s = matchStage(turn);
  return s.overtime > 0 && s.first === turn;
};
