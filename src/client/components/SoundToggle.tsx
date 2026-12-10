import { useState, useSyncExternalStore } from "react";
import { Music, SlidersHorizontal, Speech, Volume2, VolumeX } from "lucide-react";
import { sfx, voiceAvailable, type Channel } from "../lib/sfx.ts";
import { Modal } from "./ui.tsx";

const subscribe = (fn: () => void) => sfx.subscribe(fn);
const usePrefs = () => useSyncExternalStore(subscribe, () => sfx.prefs);

/** Master mute, and a button that opens the sound settings (music, effects, voice). */
export function SoundToggle() {
  const prefs = usePrefs();
  const [open, setOpen] = useState(false);
  return (
    <div className="sound-toggle">
      <button
        className={`icon-btn${prefs.muted ? " icon-btn--off" : ""}`}
        aria-pressed={prefs.muted}
        aria-label={prefs.muted ? "Turn sound on" : "Mute all sound"}
        title={prefs.muted ? "All sound muted" : "Mute all sound"}
        onClick={() => {
          sfx.unlock();
          sfx.setMuted(!prefs.muted);
          if (prefs.muted) sfx.play("select");
        }}
      >
        {prefs.muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
      </button>
      <button
        className="icon-btn"
        aria-label="Sound settings"
        title="Sound settings: music, effects and voice"
        onClick={() => {
          sfx.unlock();
          setOpen(true);
        }}
      >
        <SlidersHorizontal size={18} />
      </button>
      <SoundSettings open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

const ROWS: { c: Channel; label: string; hint: string; Icon: typeof Music }[] = [
  { c: "music", label: "Music", hint: "Ambient Roman score", Icon: Music },
  { c: "sfx", label: "Effects", hint: "Clicks, orders and battle cues", Icon: Volume2 },
  { c: "voice", label: "Voice", hint: "Narrator for big moments", Icon: Speech },
];

export function SoundSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const prefs = usePrefs();
  const canSpeak = voiceAvailable();
  return (
    <Modal open={open} onClose={onClose} label="Sound settings">
      <div className="sound-settings">
        <h2 className="sound-settings__title">Sound</h2>
        <label className="sound-row sound-row--master">
          <span className="sound-row__name">Mute everything</span>
          <input
            type="checkbox"
            className="switch"
            checked={prefs.muted}
            onChange={(e) => sfx.setMuted(e.target.checked)}
          />
        </label>
        {ROWS.map(({ c, label, hint, Icon }) => {
          const p = prefs[c];
          const off = prefs.muted || !p.on || (c === "voice" && !canSpeak);
          return (
            <div key={c} className={`sound-row${off ? " is-off" : ""}`}>
              <Icon size={18} aria-hidden="true" />
              <div className="sound-row__main">
                <label className="sound-row__head">
                  <span className="sound-row__name">{label}</span>
                  <input
                    type="checkbox"
                    className="switch"
                    checked={p.on}
                    disabled={c === "voice" && !canSpeak}
                    aria-label={`${label} on`}
                    onChange={(e) => {
                      sfx.setChannel(c, { on: e.target.checked });
                      if (c === "voice" && e.target.checked) sfx.say("The narrator is with you.", 3);
                    }}
                  />
                </label>
                <span className="sound-row__hint">
                  {c === "voice" && !canSpeak ? "This browser has no speech voices." : hint}
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(p.volume * 100)}
                  aria-label={`${label} volume`}
                  disabled={!p.on}
                  onChange={(e) => sfx.setChannel(c, { volume: Number(e.target.value) / 100 })}
                  onPointerUp={() => {
                    if (c === "sfx") sfx.play("confirm");
                    if (c === "voice") sfx.say("Well played.", 3);
                  }}
                />
              </div>
            </div>
          );
        })}
        <p className="sound-settings__note">
          Music and effects are generated in your browser. The narrator uses your device&rsquo;s own voices,
          so it sounds different on each device.
        </p>
        <button type="button" className="btn btn--primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}
