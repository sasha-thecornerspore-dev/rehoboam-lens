import { listFeedOptions, resolveRequestedFeeds } from "@repo/feed/catalogue";
import { sortNewestFirst } from "@repo/feed/parse";
import { readFeed } from "@repo/feed/read";
import http from "node:http";

// Dev-only stand-in for the Cloudflare API worker. Serves the synthetic
// /api/events and /api/stats contract from @repo/types, the live feed routes,
// and an offline /api/chat, so the UI runs without a D1 database, a Workers AI
// binding or a Cloudflare account.
//
// Launched by start-rehoboam.cmd. Never deployed.
//
// The feed routes are no longer reimplemented here: the allowlist, the RSS
// parser and the severity/location classifier live in @repo/feed and are the
// same code apps/api runs in production. Node strips the types on import, so
// this plain .mjs consumes the TypeScript package directly. While there were
// two copies they had already drifted -- this one scored `famine` in both the
// critical and the high tier.

const cats = [
  "conflict",
  "politics",
  "climate",
  "health",
  "economy",
  "diplomacy",
  "disaster",
  "science",
  "general",
];
const sevs = ["low", "medium", "high", "critical"];
const places = [
  "Geneva",
  "Lagos",
  "Jakarta",
  "Reykjavik",
  "Santiago",
  "Mumbai",
  "Cairo",
  "Oslo",
  "Manila",
  "Lima",
  "Seoul",
  "Accra",
  "Quito",
  "Tbilisi",
  "Perth",
];
const titles = [
  "Grid instability recorded",
  "Trade corridor renegotiated",
  "Aquifer depletion flagged",
  "Vaccination drive concludes",
  "Currency band widened",
  "Border protocol signed",
  "Seismic swarm detected",
  "Orbital debris event",
  "Census anomaly reported",
];
const ev = [];
for (let i = 0; i < 60; i++) {
  const d = new Date(Date.UTC(2026, 0, 1) + i * 5 * 86400000);
  ev.push({
    id: `e${i}`,
    date: d.toISOString().slice(0, 10),
    title: `${titles[i % titles.length]} ${1000 + i}`,
    location: places[i % places.length],
    severity: sevs[i % sevs.length],
    category: cats[i % cats.length],
  });
}

// Matches StatsResponseSchema in packages/types: totals, byCategory,
// bySeverity, recentActivity. An earlier version of this file returned
// "dailyActivity" and omitted the two breakdowns, which did not validate.
const tally = (items, key) =>
  items.reduce((acc, item) => {
    acc[item[key]] = (acc[item[key]] ?? 0) + 1;
    return acc;
  }, {});

const stats = {
  totals: { events: ev.length },
  byCategory: tally(ev, "category"),
  bySeverity: tally(ev, "severity"),
  recentActivity: ev.map((e) => ({ date: e.date, count: 1 })),
};

// --- offline chat ------------------------------------------------------
// The deployed worker answers /api/chat with Workers AI. There is no Workers
// AI here, and inventing one would mean shipping a fake: this answers from
// the context the client sends and nothing else, deterministically, and says
// so through `mode: "offline"` so the UI can label the reply rather than pass
// it off as inference.
//
// It is also the contract test for the real route: same request shape, same
// response shape, no account required.
const SEVERITY_ORDER = ["critical", "high", "medium", "low"];

const countBy = (items, read) =>
  items.reduce((acc, item) => {
    const key = read(item);
    if (key !== null && key !== undefined) {
      acc.set(key, (acc.get(key) ?? 0) + 1);
    }
    return acc;
  }, new Map());

const topEntries = (counts, limit) =>
  [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);

const describeSeverities = (context) => {
  const counts = countBy(context, (event) => event.severity);
  const parts = SEVERITY_ORDER.filter((level) => counts.has(level)).map(
    (level) => `${counts.get(level)} ${level}`
  );
  return parts.length === 0 ? "none classified" : parts.join(", ");
};

