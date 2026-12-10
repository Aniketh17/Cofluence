import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Home as HomeIcon, LogIn, WifiOff } from "lucide-react";
import { IdentityForm, defaultIdentity, type Identity } from "../components/IdentityForm.tsx";
import { Btn, Modal, Toasts, useToasts, fadeSlide } from "../components/ui.tsx";
import { Avatar } from "../components/Avatar.tsx";
import { joinRoom, roomInfo } from "../lib/api.ts";
import {
  adoptSession,
  forgetSession,
  otherSessions,
  saveIdentity,
  saveSession,
  tabSession,
  type StoredSession,
} from "../lib/session.ts";
import { useRoom } from "../lib/useRoom.ts";
import { cleanName, type RoomInfo } from "../../shared/protocol.ts";
import { MAX_PLAYERS, QUICK_MESSAGES } from "../../domain/constants.ts";
import type { Route } from "../App.tsx";
import { Lobby } from "./Lobby.tsx";
import { HexGame } from "../play/HexGame.tsx";
import { Results } from "./Results.tsx";
import { sfx } from "../lib/sfx.ts";
import { pickLine } from "../lib/announcer.ts";

export function RoomGate({
  code,
  go,
  onHowTo,
}: {
  code: string;
  go: (r: Route, replace?: boolean) => void;
  onHowTo: () => void;
}) {
  const [session, setSession] = useState<StoredSession | null>(() => tabSession(code));
  const [notice, setNotice] = useState<string | null>(null);
  if (!session)
    return (
      <JoinRoom
        code={code}
        go={go}
        notice={notice}
        onJoined={(s) => {
          setNotice(null);
          setSession(s);
        }}
      />
    );
  return (
    <RoomScreen
      key={session.playerId}
      session={session}
      go={go}
      onHowTo={onHowTo}
      onSeatLost={(msg) => {
        forgetSession(code, session.playerId);
        setNotice(msg);
        setSession(null);
      }}
    />
  );
}

