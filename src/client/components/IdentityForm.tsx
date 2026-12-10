import { useState } from "react";
import { COLORS, COLOR_IDS, NAME_MAX, faction, type ColorId, type EmblemId } from "../../domain/constants.ts";
import { EmblemGlyph } from "./Emblem.tsx";
import { Avatar } from "./Avatar.tsx";
import { cleanName } from "../../shared/protocol.ts";
import { loadIdentity } from "../lib/session.ts";
import { sfx } from "../lib/sfx.ts";

export interface Identity {
  name: string;
  color: ColorId;
  emblem: EmblemId;
}

/** The saved identity if its faction is free (and still exists), else the first free faction. */
export function defaultIdentity(takenColors: ColorId[] = [], _takenEmblems: EmblemId[] = []): Identity {
  const saved = loadIdentity();
  const savedColor = saved?.color as ColorId | undefined;
  const color =
    savedColor && COLOR_IDS.includes(savedColor) && !takenColors.includes(savedColor)
      ? savedColor
      : (COLOR_IDS.find((c) => !takenColors.includes(c)) ?? "aries");
  return { name: saved?.name ?? "", color, emblem: COLORS[color].emblem };
}

export function IdentityForm({
  value,
  onChange,
  takenColors = [],
  autoFocus,
}: {
  value: Identity;
  onChange: (v: Identity) => void;
  takenColors?: ColorId[];
  /** Accepted for compatibility: a faction's emblem is fixed, so taken factions are enough. */
  takenEmblems?: EmblemId[];
  autoFocus?: boolean;
}) {
  const [touched, setTouched] = useState(false);
  const nameOk = cleanName(value.name) !== null;
  return (
    <div className="identity">
      <div className="identity__main">
        <div className="identity-preview">
          <Avatar color={value.color} emblem={value.emblem} size={84} ring />
          <div>
            <div className="identity-name">{value.name.trim() || "Your name"}</div>
            <div className="muted tiny">
              {faction(value.color).name} · {faction(value.color).motto}
            </div>
          </div>
        </div>

        <div className="field">
          <label htmlFor="id-name">Display name</label>
          <input
            id="id-name"
            className="input"
            maxLength={NAME_MAX}
            placeholder="e.g. Grandma Jo"
            value={value.name}
            autoFocus={
              autoFocus &&
              !(typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches)
            }
            autoComplete="nickname"
            onBlur={() => setTouched(true)}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
            aria-invalid={touched && !nameOk}
          />
          {touched && !nameOk && <span className="field-error">Pick a name of 1–{NAME_MAX} characters.</span>}
        </div>
      </div>

      <div className="field field--factions">
        <span className="field-label" id="faction-label">
          Your zodiac flag
        </span>
        <div className="factions" role="radiogroup" aria-labelledby="faction-label">
          {COLOR_IDS.map((c) => {
            const f = COLORS[c];
            const taken = takenColors.includes(c) && c !== value.color;
            return (
              <button
                key={c}
                type="button"
                role="radio"
                className="faction"
                style={{ ["--fc" as string]: f.hex, ["--fd" as string]: f.deep, ["--fs" as string]: f.soft }}
                aria-checked={value.color === c}
                aria-label={`${f.name}, ${f.motto}${taken ? " (taken)" : ""}`}
                title={taken ? `${f.name} is taken` : `${f.name}: ${f.motto}`}
                disabled={taken}
                onClick={() => {
                  sfx.play("select");
                  onChange({ ...value, color: c, emblem: f.emblem });
                }}
              >
                <span className="faction__flag">
                  <EmblemGlyph emblem={f.emblem} size={26} color="#fff6dc" />
                </span>
                <span className="faction__name">{f.name}</span>
                <span className="faction__motto">{taken ? "Taken" : f.motto.split(" · ")[1]}</span>
              </button>
            );
          })}
        </div>
        <span className="muted tiny">
          Twelve signs, one per player. Flags are cosmetic: none has any advantage in play.
        </span>
      </div>
    </div>
  );
}
