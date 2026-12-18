import { expect, test } from "bun:test";
import reducer, { setAudioBoundaries, resetPublication } from "./publicationReducer";

test("a single file has no adjacent tracks, but its ends depend on playback time", () => {
  for (const [trackStart, trackEnd] of [[true, false], [false, false], [false, true]]) {
    const state = reducer(undefined, setAudioBoundaries({ previous: false, next: false, trackStart, trackEnd }));
    expect(state).toMatchObject({ hasPreviousTrack: false, hasNextTrack: false,
      atPublicationStart: trackStart, atPublicationEnd: trackEnd });
  }
});

test("internal track boundaries do not end playback and a new publication clears navigation", () => {
  const state = reducer(undefined, setAudioBoundaries({ previous: true, next: true, trackStart: true, trackEnd: true }));
  expect(state).toMatchObject({ hasPreviousTrack: true, hasNextTrack: true, atPublicationStart: false, atPublicationEnd: false });
  expect(reducer(state, resetPublication())).toEqual(reducer(undefined, { type: "init" }));
});
