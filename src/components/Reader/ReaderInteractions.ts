import type {
  BasicTextSelection,
  ContextMenuEvent,
  FrameClickEvent,
} from "@readium/navigator-html-injectables";
import { Locator, LocatorText } from "@readium/shared";
import { pickDecorationQuoteHit } from "./decorationQuoteActivation";

export interface ReaderDecorationStyle {
  type?: string;
  tint?: string;
  layout?: string;
  width?: string;
  /** Set to false to show `tint` as given. By default it is adjusted to contrast with the page. */
  enforceContrast?: boolean;
}

export interface ReaderDecorationInput {
  id: string;
  /** Readium Locator instance or its serialized representation. */
  locator: unknown;
  style?: ReaderDecorationStyle;
  extras?: Record<string, unknown>;
  /** Pointer events that may activate this decoration. Defaults to both. */
  activation?: "tap" | "click" | "both";
  /**
   * Visible text the decoration covers. Used to resolve click activation when
   * the environment renders highlights with the CSS Highlight API.
   */
  text?: string;
}

export interface ReaderTextSelectedEvent {
  text: string;
  /** Readium locator enriched with the selected quote when one is available. */
  locator?: Locator;
  /** Host-document viewport coordinates. */
  rect: { x: number; y: number; width: number; height: number };
  /** Coordinates inside the Readium frame, retained for legacy integrations. */
  frameRect?: { x: number; y: number; width: number; height: number };
  /** URL of the frame the selection lives in. May be a blob: URL. */
  frameSrc: string;
  /**
   * Publication href of the resource the selection lives in, resolved from
   * the navigator's current position. Preferred over frameSrc for anchoring.
   */
  resourceHref?: string;
}

/** The block of text (usually a paragraph) under a context-menu pointer. */
export interface ReaderContextMenuParagraph {
  text: string;
  /** Readium locator whose text highlight is the block's text. */
  locator?: Locator;
  /** Host-document viewport coordinates. */
  rect: { x: number; y: number; width: number; height: number };
  frameSrc: string;
  resourceHref?: string;
}

export interface ReaderContextMenuEvent {
  point: { x: number; y: number };
  /**
   * The user's selection, or the word under the pointer when nothing was
   * selected. `selectionSource` tells the two apart.
   */
  selection?: ReaderTextSelectedEvent;
  selectionSource?: "selection" | "word";
  /** The block of text under the pointer, when there is one. */
  paragraph?: ReaderContextMenuParagraph;
  /** Decorations under the pointer, tightest first. */
  decorations?: ReaderDecorationActivatedEvent[];
}

export interface ContextMenuToEventOptions {
  decorations?: readonly ReaderDecorationInput[];
  navigatorFrames?: readonly unknown[];
}

const CONTEXT_MENU_DECORATION_LIMIT = 4;

/** How long after a right or middle press a decoration activation is ignored. */
const SECONDARY_POINTER_WINDOW_MS = 800;

/**
 * Readium activates decorations on any pointer button's release, so a
 * right-click on a highlight would also "click" it and close the context
 * menu it opened. This watches the reader frames for non-primary presses.
 */
export function createSecondaryPointerGuard() {
  const watched = new WeakSet<Document>();
  let lastSecondaryAt = Number.NEGATIVE_INFINITY;
  const record = (event: MouseEvent) => {
    if (event.type === "contextmenu" || event.button !== 0) lastSecondaryAt = performance.now();
  };
  return {
    /** Starts watching any frames not seen yet. Safe to call often. */
    watch(frames: readonly unknown[] | undefined) {
      for (const frame of frames ?? []) {
        let doc: Document | undefined;
        try {
          doc = (frame as { window?: Window } | null)?.window?.document;
        } catch {
          // A destroyed frame can throw from its window getter.
        }
        if (!doc || watched.has(doc)) continue;
        watched.add(doc);
        for (const type of ["pointerdown", "pointerup", "contextmenu"] as const) {
          doc.addEventListener(type, record, true);
        }
      }
    },
    /** Records a secondary press reported another way (a context menu message). */
    noteSecondaryPress() {
      lastSecondaryAt = performance.now();
    },
    /** True right after a right or middle press in a watched frame. */
    secondaryPressedRecently() {
      return performance.now() - lastSecondaryAt < SECONDARY_POINTER_WINDOW_MS;
    },
  };
}

export interface ReaderDecorationActivatedEvent {
  id: string;
  locator?: Locator;
  extras?: Record<string, unknown>;
  point: { x: number; y: number };
  /** Device-pixel coordinates reported by the Readium frame. */
  framePoint?: { x: number; y: number };
  /** Host-document viewport rect of the activated decoration, when known. */
  rect?: { x: number; y: number; width: number; height: number };
  /** CSS-pixel rect inside the Readium frame, when known. */
  frameRect?: { top: number; left: number; width: number; height: number };
}

