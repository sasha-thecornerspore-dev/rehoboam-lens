import { listFeedOptions } from "@repo/feed/catalogue";
import { Hono } from "hono";

import type { AppEnv } from "~/types";

/**
 * The catalogue the picker renders, without the URLs.
 *
 * The UI renders no picker at all when this 404s, so a deployment that drops
 * the feed routes degrades to the D1-backed timeline rather than showing a
 * broken control.
 */
const feeds = new Hono<AppEnv>().get("/", (c) => c.json(listFeedOptions()));

export { feeds };
