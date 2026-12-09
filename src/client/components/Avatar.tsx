import { COLORS, type ColorId, type EmblemId } from "../../domain/constants.ts";
import { EmblemGlyph } from "./Emblem.tsx";

/** Faction badge: colour + emblem (never colour alone). */
export function Avatar({
  color,
  emblem,
  size = 40,
  ring = false,
  dim = false,
}: {
  color: ColorId;
  emblem: EmblemId;
  size?: number;
  ring?: boolean;
  dim?: boolean;
}) {
  const c = COLORS[color];
  return (
    <span
      className={`avatar${ring ? " avatar--ring" : ""}${dim ? " avatar--dim" : ""}`}
      style={{
        width: size,
        height: size,
        background: `linear-gradient(145deg, ${c.hex}, ${c.deep})`,
        boxShadow: ring ? `0 0 0 3px #fff, 0 0 0 5px ${c.hex}` : undefined,
      }}
    >
      <EmblemGlyph emblem={emblem} size={Math.round(size * 0.56)} color="#fff" />
    </span>
  );
}
