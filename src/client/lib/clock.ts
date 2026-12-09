import { useEffect, useState } from "react";

/** Offset between server and local clocks. Browser countdowns are display-only (server is authoritative). */
let offset = 0;
let samples = 0;

export function syncClock(serverNow: number) {
  const sample = serverNow - Date.now();
  // smooth: favour the smallest-latency samples by moving gently
  offset = samples === 0 ? sample : offset * 0.7 + sample * 0.3;
  samples++;
}

export const serverNow = () => Date.now() + offset;

/** Re-render on every animation frame while `active`; returns remaining ms until `deadline`. */
export function useRemaining(deadline: number | null | undefined, fps = 30): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (!deadline) return;
    let raf = 0;
    let last = 0;
    const loop = (t: number) => {
      if (t - last > 1000 / fps) {
        last = t;
        setNow(serverNow());
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [deadline, fps]);
  return deadline ? Math.max(0, deadline - now) : 0;
}
