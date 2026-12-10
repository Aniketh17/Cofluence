import { faction, type ColorId, type EmblemId } from "../../domain/constants.ts";
import { EmblemGlyph } from "./Emblem.tsx";

/** Zodiac flag badge: dyed linen in the sign colour, gold-thread glyph, bronze rim (never colour alone). */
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
  const c = faction(color);
  return (
    <span
      className={`avatar${ring ? " avatar--ring" : ""}${dim ? " avatar--dim" : ""}`}
      style={{
        width: size,
        height: size,
        background: `url(/textures/linen-shade.webp) 0 0/64px, radial-gradient(120% 90% at 30% 20%, rgba(255,255,255,.22), transparent 55%), linear-gradient(145deg, ${c.hex}, ${c.deep})`,
        boxShadow: ring
          ? `inset 0 0 0 1.5px rgba(241,210,122,.55), 0 0 0 2px #8a6420, 0 0 0 4px #e3c27a, 0 2px 6px rgba(0,0,0,.35)`
          : `inset 0 0 0 1.5px rgba(241,210,122,.45), inset 0 -3px 6px rgba(0,0,0,.28), 0 1px 3px rgba(0,0,0,.3)`,
      }}
    >
      <EmblemGlyph emblem={emblem} size={Math.round(size * 0.56)} color="#f1d27a" />
    </span>
  );
}
