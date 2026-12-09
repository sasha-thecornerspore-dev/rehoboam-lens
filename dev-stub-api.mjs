import http from "node:http";

// Dev-only stand-in for the Cloudflare API worker. Serves the synthetic
// /api/events and /api/stats contract from @repo/types, plus a small
// allowlisted RSS reader at /api/feed so the UI can point the lens at real
// news without a D1 database or Workers AI in the path.
//
// Launched by start-rehoboam.cmd. Never imported, never deployed.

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

// --- allowlisted feeds -------------------------------------------------
// A url query parameter that fetches anything is an SSRF hole, so only
// these hosts are reachable. Every endpoint below was checked live on
// 2026-12-08 and returned RSS 2.0 with <item> elements.
const FEEDS = [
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

const ALLOWED_HOSTS = new Set(FEEDS.map((feed) => new URL(feed.url).host));
const FEED_TIMEOUT_MS = 8000;

// --- local heuristic classifier ----------------------------------------
// RSS carries no severity or location, so the ring would lose two of its
// channels without this. It is a keyword heuristic, NOT analysis: it mirrors
// the slot upstream fills with Workers AI (see MockAiClient / AiClient behind
// the AiProcessor interface in apps/jobs). Swapping in the real classifier
// later replaces this function and nothing else.
//
// Rules are evaluated most severe first; the first match wins. Unmatched
// items default to "medium", the same fallback apps/jobs uses when an AI
// batch fails.
const SEVERITY_RULES = [
  [
    "critical",
    /\b(?:war|invasion|invades?|genocide|massacre|airstrikes?|bombing|shelling|nuclear|famine|tsunami|earthquakes?|coup|state of emergency|mass shooting)\b/i,
  ],
  [
    "high",
    /\b(?:killed|dead|deaths?|casualt\w*|wildfires?|floods?|flooding|hurricanes?|cyclones?|evacuat\w*|clashes?|sanctions?|indicted?|resign\w*|crash(?:ed|es)?|outbreak|epidemic|drought|famine|siege|hostages?)\b/i,
  ],
  [
    "medium",
    /\b(?:election\w*|vote[sd]?|summit|talks|negotiat\w*|inflation|tariffs?|court|ruling|verdict|trial|budget|deal|agreement|treaty|protests?|strike[sd]?|recall|ban(?:s|ned)?)\b/i,
  ],
];

// Deliberately conservative: unambiguous country and city names only, longest
// first so "South Africa" wins over "Africa". Names that double as common
// words or personal names (Chad, Jordan, Niger) are left out on purpose --
// a missing location is better than a confidently wrong one.
const PLACES = [
  "United Kingdom",
  "United States",
  "South Africa",
  "South Korea",
  "North Korea",
  "New Zealand",
  "Saudi Arabia",
  "Czech Republic",
  "Netherlands",
  "Switzerland",
  "Afghanistan",
  "Bangladesh",
  "Philippines",
  "Argentina",
  "Australia",
  "Venezuela",
  "Indonesia",
  "Colombia",
  "Ethiopia",
  "Pakistan",
  "Zimbabwe",
  "Nicaragua",
  "Guatemala",
  "Lithuania",
  "Sri Lanka",
  "Palestine",
  "Myanmar",
  "Ukraine",
  "Belarus",
  "Germany",
  "Denmark",
  "Finland",
  "Hungary",
  "Romania",
  "Bulgaria",
  "Portugal",
  "Slovakia",
  "Slovenia",
  "Thailand",
  "Vietnam",
  "Malaysia",
  "Morocco",
  "Algeria",
  "Tunisia",
  "Nigeria",
  "Somalia",
  "Tanzania",
  "Uganda",
  "Rwanda",
  "Senegal",
  "Ecuador",
  "Bolivia",
  "Uruguay",
  "Paraguay",
  "Honduras",
  "Panama",
  "Mexico",
  "Canada",
  "Brazil",
  "France",
  "Poland",
  "Sweden",
  "Norway",
  "Ireland",
  "Greece",
  "Turkey",
  "Russia",
  "Israel",
  "Jordan",
  "Lebanon",
  "Syria",
  "Iraq",
  "Iran",
  "Yemen",
  "Egypt",
  "Kenya",
  "Ghana",
  "India",
  "China",
  "Japan",
  "Taiwan",
  "Spain",
  "Italy",
  "Austria",
  "Belgium",
  "Croatia",
  "Serbia",
  "Georgia",
  "Armenia",
  "Nepal",
  "Cuba",
  "Haiti",
  "Chile",
  "Peru",
  "Gaza",
  "Sudan",
  "Libya",
  "Mali",
  "Qatar",
  "Kuwait",
  "Oman",
  "Bahrain",
  "London",
  "Washington",
  "Brussels",
  "Geneva",
  "Moscow",
  "Beijing",
  "Tokyo",
  "Berlin",
  "Paris",
  "Madrid",
  "Rome",
  "Vienna",
  "Dublin",
  "Kyiv",
  "Seoul",
  "Delhi",
  "Mumbai",
  "Cairo",
  "Lagos",
  "Nairobi",
  "Jakarta",
  "Manila",
  "Bangkok",
  "Sydney",
  "Toronto",
  "Caracas",
  "Bogota",
  "Santiago",
  "Lima",
  "Tehran",
  "Baghdad",
  "Beirut",
  "Damascus",
  "Ankara",
  "Istanbul",
].sort((a, b) => b.length - a.length);

// Historical references must not read as current events. Without this,
// "first time since the second world war" scores critical on the word "war".
const HISTORICAL =
  /\b(?:second|first)\s+world\s+war\b|\bworld\s+war\s+(?:one|two|i|ii|1|2)\b|\bww(?:1|2|i|ii)\b|\bcold\s+war\b|\bpost-?war\b/gi;

const classifySeverity = (text) => {
  const scrubbed = text.replace(HISTORICAL, " ");
  const found = SEVERITY_RULES.find(([, pattern]) => pattern.test(scrubbed));
  return found === undefined ? "medium" : found[0];
};

const findLocation = (text) =>
  PLACES.find((place) => text.includes(place)) ?? null;

const decodeEntities = (text) =>
  text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

const pick = (block, tag) => {
  const match = block.match(
    new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i")
  );
  return match === null ? "" : decodeEntities(match[1]).trim();
};

const stripTags = (text) => text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

const parseFeed = (xml, source) => {
  const blocks = xml.match(/<(item|entry)(?:\s[^>]*)?>[\s\S]*?<\/\1>/gi) ?? [];

  return blocks.flatMap((block) => {
    const title = stripTags(pick(block, "title")).trim();
    const raw =
      pick(block, "pubDate") ||
      pick(block, "published") ||
      pick(block, "updated");
    const parsedDate = new Date(raw);

    if (title === "" || Number.isNaN(parsedDate.getTime())) {
      return [];
    }

    const description = stripTags(pick(block, "description"))
      .trim()
      .slice(0, 300);
    const haystack = `${title} ${description}`;

    return [
      {
        date: parsedDate.toISOString(),
        title,
        source,
        location: findLocation(haystack),
        severity: classifySeverity(haystack),
        link: pick(block, "link"),
        description,
      },
    ];
  });
};

const resolveRequested = (params) => {
  const slugs = (params.get("slug") ?? "")
    .split(",")
    .map((slug) => slug.trim())
    .filter((slug) => slug !== "");
  const bySlug = slugs.flatMap((slug) => {
    const found = FEEDS.find((feed) => feed.slug === slug);
    return found === undefined ? [] : [found];
  });

  const rawUrl = params.get("url");

  if (rawUrl !== null) {
    let parsed;

    try {
      parsed = new URL(rawUrl);
    } catch {
      return { error: "url is not a valid URL" };
    }

    if (parsed.protocol !== "https:") {
      return { error: "only https feed URLs are allowed" };
    }

    if (!ALLOWED_HOSTS.has(parsed.host)) {
      return {
        error: `host ${parsed.host} is not in the allowlist`,
        allowedHosts: [...ALLOWED_HOSTS],
      };
    }

    return { feeds: [{ slug: parsed.host, label: parsed.host, url: rawUrl }] };
  }

  return { feeds: bySlug.length > 0 ? bySlug : [FEEDS[0]] };
};

const readFeed = async (feed) => {
  try {
    const response = await fetch(feed.url, {
      signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
      headers: { accept: "application/rss+xml, application/xml, text/xml" },
    });

    if (!response.ok) {
      console.warn(`feed ${feed.slug} returned ${response.status}`);
      return [];
    }

    return parseFeed(await response.text(), feed.label);
  } catch (error) {
    console.warn(`feed ${feed.slug} failed: ${String(error)}`);
    return [];
  }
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
      return send(
        res,
        200,
        FEEDS.map(({ slug, label }) => ({ slug, label }))
      );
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
      const requested = resolveRequested(url.searchParams);

      if (requested.error !== undefined) {
        return send(res, 400, requested);
      }

      return Promise.all(requested.feeds.map(readFeed))
        .then((results) => {
          const rows = results
            .flat()
            .sort((a, b) => b.date.localeCompare(a.date));
          send(res, 200, rows);
        })
        .catch((error) => send(res, 502, { error: String(error) }));
    }

    return send(res, 404, {});
  })
  .listen(3001, "127.0.0.1", () =>
    console.log("stub on 127.0.0.1:3001 (events, stats, feeds, feed, chat)")
  );
