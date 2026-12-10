import type { EmblemId } from "../../domain/constants.ts";

import { EMBLEMS } from "./emblems.ts";

export { EMBLEMS };

export const EMBLEM_NAMES: Record<EmblemId, string> = {
  aries: "Aries",
  taurus: "Taurus",
  gemini: "Gemini",
  cancer: "Cancer",
  leo: "Leo",
  virgo: "Virgo",
  libra: "Libra",
  scorpio: "Scorpio",
  sagittarius: "Sagittarius",
  capricorn: "Capricorn",
  aquarius: "Aquarius",
  pisces: "Pisces",
};

/** The glyph's parts as SVG elements in a 24×24 frame. */
function Parts({ emblem, color }: { emblem: EmblemId; color: string }) {
  const e = EMBLEMS[emblem] ?? EMBLEMS.aries;
  return (
    <>
      {e.fill && <path d={e.fill} fill={color} fillRule="evenodd" />}
      {e.stroke && (
        <path
          d={e.stroke}
          fill="none"
          stroke={color}
          strokeWidth={2.1}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </>
  );
}

export function EmblemGlyph({
  emblem,
  size = 24,
  color = "currentColor",
}: {
  emblem: EmblemId;
  size?: number;
  color?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ display: "block" }}>
      <Parts emblem={emblem} color={color} />
    </svg>
  );
}

/** In-SVG emblem centred at (0,0) with the given rendered size. */
export function EmblemShape({ emblem, size, color }: { emblem: EmblemId; size: number; color: string }) {
  const s = size / 24;
  return (
    <g transform={`translate(${-size / 2} ${-size / 2}) scale(${s})`}>
      <Parts emblem={emblem} color={color} />
    </g>
  );
}
