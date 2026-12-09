import { memo } from "react";

/** Bright atmospheric backdrop: drifting clouds and rising light motes. Pure CSS animation. */
export const Sky = memo(function Sky() {
  const clouds = [
    { top: "8%", w: 340, h: 90, d: 0, dur: 90 },
    { top: "26%", w: 260, h: 70, d: -40, dur: 120 },
    { top: "62%", w: 420, h: 110, d: -70, dur: 150 },
    { top: "82%", w: 300, h: 80, d: -20, dur: 110 },
  ];
  return (
    <div className="sky" aria-hidden="true">
      {clouds.map((c, i) => (
        <div
          key={i}
          className="cloud"
          style={{
            top: c.top,
            width: c.w,
            height: c.h,
            animationDelay: `${c.d}s`,
            animationDuration: `${c.dur}s`,
          }}
        />
      ))}
      {Array.from({ length: 14 }, (_, i) => (
        <div
          key={`m${i}`}
          className="mote"
          style={{
            left: `${(i * 37) % 100}%`,
            bottom: `-${(i * 13) % 20}px`,
            animationDelay: `${-i * 1.7}s`,
            animationDuration: `${12 + (i % 5) * 3}s`,
            opacity: 0.6,
          }}
        />
      ))}
    </div>
  );
});
