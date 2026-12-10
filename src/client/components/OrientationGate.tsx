import { useEffect, useState, useSyncExternalStore } from "react";
import { Maximize, Minimize, Smartphone } from "lucide-react";
import { Btn } from "./ui.tsx";

/**
 * Landscape-first phones (SPEC §17, H-40). A phone held upright never shows the app's own layout:
 * this full-screen card covers every screen instead, and the app underneath stays mounted (made
 * inert), so a match, its orders and the connection survive any number of rotations. Turning the
 * phone sideways reveals the current page again.
 *
 * "Phone" = a touch-first screen whose portrait width is at most 600 CSS px. Tablets and desktop
 * windows of any shape are never blocked.
 */
export const PHONE_PORTRAIT_QUERY =
  "(orientation: portrait) and (max-width: 600px) and (pointer: coarse), (orientation: portrait) and (max-width: 600px) and (hover: none)";

const subscribe = (cb: () => void) => {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia(PHONE_PORTRAIT_QUERY);
  mq.addEventListener("change", cb);
  window.addEventListener("resize", cb);
  return () => {
    mq.removeEventListener("change", cb);
    window.removeEventListener("resize", cb);
  };
};
const snapshot = () =>
  typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(PHONE_PORTRAIT_QUERY).matches;

/** True while a phone is held upright. */
export function usePhonePortrait(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}

type LockableOrientation = ScreenOrientation & { lock?: (o: "landscape") => Promise<void> };

/** Fullscreen plus an orientation lock is offered only where both exist (Android browsers, not iPhone). */
export function canLockLandscape(): boolean {
  if (typeof document === "undefined" || typeof screen === "undefined") return false;
  const o = screen.orientation as LockableOrientation | undefined;
  return !!document.fullscreenEnabled && typeof o?.lock === "function";
}

/**
 * Asks the browser for fullscreen and a landscape lock. Resolves true only if the lock was granted;
 * never claims a lock the browser refused.
 */
export async function lockLandscape(): Promise<boolean> {
  if (!canLockLandscape()) return false;
  try {
    if (!document.fullscreenElement)
      await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    await (screen.orientation as LockableOrientation).lock!("landscape");
    return true;
  } catch {
    return false;
  }
}

const isIPhone = () =>
  typeof navigator !== "undefined" &&
  (/iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" &&
      navigator.maxTouchPoints > 1 &&
      Math.min(screen.width, screen.height) < 600));

export function OrientationGate({ active }: { active: boolean }) {
  const [status, setStatus] = useState<"idle" | "trying" | "refused">("idle");
  if (!active) return null;
  const lockable = canLockLandscape();
  const iphone = isIPhone();
  return (
    <div className="orient-gate" role="alertdialog" aria-modal="true" aria-labelledby="orient-title">
      <div className="orient-gate__card">
        <div className="orient-gate__phone" aria-hidden="true">
          <Smartphone size={64} strokeWidth={1.6} />
        </div>
        <h2 id="orient-title">Turn your phone sideways</h2>
        <p>
          CONFLUENCE is laid out for landscape on phones, from the home screen to the results. Rotate your
          phone and your page appears right where you left it. A match in progress keeps running.
        </p>
        {lockable && (
          <Btn
            className="btn btn--primary"
            disabled={status === "trying"}
            onClick={async () => {
              setStatus("trying");
              setStatus((await lockLandscape()) ? "idle" : "refused");
            }}
          >
            Rotate for me
          </Btn>
        )}
        {status === "refused" && (
          <p className="orient-gate__note" role="status">
            Your browser didn't allow CONFLUENCE to turn the screen. Please rotate your phone by hand.
          </p>
        )}
        <p className="orient-gate__help">
          {iphone
            ? "Screen not turning? Swipe down from the top-right corner and switch off Portrait Orientation Lock (the padlock), then rotate your phone."
            : "Screen not turning? Turn on Auto-rotate in your quick settings, then rotate your phone."}
        </p>
      </div>
    </div>
  );
}

/**
 * Full screen on request; on touch screens it also asks for a landscape lock (Android). Hidden where the
 * browser has no fullscreen (iPhone Safari). `className` lets each screen style it.
 */
export function FullscreenButton({ className = "hud-icon" }: { className?: string }) {
  const [on, setOn] = useState(() => typeof document !== "undefined" && !!document.fullscreenElement);
  useEffect(() => {
    const f = () => setOn(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  if (typeof document === "undefined" || !document.fullscreenEnabled) return null;
  const toggle = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      if (window.matchMedia("(pointer: coarse)").matches && canLockLandscape()) await lockLandscape();
      else await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    } catch {
      /* refused by the browser: stay as we are */
    }
  };
  return (
    <button
      type="button"
      className={className}
      onClick={() => void toggle()}
      aria-label={on ? "Exit full screen" : "Full screen"}
      title={on ? "Exit full screen" : "Full screen"}
    >
      {on ? <Minimize size={17} /> : <Maximize size={17} />}
    </button>
  );
}

/** Phones held sideways (the landscape-phone layouts in styles/phone.css use the same query). */
export const PHONE_LANDSCAPE_QUERY = "(orientation: landscape) and (max-height: 500px)";
const subscribeLandscape = (cb: () => void) => {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia(PHONE_LANDSCAPE_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const landscapeSnapshot = () =>
  typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(PHONE_LANDSCAPE_QUERY).matches;
export function usePhoneLandscape(): boolean {
  return useSyncExternalStore(subscribeLandscape, landscapeSnapshot, () => false);
}