export interface ReadiumDecorationActivatedEvent {
  decoration: {
    id: string;
    locator: unknown;
    extras?: Record<string, unknown>;
  };
  point: { x: number; y: number };
  rect: { top: number; left: number; width: number; height: number };
}

export interface ReaderInteractionProps {
  decorations?: readonly ReaderDecorationInput[];
  onTextSelected?: (event: ReaderTextSelectedEvent) => void;
  onContextMenu?: (event: ReaderContextMenuEvent) => void;
  onDecorationActivated?: (event: ReaderDecorationActivatedEvent) => void;
}

interface NavigatorFrameMessage {
  send: (key: string, data: unknown, ack?: (ok: boolean) => void) => void;
  listener?: (key: string, data: unknown) => void;
  _listener?: unknown;
}

interface NavigatorFrameLike {
  source?: string;
  msg?: NavigatorFrameMessage;
}

/**
 * A frame that can receive decorations. `href` is the real publication href
 * of the resource shown by the frame when the navigator exposes it (pool
 * key); when unknown, all decorations are sent and text-quote anchoring
 * decides which ones apply.
 */
export interface DecorationFrameTarget {
  href: string | null;
  msg?: NavigatorFrameLike["msg"];
  frame?: object;
}

export const decorationFrameTargetsFromNavigator = (
  navigator: unknown,
): DecorationFrameTarget[] | null => {
  if (!navigator || typeof navigator !== "object") return null;
  const nav = navigator as {
    pool?: { pool?: Map<unknown, unknown> };
    framePool?: { pool?: Map<unknown, unknown> };
    _cframes?: unknown;
  };
  const pools = [nav.pool?.pool, nav.framePool?.pool];
  for (const pool of pools) {
    if (pool instanceof Map && pool.size > 0) {
      const targets: DecorationFrameTarget[] = [];
      for (const [href, frame] of pool.entries()) {
        const fm = frame as
          | { destroyed?: boolean; isDestroyed?: boolean; msg?: DecorationFrameTarget["msg"] }
          | undefined
          | null;
        if (!fm || fm.destroyed || fm.isDestroyed) continue;
        targets.push({
          href: typeof href === "string" ? href : null,
          msg: fm.msg,
          frame: fm,
        });
      }
      if (targets.length > 0) return targets;
    }
  }
  const cframes = Array.isArray(nav._cframes) ? nav._cframes : null;
  if (cframes && cframes.length > 0) {
    const targets: DecorationFrameTarget[] = [];
    for (const frame of cframes) {
      if (!frame) continue;
      const fm = frame as NavigatorFrameLike & { isDestroyed?: boolean };
      if (fm.isDestroyed || !fm.msg) continue;
      targets.push({ href: null, msg: fm.msg, frame: fm });
    }
    if (targets.length > 0) return targets;
  }
  return null;
};

const frameChannelIds = new WeakMap<object, number>();
let nextFrameChannelId = 1;

/**
 * A short key naming the live frames and their comms channels. It changes when
 * a frame is added, removed, gains its channel, or is replaced by a new frame
 * at the same href, which are the moments decorations must be pushed again.
 * Comparing it is cheap enough to do on every poll.
 */
export const decorationFrameStateKey = (navigator: unknown): string => {
  const targets = decorationFrameTargetsFromNavigator(navigator);
  if (!targets) return "";
  return targets
    .map((target) => {
      if (!target.msg) return `${target.href ?? ""}:-`;
      let id = frameChannelIds.get(target.msg);
      if (id === undefined) {
        id = nextFrameChannelId++;
        frameChannelIds.set(target.msg, id);
      }
      return `${target.href ?? ""}:${id}`;
    })
    .join("|");
};

/**
 * Fill in a missing listener only after Readium exposes the frame in its
 * current viewport. Setting FrameComms.listener synchronously flushes buffered
 * lifecycle events; forwarding a pooled frame's _pong before it is current can
 * make Readium dereference an absent current iframe during chapter changes.
 */
export const ensureNavigatorFrameListeners = (navigator: unknown): boolean => {
  if (!navigator || typeof navigator !== "object") return false;
  const candidate = navigator as {
    eventListener?: (key: string, data: unknown, sourceFrame?: object) => void;
    _cframes?: unknown;
  };
  if (typeof candidate.eventListener !== "function") return false;
  const isCurrentFrame = (frame: object | undefined): boolean => {
    const frames = candidate._cframes;
    return frame !== undefined && Array.isArray(frames) && frames.includes(frame);
  };
  const targets = decorationFrameTargetsFromNavigator(navigator);
  if (!targets) return false;
  let attached = false;
  for (const target of targets) {
    if (!isCurrentFrame(target.frame)) continue;
    const message = target.msg;
    if (!message || typeof message._listener === "function") continue;
    message.listener = (key, data) => {
      if (!isCurrentFrame(target.frame)) return;
      candidate.eventListener?.(key, data, target.frame);
    };
    attached = true;
  }
  return attached;
};

