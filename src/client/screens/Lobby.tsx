import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BookOpen, Check, Copy, Crown, LogOut, Pencil, Play, Share2, UserPlus, WifiOff } from "lucide-react";
import { COLORS, MATCH_CONFIGS, type MatchConfig } from "../../domain/constants.ts";
import type { ClientCommand } from "../../shared/protocol.ts";
import type { RoomView } from "../../shared/view.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Btn, Modal } from "../components/ui.tsx";
import { IdentityForm, type Identity } from "../components/IdentityForm.tsx";
import { SoundToggle } from "../components/SoundToggle.tsx";
import { cleanName } from "../../shared/protocol.ts";
import { saveIdentity } from "../lib/session.ts";
import { sfx } from "../lib/sfx.ts";

export function Lobby({
  view,
  send,
  onLeave,
  onHowTo,
}: {
  view: RoomView;
  send: (c: ClientCommand) => void;
  onLeave: () => void;
  onHowTo: () => void;
}) {
  const me = view.members.find((m) => m.id === view.you)!;
  const isHost = view.hostId === view.you;
  const others = view.members.filter((m) => m.id !== view.hostId);
  const allReady = others.every((m) => m.ready && m.connected);
  const count = view.members.length;
  const enough = count >= view.minPlayers;
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Identity>({ name: me.name, color: me.color, emblem: me.emblem });
  const link = `${location.origin}/r/${view.code}`;
  const prevCount = useRef(count);

  useEffect(() => {
    if (count > prevCount.current) sfx.play("join");
    prevCount.current = count;
  }, [count]);

  const copy = async (what: "code" | "link") => {
    try {
      await navigator.clipboard.writeText(what === "code" ? view.code : link);
      setCopied(what);
      sfx.play("select");
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      /* clipboard unavailable */
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Join my CONFLUENCE room",
          text: `Room code ${view.code}`,
          url: link,
        });
      } catch {
        /* cancelled */
      }
    } else void copy("link");
  };

  let startHint = "";
  if (!enough) startHint = `Waiting for at least ${view.minPlayers} players`;
  else if (!allReady) startHint = "Waiting for everyone to be Ready";

  return (
    <div className="lobby">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          CONFLUENCE
        </div>
        <div className="topbar-actions">
          <button className="icon-btn" onClick={onHowTo} aria-label="How to play" title="How to play">
            <BookOpen size={19} />
          </button>
          <SoundToggle />
          <button className="icon-btn" onClick={onLeave} aria-label="Leave room" title="Leave room">
            <LogOut size={19} />
          </button>
        </div>
      </header>

      <div className="lobby-grid">
        <section className="panel panel--solid lobby-invite">
          <span className="eyebrow">Room code</span>
          <button
            className="room-code-big room-code-big--btn"
            onClick={() => void copy("code")}
            aria-label={`Copy room code ${view.code}`}
          >
            {view.code.split("").map((c, i) => (
              <motion.span
                key={i}
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: i * 0.05 }}
              >
                {c}
              </motion.span>
            ))}
          </button>
          <div className="invite-actions">
            <Btn className="btn btn--sm" onClick={() => void copy("code")}>
              {copied === "code" ? <Check size={16} /> : <Copy size={16} />}{" "}
              {copied === "code" ? "Copied" : "Copy code"}
            </Btn>
            <Btn className="btn btn--sm btn--sky" onClick={() => void share()}>
              {copied === "link" ? <Check size={16} /> : <Share2 size={16} />}{" "}
              {copied === "link" ? "Link copied" : "Share invite link"}
            </Btn>
          </div>
          <p className="muted tiny">
            Friends open the link or type the code on the home screen. Private: rooms are never listed
            publicly.
          </p>

          <div className="config">
            <span className="field-label">Match length {isHost ? "" : "(host chooses)"}</span>
            <div className="config-options" role="radiogroup" aria-label="Match length">
              {(Object.keys(MATCH_CONFIGS) as MatchConfig[]).map((c) => (
                <button
                  key={c}
                  role="radio"
                  aria-checked={view.config === c}
                  disabled={!isHost}
                  className={`config-opt${view.config === c ? " on" : ""}`}
                  onClick={() => {
                    sfx.play("select");
                    send({ t: "config", config: c });
                  }}
                >
                  <strong>{MATCH_CONFIGS[c].label}</strong>
                  <span>{MATCH_CONFIGS[c].blurb}</span>
                  {view.config === c && <motion.div layoutId="cfg" className="config-glow" />}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="panel lobby-players">
          <div className="lobby-players-head">
            <h2>
              Players{" "}
              <span className="muted">
                {count} / {view.maxPlayers}
              </span>
            </h2>
            <span className="pill pill--sky">
              {view.minPlayers}–{view.maxPlayers} players
            </span>
          </div>
          <ul className="slots">
            <AnimatePresence initial={false}>
              {view.members.map((m) => (
                <motion.li
                  key={m.id}
                  layout
                  className={`slot${m.id === view.you ? " slot--me" : ""}`}
                  initial={{ opacity: 0, scale: 0.9, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ type: "spring", stiffness: 400, damping: 30 }}
                >
                  <Avatar color={m.color} emblem={m.emblem} size={46} dim={!m.connected} />
                  <div className="slot-name">
                    <strong>
                      {m.name}
                      {m.id === view.you && <span className="muted"> (you)</span>}
                      <span className="slot-faction" style={{ color: COLORS[m.color].deep }}>
                        {COLORS[m.color].name}
                      </span>
                    </strong>
                    <span className="slot-status">
                      {m.isHost ? (
                        <span className="pill pill--gold">
                          <Crown size={12} /> Host
                        </span>
                      ) : m.ready ? (
                        <span className="pill pill--green">
                          <Check size={12} /> Ready
                        </span>
                      ) : (
                        <span className="pill">Not ready</span>
                      )}
                      {!m.connected && (
                        <span className="pill pill--orange">
                          <WifiOff size={12} /> Reconnecting
                        </span>
                      )}
                    </span>
                  </div>
                  {m.id === view.you && (
                    <button
                      className="icon-btn"
                      aria-label="Edit your name, colour and emblem"
                      onClick={() => {
                        setDraft({ name: me.name, color: me.color, emblem: me.emblem });
                        setEditing(true);
                      }}
                    >
                      <Pencil size={17} />
                    </button>
                  )}
                </motion.li>
              ))}
              {Array.from({ length: Math.max(0, view.maxPlayers - count) }, (_, i) => (
                <motion.li
                  key={`empty-${i}`}
                  layout
                  className="slot slot--empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                >
                  <span className="slot-empty-icon">
                    <UserPlus size={20} />
                  </span>
                  <span className="muted">Open seat</span>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>

          <div className="lobby-cta">
            {isHost ? (
              <>
                <Btn
                  className="btn btn--primary btn--lg btn--block"
                  sound="phase"
                  disabled={!enough || !allReady}
                  onClick={() => send({ t: "start" })}
                >
                  <Play size={20} fill="currentColor" /> Start Match
                </Btn>
                <span className="muted tiny cta-hint">
                  {startHint || `${MATCH_CONFIGS[view.config].label} match with ${count} players`}
                </span>
              </>
            ) : (
              <>
                <Btn
                  className={`btn btn--lg btn--block ${me.ready ? "btn--green" : "btn--sky"}`}
                  sound={me.ready ? "unlock" : "lock"}
                  onClick={() => send({ t: "ready", ready: !me.ready })}
                >
                  <Check size={20} /> {me.ready ? "Ready! (tap to undo)" : "I'm Ready"}
                </Btn>
                <span className="muted tiny cta-hint">The host starts when everyone is ready.</span>
              </>
            )}
          </div>
        </section>
      </div>

      <Modal open={editing} onClose={() => setEditing(false)} label="Edit identity">
        <h2 className="form-title">Your identity</h2>
        <IdentityForm
          value={draft}
          onChange={setDraft}
          takenColors={view.members.filter((m) => m.id !== view.you).map((m) => m.color)}
          takenEmblems={view.members.filter((m) => m.id !== view.you).map((m) => m.emblem)}
        />
        <Btn
          className="btn btn--primary btn--block"
          style={{ marginTop: 18 }}
          disabled={!cleanName(draft.name)}
          onClick={() => {
            const name = cleanName(draft.name)!;
            send({ t: "identity", name, color: draft.color, emblem: draft.emblem });
            saveIdentity({ name, color: draft.color, emblem: draft.emblem });
            setEditing(false);
          }}
        >
          <Check size={18} /> Save
        </Btn>
      </Modal>
    </div>
  );
}
