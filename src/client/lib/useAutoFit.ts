import { useCallback } from "react";

/**
 * Phones held sideways never scroll (SPEC §17), but text-heavy panels can't be sized for every
 * phone height in CSS alone. This callback ref sets `--fit` on the element (1 down to `min`) so its
 * content just fits: the panel's CSS multiplies its font sizes by `var(--fit, 1)`. It measures
 * again when the panel resizes, its content changes or the web fonts arrive. When `enabled` is
 * false (desktop), `--fit` is removed and nothing is observed.
 */
export function useAutoFit<T extends HTMLElement>(enabled: boolean, min = 0.78) {
  return useCallback(
    (el: T | null) => {
      if (!el) return;
      if (!enabled) {
        el.style.removeProperty("--fit");
        return;
      }
      let raf = 0;
      const over = () => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
      const fit = () => {
        let s = 1;
        el.style.setProperty("--fit", "1");
        while (s > min && over()) {
          s = Math.max(min, Math.round((s - 0.03) * 100) / 100);
          el.style.setProperty("--fit", String(s));
        }
      };
      const schedule = () => {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(fit);
      };
      fit();
      const ro = new ResizeObserver(schedule);
      ro.observe(el);
      const mo = new MutationObserver(schedule);
      mo.observe(el, { childList: true, subtree: true, characterData: true });
      void document.fonts?.ready.then(schedule);
      return () => {
        ro.disconnect();
        mo.disconnect();
        cancelAnimationFrame(raf);
      };
    },
    [enabled, min],
  );
}
