import { describe, expect, spyOn, test } from "bun:test";
import { decorationFrameStateKey, pushDecorationsToFrames, type ReaderDecorationInput } from "./ReaderInteractions";

const decoration = (id: string, href: string): ReaderDecorationInput => ({
  id,
  locator: { href, type: "application/xhtml+xml", locations: {}, text: { highlight: id } },
});

const frame = (acknowledges: () => boolean) => {
  const requests: { action: string; decoration?: { id: string } }[] = [];
  return {
    requests,
    msg: {
      send(_key: string, data: unknown, ack?: (ok: boolean) => void) {
        requests.push(data as (typeof requests)[number]);
        if (acknowledges()) ack?.(true);
      },
    },
  };
};

// Acks in these tests are synchronous. Advance only the timeout clock so a
// stalled pooled chapter can be retried without two seconds of real waiting.
async function pushWithTimeout(navigator: unknown, decorations: ReaderDecorationInput[]) {
  const clock = spyOn(Date, "now").mockReturnValueOnce(0).mockReturnValue(2101);
  try {
    return await pushDecorationsToFrames(navigator, decorations);
  } finally {
    clock.mockRestore();
  }
}

describe("decoration sync across pooled chapter frames", () => {
  test("retries an unresponsive chapter without clearing the acknowledged visible chapter", async () => {
    const visible = frame(() => true);
    let ready = false;
    const adjacent = frame(() => ready);
    const navigator = { pool: { pool: new Map([["current.xhtml", visible], ["next.xhtml", adjacent]]) } };
    const decorations = [decoration("current term", "current.xhtml"), decoration("next term", "next.xhtml")];

    expect(await pushWithTimeout(navigator, decorations)).toBe(false);
    const initialRequests = visible.requests.length;
    ready = true;
    expect(await pushDecorationsToFrames(navigator, decorations)).toBe(true);
    expect(visible.requests.slice(initialRequests)).toEqual([]);
    expect(adjacent.requests.map(request => request.action)).toEqual(["add", "clear", "add"]);
  });

  test("keeps visible marks stable through repeated adjacent-chapter timeouts", async () => {
    const visible = frame(() => true);
    const adjacent = frame(() => false);
    const navigator = { pool: { pool: new Map([["current.xhtml", visible], ["next.xhtml", adjacent]]) } };
    const decorations = [decoration("current term", "current.xhtml"), decoration("next term", "next.xhtml")];

    for (let attempt = 0; attempt < 4; attempt++) {
      expect(await pushWithTimeout(navigator, decorations)).toBe(false);
    }
    expect(visible.requests.map(request => request.action)).toEqual(["add"]);
    expect(adjacent.requests.map(request => request.action)).toEqual([
      "add", "clear", "add", "clear", "add", "clear", "add",
    ]);
  });

  test("still updates and removes visible marks while an adjacent chapter is unresponsive", async () => {
    const visible = frame(() => true);
    const adjacent = frame(() => false);
    const navigator = { pool: { pool: new Map([["current.xhtml", visible], ["next.xhtml", adjacent]]) } };
    const current = decoration("current term", "current.xhtml");
    const next = decoration("next term", "next.xhtml");
    await pushWithTimeout(navigator, [current, next]);
    await pushWithTimeout(navigator, [{ ...current, style: { tint: "red" } }, next]);
    await pushWithTimeout(navigator, [next]);

    expect(visible.requests.map(request => request.action)).toEqual(["add", "update", "remove"]);
    expect(visible.requests.at(-1)?.decoration?.id).toBe(current.id);
  });

  test("preserves acknowledged frames when one frame explicitly rejects a request", async () => {
    const visible = frame(() => true);
    const rejected = { msg: { send(_key: string, _data: unknown, ack?: (ok: boolean) => void) { ack?.(false); } } };
    const navigator = { _cframes: [visible, rejected] };
    const decorations = [decoration("term", "current.xhtml")];
    expect(await pushWithTimeout(navigator, decorations)).toBe(false);
    expect(await pushWithTimeout(navigator, decorations)).toBe(false);
    expect(visible.requests.map(request => request.action)).toEqual(["add"]);
  });
});

describe("decorationFrameStateKey", () => {
  test("stays the same while the same frames are live", () => {
    const navigator = { pool: { pool: new Map([["a.xhtml", frame(() => true)], ["b.xhtml", frame(() => true)]]) } };
    expect(decorationFrameStateKey(navigator)).toBe(decorationFrameStateKey(navigator));
  });

  test("changes when a frame is replaced at the same href", () => {
    const pool = new Map([["a.xhtml", frame(() => true)]]);
    const navigator = { pool: { pool } };
    const before = decorationFrameStateKey(navigator);
    pool.set("a.xhtml", frame(() => true));
    expect(decorationFrameStateKey(navigator)).not.toBe(before);
  });

  test("changes when a frame gains its channel or another frame joins", () => {
    const loading: { msg?: ReturnType<typeof frame>["msg"] } = {};
    const pool = new Map<string, { msg?: ReturnType<typeof frame>["msg"] }>([["a.xhtml", loading]]);
    const navigator = { pool: { pool } };
    const empty = decorationFrameStateKey(navigator);
    loading.msg = frame(() => true).msg;
    const ready = decorationFrameStateKey(navigator);
    expect(ready).not.toBe(empty);
    pool.set("b.xhtml", frame(() => true));
    expect(decorationFrameStateKey(navigator)).not.toBe(ready);
  });

  test("is empty without a navigator", () => {
    expect(decorationFrameStateKey(null)).toBe("");
  });
});

