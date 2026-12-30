import { expect, test } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { useReaderDecorations } from "./useReaderDecorations";
import type { ReaderDecorationInput } from "./ReaderInteractions";

test("every decoration edit rebuilds native hit targets", async () => {
  const dom = new JSDOM("<div id='root'></div>");
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  const previous = Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  Object.assign(globalThis, globals);
  const root = createRoot(document.getElementById("root")!);
  const requests: string[] = [];
  const msg = {
    send(key: string, data: { group: string; action: string }, ack?: (ok: boolean) => void) {
      requests.push(key === "decorate" ? data.group + "/" + data.action : key);
      ack?.(true);
    },
  };
  const navigator = {
    _cframes: [{ msg }],
    applyDecorations() {},
    registerDecorationObserver() {},
    unregisterDecorationObserver() {},
  };
  const getNavigator = () => navigator;
  function Reader({ mark }: { mark: ReaderDecorationInput }) {
    useReaderDecorations({ getNavigator, decorations: [mark], onDecorationActivated() {} });
    return null;
  }
  const show = async (mark: ReaderDecorationInput) => {
    requests.length = 0;
    await act(async () => { root.render(<Reader mark={mark} />); });
  };
  const locator = { href: "a.xhtml", type: "application/xhtml+xml", locations: {} };
  const mark = { id: "one", locator };
  const add = "reader-decoration-activations/add";
  try {
    await show(mark);
    expect(requests).toContain(add);
    await show({ ...mark, style: { tint: "red" } });
    // Readium clears this group on every jump, even within a chapter, without
    // telling us. A recolour must restore the targets, after any removal.
    expect(requests.filter(request => request === "reader-decorations/update")).toHaveLength(1);
    expect(requests.lastIndexOf(add)).toBeGreaterThan(requests.lastIndexOf("reader-decoration-activations/remove"));
    expect(requests.lastIndexOf(add)).toBeGreaterThan(requests.lastIndexOf("reader-decoration-activations/clear"));
    await show({ ...mark, extras: { note: "new" } });
    expect(requests).toContain(add);
    const moved = { ...mark, extras: { note: "new" }, locator: { ...locator, href: "b.xhtml" } };
    await show(moved);
    expect(requests).toContain(add);
    await show({ ...moved, activation: "tap" });
    expect(requests).toContain("reader-decoration-activations/remove");
    expect(requests).not.toContain(add);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
