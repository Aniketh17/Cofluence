import { useEffect, useRef, useState } from "react";
import { NODE_COUNT, type ColorId, type EmblemId } from "../../domain/constants.ts";
import { controller } from "../../domain/board.ts";
import type { MatchView } from "../../shared/view.ts";
import type { Presence, ResolutionStep } from "../../domain/types.ts";
import type { BoardEffect } from "../board/Board.tsx";
import { sfx } from "../lib/sfx.ts";
import { stepNode } from "./describe.ts";

/**
 * Plays the server's resolution steps one by one during the reveal phase, so players can see
 * what changed and why. Presence shown on the board walks from the pre-reveal state through each
 * step's snapshot. Purely presentational: the authoritative result is already final.
 */
export function useReveal(match: MatchView, colorOf: (id: string) => { color: ColorId; emblem: EmblemId }) {
  const preReveal = useRef<Presence>(match.presence);
  const [index, setIndex] = useState(-1);
  const [effects, setEffects] = useState<BoardEffect[]>([]);
  const playedFor = useRef<string | null>(null);
  const scoredFor = useRef<string | null>(null);

  // remember the board as it was before the reveal started
  if (match.phase === "actions" || match.phase === "negotiation" || match.phase === "event")
    preReveal.current = match.presence;

  const steps: ResolutionStep[] = match.lastSteps ?? [];
  const revealKey = match.phase === "reveal" || match.phase === "scoring" ? `r${match.round}` : null;

  useEffect(() => {
    if (!revealKey || playedFor.current === revealKey || match.phase !== "reveal") return;
    playedFor.current = revealKey;
    const visible = steps.filter((s) => s.kind !== "pass");
    const per = Math.max(520, Math.min(1050, 7400 / Math.max(1, visible.length)));
    const timers: number[] = [];
    let prev = preReveal.current;
    steps.forEach((s, i) => {
      if (s.kind === "pass") return;
      const order = visible.indexOf(s);
      const before = prev;
      prev = s.presenceAfter;
      timers.push(
        window.setTimeout(
          () => {
            setIndex(i);
            const fx: BoardEffect[] = [];
            const node = stepNode(s, match.pacts);
            const me = colorOf(s.playerId);
            const id = `${revealKey}-${i}`;
            if (s.outcome === "failed") {
              if (node !== null) fx.push({ id: `${id}-f`, type: "fail", node });
              sfx.play("fail");
            } else if (s.kind === "expand" && s.action?.kind === "expand") {
              fx.push({
                id: `${id}-t`,
                type: "tokens",
                from: null,
                to: s.action.to,
                color: me.color,
                count: s.amount ?? 2,
              });
              sfx.play("expand");
            } else if (s.kind === "shift" && s.action?.kind === "shift") {
              fx.push({
                id: `${id}-t`,
                type: "tokens",
                from: s.action.from,
                to: s.action.to,
                color: me.color,
                count: s.action.count,
              });
              sfx.play("shift");
            } else if (s.kind === "disrupt" && s.action?.kind === "disrupt") {
              if (s.outcome === "blocked") {
                fx.push({
                  id: `${id}-s`,
                  type: "shield",
                  node: s.action.node,
                  color: colorOf(s.action.target).color,
                  blocked: true,
                });
                sfx.play("blocked");
              } else {
                fx.push({ id: `${id}-z`, type: "zap", node: s.action.node, color: me.color });
                sfx.play("disrupt");
              }
            } else if (s.kind === "fortify" && s.action?.kind === "fortify") {
              fx.push({
                id: `${id}-s`,
                type: "shield",
                node: s.action.node,
                color: me.color,
                blocked: false,
              });
              sfx.play("fortify");
            } else if (s.kind === "pactBonus" && node !== null) {
              fx.push({ id: `${id}-p`, type: "pact", node, bonus: s.bonus ?? 1 });
              sfx.play("pactAccept");
            }
            // capture flashes
            for (let n = 0; n < NODE_COUNT; n++) {
              const a = controller(before, n);
              const b = controller(s.presenceAfter, n);
              if (b && a !== b) {
                fx.push({ id: `${id}-c${n}`, type: "capture", node: n, color: colorOf(b).color });
                window.setTimeout(() => sfx.play("capture"), 380);
              }
            }
            setEffects((cur) => [...cur.slice(-14), ...fx]);
            const ids = fx.map((f) => f.id);
            window.setTimeout(() => setEffects((cur) => cur.filter((f) => !ids.includes(f.id))), 2200);
          },
          450 + order * per,
        ),
      );
    });
    return () => timers.forEach((t) => window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealKey, match.phase]);

  // scoring floats
  useEffect(() => {
    if (match.phase !== "scoring" || !match.lastScoring) return;
    const key = `s${match.round}`;
    if (scoredFor.current === key) return;
    scoredFor.current = key;
    const fx: BoardEffect[] = [];
    let k = 0;
    for (const ns of match.lastScoring.nodes) {
      for (const [pid, amt] of Object.entries(ns.awards)) {
        const c = colorOf(pid);
        fx.push({
          id: `${key}-${ns.node}-${pid}`,
          type: "score",
          node: ns.node,
          color: c.color,
          emblem: c.emblem,
          amount: amt,
          index: k++,
        });
      }
    }
    fx.slice(0, 10).forEach((_, i) => window.setTimeout(() => sfx.play("score"), 150 + i * 120));
    setEffects(fx);
    const t = window.setTimeout(() => setEffects([]), 3000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match.phase, match.round]);

  // reset between rounds
  useEffect(() => {
    if (match.phase === "event") {
      setIndex(-1);
      setEffects([]);
    }
  }, [match.phase]);

  let presence: Presence = match.presence;
  if (match.phase === "reveal" && playedFor.current === revealKey)
    presence = index < 0 ? preReveal.current : (steps[index]?.presenceAfter ?? match.presence);
  const visibleSteps =
    match.phase === "reveal" ? steps.slice(0, index + 1).filter((s) => s.kind !== "pass") : steps;
  return { presence, effects, visibleSteps, stepIndex: index };
}
