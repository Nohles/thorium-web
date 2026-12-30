import { afterEach, expect, mock, test } from "bun:test";
import { JSDOM } from "jsdom";
import { act } from "react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import type { Root } from "react-dom/client";
import { Locator, LocatorLocations, LocatorText, type Publication } from "@readium/shared";
import type { ReaderSearch } from "../../Reader/ReaderNavigationContext";

import { NavigatorProvider } from "@/core/Navigator";
import actionsReducer from "@/lib/actionsReducer";
import readerReducer, { setReaderProfile } from "@/lib/readerReducer";
import themeReducer from "@/lib/themeReducer";
import { ReaderNavigationProvider } from "../../Reader/ReaderNavigationContext";
import { PublicationSearchProvider, useSearchMatchDecorations, usePublicationSearchSession } from "./PublicationSearchProvider";
import { SearchResultRows } from "./SearchResultRows";
import { SearchResultControls } from "./SearchResultControls";
import { useOpenSearchMatch } from "./useOpenSearchMatch";

// Icons load as components in the build, not under the test runner.
for (const icon of ["search", "chevron_up", "chevron_down", "close"])
  mock.module(`./assets/icons/${ icon }.svg`, () => ({ default: () => null }));

const names = ["window", "document", "navigator", "HTMLElement", "SVGElement", "Element", "Node", "requestAnimationFrame", "cancelAnimationFrame", "IS_REACT_ACT_ENVIRONMENT"];
const previous = new Map(names.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
let root: Root | undefined;
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

const match = (id: number) => new Locator({
  href: `page-${ id }`,
  type: "image/*",
  locations: new LocatorLocations({}),
  text: new LocatorText({ before: "the ", highlight: "word", after: "." }),
});

async function mountRoot() {
  const { window } = new JSDOM("<div id='root'></div>", { url: "https://reader.invalid/", pretendToBeVisual: true });
  const values: Record<string, unknown> = {
    window, document: window.document, navigator: window.navigator,
    HTMLElement: window.HTMLElement, SVGElement: window.SVGElement, Element: window.Element, Node: window.Node,
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [key, value] of Object.entries(values))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const { createRoot } = await import("react-dom/client");
  const container = document.getElementById("root")!;
  root = createRoot(container);
  return { container, window };
}

async function mount(host: Partial<ReaderSearch>) {
  const { container, window } = await mountRoot();
  const store = configureStore({ reducer: { actions: actionsReducer, reader: readerReducer, theming: themeReducer } });
  store.dispatch(setReaderProfile("epub"));
  const current = {} as {
    session: NonNullable<ReturnType<typeof usePublicationSearchSession>>;
    open: ReturnType<typeof useOpenSearchMatch>;
    decorations: ReturnType<typeof useSearchMatchDecorations>;
  };
  function Probe() {
    current.session = usePublicationSearchSession()!;
    current.open = useOpenSearchMatch();
    current.decorations = useSearchMatchDecorations(undefined);
    return null;
  }
  const render = (search: Partial<ReaderSearch>) => act(async () => root!.render(
    <Provider store={ store }>
      <NavigatorProvider mediaNavigator={ {} as never }>
        <ReaderNavigationProvider value={ { search: { go: () => true, search: async () => ({ locators: [] }), ...search } } }>
          <PublicationSearchProvider publication={ {} as Publication }>
            <Probe />
            <SearchResultControls />
          </PublicationSearchProvider>
        </ReaderNavigationProvider>
      </NavigatorProvider>
    </Provider>,
  ));
  await render(host);
  const press = (label: string) => act(async () => {
    const button = [...container.querySelectorAll("button")].find((item) => item.getAttribute("aria-label") === label);
    if (!button) throw new Error(`Missing button ${ label } in ${ container.innerHTML }`);
    button.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
  });
  return { container, current, press, render, store };
}

test("an opened match is marked, and next continues into results that are not loaded yet", async () => {
  const opened: string[] = [];
  const { container, current, press } = await mount({
    search: async ({ nextHref }) => nextHref
      ? { locators: [match(3)], total: 3 }
      : { locators: [match(1), match(2)], nextHref: "more", total: 3 },
    go: (locator) => { opened.push(locator.href); return true; },
  });
  await act(async () => current.session.search("word"));
  // Results alone put nothing on the page.
  expect(container.textContent).toBe("");
  expect(current.decorations).toBeUndefined();

  await act(async () => current.open(1));
  expect(container.textContent).toContain("2 of 3");
  expect(current.decorations).toMatchObject([{ id: "reader-search-match", style: { enforceContrast: false } }]);
  await press("reader.search.actions.next.compact");
  expect(opened).toEqual(["page-2", "page-3"]);
  expect(container.textContent).toContain("3 of 3");
  // Past the last match it starts over.
  await press("reader.search.actions.next.compact");
  expect(opened.at(-1)).toBe("page-1");
});

test("closing the controls removes the mark and tells the host", async () => {
  let cleared = 0;
  const { container, current, press } = await mount({
    search: async () => ({ locators: [match(1)] }),
    clear: () => { cleared++; },
  });
  await act(async () => current.session.search("word"));
  await act(async () => current.open(0));
  await press("Close search");
  expect(container.textContent).toBe("");
  expect(cleared).toBe(1);
  // Still a list, so the frames are told to remove the mark.
  expect(current.decorations).toEqual([]);
});

test("a match that cannot be opened returns to the panel with a message", async () => {
  const { current, store } = await mount({ search: async () => ({ locators: [match(1)] }), go: () => false });
  await act(async () => current.session.search("word"));
  await act(async () => current.open(0));
  expect(current.session.matchMissing).toBe(true);
  expect(current.session.activeIndex).toBeNull();
  expect(store.getState().actions.keys.epub.search?.isOpen).toBe(true);
});

test("results are dropped when what is searched changes, not on every host render", async () => {
  const search: ReaderSearch["search"] = async () => ({ locators: [match(1)] });
  const { current, render } = await mount({ scope: "chapter-1", search });
  await act(async () => current.session.search("word"));
  await act(async () => current.open(0));
  await render({ scope: "chapter-1", search });
  expect(current.session.activeIndex).toBe(0);
  await render({ scope: "chapter-2", search });
  expect(current.session.activeIndex).toBeNull();
  expect(current.session.locators).toEqual([]);
});

test("unchanged search rows skip rendering but follow the latest callback, selection and results", async () => {
  const { container } = await mountRoot();
  const title = mock(() => "Chapter one");
  const first = match(1);
  Object.defineProperty(first, "title", { get: title });
  const locators = [first, match(2)];
  const open = mock(() => undefined);
  const replacement = mock(() => undefined);
  const render = (items: Locator[], activeIndex: number | null, openMatch: (index: number) => void) =>
    act(async () => root!.render(
      <SearchResultRows locators={ items } activeIndex={ activeIndex } openMatch={ openMatch } />,
    ));

  await render(locators, null, open);
  expect(container.textContent).toContain("Chapter one");
  const buttons = container.querySelectorAll("button");
  expect(buttons).toHaveLength(2);
  title.mockClear();
  await render(locators, null, open);
  expect(title).not.toHaveBeenCalled();

  await render(locators, null, replacement);
  await act(async () => buttons[1].click());
  expect(replacement).toHaveBeenCalledWith(1);
  expect(open).not.toHaveBeenCalled();

  await render(locators, 1, replacement);
  expect(buttons[1].getAttribute("aria-current")).toBe("true");
  await render([...locators, match(3)], 1, replacement);
  expect(container.querySelectorAll("button")).toHaveLength(3);
  await render([match(1), match(2), match(3)], 1, replacement);
  expect(container.textContent).toContain("Result 1");
  expect(container.textContent).not.toContain("Chapter one");
  await render([], null, replacement);
  expect(container.childElementCount).toBe(0);
});
