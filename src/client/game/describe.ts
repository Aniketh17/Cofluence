import { FACILITIES, CORE } from "../../domain/constants.ts";
import type { AcceptedPact, NodeId, ResolutionStep } from "../../domain/types.ts";

export const nodeName = (n: NodeId) => (n === CORE ? "the CORE" : FACILITIES[n]!.name);

export interface StepText {
  text: string;
  tone: "good" | "bad" | "neutral" | "gold";
  node: NodeId | null;
}

export function stepNode(s: ResolutionStep, pacts: AcceptedPact[]): NodeId | null {
  const a = s.action;
  if (a) return a.kind === "expand" ? a.to : a.kind === "shift" ? a.to : a.node;
  if (s.kind === "pactBonus") return pacts.find((p) => p.a === s.playerId && p.b === s.partner)?.node ?? null;
  return null;
}

export function describeStep(
  s: ResolutionStep,
  name: (id: string) => string,
  pacts: AcceptedPact[],
): StepText {
  const who = name(s.playerId);
  const node = stepNode(s, pacts);
  const a = s.action;
  if (s.kind === "pass") return { text: `${who} held position.`, tone: "neutral", node: null };
  if (s.kind === "pactBonus") {
    const partner = name(s.partner ?? "");
    return s.outcome === "success"
      ? {
          text: `PACT complete! ${who} & ${partner} each gain +${s.bonus} at ${nodeName(node ?? 0)}.`,
          tone: "gold",
          node,
        }
      : { text: `${who} & ${partner}'s PACT bonus fizzled: ${s.reason}`, tone: "bad", node };
  }
  if (!a) return { text: `${who} acted.`, tone: "neutral", node };
  const fail = (verb: string) => ({
    text: `${who}'s ${verb} failed: ${s.reason}`,
    tone: "bad" as const,
    node,
  });
  switch (a.kind) {
    case "expand":
      return s.outcome === "success"
        ? { text: `${who} expanded +${s.amount} into ${nodeName(a.to)}.`, tone: "good", node }
        : fail(`EXPAND into ${nodeName(a.to)}`);
    case "shift":
      return s.outcome === "success"
        ? {
            text: `${who} shifted ${a.count} from ${nodeName(a.from)} to ${nodeName(a.to)}.`,
            tone: "good",
            node,
          }
        : fail(`SHIFT to ${nodeName(a.to)}`);
    case "disrupt":
      if (s.outcome === "blocked")
        return {
          text: `${who}'s DISRUPT on ${name(a.target)} at ${nodeName(a.node)} was blocked by FORTIFY!`,
          tone: "neutral",
          node,
        };
      return s.outcome === "success"
        ? {
            text: `${who} disrupted ${name(a.target)} at ${nodeName(a.node)}: −1 Presence.`,
            tone: "bad",
            node,
          }
        : fail(`DISRUPT at ${nodeName(a.node)}`);
    case "fortify":
      return s.outcome === "success"
        ? { text: `${who} fortified ${nodeName(a.node)}.`, tone: "neutral", node }
        : fail("FORTIFY");
  }
}
