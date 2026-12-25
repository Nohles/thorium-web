"use client";

import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";

const MOVE: KeyframeAnimationOptions = { duration: 300, easing: "cubic-bezier(.22, 1, .36, 1)" };

const parts = (root: HTMLElement | null) => root ? [...root.querySelectorAll<HTMLElement>("[data-move]")] : [];

/**
 * Slides the player's parts between their places when a panel opens or closes.
 * Call the returned function just before the change. Only transforms animate,
 * and starting again mid-way carries on from where the parts are.
 */
export const useMoveOver = (rootRef: RefObject<HTMLElement | null>, layout: string) => {
  const from = useRef<Map<string, DOMRect> | null>(null);

  const capture = useCallback(() => {
    from.current = new Map(parts(rootRef.current).map(el => [el.dataset.move!, el.getBoundingClientRect()]));
  }, [rootRef]);

  useLayoutEffect(() => {
    const before = from.current;
    from.current = null;
    if (!before || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const el of parts(rootRef.current)) {
      const old = before.get(el.dataset.move!);
      el.getAnimations().forEach(animation => animation.cancel());
      if (!old || old.width === 0) {
        el.animate([{ opacity: 0 }, { opacity: 1 }], MOVE);
        continue;
      }
      const now = el.getBoundingClientRect();
      // The cover grows and shrinks. Text and controls only move, so they stay sharp.
      const scales = el.dataset.move === "cover";
      const scale = scales && now.width > 0 ? old.width / now.width : 1;
      const x = scales ? old.left - now.left : old.left + old.width / 2 - (now.left + now.width / 2);
      const y = old.top - now.top;
      if (Math.abs(x) < 1 && Math.abs(y) < 1 && Math.abs(scale - 1) < 0.01) continue;
      el.style.transformOrigin = "0 0";
      el.animate([{ transform: `translate(${ x }px, ${ y }px) scale(${ scale })` }, { transform: "none" }], MOVE);
    }
  }, [layout, rootRef]);

  return capture;
};
