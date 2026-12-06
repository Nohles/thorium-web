"use client";

import { PointerEvent as ReactPointerEvent, RefObject, useCallback, useEffect, useRef, useState } from "react";

import tocStyles from "./assets/styles/thorium-web.toc.module.css";

// The thumb only shows when the list is several screens long.
const MIN_SCREENS = 4;
const THUMB_HEIGHT = 44;
const TRACK_INSET = 8;
const BUBBLE_HIDE_MS = 700;

export interface TocScrollMetrics {
  scroller: HTMLElement;
  /** Height covered by sticky headers and the search bar at the top of the scroller. */
  occludedTop: number;
}

/** Nearest ancestor that scrolls vertically, whether or not it overflows yet. */
export const findScroller = (element: HTMLElement | null): HTMLElement | null => {
  let parent = element?.parentElement ?? null;
  while (parent) {
    const { overflowY } = getComputedStyle(parent);
    if (overflowY === "auto" || overflowY === "scroll") return parent;
    parent = parent.parentElement;
  }
  return null;
};

/** Height of sticky elements that sit above `element` inside its scroller. */
export const stickyHeightAbove = (element: HTMLElement, scroller: HTMLElement): number => {
  let total = 0;
  let node: HTMLElement | null = element;
  while (node && node !== scroller) {
    let sibling = node.previousElementSibling as HTMLElement | null;
    while (sibling) {
      if (getComputedStyle(sibling).position === "sticky") total += sibling.getBoundingClientRect().height;
      sibling = sibling.previousElementSibling as HTMLElement | null;
    }
    node = node.parentElement;
  }
  return total;
};

export interface TocFastScrollProps {
  /** Wraps the list; the scroller and sticky offsets are measured from it. */
  listRef: RefObject<HTMLDivElement | null>;
  /** Entry shown at a viewport y position, for the bubble. */
  labelAt: (clientX: number, clientY: number) => { title: string; detail?: string } | null;
  /** Called on every scroll with the scroller, for things like the back button. */
  onScroll?: (metrics: TocScrollMetrics) => void;
  ariaLabel: string;
  /** Changes when the list is rebuilt, so sizes are measured again. */
  layoutKey: unknown;
}

