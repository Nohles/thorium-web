import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { orderByCollapsePriority, ThCollapsibilityVisibility } from "@/core/Components/Actions/hooks/useCollapsibility";
import { arrangeHeaderItems, headerLayoutKeys } from "./headerLayout";

const item = (key: string) => ({ key, Trigger: () => null });

describe("reader header layout", () => {
  test("mixes host and built-in buttons in the chosen order, skipping absent ones", () => {
    const items = ["hostAi", "hostExtra", "toc", "settings", "jumpToPosition"].map(item);
    const layout = { bar: ["settings", "hostListen", "toc"], menu: ["jumpToPosition", "hostAi"] };
    assert.deepEqual(
      arrangeHeaderItems(items, layout).map(({ key }) => key),
      ["settings", "toc", "hostExtra", "jumpToPosition", "hostAi"]
    );
  });

  test("folds from the left and kept buttons last, even ones that were always visible", () => {
    const { always, partially, overflow } = ThCollapsibilityVisibility;
    const bar = ["settings", "search", "toc", "fullscreen"];
    const keys = headerLayoutKeys(
      { settings: { visibility: always, shortcut: "P" }, search: { visibility: partially, collapsePriority: -3 }, dictionary: { visibility: partially } },
      { bar, menu: ["dictionary"], keep: ["settings", "toc"] }
    );
    const foldsFirst = orderByCollapsePriority(bar, { displayOrder: bar, collapse: true, keys }).reverse();
    assert.deepEqual(foldsFirst, ["search", "fullscreen", "settings", "toc"]);
    assert.equal(keys.settings.visibility, partially);
    assert.equal(keys.settings.shortcut, "P");
    assert.equal(keys.dictionary.visibility, overflow);
  });
});
