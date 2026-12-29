export type ComicVerticalPoint = { page: HTMLDivElement; fraction: number };

export function comicVerticalFraction(fragments?: readonly string[]) {
  const fragment = Array.isArray(fragments) && fragments.find(value => /^comic-y=(0(?:\.\d+)?|1)$/.test(value));
  return fragment ? Number(fragment.slice("comic-y=".length)) : undefined;
}

/** The reading position is the center of the image, except at the actual ends. */
export function comicVerticalLocations(index: number, count: number, fraction: number) {
  return {
    fragments: [`comic-y=${Number(fraction.toFixed(6))}`],
    // A long last page is still in progress until the reader reaches its end.
    progression: index === count - 1 && fraction === 1 ? 1 : Math.min(0.998, (index + fraction) / count),
  };
}

/**
 * Keep the desired point even if a short page temporarily cannot be centered.
 * A resize can clamp scrollTop before ResizeObserver runs, and assigning
 * scrollTop can itself deliver another scroll event after the resize.
 */
export function preserveComicVerticalAnchor(
  root: HTMLDivElement,
  centeredPage: () => HTMLDivElement | undefined,
  aligning: () => boolean,
  initial?: ComicVerticalPoint,
  onScroll?: (point: ComicVerticalPoint) => void,
) {
  let anchor: (ComicVerticalPoint & {
    height: number;
    width: number;
    viewport: number;
    scrollTop: number;
  }) | undefined;
  let restoring = initial;
  const observer = new ResizeObserver(() => update(false));

  function remember(page?: HTMLDivElement, fraction = 0) {
    if (page !== anchor?.page) {
      if (anchor) observer.unobserve(anchor.page);
      if (page) observer.observe(page);
    }
    anchor = page ? {
      page, fraction, height: page.getBoundingClientRect().height,
      width: root.clientWidth, viewport: root.clientHeight, scrollTop: root.scrollTop,
    } : undefined;
  }

  function update(scrolled: boolean) {
    const width = root.clientWidth;
    const viewport = root.clientHeight;
    if (!width || !viewport) return;
    const center = root.getBoundingClientRect().top + viewport / 2;
    const target = restoring ?? anchor;
    let current: HTMLDivElement | undefined;
    if (target && root.contains(target.page)) {
      const rect = target.page.getBoundingClientRect();
      if (rect.top <= center && rect.bottom >= center) current = target.page;
      const resized = anchor && (width !== anchor.width || viewport !== anchor.viewport || rect.height !== anchor.height);
      if (restoring || (resized && !aligning())) {
        if (!rect.height) {
          observer.observe(target.page);
          return;
        }
        const delta = rect.top + target.fraction * rect.height - center;
        if (Math.abs(delta) > 0.5) root.scrollTop += delta;
        remember(target.page, target.fraction);
        restoring = undefined;
        return;
      }
      if (anchor && root.scrollTop === anchor.scrollTop && !aligning()) return;
    }

    const atStart = root.scrollTop <= 1;
    const atEnd = root.scrollTop + viewport >= root.scrollHeight - 1;
    const page = current ?? centeredPage();
    const rect = page?.getBoundingClientRect();
    if (!page || !rect?.height || rect.top > center) {
      remember();
      return;
    }
    // The center is past this page: between two pages, or on the Finished panel
    // that fills the viewport below the last one. The panel's buttons show long
    // before the scroller reaches its very end, so the page is read from here on.
    if (!atEnd && rect.bottom < center) {
      remember();
      if (scrolled && !aligning()) onScroll?.({ page, fraction: 1 });
      return;
    }
    const fraction = atStart ? 0 : atEnd ? 1 : (center - rect.top) / rect.height;
    remember(atStart || atEnd ? undefined : page, fraction);
    if (scrolled && !aligning()) onScroll?.({ page, fraction });
  }

  const scroll = () => update(true);
  observer.observe(root);
  root.addEventListener("scroll", scroll, { passive: true });
  update(false);
  return () => {
    observer.disconnect();
    root.removeEventListener("scroll", scroll);
  };
}
