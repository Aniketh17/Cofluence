/**
 * Development-only test page for the 3D board (`/board3d`, docs/BOARD_3D.md). Shows every board
 * size with a sample spread of ownership, and lets you try highlighting, dimming and selection.
 * Not part of the production bundle.
 */
import { useMemo, useState } from "react";
import { getLayout } from "../../domain/hex/layout.ts";
import { hexDistance } from "../../domain/hex/coords.ts";
import type { Territory } from "../../domain/conquest/targets.ts";
import { seatStyle } from "../play/describe.ts";
import type { HighlightTone } from "../map/HexMap.tsx";
import { Board3D } from "./Board3D.tsx";

const SIGNS = ["leo", "taurus", "cancer", "aries", "aquarius", "sagittarius"] as const;

export function Board3DLab() {
  const q = new URLSearchParams(location.search);
  const [players, setPlayers] = useState(Number(q.get("p") ?? 4));
  const [reach, setReach] = useState(Number(q.get("reach") ?? 3));
  const [tone, setTone] = useState<HighlightTone | "">((q.get("tone") as HighlightTone) ?? "");
  const [selected, setSelected] = useState<number | null>(null);
  // ?core=<seat>&hold=<0-3>: show a CORE holder's standard and Hold ring
  const coreSeat = q.get("core") === null ? null : Number(q.get("core"));
  const hold = Number(q.get("hold") ?? 0);
  const layout = useMemo(() => getLayout(players), [players]);
  const seats = useMemo(
    () => SIGNS.slice(0, players).map((s) => seatStyle({ name: s, color: s, emblem: s })),
    [players],
  );
  const territories = useMemo<Territory[]>(() => {
    const homes = layout.homes.map((id) => layout.tiles[id]!.hex);
    return layout.tiles.map((t) => {
      if (t.kind === "core") return { owner: coreSeat, troops: 6 };
      const d = homes.map((h) => hexDistance(h, t.hex));
      const best = Math.min(...d);
      if (best > reach || d.filter((x) => x === best).length > 1)
        return { owner: null, troops: t.kind === "gate" ? 2 : 0 };
      return { owner: d.indexOf(best), troops: t.kind === "home" ? 6 : 3 };
    });
  }, [layout, reach, coreSeat]);
  const highlight = useMemo(() => {
    if (!tone || selected == null) return null;
    return { ids: new Set(layout.adjacency[selected] ?? []), tone };
  }, [tone, selected, layout]);

  return (
    <div style={{ position: "fixed", inset: 0, background: "#9cc3dc" }}>
      <Board3D
        layout={layout}
        territories={territories}
        seats={seats}
        selected={selected}
        highlight={highlight}
        dimOthers={!!highlight}
        coreHold={coreSeat === null ? null : { seat: coreSeat, hold }}
        onTileTap={(id) => setSelected((s) => (s === id ? null : id))}
      />
      <div
        style={{
          position: "absolute",
          left: 12,
          top: 12,
          display: "flex",
          gap: 8,
          padding: 8,
          borderRadius: 12,
          background: "rgba(255,255,255,.85)",
          font: "600 13px system-ui",
        }}
      >
        <label>
          Players{" "}
          <select value={players} onChange={(e) => setPlayers(Number(e.target.value))}>
            {[2, 3, 4, 5, 6].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Spread{" "}
          <input
            type="range"
            min={0}
            max={6}
            value={reach}
            onChange={(e) => setReach(Number(e.target.value))}
          />
        </label>
        <label>
          Command{" "}
          <select value={tone} onChange={(e) => setTone(e.target.value as HighlightTone | "")}>
            <option value="">none</option>
            {["conquer", "attack", "fortify", "reinforce"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <span>{selected == null ? "Tap a territory" : `Territory ${selected}`}</span>
      </div>
    </div>
  );
}
