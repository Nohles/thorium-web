import { Link, Links, Manifest, Publication } from "@readium/shared";

/** Keep the track identity used for navigation, bookmarks and progress. The
 * original already failed, so exclude it from the pool's capability ranking
 * even if this browser optimistically reported "probably". */
export function withAudioAlternate(publication: Publication, href: string, alternate: { href: string; type: string }) {
  const target = href.split("#")[0];
  const items = publication.readingOrder.items.map(link => link.href === target
    ? new Link({ ...link, type: undefined, alternates: new Links([new Link(alternate)]) })
    : link);
  return new Publication({
    manifest: new Manifest({ ...publication.manifest, readingOrder: new Links(items) }),
  });
}
