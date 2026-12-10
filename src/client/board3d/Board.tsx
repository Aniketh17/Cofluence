/**
 * The game's board (docs/BOARD_3D.md): the 3D Roman island wherever WebGL works, and the SVG map
 * otherwise. Both take the same props and draw the same board, so every screen uses this one
 * component and never needs to know which it got.
 *
 * - The 3D renderer is loaded on demand (it is the largest part of the app); the SVG map shows
 *   while it loads, so the board is never blank.
 * - If WebGL is missing, or the 3D board fails for any reason, the SVG map takes over.
 * - `?board=2d` in the address (remembered for the browser) forces the SVG map; `?board=3d`
 *   switches back.
 */
import { Component, lazy, memo, Suspense, useState, type ReactNode } from "react";
import { HexMap, type HexMapProps } from "../map/HexMap.tsx";
import "./board3d.css";
import { stepDown } from "./quality.ts";

const Board3D = lazy(() => import("./Board3D.tsx").then((m) => ({ default: m.Board3D })));

const PREF = "confluence.board";

function want3D(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const q = new URLSearchParams(location.search).get("board");
    if (q === "2d" || q === "3d") localStorage.setItem(PREF, q);
    if (localStorage.getItem(PREF) === "2d") return false;
  } catch {
    /* storage unavailable: use the default */
  }
  return hasWebGL();
}

let webgl: boolean | null = null;
function hasWebGL(): boolean {
  if (webgl !== null) return webgl;
  try {
    const c = document.createElement("canvas");
    webgl = !!c.getContext("webgl2");
  } catch {
    webgl = false;
  }
  return webgl;
}

/** Catches a render error inside the 3D board and reports it (the board then steps down a tier). */
class Fallback extends Component<
  { children: ReactNode; fallback: ReactNode; onFail: () => void },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onFail();
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * The board every screen uses. The SVG map shows (and works) until the 3D island has loaded
 * completely, then the island fades in over it. If the 3D board fails or the GPU drops its
 * context, it is rebuilt one quality tier lower (docs/BOARD_3D.md); only when even the lowest tier
 * fails does this browser keep the SVG map.
 */
export const Board = memo(function Board(props: HexMapProps) {
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [gaveUp, setGaveUp] = useState(false);
  const flat = <HexMap {...props} />;
  if (!want3D() || gaveUp) return flat;
  const retry = () => {
    setReady(false);
    if (stepDown()) setAttempt((a) => a + 1);
    else {
      webgl = false; // don't try again on the next screen
      setGaveUp(true);
    }
  };
  return (
    <div className={`board-stack${ready ? " is-ready" : ""}`}>
      {!ready && flat}
      {!ready && (
        <div className="board-loading" role="status">
          <span className="board-loading__dot" aria-hidden="true" />
          Preparing the 3D island…
        </div>
      )}
      <Fallback key={attempt} fallback={flat} onFail={retry}>
        <Suspense fallback={null}>
          <Board3D {...props} onReady={() => setReady(true)} onLost={retry} />
        </Suspense>
      </Fallback>
    </div>
  );
});