/** Sets native hit-testing for a decoration group in every live frame. */
export const setDecorationGroupActivatable = (
  navigator: unknown,
  group: string,
  activatable: boolean,
): boolean => {
  const targets = decorationFrameTargetsFromNavigator(navigator);
  if (!targets) return false;
  let sent = false;
  for (const target of targets) {
    if (!target.msg) continue;
    target.msg.send("decoration_activatable", { group, activatable });
    sent = true;
  }
  return sent;
};

const DECORATION_GROUP = "reader-decorations";

export interface ReaderDecorationPushOptions {
  group?: string;
  activationOnly?: boolean;
}

const frameElements = (container?: HTMLElement | null): HTMLIFrameElement[] => {
  const root: ParentNode = container ?? document;
  return Array.from(root.querySelectorAll("iframe.readium-navigator-iframe"));
};

const frameWindowFor = (
  container: HTMLElement | null | undefined,
  frameSrc: string,
  navigatorFrames?: readonly unknown[],
): Window | null => {
  for (const frame of frameElements(container)) {
    if (frame.src === frameSrc) return frame.contentWindow;
    try {
      if (frame.contentWindow?.location.href === frameSrc) return frame.contentWindow;
    } catch {
      // cross-origin frame, skip
    }
  }
  const liveFrames = (navigatorFrames ?? []).filter(isInteractionFrame);
  const exactFrame = liveFrames.find((frame) => frame.source === frameSrc);
  if (exactFrame) return exactFrame.window;
  if (liveFrames.length === 1) return liveFrames[0].window;
  return null;
};

interface InteractionFrame {
  source?: string;
  window: Window;
  isDestroyed?: boolean;
}

const isInteractionFrame = (value: unknown): value is InteractionFrame => {
  if (!value || typeof value !== "object") return false;
  const frame = value as { window?: unknown; isDestroyed?: boolean };
  return frame.window instanceof Window && !frame.isDestroyed;
};

const toHostRect = (
  container: HTMLElement | null | undefined,
  frameSrc: string,
  rect: { x: number; y: number; width: number; height: number },
): { x: number; y: number; width: number; height: number } | null => {
  const frame = frameElements(container).find((candidate) => {
    try {
      return candidate.contentWindow?.location.href === frameSrc;
    } catch {
      return false;
    }
  });
  const offset = frame?.getBoundingClientRect();
  if (!offset) return null;
  return {
    x: rect.x + offset.left,
    y: rect.y + offset.top,
    width: rect.width,
    height: rect.height,
  };
};

export function textSelectionToEvent(
  container: HTMLElement | null | undefined,
  selection: BasicTextSelection,
  currentLocatorOrResourceHref?: Locator | string,
): ReaderTextSelectedEvent | null {
  const currentLocator = typeof currentLocatorOrResourceHref === "string"
    ? undefined
    : currentLocatorOrResourceHref;
  const resourceHref = typeof currentLocatorOrResourceHref === "string"
    ? currentLocatorOrResourceHref
    : currentLocator?.href;
  const frameRect = {
    x: selection.x,
    y: selection.y,
    width: selection.width,
    height: selection.height,
  };
  const rect = toHostRect(container, selection.targetFrameSrc, frameRect) ?? frameRect;
  const sourceLocator =
    (selection as BasicTextSelection & { locator?: Locator }).locator ??
    currentLocator;
  const locator = sourceLocator
    ? new Locator({
        href: sourceLocator.href,
        type: sourceLocator.type,
        title: sourceLocator.title,
        locations: sourceLocator.locations,
        text: new LocatorText({
          before: sourceLocator.text?.before,
          after: sourceLocator.text?.after,
          highlight: selection.text.trim(),
        }),
      })
    : undefined;
  return {
    text: selection.text,
    locator,
    rect,
    frameRect,
    frameSrc: selection.targetFrameSrc,
    resourceHref: locator?.href ?? resourceHref,
  };
}

