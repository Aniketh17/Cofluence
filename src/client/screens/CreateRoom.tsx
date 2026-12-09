import { useState } from "react";
import { ArrowLeft, Sparkles } from "lucide-react";
import { IdentityForm, defaultIdentity, type Identity } from "../components/IdentityForm.tsx";
import { Btn } from "../components/ui.tsx";
import { createRoom } from "../lib/api.ts";
import { saveIdentity, saveSession } from "../lib/session.ts";
import { cleanName } from "../../shared/protocol.ts";
import type { Route } from "../App.tsx";
import { sfx } from "../lib/sfx.ts";

export function CreateRoom({ go }: { go: (r: Route, replace?: boolean) => void }) {
  const [id, setId] = useState<Identity>(() => defaultIdentity());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = cleanName(id.name);

  const submit = async () => {
    if (!name || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await createRoom({ ...id, name });
      saveIdentity({ name, color: res.color, emblem: res.emblem });
      saveSession({ code: res.code, playerId: res.playerId, token: res.token, name, at: Date.now() });
      sfx.play("join");
      go({ name: "room", code: res.code }, true);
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
          <ArrowLeft size={16} /> Back
        </button>
        <span className="eyebrow">New private room</span>
        <h2 className="form-title">Who's leading this faction?</h2>
        <p className="muted">
          Choose how other players will see you. Colours and emblems are unique in each room.
        </p>
        <IdentityForm value={id} onChange={setId} autoFocus />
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
          {busy ? <span className="spinner spinner--light" /> : <Sparkles size={20} />} Create Room
        </Btn>
      </form>
    </div>
  );
}
