import { Hono } from "hono";

import {
  createCacheMiddleware,
  defaultNoStoreCacheControlMiddleware,
  etagMiddleware,
} from "./middleware/cache";
import { notFoundHandler, onErrorHandler } from "./middleware/error-handlers";
import { loggerMiddleware } from "./middleware/logger";
import { corsMiddleware, secureHeadersMiddleware } from "./middleware/security";
import { chat } from "./routes/chat";
import { events } from "./routes/events";
import { feed } from "./routes/feed";
import { feeds } from "./routes/feeds";
import { stats } from "./routes/stats";
import type { AppEnv } from "./types";

const app = new Hono<AppEnv>();

app.use("*", secureHeadersMiddleware);
app.use("*", corsMiddleware);
app.use("*", loggerMiddleware);
app.use("*", etagMiddleware);
app.use("*", defaultNoStoreCacheControlMiddleware);
app.use("/api/events", createCacheMiddleware({ ttl: 300 }));
app.use("/api/stats", createCacheMiddleware({ ttl: 600 }));
// Keyed on the full request URL, so each slug combination caches separately.
// Five minutes is both a courtesy to the publishers and the reason a popular
// deployment does not refetch the same feed once per visitor.
app.use("/api/feed", createCacheMiddleware({ ttl: 300 }));
app.use("/api/feeds", createCacheMiddleware({ ttl: 3600 }));
app.onError(onErrorHandler);

// /api/chat is deliberately absent from the cache middleware above: replies
// are per-question and already carry no-store from the default fallback.
app.route("/api/chat", chat);
app.route("/api/events", events);
app.route("/api/feed", feed);
app.route("/api/feeds", feeds);
app.route("/api/stats", stats);

app.notFound(notFoundHandler);

// oxlint-disable-next-line import/no-default-export -- Cloudflare Workers require a default export
export default app;