export function contextMenuToEvent(
  container: HTMLElement | null | undefined,
  event: ContextMenuEvent,
  currentLocatorOrResourceHref?: Locator | string,
  options: ContextMenuToEventOptions = {},
): ReaderContextMenuEvent | null {
  const currentLocator = typeof currentLocatorOrResourceHref === "string"
    ? undefined
    : currentLocatorOrResourceHref;
  const resourceHref = typeof currentLocatorOrResourceHref === "string"
    ? currentLocatorOrResourceHref
    : currentLocator?.href;
  const frame = frameElements(container).find((candidate) => {
    try {
      return candidate.contentWindow?.location.href === event.targetFrameSrc;
    } catch {
      return false;
    }
  });
  const offset = frame?.getBoundingClientRect();
  if (!offset) return null;
  let selection: ReaderTextSelectedEvent | undefined;
  if (event.selectedText) {
    const locator = currentLocator
      ? new Locator({
          href: currentLocator.href,
          type: currentLocator.type,
          title: currentLocator.title,
          locations: currentLocator.locations,
          text: new LocatorText({
            before: currentLocator.text?.before,
            after: currentLocator.text?.after,
            highlight: event.selectedText.text.trim(),
          }),
        })
      : undefined;
    selection = {
      text: event.selectedText.text,
      locator,
      rect: {
        x: event.selectedText.x + offset.left,
        y: event.selectedText.y + offset.top,
        width: event.selectedText.width,
        height: event.selectedText.height,
      },
      frameRect: {
        x: event.selectedText.x,
        y: event.selectedText.y,
        width: event.selectedText.width,
        height: event.selectedText.height,
      },
      frameSrc: event.targetFrameSrc,
      resourceHref: locator?.href ?? resourceHref,
    };
  } else {
    const wnd = frame?.contentWindow;
    const word = wnd
      ? wordAtPoint(wnd, event.clientX, event.clientY)
      : null;
    if (word) {
      const locator = currentLocator
        ? new Locator({
            href: currentLocator.href,
            type: currentLocator.type,
            title: currentLocator.title,
            locations: currentLocator.locations,
            text: new LocatorText({
              before: currentLocator.text?.before,
              after: currentLocator.text?.after,
              highlight: word.text,
            }),
          })
        : undefined;
      selection = {
        text: word.text,
        locator,
        rect: {
          x: word.rect.x + offset.left,
          y: word.rect.y + offset.top,
          width: word.rect.width,
          height: word.rect.height,
        },
        frameRect: {
          x: word.rect.x,
          y: word.rect.y,
          width: word.rect.width,
          height: word.rect.height,
        },
        frameSrc: event.targetFrameSrc,
        resourceHref: locator?.href ?? resourceHref,
      };
    }
  }
  const wnd = frame?.contentWindow ?? null;
  const paragraph = wnd
    ? paragraphAtPoint(wnd, event.clientX, event.clientY, offset, currentLocator, event.targetFrameSrc, resourceHref)
    : undefined;
  const decorations = wnd
    ? decorationsAtPoint(container, wnd, event, options)
    : [];
  return {
    point: { x: event.clientX + offset.left, y: event.clientY + offset.top },
    selection,
    ...(selection ? { selectionSource: event.selectedText ? "selection" as const : "word" as const } : {}),
    ...(paragraph ? { paragraph } : {}),
    ...(decorations.length > 0 ? { decorations } : {}),
  };
}

const PARAGRAPH_TEXT_LIMIT = 20_000;

const paragraphAtPoint = (
  wnd: Window,
  x: number,
  y: number,
  offset: DOMRect,
  currentLocator: Locator | undefined,
  frameSrc: string,
  resourceHref: string | undefined,
): ReaderContextMenuParagraph | undefined => {
  const caret = caretRangeAt(wnd, x, y);
  if (!caret?.startContainer) return undefined;
  const block = blockAncestor(caret.startContainer);
  if (!block || block === wnd.document.body || block === wnd.document.documentElement) {
    return undefined;
  }
  const text = (block.textContent ?? "").trim();
  if (!text || text.length > PARAGRAPH_TEXT_LIMIT) return undefined;
  const box = block.getBoundingClientRect();
  const locator = currentLocator
    ? new Locator({
        href: currentLocator.href,
        type: currentLocator.type,
        title: currentLocator.title,
        locations: currentLocator.locations,
        text: new LocatorText({ highlight: text }),
      })
    : undefined;
  return {
    text,
    locator,
    rect: {
      x: box.x + offset.left,
      y: box.y + offset.top,
      width: box.width,
      height: box.height,
    },
    frameSrc,
    resourceHref: locator?.href ?? resourceHref,
  };
};

const decorationsAtPoint = (
  container: HTMLElement | null | undefined,
  wnd: Window,
  event: ContextMenuEvent,
  options: ContextMenuToEventOptions,
): ReaderDecorationActivatedEvent[] => {
  let remaining = options.decorations ?? [];
  if (remaining.length === 0) return [];
  // Activation takes device pixels, as Readium reports clicks.
  const dpr = wnd.devicePixelRatio || 1;
  const click = {
    x: event.clientX * dpr,
    y: event.clientY * dpr,
    targetFrameSrc: event.targetFrameSrc,
  } as unknown as FrameClickEvent;
  const hits: ReaderDecorationActivatedEvent[] = [];
  while (remaining.length > 0 && hits.length < CONTEXT_MENU_DECORATION_LIMIT) {
    const hit = resolveDecorationActivation(click, container, remaining, options.navigatorFrames);
    if (!hit) break;
    hits.push(hit);
    remaining = remaining.filter((decoration) => decoration.id !== hit.id);
  }
  return hits;
};

const isWordCharacter = (value: string | undefined) =>
  value ? /[\p{L}\p{N}\p{M}]/u.test(value) : false;

