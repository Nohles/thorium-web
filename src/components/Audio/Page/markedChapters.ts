import { chapterIndexAt, type AudioBookClock, type AudioProgressChapter } from "../controls/progressScope";
import type { ReaderAudioPage } from "./models";

const trackPath = (href: string) => {
  const path = href.split(/[?#]/)[0];
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
};

const basename = (path: string) => path.slice(path.lastIndexOf("/") + 1);

function indexTracks(tracks: string[]) {
  // A slash-delimited suffix match shares the basename. Keep candidates in
  // reading order because an earlier suffix wins even over a later exact match.
  const byName = new Map<string, number[]>();
  tracks.forEach((path, index) => {
    const name = basename(path);
    const indices = byName.get(name);
    if (indices) indices.push(index);
    else byName.set(name, [index]);
  });
  return byName;
}

export function markedChapters(
  book: Pick<AudioBookClock, "tracks" | "offsets"> | null,
  chapters: AudioProgressChapter[],
  bookmarks: ReaderAudioPage["bookmarks"],
) {
  const marked = new Set<number>();
  if (!book || !bookmarks?.length) return marked;

  const tracks = book.tracks.map(track => trackPath(track.href));
  const matches = (path: string, wanted: string) =>
    path === wanted || path.endsWith(`/${ wanted }`) || wanted.endsWith(`/${ path }`);

  // A few lookups or a single-file book don't justify building an index.
  const byName = bookmarks.length > 5 && tracks.length > 1 ? indexTracks(tracks) : null;
  for (const { href, seconds } of bookmarks) {
    const wanted = trackPath(href);
    const index = byName
      ? byName.get(basename(wanted))?.find(i => matches(tracks[i], wanted))
      : tracks.findIndex(path => matches(path, wanted));
    if (index !== undefined && index >= 0) marked.add(chapterIndexAt(chapters, book.offsets[index] + seconds));
  }
  return marked;
}