function JoinRoom({
  code,
  go,
  onJoined,
  notice,
}: {
  code: string;
  go: (r: Route) => void;
  onJoined: (s: StoredSession) => void;
  notice: string | null;
}) {
  const [info, setInfo] = useState<RoomInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [id, setId] = useState<Identity>(() => defaultIdentity());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previous = otherSessions(code);

  useEffect(() => {
    let live = true;
    roomInfo(code)
      .then((r) => {
        if (!live) return;
        setInfo(r);
        setId((cur) => {
          const d = defaultIdentity(r.takenColors, r.takenEmblems);
          return {
            name: cur.name,
            color: r.takenColors.includes(cur.color) ? d.color : cur.color,
            emblem: r.takenEmblems.includes(cur.emblem) ? d.emblem : cur.emblem,
          };
        });
      })
      .catch((e: Error) => live && setLoadError(e.message));
    return () => {
      live = false;
    };
  }, [code]);

  const name = cleanName(id.name);
  const submit = async () => {
    if (!name || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await joinRoom(code, { ...id, name });
      saveIdentity({ name, color: res.color, emblem: res.emblem });
      const s = { code, playerId: res.playerId, token: res.token, name, at: Date.now() };
      saveSession(s);
      sfx.play("join");
      onJoined(s);
    } catch (e) {
      sfx.play("error");
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="centered">
      <form
        className="panel panel--solid card-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <button type="button" className="back-link" onClick={() => go({ name: "home" })}>
          <ArrowLeft size={16} /> Home
        </button>
        <span className="eyebrow">Joining room</span>
        <div className="room-code-big" aria-label={`Room code ${code.split("").join(" ")}`}>
          {code.split("").map((c, i) => (
            <span key={i}>{c}</span>
          ))}
        </div>
        {notice && (
          <div className="form-error" role="alert">
            {notice}
          </div>
        )}
        {loadError ? (
          <>
            <div className="form-error" role="alert">
              {loadError}
            </div>
            <Btn type="button" className="btn btn--sky btn--block" onClick={() => go({ name: "home" })}>
              <HomeIcon size={18} /> Back to home
            </Btn>
          </>
        ) : !info ? (
          <div className="loading-row">
            <span className="spinner" /> Looking for the room…
          </div>
        ) : (
          <>
            {previous.length > 0 && (
              <div className="rejoin">
                <span className="field-label">Rejoin your seat</span>
                {previous.map((s) => (
                  <Btn
                    type="button"
                    key={s.playerId}
                    className="btn btn--ghost btn--block"
                    onClick={() => {
                      adoptSession(s);
                      onJoined(s);
                    }}
                  >
                    <LogIn size={18} /> Continue as {s.name}
                  </Btn>
                ))}
                <div className="divider">
                  <span>or join as someone new</span>
                </div>
              </div>
            )}
            {!info.joinable ? (
              <div className="form-error" role="alert">
                {info.stage !== "lobby"
                  ? "This room is in a match right now. Ask the host to invite you after it ends."
                  : `This room is full (${MAX_PLAYERS} players).`}
              </div>
            ) : (
              <>
                <p className="muted">
                  {info.players} of {info.maxPlayers} players are in the lobby.
                </p>
                <IdentityForm
                  value={id}
                  onChange={setId}
                  takenColors={info.takenColors}
                  takenEmblems={info.takenEmblems}
                  autoFocus={previous.length === 0}
                />
                {error && (
                  <div className="form-error" role="alert">
                    {error}
                  </div>
                )}
                <Btn
                  className="btn btn--primary btn--lg btn--block"
                  type="submit"
                  disabled={!name || busy}
                  sound={null}
                >
                  {busy ? <span className="spinner spinner--light" /> : <LogIn size={20} />} Join Room
                </Btn>
              </>
            )}
          </>
        )}
      </form>
    </div>
  );
}

function RoomScreen({
  session,
  go,
  onHowTo,
  onSeatLost,
}: {
  session: StoredSession;
  go: (r: Route) => void;
  onHowTo: () => void;
  onSeatLost: (msg: string) => void;
}) {
  const conn = useRoom(session);
  const { view, results, status, closedReason, seatGone, lastError, quick } = conn;
  const toasts = useToasts();
  const lastQuick = useRef(0);

  useEffect(() => {
    if (seatGone) onSeatLost(lastError?.message ?? "Your seat is no longer available.");
  }, [seatGone, lastError, onSeatLost]);

  useEffect(() => {
    if (lastError && !seatGone) {
      sfx.play("error");
      toasts.push("error", lastError.message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastError]);

  // A match starting after a finished one (a passed rematch vote) gets its own cue.
  const lastStage = useRef(view?.stage ?? null);
  useEffect(() => {
    const st = view?.stage ?? null;
    if (st === lastStage.current) return;
    const from = lastStage.current;
    lastStage.current = st;
    if (st === "lobby" && from === "results") {
      sfx.play("rematch");
      sfx.say(pickLine("rematch"), 2);
    } else if (st === "match" && from === "lobby") sfx.play("rematch");
  }, [view?.stage]);

  useEffect(() => {
    const latest = quick[quick.length - 1];
    if (!latest || latest.id === lastQuick.current || !view) return;
    lastQuick.current = latest.id;
    if (latest.to && latest.to !== view.you && latest.from !== view.you) return;
    const from = view.members.find((m) => m.id === latest.from);
    const to = latest.to ? view.members.find((m) => m.id === latest.to) : null;
    if (!from) return;
    if (latest.from !== view.you) sfx.play("message");
    toasts.push(
      "info",
      <span className="quick-toast">
        <Avatar color={from.color} emblem={from.emblem} size={28} />
        <span>
          <b>{from.id === view.you ? "You" : from.name}</b>
          {to ? <span className="muted"> → {to.id === view.you ? "you" : to.name}</span> : null}: “
          {QUICK_MESSAGES[latest.msg]}”
        </span>
      </span>,
      4200,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quick]);

  const leave = () => {
    conn.send({ t: "leave" });
    forgetSession(session.code, session.playerId);
    window.setTimeout(() => go({ name: "home" }), 150);
  };

  let body: React.ReactNode;
  let key: string;
  if (!view) {
    key = "loading";
    body = (
      <div className="centered">
        <div className="panel panel-pad loading-row">
          <span className="spinner" /> Connecting to room {session.code}…
        </div>
      </div>
    );
  } else if (view.stage === "lobby") {
    key = "lobby";
    body = <Lobby view={view} send={conn.send} onLeave={leave} onHowTo={onHowTo} />;
  } else if (view.stage === "match" && view.match) {
    key = "match";
    body = <HexGame view={view} send={conn.send} onLeave={leave} />;
  } else {
    key = "results";
    body = <Results view={view} results={results} send={conn.send} onLeave={leave} />;
  }

  return (
    <>
      <AnimatePresence mode="wait">
        <motion.div key={key} className="screen" {...fadeSlide}>
          {body}
        </motion.div>
      </AnimatePresence>
      <AnimatePresence>
        {status === "reconnecting" && (
          <motion.div className="reconnect-bar" initial={{ y: -60 }} animate={{ y: 0 }} exit={{ y: -60 }}>
            <WifiOff size={18} /> Connection lost. Reconnecting… Your seat is held for 2 minutes.
          </motion.div>
        )}
      </AnimatePresence>
      <Toasts items={toasts.items} />
      <Modal open={Boolean(closedReason)} label="Room closed" dismissable={false}>
        <div className="closed-modal">
          <h2>Room closed</h2>
          <p className="muted">{closedReason}</p>
          <Btn
            className="btn btn--primary btn--block"
            onClick={() => {
              forgetSession(session.code, session.playerId);
              go({ name: "home" });
            }}
          >
            <HomeIcon size={18} /> Back to home
          </Btn>
        </div>
      </Modal>
    </>
  );
}