const wordAtPoint = (
  wnd: Window,
  x: number,
  y: number,
): { text: string; rect: DOMRect } | null => {
  const caret = caretRangeAt(wnd, x, y);
  if (!caret || !caret.startContainer || caret.startContainer.nodeType !== Node.TEXT_NODE) {
    return null;
  }
  const node = caret.startContainer as Text;
  const text = node.data ?? "";
  let start = Math.min(caret.startOffset, text.length);
  let end = start;
  while (start > 0 && isWordCharacter(text[start - 1])) start -= 1;
  while (end < text.length && isWordCharacter(text[end])) end += 1;
  if (start === end) return null;
  const range = wnd.document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  return { text: text.slice(start, end), rect: range.getBoundingClientRect() };
};

const caretRangeAt = (wnd: Window, x: number, y: number): Range | null => {
  const doc = wnd.document;
  if (typeof doc.caretPositionFromPoint === "function") {
    const position = doc.caretPositionFromPoint(x, y);
    if (position) {
      const range = doc.createRange();
      range.setStart(position.offsetNode, position.offset);
      range.collapse(true);
      return range;
    }
    return null;
  }
  if (typeof doc.caretRangeFromPoint === "function") {
    return doc.caretRangeFromPoint(x, y);
  }
  return null;
};

const blockAncestor = (node: Node): Element | null => {
  let current: Node | null = node;
  while (current && current.nodeType === Node.TEXT_NODE) {
    current = current.parentNode;
  }
  let element = current as Element | null;
  while (element) {
    const display = element.ownerDocument.defaultView?.getComputedStyle(element).display;
    if (display && (display === "block" || display === "list-item" || display.includes("flex") || display.includes("grid"))) {
      return element;
    }
    element = element.parentElement;
  }
  return null;
};

const caretOffsetInRange = (doc: Document, caret: Range, element: Element): number | null => {
  const leading = doc.createRange();
  leading.selectNodeContents(element);
  try {
    leading.setEnd(caret.startContainer, caret.startOffset);
  } catch {
    return null;
  }
  return leading.toString().length;
};