const controlledFrame = () => {
  const actions: string[] = [];
  const replies: ((ok: boolean) => void)[] = [];
  return {
    actions,
    replies,
    msg: {
      send(_key: string, data: { action: string }, ack: (ok: boolean) => void) {
        actions.push(data.action);
        replies.push(ack);
      },
    },
  };
};

describe("decoration acknowledgement completion", () => {
  const marks = [decoration("term", "current.xhtml")];

  test("waits through synchronous dispatch and wakes on the last distinct reply before polling", async () => {
    const first = frame(() => true);
    const second = controlledFrame();
    const third = controlledFrame();
    const navigator = { _cframes: [first, second, third] };
    const clear = spyOn(globalThis, "clearTimeout");
    try {
      let result: boolean | undefined;
      const push = pushDecorationsToFrames(navigator, marks).then(ok => { result = ok; });
      third.replies[0](true);
      third.replies[0](true);
      await Promise.resolve();
      expect(result).toBeUndefined();
      second.replies[0](true);
      await Promise.resolve();
      expect(result).toBe(true);
      expect(clear).toHaveBeenCalledTimes(1);
      await push;
      expect(await pushDecorationsToFrames(navigator, marks)).toBe(true);
      expect(first.requests).toHaveLength(1);
      expect(second.actions).toEqual(["add"]);
      expect(third.actions).toEqual(["add"]);
    } finally {
      clear.mockRestore();
    }
  });

  test("a rejection cannot turn into success through a duplicate or late reply", async () => {
    const target = controlledFrame();
    const navigator = { _cframes: [target] };
    const clock = spyOn(Date, "now").mockReturnValue(0);
    try {
      const push = pushDecorationsToFrames(navigator, marks);
      target.replies[0](false);
      target.replies[0](true);
      clock.mockReturnValue(2101);
      expect(await push).toBe(false);
      target.replies[0](true);
      const retry = pushDecorationsToFrames(navigator, marks);
      expect(target.actions).toEqual(["add", "clear", "add"]);
      target.replies[2](true);
      target.replies[1](true);
      expect(await retry).toBe(true);
    } finally {
      clock.mockRestore();
    }
  });

  test("a lost reply arriving after timeout cannot cancel recovery or affect a replacement channel", async () => {
    const original = controlledFrame();
    const pool = new Map([["current.xhtml", original]]);
    const navigator = { pool: { pool } };
    expect(await pushWithTimeout(navigator, marks)).toBe(false);
    original.replies[0](true);

    const recovery = pushDecorationsToFrames(navigator, marks);
    expect(original.actions).toEqual(["add", "clear", "add"]);
    const replacement = controlledFrame();
    pool.set("current.xhtml", replacement);
    const fresh = pushDecorationsToFrames(navigator, marks);
    expect(replacement.actions).toEqual(["add"]);
    replacement.replies[0](true);
    expect(await fresh).toBe(true);
    original.replies[1](true);
    original.replies[2](true);
    expect(await recovery).toBe(true);
    expect(await pushDecorationsToFrames(navigator, marks)).toBe(true);
    expect(replacement.actions).toEqual(["add"]);
  });

  test("a throwing channel leaves healthy frames synced and can recover", async () => {
    const broken = frame(() => { throw new Error("channel closed"); });
    const healthy = frame(() => true);
    const navigator = { _cframes: [broken, healthy] };
    expect(await pushWithTimeout(navigator, marks)).toBe(false);
    const recovered = frame(() => true);
    broken.msg.send = recovered.msg.send;
    expect(await pushDecorationsToFrames(navigator, marks)).toBe(true);
    expect(recovered.requests.map(request => request.action)).toEqual(["clear", "add"]);
    expect(healthy.requests).toHaveLength(1);
  });

  test("cleanup and re-add supersede earlier pushes even when replies arrive in reverse", async () => {
    const target = controlledFrame();
    const navigator = { _cframes: [target] };
    const options = { group: "activation", activationOnly: true };
    const initial = pushDecorationsToFrames(navigator, marks, options);
    const cleanup = pushDecorationsToFrames(navigator, [], options);
    const replacement = [decoration("replacement", "current.xhtml")];
    const latest = pushDecorationsToFrames(navigator, replacement, options);
    expect(target.actions).toEqual(["add", "clear", "clear", "add"]);
    for (const reply of target.replies.toReversed()) reply(true);
    await Promise.all([initial, cleanup, latest]);
    expect(await pushDecorationsToFrames(navigator, replacement, options)).toBe(true);
    expect(target.actions).toHaveLength(4);
  });
});