/** A draggable thumb on the right edge with a bubble naming where it will land. */
export const TocFastScroll = ({ listRef, labelAt, onScroll, ariaLabel, layoutKey }: TocFastScrollProps) => {
  const [metrics, setMetrics] = useState<{ top: number; height: number; visible: boolean }>({ top: 0, height: 0, visible: false });
  const [dragging, setDragging] = useState(false);
  const [bubble, setBubble] = useState<{ title: string; detail?: string } | null>(null);
  const [bubbleShown, setBubbleShown] = useState(false);
  const scrollerRef = useRef<HTMLElement | null>(null);
  const occludedRef = useRef(0);
  const thumbRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const hideTimer = useRef<number | undefined>(undefined);
  const grabOffset = useRef(THUMB_HEIGHT / 2);
  const draggingRef = useRef(false);
  const labelAtRef = useRef(labelAt);
  labelAtRef.current = labelAt;
  const onScrollRef = useRef(onScroll);
  onScrollRef.current = onScroll;
  // Until when scrolling counts as the reader's own, so the panel placing itself shows no bubble.
  const userActiveUntilRef = useRef(0);

  const travel = Math.max(1, metrics.height - THUMB_HEIGHT);

  const fraction = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return 0;
    const max = scroller.scrollHeight - scroller.clientHeight;
    return max > 0 ? Math.min(1, Math.max(0, scroller.scrollTop / max)) : 0;
  }, []);

  const updateBubble = useCallback(() => {
    const scroller = scrollerRef.current;
    const list = listRef.current;
    if (!scroller || !list) return;
    const rect = scroller.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();
    const visibleTop = rect.top + occludedRef.current;
    // Read the entry at the thumb's relative height, so the ends land on the first and last entries.
    const y = visibleTop + 4 + fraction() * Math.max(0, rect.bottom - visibleTop - 8);
    const x = listRect.left + Math.min(48, listRect.width / 2);
    const next = labelAtRef.current(x, y);
    if (next) setBubble(next);
  }, [fraction, listRef]);

  const flash = useCallback((hold: boolean) => {
    window.clearTimeout(hideTimer.current);
    setBubbleShown(true);
    if (!hold) hideTimer.current = window.setTimeout(() => setBubbleShown(false), BUBBLE_HIDE_MS);
  }, []);

  const paint = useCallback(() => {
    const thumb = thumbRef.current;
    if (thumb) thumb.style.transform = `translateY(${ fraction() * travel }px)`;
  }, [fraction, travel]);

  const measure = useCallback(() => {
    const list = listRef.current;
    const scroller = findScroller(list);
    scrollerRef.current = scroller;
    if (!list || !scroller) return;
    const occluded = stickyHeightAbove(list, scroller);
    occludedRef.current = occluded;
    const visibleHeight = scroller.clientHeight - occluded;
    setMetrics(prev => {
      const next = {
        top: occluded + TRACK_INSET,
        height: Math.max(0, visibleHeight - TRACK_INSET * 2),
        visible: scroller.scrollHeight > scroller.clientHeight * MIN_SCREENS
      };
      return prev.top === next.top && prev.height === next.height && prev.visible === next.visible ? prev : next;
    });
    onScrollRef.current?.({ scroller, occludedTop: occluded });
  }, [listRef]);

  useEffect(() => {
    measure();
    const list = listRef.current;
    const scroller = scrollerRef.current;
    if (!list || !scroller) return;

    let frame = 0;
    const handleScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        paint();
        onScrollRef.current?.({ scroller, occludedTop: occludedRef.current });
        if (draggingRef.current || performance.now() < userActiveUntilRef.current) {
          updateBubble();
          flash(draggingRef.current);
        }
      });
    };
    const markUser = () => { userActiveUntilRef.current = performance.now() + 900; };
    const userEvents = ["wheel", "touchmove", "keydown"] as const;
    userEvents.forEach(type => scroller.addEventListener(type, markUser, { passive: true }));
    scroller.addEventListener("scroll", handleScroll, { passive: true });

    const observer = new ResizeObserver(() => measure());
    observer.observe(scroller);
    observer.observe(list);

    return () => {
      cancelAnimationFrame(frame);
      userEvents.forEach(type => scroller.removeEventListener(type, markUser));
      scroller.removeEventListener("scroll", handleScroll);
      observer.disconnect();
    };
  }, [measure, paint, updateBubble, flash, listRef, layoutKey]);

  // The thumb stands in for the scroller's own scrollbar. Leaving both draws two bars, and an
  // overlay scrollbar sits on top of the track and takes its hover and drag.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!metrics.visible || !scroller) return;
    scroller.classList.add(tocStyles.fastScrollHost);
    return () => scroller.classList.remove(tocStyles.fastScrollHost);
  }, [metrics.visible, layoutKey]);

  useEffect(() => { paint(); }, [paint, metrics]);
  useEffect(() => () => window.clearTimeout(hideTimer.current), []);

  const scrollToPointer = (clientY: number) => {
    const scroller = scrollerRef.current;
    const track = trackRef.current;
    if (!scroller || !track) return;
    const rect = track.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (clientY - rect.top - grabOffset.current) / travel));
    scroller.scrollTop = f * (scroller.scrollHeight - scroller.clientHeight);
    paint();
    updateBubble();
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const thumbRect = thumbRef.current?.getBoundingClientRect();
    grabOffset.current = thumbRect && event.clientY >= thumbRect.top && event.clientY <= thumbRect.bottom
      ? event.clientY - thumbRect.top
      : THUMB_HEIGHT / 2;
    draggingRef.current = true;
    setDragging(true);
    flash(true);
    scrollToPointer(event.clientY);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (draggingRef.current) scrollToPointer(event.clientY);
  };

  const endDrag = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setDragging(false);
    flash(false);
  };

  if (!metrics.visible) return null;

  return (
    <div className={ tocStyles.fastScrollDock } style={ { top: metrics.top } } aria-hidden="true">
      <div
        ref={ trackRef }
        className={ tocStyles.fastScrollTrack }
        data-dragging={ dragging || undefined }
        style={ { height: metrics.height } }
        onPointerDown={ onPointerDown }
        onPointerMove={ onPointerMove }
        onPointerUp={ endDrag }
        onPointerCancel={ endDrag }
        onLostPointerCapture={ endDrag }
        title={ ariaLabel }
      >
        <div ref={ thumbRef } className={ tocStyles.fastScrollThumb } style={ { height: THUMB_HEIGHT } }>
          { bubble && (
            <div className={ tocStyles.fastScrollBubble } data-shown={ bubbleShown || undefined }>
              <span className={ tocStyles.fastScrollBubbleTitle }>{ bubble.title }</span>
              { bubble.detail && <span className={ tocStyles.fastScrollBubbleDetail }>{ bubble.detail }</span> }
            </div>
          ) }
        </div>
      </div>
    </div>
  );
};
