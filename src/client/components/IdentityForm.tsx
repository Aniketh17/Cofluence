import { useState } from "react";
import {
  COLORS,
  COLOR_IDS,
  EMBLEM_IDS,
  NAME_MAX,
  type ColorId,
  type EmblemId,
} from "../../domain/constants.ts";
import { EMBLEM_NAMES, EmblemGlyph } from "./Emblem.tsx";
import { Avatar } from "./Avatar.tsx";
import { cleanName } from "../../shared/protocol.ts";
import { loadIdentity } from "../lib/session.ts";
import { sfx } from "../lib/sfx.ts";

export interface Identity {
  name: string;
  color: ColorId;
  emblem: EmblemId;
}

export function defaultIdentity(takenColors: ColorId[] = [], takenEmblems: EmblemId[] = []): Identity {
  const saved = loadIdentity();
  const color = (
    saved && !takenColors.includes(saved.color as ColorId)
      ? saved.color
      : COLOR_IDS.find((c) => !takenColors.includes(c))
  ) as ColorId;
  const emblem = (
    saved && !takenEmblems.includes(saved.emblem as EmblemId)
      ? saved.emblem
      : EMBLEM_IDS.find((e) => !takenEmblems.includes(e))
  ) as EmblemId;
  return { name: saved?.name ?? "", color: color ?? "coral", emblem: emblem ?? "star" };
}

export function IdentityForm({
  value,
  onChange,
  takenColors = [],
  takenEmblems = [],
  autoFocus,
}: {
  value: Identity;
  onChange: (v: Identity) => void;
  takenColors?: ColorId[];
  takenEmblems?: EmblemId[];
  autoFocus?: boolean;
}) {
  const [touched, setTouched] = useState(false);
  const nameOk = cleanName(value.name) !== null;
  return (
    <div className="identity">
      <div className="identity-preview">
        <Avatar color={value.color} emblem={value.emblem} size={84} ring />
        <div>
          <div className="identity-name">{value.name.trim() || "Your name"}</div>
          <div className="muted tiny">
            {COLORS[value.color].name} · {EMBLEM_NAMES[value.emblem]}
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
          autoFocus={autoFocus}
          autoComplete="nickname"
          onBlur={() => setTouched(true)}
          onChange={(e) => onChange({ ...value, name: e.target.value })}
          aria-invalid={touched && !nameOk}
        />
        {touched && !nameOk && <span className="field-error">Pick a name of 1–{NAME_MAX} characters.</span>}
      </div>

      <div className="field">
        <span className="field-label" id="color-label">
          Faction colour
        </span>
        <div className="swatches" role="group" aria-labelledby="color-label">
          {COLOR_IDS.map((c) => {
            const taken = takenColors.includes(c) && c !== value.color;
            return (
              <button
                key={c}
                type="button"
                className="swatch"
                style={{ background: `linear-gradient(145deg, ${COLORS[c].hex}, ${COLORS[c].deep})` }}
                aria-pressed={value.color === c}
                aria-label={`${COLORS[c].name}${taken ? " (taken)" : ""}`}
                title={taken ? `${COLORS[c].name} is taken` : COLORS[c].name}
                disabled={taken}
                onClick={() => {
                  sfx.play("select");
                  onChange({ ...value, color: c });
                }}
              >
                {value.color === c && <EmblemGlyph emblem={value.emblem} size={20} color="#fff" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="field">
        <span className="field-label" id="emblem-label">
          Emblem
        </span>
        <div className="swatches" role="group" aria-labelledby="emblem-label">
          {EMBLEM_IDS.map((e) => {
            const taken = takenEmblems.includes(e) && e !== value.emblem;
            return (
              <button
                key={e}
                type="button"
                className="swatch swatch--emblem"
                aria-pressed={value.emblem === e}
                aria-label={`${EMBLEM_NAMES[e]}${taken ? " (taken)" : ""}`}
                title={taken ? `${EMBLEM_NAMES[e]} is taken` : EMBLEM_NAMES[e]}
                disabled={taken}
                onClick={() => {
                  sfx.play("select");
                  onChange({ ...value, emblem: e });
                }}
              >
                <EmblemGlyph emblem={e} size={22} />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
