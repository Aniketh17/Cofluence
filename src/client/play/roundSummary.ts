/**
 * One player's view of a resolved turn, for the round popup and its sound (H-46). Worked out on each
 * player's screen from the public turn report the server sent, so it can only ever describe what
 * the server decided; it never reveals another player's orders beyond what the report shows.
 */
import type { TurnReport } from "../../domain/conquest/resolve.ts";
import type { Territory } from "../../domain/conquest/targets.ts";
import type { SfxName } from "../lib/audioPrefs.ts";
import { pickLine, type LineKind } from "../lib/announcer.ts";

export interface RoundSummary {
  conquered: number;
  lost: number;
  defended: number;
  failed: number;
  assisted: number;
  reinforced: number;
  fortified: number;
  dropped: number;
  mission: boolean;
  coreTaken: boolean;
  coreLost: boolean;
  /** Someone else took the CORE this turn (their seat). */
  coreRival: number | null;
  /** The viewer's Hold after this turn, when the viewer holds the CORE and it went up. */
  hold: number | null;
  /** The viewer's CORE was attacked and held. */
  coreThreat: boolean;
}

export function summarize(
  report: TurnReport,
  seat: number,
  before: readonly Territory[] | null,
  coreId: number,
  core: { holder: number | null; hold: number },
  missionDone: boolean,
): RoundSummary {
  const s: RoundSummary = {
    conquered: 0,
    lost: 0,
    defended: 0,
    failed: 0,
    assisted: 0,
    reinforced: 0,
    fortified: 0,
    dropped: 0,
    mission: missionDone,
    coreTaken: false,
    coreLost: false,
    coreRival: null,
    hold: null,
    coreThreat: false,
  };
  for (const b of report.battles) {
    const mine = b.sides.find((x) => x.seats.includes(seat));
    if (b.captor === seat) {
      s.conquered++;
      if (b.target === coreId) s.coreTaken = true;
    } else if (mine) {
      if (b.captor !== null && mine.seats.includes(b.captor)) s.assisted++;
      else s.failed++;
    }
    if (b.defender === seat) {
      if (b.captor !== null && b.captor !== seat) {
        s.lost++;
        if (b.target === coreId) s.coreLost = true;
      } else if (b.captor === null) {
        s.defended++;
        if (b.target === coreId) s.coreThreat = true;
      }
    }
    if (b.target === coreId && b.captor !== null && b.captor !== seat) s.coreRival = b.captor;
  }
  for (const c of report.conquests) if (c.winner === seat) s.conquered++;
  s.reinforced = report.reinforcements.filter((r) => r.seat === seat).length;
  s.fortified = report.fortified.filter((id) => before?.[id]?.owner === seat).length;
  s.dropped = report.dropped.filter((d) => d.seat === seat).length;
  if (!s.coreTaken && core.holder === seat && core.hold > 0) s.hold = core.hold;
  return s;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The popup's headline, in the second person: "You conquered 2 territories and lost 1." */
export function headline(s: RoundSummary): string {
  if (s.coreTaken) return "You captured the CORE!";
  if (s.coreLost) return "You lost the CORE.";
  if (s.conquered && s.lost)
    return `You conquered ${plural(s.conquered, "territory", "territories")} and lost ${s.lost}.`;
  if (s.conquered) return `You conquered ${plural(s.conquered, "territory", "territories")}.`;
  if (s.lost) return `You lost ${plural(s.lost, "territory", "territories")}.`;
  if (s.defended) return `You held off ${plural(s.defended, "attack")}.`;
  if (s.failed) return `Your ${s.failed === 1 ? "attack was" : `${s.failed} attacks were`} repelled.`;
  if (s.reinforced || s.fortified) return "You strengthened your lines.";
  return "A quiet turn for you.";
}

/** Secondary facts, shown as small chips under the headline. */
export function details(s: RoundSummary, names: readonly string[]): string[] {
  const out: string[] = [];
  if (s.hold !== null) out.push(`CORE Hold ${s.hold}/3`);
  if (s.coreRival !== null && !s.coreLost) out.push(`${names[s.coreRival] ?? "A rival"} took the CORE`);
  if (s.conquered && (s.coreTaken || s.coreLost)) out.push(`${plural(s.conquered, "capture")}`);
  if (s.lost && (s.coreTaken || s.coreLost)) out.push(`${s.lost} lost`);
  if (s.defended && (s.conquered || s.lost || s.coreTaken || s.coreLost))
    out.push(`${plural(s.defended, "attack")} held off`);
  if (s.failed && (s.conquered || s.lost || s.defended)) out.push(`${plural(s.failed, "attack")} repelled`);
  if (s.assisted) out.push(`${plural(s.assisted, "Pincer capture")} supported`);
  if (s.reinforced) out.push(`${plural(s.reinforced, "reinforcement")}`);
  if (s.fortified) out.push(`${plural(s.fortified, "fortification")}`);
  if (s.mission) out.push("Mission complete");
  if (s.dropped) out.push(`${plural(s.dropped, "order")} dropped`);
  return out;
}

export type Tone = "good" | "bad" | "mixed" | "neutral" | "core";

export function tone(s: RoundSummary): Tone {
  if (s.coreTaken) return "core";
  if (s.coreLost || (s.lost && !s.conquered)) return "bad";
  if (s.conquered && s.lost) return "mixed";
  if (s.conquered || s.defended || s.mission) return "good";
  return "neutral";
}

/**
 * The single most important cue for this turn (one effect and at most one narrator line), so a busy
 * resolution never turns into a pile-up of sounds. Priority 3 lines interrupt the narrator.
 */
export function cue(
  s: RoundSummary,
  names: readonly string[],
): { sfx: SfxName; line: string; priority: number } {
  const say = (kind: LineKind, fill?: Record<string, string | number>) => pickLine(kind, fill);
  if (s.coreTaken) return { sfx: "coreTake", line: say("coreTaken"), priority: 3 };
  if (s.coreLost) return { sfx: "coreLost", line: say("coreLost"), priority: 3 };
  if (s.coreRival !== null)
    return {
      sfx: "coreLost",
      line: say("coreRival", { name: names[s.coreRival] ?? "A rival" }),
      priority: 3,
    };
  if (s.hold !== null) return { sfx: "coreHold", line: say("coreHold", { hold: s.hold }), priority: 2 };
  if (s.coreThreat) return { sfx: "defend", line: say("coreThreat"), priority: 2 };
  if (s.mission) return { sfx: "mission", line: say("mission"), priority: 2 };
  if (s.conquered > 1) return { sfx: "hit", line: say("captureMany", { n: s.conquered }), priority: 2 };
  if (s.conquered) return { sfx: "hit", line: say("capture"), priority: 2 };
  if (s.lost) return { sfx: "fail", line: say("lost"), priority: 2 };
  if (s.defended) return { sfx: "defend", line: say("defended"), priority: 1 };
  if (s.failed) return { sfx: "fail", line: say("attackFailed"), priority: 1 };
  if (s.reinforced) return { sfx: "reinforce", line: "", priority: 0 };
  if (s.fortified) return { sfx: "fortify", line: "", priority: 0 };
  return { sfx: "resolve", line: "", priority: 0 };
}
