import type { ActionKind } from "../../domain/types.ts";

/** Custom action glyphs (24×24, stroke-based) so each action has a distinct, readable silhouette. */
export function ActionIcon({ kind, size = 24 }: { kind: ActionKind | "pass" | "pact"; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (kind) {
    case "expand":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none" />
          <path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4" />
          <path d="M9.5 4.5L12 2.5l2.5 2M9.5 19.5l2.5 2 2.5-2M4.5 9.5L2.5 12l2 2.5M19.5 9.5l2 2.5-2 2.5" />
        </svg>
      );
    case "shift":
      return (
        <svg {...common}>
          <circle cx="5.5" cy="12" r="2.6" fill="currentColor" stroke="none" />
          <path d="M10 12h10.5M16.5 7.5L21 12l-4.5 4.5" />
        </svg>
      );
    case "disrupt":
      return (
        <svg {...common}>
          <path d="M13.5 2L5 13.5h6L9.5 22 19 9.5h-6.2z" fill="currentColor" stroke="none" />
        </svg>
      );
    case "fortify":
      return (
        <svg {...common}>
          <path
            d="M12 2.5l8 3v6.2c0 4.9-3.4 8.4-8 9.8-4.6-1.4-8-4.9-8-9.8V5.5z"
            fill="currentColor"
            fillOpacity="0.18"
          />
          <path d="M8.5 12l2.4 2.4 4.6-4.8" />
        </svg>
      );
    case "pact":
      return (
        <svg {...common}>
          <path d="M2.5 11l4-4 3.5 1.5L13 6l5.5 5M21.5 11l-4 4" />
          <path d="M6.5 7l-4 4 6 6c.8.8 2 .8 2.8 0l6.2-6.2" />
          <path d="M9.5 14.5l1.5 1.5M12 12l1.5 1.5" />
        </svg>
      );
    case "pass":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M8.5 12h7" />
        </svg>
      );
  }
}

export const ACTION_META: Record<ActionKind, { label: string; verb: string; tint: string; summary: string }> =
  {
    expand: {
      label: "EXPAND",
      verb: "Expand",
      tint: "#19b26b",
      summary: "Place 2 Presence from reserve next to a node you control.",
    },
    shift: {
      label: "SHIFT",
      verb: "Shift",
      tint: "#2f8bff",
      summary: "Move 1–2 Presence from a node you control to a neighbour.",
    },
    disrupt: {
      label: "DISRUPT",
      verb: "Disrupt",
      tint: "#f2545b",
      summary: "Knock 1 opponent Presence off a node you share.",
    },
    fortify: {
      label: "FORTIFY",
      verb: "Fortify",
      tint: "#ff9f1a",
      summary: "Shield your Presence at one node from the first DISRUPT.",
    },
  };
