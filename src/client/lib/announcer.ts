/**
 * The narrator's lines (docs/AUDIO.md): short, measured, a strategist's voice rather than a cartoon.
 * Every line is original. Lines of one kind rotate so the same words don't come twice in a row.
 */
export type LineKind =
  | "capture"
  | "captureMany"
  | "attackFailed"
  | "defended"
  | "lost"
  | "reinforced"
  | "fortified"
  | "mission"
  | "event"
  | "coreTaken"
  | "coreHold"
  | "coreThreat"
  | "coreLost"
  | "coreRival"
  | "quiet"
  | "victory"
  | "defeat"
  | "rematch";

const LINES: Record<LineKind, string[]> = {
  capture: [
    "That was well played.",
    "Ground taken. Well done.",
    "A clean capture.",
    "The standard is raised. Good work.",
    "Your banner flies over new ground.",
  ],
  captureMany: [
    "{n} territories taken. A fine turn.",
    "An advance on many fronts. {n} territories won.",
    "{n} captures. The island takes notice.",
  ],
  attackFailed: [
    "The attack was repelled.",
    "They held. Regroup and strike again.",
    "Not this time. Gather your strength.",
  ],
  defended: ["Your walls held.", "The defence stands firm.", "An attack broken on your lines."],
  lost: [
    "Ground lost. It can be won back.",
    "A territory has fallen to the enemy.",
    "We lost ground this turn.",
  ],
  reinforced: ["Reinforcements have arrived.", "Troops in position."],
  fortified: ["The fortifications are ready.", "Defences raised."],
  mission: [
    "Secret mission accomplished.",
    "Your mission is complete. Fresh troops await at home.",
    "Mission fulfilled. Well executed.",
  ],
  event: ["An omen: {event}.", "Hear this: {event}.", "The island turns: {event}."],
  coreTaken: [
    "The CORE is yours. Now hold it.",
    "You have seized the CORE. Three turns to victory.",
    "The CORE falls to you. Stand firm.",
  ],
  coreHold: [
    "Hold {hold} of 3. Stand firm.",
    "The CORE holds. {hold} of 3.",
    "{hold} of 3. The prize is near.",
  ],
  coreThreat: ["The CORE is under attack.", "They are at the gates of the CORE."],
  coreLost: ["The CORE has fallen.", "You have lost the CORE.", "The CORE is lost. Take it back."],
  coreRival: [
    "{name} has seized the CORE.",
    "{name} now holds the CORE.",
    "The CORE belongs to {name}. Stop them.",
  ],
  quiet: [],
  victory: [
    "Victory. The island is yours.",
    "A triumph. Well played, commander.",
    "The CORE is held. Victory.",
  ],
  defeat: [
    "{name} has won the match.",
    "Defeat. {name} holds the island.",
    "The match goes to {name}. Well fought.",
  ],
  rematch: ["A new match begins.", "To your positions. A new match begins."],
};

const lastIndex = new Map<LineKind, number>();

/** A line of the given kind with its blanks filled, never the same one twice running. */
export function pickLine(
  kind: LineKind,
  fill: Record<string, string | number> = {},
  rnd = Math.random,
): string {
  const options = LINES[kind];
  if (!options.length) return "";
  let i = Math.floor(rnd() * options.length);
  if (options.length > 1 && i === lastIndex.get(kind)) i = (i + 1) % options.length;
  lastIndex.set(kind, i);
  return options[i]!.replace(/\{(\w+)\}/g, (_, k: string) => String(fill[k] ?? ""));
}

export const LINE_KINDS = Object.keys(LINES) as LineKind[];
export const linesOf = (kind: LineKind) => LINES[kind];
