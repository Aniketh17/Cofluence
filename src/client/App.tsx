import { useCallback, useEffect, useState } from "react";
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
import { BoardLab } from "./lab/BoardLab.tsx";

export type Route = { name: "home" } | { name: "create" } | { name: "room"; code: string } | { name: "lab" };

function parse(path: string): Route {
  const m = /^\/r\/([A-Za-z0-9]{6})\/?$/.exec(path);
  if (m && isRoomCode(m[1]!.toUpperCase())) return { name: "room", code: m[1]!.toUpperCase() };
  if (path === "/create") return { name: "create" };
  if (path === "/lab") return { name: "lab" }; // Phase 1 hex-map prototype (redesign branch only)
  return { name: "home" };
}
const toPath = (r: Route) =>
  r.name === "room" ? `/r/${r.code}` : r.name === "create" ? "/create" : r.name === "lab" ? "/lab" : "/";

export function App() {
  const [route, setRoute] = useState<Route>(() => parse(location.pathname));
  const [howTo, setHowTo] = useState<boolean>(
    () => !onboardingSeen() && parse(location.pathname).name === "home",
  );

  useEffect(() => {
    const onPop = () => setRoute(parse(location.pathname));
    window.addEventListener("popstate", onPop);
    // first gesture unlocks audio
    const unlock = () => sfx.unlock();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = useCallback((r: Route, replace = false) => {
    const p = toPath(r);
    if (replace) history.replaceState(null, "", p);
    else history.pushState(null, "", p);
    setRoute(r);
  }, []);

  const key = route.name === "room" ? `room-${route.code}` : route.name;

  return (
    <MotionConfig reducedMotion="user">
      <div className="app">
        <Sky />
        <AnimatePresence mode="wait">
          <motion.div key={key} className="screen" {...fadeSlide}>
            {route.name === "home" && <Home go={go} onHowTo={() => setHowTo(true)} />}
            {route.name === "create" && <CreateRoom go={go} />}
            {route.name === "room" && <RoomGate code={route.code} go={go} onHowTo={() => setHowTo(true)} />}
            {route.name === "lab" && <BoardLab />}
          </motion.div>
        </AnimatePresence>
        <Onboarding open={howTo} onClose={() => setHowTo(false)} />
      </div>
    </MotionConfig>
  );
}
