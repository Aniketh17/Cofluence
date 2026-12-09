import { useSyncExternalStore } from "react";
import { Music, Volume2, VolumeX } from "lucide-react";
import { sfx } from "../lib/sfx.ts";

const subscribe = (fn: () => void) => sfx.subscribe(fn);

export function SoundToggle() {
  const on = useSyncExternalStore(subscribe, () => sfx.sfxOn);
  const music = useSyncExternalStore(subscribe, () => sfx.musicOn);
  return (
    <div className="sound-toggle">
      <button
        className={`icon-btn${on ? "" : " icon-btn--off"}`}
        aria-pressed={on}
        aria-label={on ? "Mute sound effects" : "Turn sound effects on"}
        title={on ? "Sound effects on" : "Sound effects off"}
        onClick={() => {
          sfx.unlock();
          sfx.setSfx(!on);
          if (!on) sfx.play("select");
        }}
      >
        {on ? <Volume2 size={19} /> : <VolumeX size={19} />}
      </button>
      <button
        className={`icon-btn${music ? " icon-btn--active" : ""}`}
        aria-pressed={music}
        aria-label={music ? "Stop ambient music" : "Play ambient music"}
        title={music ? "Ambient music on" : "Ambient music off"}
        onClick={() => sfx.setMusic(!music)}
      >
        <Music size={18} />
      </button>
    </div>
  );
}
