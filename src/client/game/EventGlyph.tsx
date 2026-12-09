import type { EventId } from "../../domain/constants.ts";

const TINT: Record<EventId, string> = {
  surge: "#19b26b",
  transit: "#2f8bff",
  treaty: "#ffb020",
  corePulse: "#19c3e6",
  outerPulse: "#22cfc0",
  reinforcedGrid: "#ff9f1a",
  openNetwork: "#7b61ff",
  deadlock: "#f2545b",
  underdog: "#f2479a",
};
export const eventTint = (e: EventId) => TINT[e];

/** One icon per event so the HUD chip is recognisable at a glance. */
export function EventGlyph({ id, size = 24 }: { id: EventId; size?: number }) {
  const p = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.1,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    style: { color: TINT[id] },
  };
  switch (id) {
    case "surge":
      return (
        <svg {...p}>
          <path d="M4 18l5-6 4 3 7-9" />
          <path d="M15 6h5v5" />
        </svg>
      );
    case "transit":
      return (
        <svg {...p}>
          <rect x="5" y="3" width="14" height="13" rx="3" />
          <path d="M5 10h14M8.5 19.5L7 21M15.5 19.5L17 21" />
          <circle cx="9" cy="13" r="0.8" fill="currentColor" />
          <circle cx="15" cy="13" r="0.8" fill="currentColor" />
        </svg>
      );
    case "treaty":
      return (
        <svg {...p}>
          <path d="M2.5 11l4-4 3.5 1.5L13 6l5.5 5M21.5 11l-4 4" />
          <path d="M6.5 7l-4 4 6 6c.8.8 2 .8 2.8 0l6.2-6.2" />
        </svg>
      );
    case "corePulse":
      return (
        <svg {...p}>
          <circle cx="12" cy="12" r="3" fill="currentColor" />
          <circle cx="12" cy="12" r="7" />
          <circle cx="12" cy="12" r="10.5" strokeOpacity="0.45" />
        </svg>
      );
    case "outerPulse":
      return (
        <svg {...p}>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const a = (i / 8) * Math.PI * 2;
            return (
              <circle
                key={i}
                cx={12 + Math.cos(a) * 8}
                cy={12 + Math.sin(a) * 8}
                r="1.8"
                fill="currentColor"
                stroke="none"
              />
            );
          })}
          <circle cx="12" cy="12" r="2" />
        </svg>
      );
    case "reinforcedGrid":
      return (
        <svg {...p}>
          <path d="M12 2.5l8 3v6.2c0 4.9-3.4 8.4-8 9.8-4.6-1.4-8-4.9-8-9.8V5.5z" />
          <path d="M12 7v10M8 10.5h8M8 14h8" />
        </svg>
      );
    case "openNetwork":
      return (
        <svg {...p}>
          <circle cx="4.5" cy="12" r="2" />
          <circle cx="12" cy="6" r="2" />
          <circle cx="19.5" cy="12" r="2" />
          <path d="M6.3 10.8L10.2 7.3M13.8 7.3l3.9 3.5" strokeDasharray="2 2.5" />
          <path d="M6.5 12h11" />
        </svg>
      );
    case "deadlock":
      return (
        <svg {...p}>
          <path d="M4 4l16 16M20 4L4 20" />
          <path d="M4 8V4h4M20 8V4h-4" />
        </svg>
      );
    case "underdog":
      return (
        <svg {...p}>
          <path d="M12 20V6M6.5 11.5L12 6l5.5 5.5" />
          <path d="M4 21h16" />
        </svg>
      );
  }
}