const decodeUrlValue = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const normalizedHref = (value: unknown): string | null => {
  if (typeof value !== "string" || value.length === 0) return null;
  return decodeUrlValue(value)
    .split("#")[0]
    .split("?")[0]
    .replace(/^\.\//, "")
    .replace(/^\//, "");
};

const hrefsRelated = (a: unknown, b?: string | null): boolean => {
  if (!b) return false;
  const left = normalizedHref(a);
  const right = normalizedHref(b);
  if (!left || !right) return false;
  return left === right || left.endsWith(`/${right}`) || right.endsWith(`/${left}`);
};

/** Legacy mentions may carry session-scoped blob: URLs as their locator href. */
const isBlobHref = (locator: unknown): boolean => {
  const href = (locator as { href?: unknown } | null | undefined)?.href;
  return typeof href === "string" && href.startsWith("blob:");
};

/**
 * Whether a decoration belongs in the resource with the given publication
 * href. Decorations with unresolvable (blob) hrefs match every resource —
 * text-quote anchoring simply fails in documents that don't contain them.
 */
const decorationMatchesHref = (locator: unknown, resourceHref: string): boolean => {
  if (isBlobHref(locator)) return true;
  return hrefsRelated((locator as { href?: unknown } | null)?.href, resourceHref);
};

export function resolveDecorationActivation(
  event: FrameClickEvent,
  container: HTMLElement | null | undefined,
  decorations: readonly ReaderDecorationInput[],
  navigatorFrames?: readonly unknown[],
  trigger?: "tap" | "click",
): ReaderDecorationActivatedEvent | null {
  if (decorations.length === 0) return null;
  const wnd = frameWindowFor(container, event.targetFrameSrc, navigatorFrames);
  if (!wnd) return null;
  const dpr = wnd.devicePixelRatio || window.devicePixelRatio || 1;
  const frameX = event.x / dpr;
  const frameY = event.y / dpr;
  const clickPoint = { x: event.x, y: event.y };

  const doc = wnd.document;
  // Frame sources can be session-scoped blob: URLs that never match stored
  // locator hrefs, so candidate selection relies on the block-scoped quote
  // matching below rather than href filtering.
  const candidates = trigger
    ? decorations.filter((decoration) =>
        !decoration.activation ||
        decoration.activation === "both" ||
        decoration.activation === trigger,
      )
    : decorations;
  if (candidates.length === 0) return null;

  let caret: Range | null = caretRangeAt(wnd, frameX, frameY);
  if (!caret || !caret.startContainer) return null;

  const block = blockAncestor(caret.startContainer);
  if (!block) return null;
  const blockText = block.textContent ?? "";
  const caretOffset = caretOffsetInRange(doc, caret, block);
  if (caretOffset === null) return null;

  const toHostRect = frameToHostRect(container, wnd);
  const frameOffset = frameOffsetForWindow(container, wnd);
  const toActivation = (
    decoration: ReaderDecorationInput,
    point: HostRect,
    rect?: HostRect,
  ): ReaderDecorationActivatedEvent => ({
    id: decoration.id,
    locator: locatorFromUnknown(decoration.locator),
    extras: decoration.extras,
    point: { x: point.x, y: point.y },
    framePoint: clickPoint,
    rect,
    frameRect: rect
      ? {
          top: rect.y - (frameOffset?.top ?? 0),
          left: rect.x - (frameOffset?.left ?? 0),
          width: rect.width,
          height: rect.height,
        }
      : undefined,
  });

  const paintedIds = highlightIdsFromPoint(doc, frameX, frameY);
  const hit = pickDecorationQuoteHit(
    candidates.map(decorationQuoteCandidate),
    blockText,
    caretOffset,
    { paintedIds },
  );
  if (!hit) return null;
  const decoration = candidates.find((candidate) => candidate.id === hit.id);
  if (!decoration) return null;

  const point = toHostRect(frameX, frameY);
  const clickedElement = doc.elementFromPoint(frameX, frameY);
  const rect =
    hit.source === "painted" && hit.start === hit.end
      ? elementHostRect(toHostRect, point, clickedElement)
      : quoteHostRect(toHostRect, point, block, hit.start, hit.end, caret);
  return toActivation(decoration, point, rect);
};

type HostRect = { x: number; y: number; width: number; height: number };

/**
 * Maps frame-document coordinates to host-document viewport coordinates.
 * Frame click positions arrive scaled by the frame's device pixel ratio while
 * the host reports CSS pixels, so the frame's own bounding box is the source
 * of truth for both translation and scale.
 */
const frameToHostRect =
  (
    container: HTMLElement | null | undefined,
    wnd: Window,
  ): ((x: number, y: number) => HostRect) => {
    const offset = frameOffsetForWindow(container, wnd);
    return (x, y) => ({
      x: x + (offset?.left ?? 0),
      y: y + (offset?.top ?? 0),
      width: 0,
      height: 0,
    });
  };

const frameOffsetForWindow = (
  container: HTMLElement | null | undefined,
  wnd: Window,
): DOMRect | null => {
  try {
    const frame = Array.from(
      document.querySelectorAll<HTMLIFrameElement>("iframe.readium-navigator-iframe"),
    ).find((candidate) => candidate.contentWindow?.window === wnd);
    if (frame) return frame.getBoundingClientRect();
  } catch {
    // fall through to the reader container
  }
  return container?.getBoundingClientRect() ?? null;
};

/**
 * Converts Readium's exact decoration activation (device pixels inside the
 * publication frame) to the host-viewport coordinates used by reader UI.
 */
export const readiumDecorationActivationToEvent = (
  event: ReadiumDecorationActivatedEvent,
  container: HTMLElement | null | undefined,
  navigatorFrames?: readonly unknown[],
  navigator?: unknown,
): ReaderDecorationActivatedEvent => {
  const liveFrames = (navigatorFrames ?? []).filter(isInteractionFrame);
  const locatorHref = (event.decoration.locator as { href?: unknown } | null)
    ?.href;
  let navigatorWindow: Window | undefined;
  if (
    navigator &&
    typeof navigator === "object" &&
    typeof locatorHref === "string"
  ) {
    const candidate = navigator as {
      pool?: { pool?: Map<unknown, unknown> };
      framePool?: { pool?: Map<unknown, unknown> };
    };
    for (const pool of [candidate.pool?.pool, candidate.framePool?.pool]) {
      if (!(pool instanceof Map)) continue;
      for (const [href, value] of pool.entries()) {
        if (!hrefsRelated(href, locatorHref)) continue;
        try {
          const wnd = (value as { window?: unknown } | null)?.window;
          if (wnd instanceof Window) navigatorWindow = wnd;
        } catch {
          // A destroyed frame can throw from its window getter.
        }
        if (navigatorWindow) break;
      }
      if (navigatorWindow) break;
    }
  }
  const frame =
    liveFrames.find(
      (candidate) =>
        typeof locatorHref === "string" &&
        hrefsRelated(candidate.source, locatorHref),
    ) ?? (liveFrames.length === 1 ? liveFrames[0] : undefined);
  const wnd = navigatorWindow ?? frame?.window;
  const dpr = wnd?.devicePixelRatio || window.devicePixelRatio || 1;
  const offset = wnd ? frameOffsetForWindow(container, wnd) : null;
  const framePoint = {
    x: event.point.x / dpr,
    y: event.point.y / dpr,
  };
  const frameRect = {
    top: event.rect.top / dpr,
    left: event.rect.left / dpr,
    width: event.rect.width / dpr,
    height: event.rect.height / dpr,
  };
  return {
    id: event.decoration.id,
    locator: locatorFromUnknown(event.decoration.locator),
    extras: event.decoration.extras,
    point: {
      x: framePoint.x + (offset?.left ?? 0),
      y: framePoint.y + (offset?.top ?? 0),
    },
    framePoint: event.point,
    rect: {
      x: frameRect.left + (offset?.left ?? 0),
      y: frameRect.top + (offset?.top ?? 0),
      width: frameRect.width,
      height: frameRect.height,
    },
    frameRect,
  };
};

const decorationQuoteCandidate = (decoration: ReaderDecorationInput) => {
  const locatorText = (
    decoration.locator as {
      text?: { highlight?: string; before?: string; after?: string };
    } | null
  )?.text;
  return {
    id: decoration.id,
    quote: decoration.text ?? locatorText?.highlight ?? "",
    before: locatorText?.before,
    after: locatorText?.after,
  };
};

const highlightIdsFromPoint = (doc: Document, x: number, y: number): string[] => {
  const ids: string[] = [];
  const seen = new Set<string>();
  const stack =
    typeof doc.elementsFromPoint === "function"
      ? doc.elementsFromPoint(x, y)
      : [doc.elementFromPoint(x, y)];
  for (const element of stack) {
    if (!element) continue;
    const highlighted = element.closest("[data-highlight-id]");
    const id = highlighted?.getAttribute("data-highlight-id");
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
};

const locatorFromUnknown = (value: unknown): Locator | undefined => {
  if (value instanceof Locator) return value;
  if (!value || typeof value !== "object") return undefined;
  return Locator.deserialize(value);
};

/**
 * Builds a host-coordinate rect for the matched quote inside `block`. The
 * block's text content maps linearly to its descendant text nodes, so the
 * quote's [start, end) offsets are walked to a DOM range spanning exactly the
 * highlighted passage. Falls back to the caret range, then the click point.
 */
const quoteHostRect = (
  toHostRect: (x: number, y: number) => HostRect,
  fallback: HostRect,
  block: Element,
  start: number,
  end: number,
  caretRange: Range,
): HostRect => {
  const doc = block.ownerDocument;
  if (!doc) return fallback;
  try {
    const range = doc.createRange();
    let offset = 0;
    const walker = doc.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const length = (node.textContent ?? "").length;
      if (
        offset + length >= start &&
        offset < end &&
        range.startContainer.nodeType !== Node.TEXT_NODE
      ) {
        range.setStart(node, Math.max(0, start - offset));
      }
      if (
        offset + length >= end &&
        range.endContainer.nodeType !== Node.TEXT_NODE
      ) {
        range.setEnd(node, end - offset);
      }
      offset += length;
      node = walker.nextNode();
    }
    const rects = Array.from(range.getClientRects()).filter(
      (rect) => rect.width > 0 || rect.height > 0,
    );
    if (rects.length > 0) return unionHostRect(rects, toHostRect);
  } catch {
    // fall through
  }
  return rangeHostRect(toHostRect, fallback, caretRange);
};

const rangeHostRect = (
  toHostRect: (x: number, y: number) => HostRect,
  fallback: HostRect,
  range: Range,
): HostRect => {
  const rects = Array.from(range.getClientRects()).filter(
    (rect) => rect.width > 0 || rect.height > 0,
  );
  if (rects.length > 0) return unionHostRect(rects, toHostRect);
  try {
    const contents = range.startContainer.ownerDocument?.createRange();
    if (contents && range.startContainer) {
      contents.selectNodeContents(range.startContainer);
      const innerRects = Array.from(contents.getClientRects());
      if (innerRects.length > 0) return unionHostRect(innerRects, toHostRect);
    }
  } catch {
    // fall through
  }
  return fallback;
};

const elementHostRect = (
  toHostRect: (x: number, y: number) => HostRect,
  fallback: HostRect,
  element: Element | null,
): HostRect => {
  const rects = element ? Array.from(element.getClientRects()) : [];
  if (rects.length === 0) return fallback;
  return unionHostRect(rects, toHostRect);
};

const unionHostRect = (
  rects: DOMRect[],
  toHostRect: (x: number, y: number) => HostRect,
): HostRect => {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const rect of rects) {
    const origin = toHostRect(rect.left, rect.top);
    left = Math.min(left, origin.x);
    top = Math.min(top, origin.y);
    right = Math.max(right, origin.x + rect.width);
    bottom = Math.max(bottom, origin.y + rect.height);
  }
  return {
    x: left,
    y: top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
};

/**
 * Per-frame record of what was last synced, keyed by the frame's comms
 * channel. Lets repeated pushes diff instead of clear+re-adding everything,
 * which visibly flashes the highlights.
 */
interface DecorationFrameSync {
  /** Decoration payload signature currently applied, by decoration id. */
  applied: Map<string, string>;
  /** False while a sync is pending or after it fails; the next push falls back to a full resync. */
  clean: boolean;
}

const frameSyncStates = new WeakMap<
  object,
  Map<string, DecorationFrameSync>
>();

const toDecorationPayload = (
  decoration: ReaderDecorationInput,
  group: string,
  activationOnly: boolean,
) => {
  const resolvedLocator = locatorFromUnknown(decoration.locator);
  const serializedLocator = resolvedLocator?.serialize();
  const sourceLocator =
    typeof serializedLocator === "object" && serializedLocator !== null
      ? (serializedLocator as Record<string, unknown>)
      : typeof decoration.locator === "object" && decoration.locator !== null
        ? (decoration.locator as Record<string, unknown>)
        : {};
  return {
    group,
    action: "add" as const,
    decoration: {
      id: decoration.id,
      // Locator.deserialize requires href and type; older mentions may be
      // missing type, so default it rather than dropping the decoration.
      locator: {
        ...sourceLocator,
        type: sourceLocator.type ?? "application/xhtml+xml",
      },
      extras: decoration.extras,
      style: {
        type: activationOnly ? "highlight" : decoration.style?.type,
        tint: activationOnly
          ? "rgba(0, 0, 0, 0)"
          : decoration.style?.tint ?? "rgba(44, 157, 124, 0.32)",
        layout: activationOnly
          ? "boxes"
          : decoration.style?.layout ?? "boxes",
        width: activationOnly
          ? "wrap"
          : decoration.style?.width ?? "wrap",
        ...(activationOnly || decoration.style?.enforceContrast === false
          ? { enforceContrast: false }
          : {}),
      },
    },
  };
};

/**
 * Pushes decorations into every live frame and waits for the frame-side
 * Decorator module to acknowledge each request. Returns true only when every
 * request was acked — callers can retry otherwise, since early messages can
 * be lost while a frame's comms channel is still coming up.
 *
 * Frames are synced incrementally: only decorations that were added, changed
 * or removed since the last acknowledged push are sent, so identical pushes
 * are cheap no-ops and genuine changes never flash.
 */
export function pushDecorationsToFrames(
  navigator: unknown,
  decorations: readonly ReaderDecorationInput[],
  options: ReaderDecorationPushOptions = {},
): Promise<boolean> {
  const targets = decorationFrameTargetsFromNavigator(navigator);
  if (!targets || targets.length === 0) return Promise.resolve(false);
  const group = options.group ?? DECORATION_GROUP;
  const payload = decorations.map((decoration) =>
    toDecorationPayload(decoration, group, options.activationOnly ?? false),
  );

  const synced: {
    state: DecorationFrameSync;
    desired: Map<string, string>;
    pending: number;
    settled: boolean;
  }[] = [];
  let pending = 0;
  let onAllAcknowledged: (() => void) | undefined;

  for (const target of targets) {
    if (!target.msg) continue;
    const msg = target.msg;
    const matching =
      target.href === null
        ? payload
        : payload.filter((item) =>
            decorationMatchesHref(
              (item.decoration as { locator: unknown }).locator,
              target.href as string,
            ),
          );

    const desired = new Map<string, string>();
    for (const item of matching) {
      desired.set(
        (item.decoration as { id: string }).id,
        JSON.stringify(item.decoration),
      );
    }

    let groupStates = frameSyncStates.get(msg);
    if (!groupStates) {
      groupStates = new Map();
      frameSyncStates.set(msg, groupStates);
    }
    // Cleanup or a replacement push can arrive before this one settles.
    // Give each push its own state so older replies cannot overwrite it.
    const previous = groupStates.get(group);
    const state = { applied: previous?.applied ?? new Map<string, string>(), clean: false };
    groupStates.set(group, state);
    const frame = { state, desired, pending: 0, settled: false };
    synced.push(frame);

    const send = (data: unknown) => {
      frame.pending++;
      pending++;
      let answered = false;
      const acknowledge = (ok: boolean) => {
        if (answered) return;
        answered = true;
        if (!ok) return;
        frame.pending--;
        if (--pending === 0) onAllAcknowledged?.();
      };
      try {
        msg.send("decorate", data, acknowledge);
      } catch {
        // A closed channel follows the same timeout path as a rejected request.
        acknowledge(false);
      }
    };

    if (previous && !previous.clean) {
      // Unknown or in-flight contents require a full resync.
      send({ group, action: "clear", decoration: undefined });
      for (const item of matching) send(item);
    } else {
      for (const id of state.applied.keys()) {
        if (!desired.has(id)) {
          send({ group, action: "remove", decoration: { id } });
        }
      }
      for (const item of matching) {
        const id = (item.decoration as { id: string }).id;
        const signature = desired.get(id)!;
        if (state.applied.get(id) === signature) continue;
        const action = state.applied.has(id) ? "update" : "add";
        send({ ...item, action });
      }
    }
  }

  if (synced.length === 0) return Promise.resolve(false);
  return new Promise((resolve) => {
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      for (const frame of synced) {
        if (frame.settled) continue;
        if (frame.pending === 0) {
          const { state, desired } = frame;
          state.applied = desired;
          state.clean = true;
          frame.settled = true;
        }
      }
      if (synced.every((frame) => frame.settled)) {
        resolve(true);
      } else if (Date.now() - started > 2000) {
        for (const frame of synced) {
          if (!frame.settled) frame.state.clean = false;
        }
        resolve(false);
      } else {
        timer = setTimeout(check, 120);
        return;
      }
      onAllAcknowledged = undefined;
    };
    // Arm only after dispatch: synchronous replies can temporarily reach zero.
    onAllAcknowledged = () => {
      clearTimeout(timer);
      check();
    };
    check();
  });
}
