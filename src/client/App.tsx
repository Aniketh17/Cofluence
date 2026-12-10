import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import "./styles/board.css";
import "./styles/screens.css";
import "./styles/game.css";
import { Sky } from "./components/Sky.tsx";
import { Home } from "./screens/Home.tsx";
import { CreateRoom } from "./screens/CreateRoom.tsx";
import { RoomGate } from "./screens/RoomGate.tsx";
import { Onboarding, onboardingSeen } from "./screens/Onboarding.tsx";
import { fadeSlide } from "./components/ui.tsx";
import { isRoomCode } from "../shared/protocol.ts";
import { sfx } from "./lib/sfx.ts";
import { Tutorial } from "./tutorial/Tutorial.tsx";
import { OrientationGate, usePhonePortrait } from "./components/OrientationGate.tsx";
// Last, so the landscape-phone layouts override every screen (SPEC §17).
import "./styles/materials.css";
import "./styles/phone.css";

// The Board Lab is a development tool (I-09): it is only routed by the dev server, and the
// production bundle never loads it.
const BoardLab = import.meta.env.DEV
  ? lazy(() => import("./lab/BoardLab.tsx").then((m) => ({ default: m.BoardLab })))
  : null;
// The Gate Lab is the Contested Gates redesign prototype (docs/GATE_REDESIGN.md): dev server only.
const GateLab = import.meta.env.DEV
  ? lazy(() => import("./gatelab/GateLab.tsx").then((m) => ({ default: m.GateLab })))
  : null;

// The 3D board's test page (docs/BOARD_3D.md): dev server only until the 3D board ships.
const Board3DLab = import.meta.env.DEV
  ? lazy(() => import("./board3d/Board3DLab.tsx").then((m) => ({ default: m.Board3DLab })))
  : null;

export type Route =
  | { name: "home" }
  | { name: "create" }
  | { name: "room"; code: string }
  | { name: "lab" }
  | { name: "gates" }
  | { name: "board3d" }
  | { name: "tutorial" };

function parse(path: string): Route {
  const m = /^\/r\/([A-Za-z0-9]{6})\/?$/.exec(path);
  if (m && isRoomCode(m[1]!.toUpperCase())) return { name: "room", code: m[1]!.toUpperCase() };
  if (path === "/create") return { name: "create" };
  if (path === "/tutorial") return { name: "tutorial" };
  if (BoardLab && path === "/lab") return { name: "lab" }; // Phase 1 prototype, dev server only
  if (GateLab && path === "/gates") return { name: "gates" }; // Contested Gates prototype, dev server only
  if (Board3DLab && path === "/board3d") return { name: "board3d" }; // 3D board, dev server only
  return { name: "home" };
}
const toPath = (r: Route) =>
  r.name === "room"
    ? `/r/${r.code}`
    : r.name === "create"
      ? "/create"
      : r.name === "lab"
        ? "/lab"
        : r.name === "gates"
          ? "/gates"
          : r.name === "board3d"
            ? "/board3d"
            : r.name === "tutorial"
              ? "/tutorial"
              : "/";

export function App() {
  const [route, setRoute] = useState<Route>(() => parse(location.pathname));
  const [howTo, setHowTo] = useState<boolean>(
    () => !onboardingSeen() && parse(location.pathname).name === "home",
  );

  useEffect(() => {
    const onPop = () => setRoute(parse(location.pathname));
    window.addEventListener("popstate", onPop);
    // first gesture unlocks audio
    // Any tap or key resumes audio if the browser suspended it (iOS does after a call or lock).
    const unlock = () => sfx.unlock();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const go = useCallback((r: Route, replace = false) => {
    const p = toPath(r);
    if (replace) history.replaceState(null, "", p);
    else history.pushState(null, "", p);
    setRoute(r);
  }, []);

  const portrait = usePhonePortrait();
  const key = route.name === "room" ? `room-${route.code}` : route.name;

  return (
    <MotionConfig reducedMotion="user">
      <div className="app" inert={portrait} aria-hidden={portrait || undefined}>
        <Sky />
        <AnimatePresence mode="wait">
          <motion.div key={key} className="screen" {...fadeSlide}>
            {route.name === "home" && <Home go={go} onHowTo={() => setHowTo(true)} />}
            {route.name === "create" && <CreateRoom go={go} />}
            {route.name === "room" && <RoomGate code={route.code} go={go} onHowTo={() => setHowTo(true)} />}
            {route.name === "lab" && BoardLab && (
              <Suspense fallback={null}>
                <BoardLab />
              </Suspense>
            )}
            {route.name === "gates" && GateLab && (
              <Suspense fallback={null}>
                <GateLab />
              </Suspense>
            )}
            {route.name === "board3d" && Board3DLab && (
              <Suspense fallback={null}>
                <Board3DLab />
              </Suspense>
            )}
            {route.name === "tutorial" && <Tutorial go={go} />}
          </motion.div>
        </AnimatePresence>
        <Onboarding
          open={howTo}
          onClose={() => setHowTo(false)}
          onTutorial={() => {
            setHowTo(false);
            go({ name: "tutorial" });
          }}
        />
      </div>
      <OrientationGate active={portrait} />
    </MotionConfig>
  );
}
