import type { FeedOption, FeedSource } from "#types";

/**
 * The reachable sources.
 *
 * Every endpoint here was checked live on 2026-12-08 and returned RSS 2.0 with
 * `<item>` elements. Adding one is the only way to widen what `/api/feed` can
 * fetch, which is the point: see the note on `FeedSource`.
 */
const FEEDS: readonly FeedSource[] = [
  {
    slug: "bbc-world",
    label: "BBC World",
    url: "https://feeds.bbci.co.uk/news/world/rss.xml",
  },
  {
    slug: "bbc-science",
    label: "BBC Science and Environment",
    url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml",
  },
  {
    slug: "npr-world",
    label: "NPR World",
    url: "https://feeds.npr.org/1004/rss.xml",
  },
  {
    slug: "guardian-world",
    label: "Guardian World",
    url: "https://www.theguardian.com/world/rss",
  },
  {
    slug: "aljazeera",
    label: "Al Jazeera",
    url: "https://www.aljazeera.com/xml/rss/all.xml",
  },
];

const ALLOWED_HOSTS: ReadonlySet<string> = new Set(
  FEEDS.map((feed) => new URL(feed.url).host)
);

const listFeedOptions = (): readonly FeedOption[] =>
  FEEDS.map(({ slug, label }) => ({ slug, label }));

type ResolvedFeeds =
  | Readonly<{ status: "ok"; feeds: readonly FeedSource[] }>
  | Readonly<{
      status: "rejected";
      error: string;
      allowedHosts: readonly string[] | null;
    }>;

const reject = (
  error: string,
  allowedHosts: readonly string[] | null = null
): ResolvedFeeds => ({ status: "rejected", error, allowedHosts });

const resolveBySlug = (raw: string | null): readonly FeedSource[] => {
  const slugs = (raw ?? "")
    .split(",")
    .map((slug) => slug.trim())
    .filter((slug) => slug !== "");

  return slugs.flatMap((slug) => {
    const found = FEEDS.find((feed) => feed.slug === slug);

    return found === undefined ? [] : [found];
  });
};

/**
 * Turns the query string into the list of sources to fetch.
 *
 * `url` is honoured only for hosts already in the catalogue, so it is a
 * convenience for pointing at a different path on a known publisher rather
 * than an escape hatch. An unknown slug is skipped rather than refused: asking
 * for three feeds of which one has been retired should still return the other
 * two. An empty selection falls back to the first feed, so a bare
 * `/api/feed` is useful on its own.
 */
const resolveRequestedFeeds = (params: URLSearchParams): ResolvedFeeds => {
  const rawUrl = params.get("url");

  if (rawUrl !== null) {
    let parsed: URL;

    try {
      parsed = new URL(rawUrl);
    } catch {
      return reject("url is not a valid URL");
    }

    if (parsed.protocol !== "https:") {
      return reject("only https feed URLs are allowed");
    }

    if (!ALLOWED_HOSTS.has(parsed.host)) {
      return reject(`host ${parsed.host} is not in the allowlist`, [
        ...ALLOWED_HOSTS,
      ]);
    }

    return {
      status: "ok",
      feeds: [{ slug: parsed.host, label: parsed.host, url: rawUrl }],
    };
  }

  const bySlug = resolveBySlug(params.get("slug"));
  const fallback = FEEDS[0];

  if (bySlug.length > 0) {
    return { status: "ok", feeds: bySlug };
  }

  // `noUncheckedIndexedAccess` is on in this package, and an empty catalogue
  // is a configuration error rather than something to paper over.
  return fallback === undefined
    ? reject("no feeds are configured")
    : { status: "ok", feeds: [fallback] };
};

export { ALLOWED_HOSTS, FEEDS, listFeedOptions, resolveRequestedFeeds };
export type { ResolvedFeeds };
