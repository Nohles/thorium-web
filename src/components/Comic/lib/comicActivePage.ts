/** Page containing the viewport midpoint, or the nearest page center in a gap. */
export const getComicActivePageIndex = (
  root: HTMLDivElement,
  itemRefs: Map<number, HTMLDivElement>,
  axis: "vertical" | "horizontal",
  cursorIndex?: number,
): number => {
  const vertical = axis === "vertical";
  const start = vertical ? "top" : "left";
  const end = vertical ? "bottom" : "right";
  const size = vertical ? "height" : "width";
  const viewport = root.getBoundingClientRect();
  const mid = viewport[start] + viewport[size] / 2;

  // Flex cells don't overlap. At a shared edge the lower page index wins,
  // so only skip the scan when the midpoint is strictly inside the live cell.
  if (cursorIndex !== undefined) {
    const cell = itemRefs.get(cursorIndex);
    if (cell?.parentElement === root) {
      const rect = cell.getBoundingClientRect();
      if (rect[start] < mid && mid < rect[end]) return cursorIndex;
    }
  }

  const ordered = [...itemRefs.entries()].sort((a, b) => a[0] - b[0]);
  for (const [idx, el] of ordered) {
    const rect = el.getBoundingClientRect();
    if (rect[start] <= mid && rect[end] >= mid) return idx;
  }
  let bestIdx = ordered[0]?.[0] ?? 0;
  let bestDist = Infinity;
  itemRefs.forEach((el, idx) => {
    const rect = el.getBoundingClientRect();
    const dist = Math.abs(rect[start] + rect[size] / 2 - mid);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = idx;
    }
  });
  return bestIdx;
};
