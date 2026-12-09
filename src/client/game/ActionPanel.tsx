import { motion, AnimatePresence } from "motion/react";
import { Lock, LockOpen, Minus, Plus, RotateCcw, Sparkles } from "lucide-react";
import { COLORS } from "../../domain/constants.ts";
import { disruptTargets, maxShiftCount } from "../../domain/actions.ts";
import type { ActionKind } from "../../domain/types.ts";
import type { MatchView, PublicPlayerView } from "../../shared/view.ts";
import { ActionIcon, ACTION_META } from "../components/ActionIcon.tsx";
import { Avatar } from "../components/Avatar.tsx";
import { Btn } from "../components/ui.tsx";
import { availability, preview, prompt, toCommand, type Draft, type DraftEnv } from "./actionDraft.ts";
import { sfx } from "../lib/sfx.ts";

const KINDS: ActionKind[] = ["expand", "shift", "disrupt", "fortify"];

export function ActionPanel({
  match,
  draft,
  setDraft,
  env,
  players,
  onLock,
  onUnlock,
  remainingMs,
}: {
  match: MatchView;
  draft: Draft;
  setDraft: (d: Draft) => void;
  env: DraftEnv;
  players: PublicPlayerView[];
  onLock: () => void;
  onUnlock: () => void;
  remainingMs: number;
}) {
  const me = match.me!;
  const slot = me.action;
  const locked = Boolean(slot?.locked);
  const cmd = toCommand(draft);
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? "?";
  const lockedCount = match.players.filter((p) => p.status === "active" && p.locked).length;
  const activeCount = match.players.filter((p) => p.status === "active").length;
  const urgent = !locked && remainingMs < 5000;

  if (locked && slot) {
    const pv = preview(slot.action, env, nameOf);
    return (
      <div className="action-panel">
        <motion.div
          className="locked-card"
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 22 }}
        >
          <div className="locked-icon" style={{ background: ACTION_META[slot.action.kind].tint }}>
            <ActionIcon kind={slot.action.kind} size={30} />
          </div>
          <span className="eyebrow">Locked in · secret until reveal</span>
          <h3>{ACTION_META[slot.action.kind].label}</h3>
          <p>{pv.text}</p>
          <Btn className="btn btn--ghost btn--sm" sound="unlock" onClick={onUnlock}>
            <LockOpen size={15} /> Change my mind
          </Btn>
        </motion.div>
        <LockProgress locked={lockedCount} total={activeCount} />
      </div>
    );
  }

  return (
    <div className="action-panel">
      {me.recovery && (
        <div className="recovery-note">
          <Sparkles size={16} /> <b>Comeback rule active:</b> you control no node, so you can EXPAND or SHIFT
          from any node holding your Presence.
        </div>
      )}
      <div className="action-grid" role="radiogroup" aria-label="Choose your action">
        {KINDS.map((k) => {
          const reason = availability(k, env);
          const on = draft.kind === k;
          return (
            <button
              key={k}
              role="radio"
              aria-checked={on}
              disabled={Boolean(reason)}
              className={`action-card${on ? " on" : ""}`}
              style={{ "--tint": ACTION_META[k].tint } as React.CSSProperties}
              onClick={() => {
                sfx.play("select");
                setDraft(k === "shift" ? { kind: "shift", count: 1 } : ({ kind: k } as Draft));
              }}
            >
              <span className="action-card-icon">
                <ActionIcon kind={k} size={26} />
              </span>
              <strong>{ACTION_META[k].label}</strong>
              <span className="action-card-sub">{reason ?? ACTION_META[k].summary}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={`${draft.kind}-${cmd ? "ready" : "step"}`}
          className="action-step"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
        >
          <span className="step-dot" /> {prompt(draft)}
        </motion.div>
      </AnimatePresence>

      {draft.kind === "disrupt" && draft.node !== undefined && (
        <div className="target-pick">
          {disruptTargets(env.presence, env.me, draft.node)
            .filter((t) => env.active.has(t))
            .map((t) => {
              const p = players.find((x) => x.id === t)!;
              return (
                <button
                  key={t}
                  className={`target-btn${draft.target === t ? " on" : ""}`}
                  style={{ "--c": COLORS[p.color].hex } as React.CSSProperties}
                  onClick={() => setDraft({ ...draft, target: t })}
                >
                  <Avatar color={p.color} emblem={p.emblem} size={30} />
                  {p.name}
                  <span className="muted tiny">×{env.presence[draft.node!]?.[t] ?? 0}</span>
                </button>
              );
            })}
        </div>
      )}

      {draft.kind === "shift" && draft.from !== undefined && draft.to !== undefined && (
        <div className="stepper" aria-label="How many to move">
          <button
            className="icon-btn"
            aria-label="Fewer"
            disabled={draft.count <= 1}
            onClick={() => setDraft({ ...draft, count: draft.count - 1 })}
          >
            <Minus size={18} />
          </button>
          <span className="stepper-value">{draft.count}</span>
          <button
            className="icon-btn"
            aria-label="More"
            disabled={draft.count >= maxShiftCount(env.presence, env.me, draft.from, draft.to, env.ctx)}
            onClick={() => setDraft({ ...draft, count: draft.count + 1 })}
          >
            <Plus size={18} />
          </button>
          <span className="muted tiny">Presence to move</span>
        </div>
      )}

      {cmd && (
        <motion.div
          className="preview"
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
        >
          <span className="eyebrow">Preview</span>
          <p>{preview(cmd, env, nameOf).text}</p>
          <p className="muted tiny">
            Actions resolve together; the server re-checks legality at reveal, so a move can still fail if the
            board changes first.
          </p>
        </motion.div>
      )}

      <div className="lock-row">
        {draft.kind && (
          <Btn
            className="btn btn--ghost btn--sm"
            onClick={() => setDraft({ kind: null })}
            aria-label="Clear selection"
          >
            <RotateCcw size={15} /> Clear
          </Btn>
        )}
        <Btn
          className={`btn btn--primary btn--block${urgent && cmd ? " btn--pulse" : ""}`}
          sound="lock"
          disabled={!cmd}
          onClick={onLock}
        >
          <Lock size={18} /> Lock in
        </Btn>
      </div>
      {urgent && <p className="urgent">Lock in now or you'll pass this round!</p>}
      <LockProgress locked={lockedCount} total={activeCount} />
    </div>
  );
}

function LockProgress({ locked, total }: { locked: number; total: number }) {
  return (
    <div className="lock-progress" aria-label={`${locked} of ${total} players locked in`}>
      <div className="lock-bar">
        <motion.div
          className="lock-bar-fill"
          animate={{ width: `${(locked / Math.max(1, total)) * 100}%` }}
          transition={{ type: "spring", stiffness: 200, damping: 25 }}
        />
      </div>
      <span className="muted tiny">
        {locked} / {total} locked in
      </span>
    </div>
  );
}
