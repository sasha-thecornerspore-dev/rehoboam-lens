import type { Severity } from "@repo/types";

/**
 * One allowlisted RSS or Atom source.
 *
 * The allowlist is the whole of the SSRF defence for `/api/feed`: a `url`
 * parameter that fetches anything turns the Worker into an open proxy with
 * Cloudflare's egress, so only these hosts are reachable.
 */
type FeedSource = Readonly<{
  slug: string;
  label: string;
  url: string;
}>;

/** What `/api/feeds` lists: the catalogue without the URLs. */
type FeedOption = Readonly<{
  slug: string;
  label: string;
}>;

/**
 * One parsed item, in the shape the UI's drop adapter already understands.
 *
 * `location` and `severity` do not exist in RSS. They come from the local
 * classifier, which is a keyword heuristic rather than analysis -- it fills
 * the slot `apps/jobs` fills with Workers AI, so the ring keeps all of its
 * channels without an inference call per request.
 */
type FeedRow = Readonly<{
  date: string;
  title: string;
  source: string;
  location: string | null;
  severity: Severity;
  link: string;
  description: string;
}>;

export type { FeedOption, FeedRow, FeedSource };
