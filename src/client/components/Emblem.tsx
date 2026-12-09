import type { EmblemId } from "../../domain/constants.ts";

/** Faction emblems: simple, bold silhouettes on a 24×24 grid so they read at tiny sizes. */
export const EMBLEM_PATHS: Record<EmblemId, string> = {
  star: "M12 2.2l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 17.3l-6 3.3 1.3-6.7-5-4.7 6.8-.8z",
  bolt: "M13.6 1.8L4.4 13.4h6.1l-1.9 8.8 9.4-12h-6.3z",
  leaf: "M20.5 3.2C11 3 4.3 7.6 4.1 15.1c0 1.3.3 2.6.8 3.7L3 20.8l1.3 1.2 1.9-1.9c1.2.6 2.5.9 3.9.9 7.2-.2 11.2-7.4 10.4-17.8zM8.4 17.3l6.8-6.9",
  wave: "M2 9.5c2.5-2.6 5-2.6 7.5 0s5 2.6 7.5 0 5-2.6 5-2.6v4s-2.5 2.6-5 2.6-5-2.6-7.5-2.6-5 2.6-7.5 2.6zM2 16c2.5-2.6 5-2.6 7.5 0s5 2.6 7.5 0 5-2.6 5-2.6v4s-2.5 2.6-5 2.6-5-2.6-7.5-2.6S4.5 20 2 20z",
  crown: "M2.6 7.2l5 4.4L12 4l4.4 7.6 5-4.4-1.8 11.6H4.4zM4.6 20.2h14.8v2H4.6z",
  gear: "M10.3 1.8h3.4l.6 2.9 1.9.8 2.5-1.6 2.4 2.4-1.6 2.5.8 1.9 2.9.6v3.4l-2.9.6-.8 1.9 1.6 2.5-2.4 2.4-2.5-1.6-1.9.8-.6 2.9h-3.4l-.6-2.9-1.9-.8-2.5 1.6-2.4-2.4 1.6-2.5-.8-1.9-2.9-.6v-3.4l2.9-.6.8-1.9-1.6-2.5 2.4-2.4 2.5 1.6 1.9-.8zM12 8.4a3.6 3.6 0 100 7.2 3.6 3.6 0 000-7.2z",
  flame:
    "M12.4 1.6c.6 3.4 4.9 5.7 5.6 10.1.8 5-2.6 9.9-6.4 10.1-4 .2-7.2-2.8-7.2-6.9 0-3.1 1.7-5.1 3.6-6.7-.2 2.3.6 3.9 2 4.6-.5-4.2 1.2-8.5 2.4-11.2z",
  diamond: "M12 1.8l9.4 10.2L12 22.2 2.6 12z",
  moon: "M15.2 2.4A9.8 9.8 0 1021.6 15 7.8 7.8 0 0115.2 2.4z",
  eye: "M12 4.6c-5.4 0-9.4 4.6-10.4 7.4 1 2.8 5 7.4 10.4 7.4s9.4-4.6 10.4-7.4c-1-2.8-5-7.4-10.4-7.4zm0 3.2a4.2 4.2 0 110 8.4 4.2 4.2 0 010-8.4zm0 2.2a2 2 0 100 4 2 2 0 000-4z",
};

export const EMBLEM_NAMES: Record<EmblemId, string> = {
  star: "Star",
  bolt: "Bolt",
  leaf: "Leaf",
  wave: "Wave",
  crown: "Crown",
  gear: "Gear",
  flame: "Flame",
  diamond: "Diamond",
  moon: "Moon",
  eye: "Eye",
};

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
      <path
        d={EMBLEM_PATHS[emblem]}
        fill={color}
        fillRule="evenodd"
        stroke={emblem === "leaf" ? color : "none"}
        strokeWidth={emblem === "leaf" ? 1.2 : 0}
        strokeLinecap="round"
      />
    </svg>
  );
}

/** In-SVG emblem centred at (0,0) with the given rendered size. */
export function EmblemShape({ emblem, size, color }: { emblem: EmblemId; size: number; color: string }) {
  const s = size / 24;
  return (
    <path
      d={EMBLEM_PATHS[emblem]}
      transform={`translate(${-size / 2} ${-size / 2}) scale(${s})`}
      fill={color}
      fillRule="evenodd"
      stroke={emblem === "leaf" ? color : "none"}
      strokeWidth={emblem === "leaf" ? 1.2 : 0}
    />
  );
}
