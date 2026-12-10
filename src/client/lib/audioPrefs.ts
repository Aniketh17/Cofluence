/** Audio types and saved preferences (no browser APIs here, so they can be tested). */
export type SfxName =
  | "tap"
  | "hover"
  | "select"
  | "lock"
  | "unlock"
  | "phase"
  | "event"
  | "pactSend"
  | "pactAccept"
  | "pactReject"
  | "expand"
  | "shift"
  | "disrupt"
  | "blocked"
  | "fortify"
  | "capture"
  | "score"
  | "tick"
  | "victory"
  | "fail"
  | "join"
  | "error"
  | "message"
  | "whoosh"
  | "open"
  | "close"
  | "confirm"
  | "cancel"
  | "resolve"
  | "attack"
  | "hit"
  | "defend"
  | "reinforce"
  | "mission"
  | "coreTake"
  | "coreLost"
  | "coreHold"
  | "defeat"
  | "rematch";

export type Channel = "music" | "sfx" | "voice";
export type Scene = "menu" | "match";

export interface AudioPrefs {
  muted: boolean;
  music: { on: boolean; volume: number };
  sfx: { on: boolean; volume: number };
  voice: { on: boolean; volume: number };
}

export const DEFAULT_PREFS: AudioPrefs = {
  muted: false,
  music: { on: true, volume: 0.35 },
  sfx: { on: true, volume: 0.7 },
  voice: { on: true, volume: 0.8 },
};

export const PREF_KEY = "confluence.audio.v2";
export const OLD_KEY = "confluence.audio.v1";

const clamp01 = (x: unknown, d: number) => (typeof x === "number" && x >= 0 && x <= 1 ? x : d);

export function loadPrefs(raw: string | null, old: string | null): AudioPrefs {
  const p = structuredClone(DEFAULT_PREFS);
  try {
    if (raw) {
      const j = JSON.parse(raw) as Partial<AudioPrefs>;
      p.muted = j.muted === true;
      for (const c of ["music", "sfx", "voice"] as const) {
        const v = j[c];
        if (v && typeof v === "object") {
          p[c].on = v.on !== false;
          p[c].volume = clamp01(v.volume, p[c].volume);
        }
      }
    } else if (old) {
      // v1 only had on/off switches for effects and music.
      const j = JSON.parse(old) as { sfx?: boolean; music?: boolean };
      if (j.sfx === false) p.sfx.on = false;
    }
  } catch {
    /* defaults */
  }
  return p;
}
