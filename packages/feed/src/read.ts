import { parseFeed } from "#parse";
import type { FeedRow, FeedSource } from "#types";

const FEED_TIMEOUT_MS = 8000;

const ACCEPT = "application/rss+xml, application/xml, text/xml";

type ReadFeedResult = Readonly<{
  rows: readonly FeedRow[];
  /** `null` when the fetch succeeded. Kept so the caller can report which source failed. */
  error: string | null;
}>;

/**
 * Fetches one source and returns its rows, or an empty list and a reason.
 *
 * It never throws. A request for four feeds where one publisher is down should
 * return the other three, so each failure is contained here rather than
 * rejecting the whole response. The timeout matters for the same reason: a
 * publisher that accepts the connection and then stalls would otherwise hold
 * the Worker until its own limit killed the request.
 */
const readFeed = async (feed: FeedSource): Promise<ReadFeedResult> => {
  try {
    const response = await fetch(feed.url, {
      signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
      headers: { accept: ACCEPT },
    });

    if (!response.ok) {
      return { rows: [], error: `${feed.slug} returned ${response.status}` };
    }

    return { rows: parseFeed(await response.text(), feed.label), error: null };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    return { rows: [], error: `${feed.slug} failed: ${reason}` };
  }
};

export { FEED_TIMEOUT_MS, readFeed };
export type { ReadFeedResult };
