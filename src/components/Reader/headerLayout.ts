import type { ThActionEntry } from "@/core/Components/Actions/ThActionsBar";
import { CollapsiblePref, ThCollapsibilityVisibility } from "@/core/Components/Actions/hooks/useCollapsibility";

/**
 * The reader's own arrangement of the header, by action key or
 * `headerActionItems` id. Keys this publication has no button for are skipped,
 * and buttons it does not name keep their usual visibility after the bar's.
 */
export type ReaderHeaderLayout = {
  /** Left to right. When space runs short, the leftmost moves into the overflow menu first. */
  bar: string[];
  /** Always in the overflow menu, top to bottom. */
  menu: string[];
  /** Buttons of the bar that only fold once every other one has. */
  keep?: string[];
};

/** Kept buttons collapse after all others, whatever their place. */
const KEPT = 1000;

export const arrangeHeaderItems = (items: ThActionEntry<string>[], { bar, menu }: ReaderHeaderLayout) => {
  const pick = (keys: string[]) => keys.flatMap(key => items.filter(item => item.key === key));
  return [
    ...pick(bar),
    ...items.filter(item => !bar.includes(item.key) && !menu.includes(item.key)),
    ...pick(menu)
  ];
};

export const headerLayoutKeys = (keys: CollapsiblePref["keys"], { bar, menu, keep = [] }: ReaderHeaderLayout) => {
  const next = { ...keys };
  bar.forEach((key, index) => {
    next[key] = {
      ...next[key],
      // Never `always`: enough kept buttons would run over the title of a narrow header.
      visibility: ThCollapsibilityVisibility.partially,
      collapsePriority: index + (keep.includes(key) ? KEPT : 0)
    };
  });
  menu.forEach((key) => {
    next[key] = { ...next[key], visibility: ThCollapsibilityVisibility.overflow };
  });
  return next;
};