const answerOffline = (question, context) => {
  if (context.length === 0) {
    return "The ring is empty, so I have nothing to read. Load a feed or drop a dataset and ask again.";
  }

  const asked = question.toLowerCase();
  const total = context.length;

  if (/\b(?:how many|counts?|totals?|number of)\b/.test(asked)) {
    return `${total} events are on the ring: ${describeSeverities(context)}.`;
  }

  if (/\b(?:severe|severity|critical|worst|urgent|serious)\b/.test(asked)) {
    const worst = SEVERITY_ORDER.find((level) =>
      context.some((event) => event.severity === level)
    );
    const matches = context.filter((event) => event.severity === worst);
    const titles = matches
      .slice(0, 3)
      .map((event) => event.title)
      .join("; ");
    return `The highest severity on the ring is ${worst}, on ${matches.length} of ${total} events: ${titles}.`;
  }

  if (/\b(?:where|locations?|countr(?:y|ies)|regions?|places?)\b/.test(asked)) {
    const counts = countBy(context, (event) => event.location);
    if (counts.size === 0) {
      return `None of the ${total} events on the ring carry a location the classifier recognised.`;
    }
    const named = topEntries(counts, 4)
      .map(([place, count]) => `${place} (${count})`)
      .join(", ");
    return `Locations on the ring, most frequent first: ${named}.`;
  }

  if (/\b(?:latest|newest|recent|just|now)\b/.test(asked)) {
    const newest = [...context].sort((a, b) => b.date.localeCompare(a.date))[0];
    return `The newest event on the ring is from ${newest.date}: ${newest.title} (${newest.severity}, ${newest.location ?? "no location"}).`;
  }

  // No trailing word boundary: "categor" is a stem, and \b after it would
  // reject "categories", which is the form people type.
  if (/\b(?:categor|topic|theme|about)/.test(asked)) {
    const counts = countBy(context, (event) => event.category);
    if (counts.size === 0) {
      return `The ${total} events on the ring are uncategorised.`;
    }
    const named = topEntries(counts, 4)
      .map(([category, count]) => `${category} (${count})`)
      .join(", ");
    return `Categories on the ring: ${named}.`;
  }

  return `Offline console: no language model here, so I only read the ring. It holds ${total} events (${describeSeverities(context)}). Ask about counts, severity, locations, categories, or the latest event.`;
};

const readJsonBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      // Matches the caps in packages/types/src/chat.ts. Without a limit a dev
      // server happily buffers whatever it is sent.
      if (size > 64 * 1024) {
        reject(new Error("request body too large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });

const handleChat = async (req) => {
  const body = await readJsonBody(req);
  const messages = Array.isArray(body?.messages) ? body.messages : [];
  const context = Array.isArray(body?.context) ? body.context : [];
  const last = messages.at(-1);

  if (last?.role !== "user" || typeof last.content !== "string") {
    return {
      status: 400,
      body: { error: "the last message must come from the user" },
    };
  }

  return {
    status: 200,
    body: {
      reply: answerOffline(last.content, context),
      mode: "offline",
      model: null,
      groundedEventCount: context.length,
    },
  };
};

// --- live feeds --------------------------------------------------------
// Mirrors apps/api/src/routes/feed.ts, including the 502 when every requested
// publisher was unreachable: an empty 200 would read as "no news".
const handleFeed = async (params) => {
  const resolved = resolveRequestedFeeds(params);

  if (resolved.status === "rejected") {
    return {
      status: 400,
      body: { error: resolved.error, allowedHosts: resolved.allowedHosts },
    };
  }

  const results = await Promise.all(resolved.feeds.map(readFeed));
  const failures = results.flatMap((result) =>
    result.error === null ? [] : [result.error]
  );

  for (const failure of failures) {
    console.warn(failure);
  }

  const rows = sortNewestFirst(results.flatMap((result) => result.rows));

  if (rows.length === 0 && failures.length > 0) {
    return {
      status: 502,
      body: { error: "every requested feed failed", failures },
    };
  }

  return { status: 200, body: rows };
};

const send = (res, status, body) => {
  res.statusCode = status;
  res.end(JSON.stringify(body));
};

http
  .createServer((req, res) => {
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
    res.setHeader("access-control-allow-headers", "content-type");
    res.setHeader("content-type", "application/json");

    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      return res.end();
    }

    const url = new URL(req.url ?? "/", "http://localhost:3001");

    if (url.pathname.startsWith("/api/events")) {
      return send(res, 200, ev);
    }

    if (url.pathname.startsWith("/api/stats")) {
      return send(res, 200, stats);
    }

    if (url.pathname === "/api/feeds") {
      return send(res, 200, listFeedOptions());
    }

    if (url.pathname === "/api/chat") {
      if (req.method !== "POST") {
        return send(res, 405, { error: "use POST" });
      }

      return handleChat(req)
        .then((result) => send(res, result.status, result.body))
        .catch((error) => send(res, 400, { error: String(error) }));
    }

    if (url.pathname === "/api/feed") {
      return handleFeed(url.searchParams)
        .then((result) => send(res, result.status, result.body))
        .catch((error) => send(res, 502, { error: String(error) }));
    }

    return send(res, 404, {});
  })
  .listen(3001, "127.0.0.1", () =>
    console.log("stub on 127.0.0.1:3001 (events, stats, feeds, feed, chat)")
  );
