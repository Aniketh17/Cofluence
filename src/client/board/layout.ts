import { CORE, NODE_COUNT } from "../../domain/constants.ts";
import type { NodeId } from "../../domain/types.ts";

export const VIEW_W = 1000;
export const VIEW_H = 1000;
const CX = 500;
const CY = 505;
const RX = 372;
const RY = 318;

/** Screen anchor (island top-centre) for each node. Node 0 is at the top, clockwise. */
export const NODE_POS: [number, number][] = Array.from({ length: NODE_COUNT }, (_, n) => {
  if (n === CORE) return [CX, CY];
  const a = -Math.PI / 2 + (n * Math.PI) / 4;
  return [CX + RX * Math.cos(a), CY + RY * Math.sin(a)];
});

export const pos = (n: NodeId) => NODE_POS[n]!;

/** Islands drawn back-to-front (smaller y first). */
export const DRAW_ORDER: NodeId[] = [...Array(NODE_COUNT).keys()].sort(
  (a, b) => pos(a)[1] - pos(b)[1] || a - b,
);

export const chipAnchor = (n: NodeId): [number, number] => {
  const [x, y] = pos(n);
  return [x, y + (n === CORE ? 92 : 74)];
};
