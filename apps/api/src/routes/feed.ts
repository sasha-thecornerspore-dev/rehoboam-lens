import { resolveRequestedFeeds } from "@repo/feed/catalogue";
import { sortNewestFirst } from "@repo/feed/parse";
import { readFeed } from "@repo/feed/read";
import { Hono } from "hono";

import type { AppEnv } from "~/types";

/**
 * Live feed reader: fetches the requested allowlisted sources, parses them and
 * returns rows in the shape the UI's drop adapter already understands.
 *
 * This is the on-demand counterpart to the `apps/jobs` pipeline. Jobs runs on
 * a cron, classifies with Workers AI and writes to D1; this reads the source
 * at request time and classifies with the local keyword heuristic, so pointing
 * the lens at a feed costs one outbound fetch and no inference.
 */
const feed = new Hono<AppEnv>().get("/", async (c) => {
  const logger = c.get("logger");
  const resolved = resolveRequestedFeeds(new URL(c.req.url).searchParams);

  if (resolved.status === "rejected") {
    logger.warn("feed request rejected", { error: resolved.error });

    return c.json(
      { error: resolved.error, allowedHosts: resolved.allowedHosts },
      400
    );
  }

  const results = await Promise.all(resolved.feeds.map(readFeed));
  const failures = results.flatMap((result) =>
    result.error === null ? [] : [result.error]
  );

  for (const failure of failures) {
    logger.warn("feed source failed", { failure });
  }

  const rows = sortNewestFirst(results.flatMap((result) => result.rows));

  // An empty 200 reads as "no news", which is a different claim from "every
  // publisher we asked was unreachable". Only say the second when it is true.
  if (rows.length === 0 && failures.length > 0) {
    return c.json({ error: "every requested feed failed", failures }, 502);
  }

  logger.debug("returning feed rows", {
    count: rows.length,
    sources: resolved.feeds.length,
    failures: failures.length,
  });

  return c.json(rows);
});

export { feed };
