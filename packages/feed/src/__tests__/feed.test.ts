import {
  ALLOWED_HOSTS,
  FEEDS,
  listFeedOptions,
  resolveRequestedFeeds,
} from "#catalogue";
import { classifySeverity, findLocation, PLACES } from "#classify";
import { decodeEntities, parseFeed, sortNewestFirst, stripTags } from "#parse";

const resolve = (query: string) =>
  resolveRequestedFeeds(new URLSearchParams(query));

const rss = (items: string) =>
  `<?xml version="1.0"?><rss version="2.0"><channel>${items}</channel></rss>`;

const item = (inner: string) => `<item>${inner}</item>`;

describe("feed catalogue", () => {
  describe("listFeedOptions", () => {
    it("lists every source without leaking its URL", () => {
      const options = listFeedOptions();

      expect(options).toHaveLength(FEEDS.length);
      expect(Object.keys(options[0] ?? {}).toSorted()).toStrictEqual([
        "label",
        "slug",
      ]);
    });
  });

  describe("resolveRequestedFeeds", () => {
    it("falls back to the first feed when nothing is asked for", () => {
      const resolved = resolve("");

      expect(resolved.status).toBe("ok");
      expect(resolved.status === "ok" ? resolved.feeds : []).toStrictEqual([
        FEEDS[0],
      ]);
    });

    it("resolves several slugs in the order given", () => {
      const resolved = resolve("slug=npr-world,bbc-world");
      const slugs =
        resolved.status === "ok" ? resolved.feeds.map((f) => f.slug) : [];

      expect(slugs).toStrictEqual(["npr-world", "bbc-world"]);
    });

    it("skips an unknown slug rather than refusing the request", () => {
      // Asking for three feeds of which one has been retired should still
      // return the other two.
      const resolved = resolve("slug=bbc-world,not-a-feed");
      const slugs =
        resolved.status === "ok" ? resolved.feeds.map((f) => f.slug) : [];

      expect(slugs).toStrictEqual(["bbc-world"]);
    });

    it("falls back when every requested slug is unknown", () => {
      expect(resolve("slug=nope,also-nope").status).toBe("ok");
    });

    it("accepts a URL on an allowlisted host", () => {
      const resolved = resolve("url=https://feeds.bbci.co.uk/news/uk/rss.xml");

      expect(resolved.status).toBe("ok");
    });

    it("rejects a URL on any other host", () => {
      // This is the SSRF boundary: a url parameter that fetches anything turns
      // the Worker into an open proxy with Cloudflare's egress.
      const resolved = resolve("url=https://evil.example.com/rss.xml");

      expect(resolved.status).toBe("rejected");
      expect(resolved.status === "rejected" ? resolved.error : "").toContain(
        "not in the allowlist"
      );
      expect(
        resolved.status === "rejected" ? resolved.allowedHosts : null
      ).toStrictEqual([...ALLOWED_HOSTS]);
    });

    it("rejects a non-https URL even on an allowlisted host", () => {
      // Plain http would let a network position rewrite the feed.
      expect(
        resolve("url=http://feeds.bbci.co.uk/news/world/rss.xml").status
      ).toBe("rejected");
    });

    it("rejects a URL that does not parse", () => {
      expect(resolve("url=not a url").status).toBe("rejected");
    });

    it("rejects a scheme that is not http at all", () => {
      expect(resolve("url=file:///etc/passwd").status).toBe("rejected");
    });
  });
});

describe("feed classification", () => {
  describe("classifySeverity", () => {
    it("scores the most severe matching rule, not the first word", () => {
      expect(classifySeverity("Talks resume after airstrikes")).toBe(
        "critical"
      );
    });

    it("scores a casualty report high", () => {
      expect(classifySeverity("Dozens killed in building collapse")).toBe(
        "high"
      );
    });

    it("scores routine politics medium", () => {
      expect(classifySeverity("Election result confirmed by court")).toBe(
        "medium"
      );
    });

    it("scores injuries high even when an ambiguous word matches lower", () => {
      // From live BBC/NPR data: this scored medium, because "strike" matched
      // the labour-action pattern and nothing covered injuries.
      expect(
        classifySeverity(
          "Houthi rebels strike skyscraper in Saudi capital, injuring at least 13 people"
        )
      ).toBe("high");
    });

    it("still reads a labour strike as medium", () => {
      expect(classifySeverity("Rail workers vote to strike over pay")).toBe(
        "medium"
      );
    });

    it("defaults to medium when nothing matches", () => {
      expect(classifySeverity("Museum reopens after refurbishment")).toBe(
        "medium"
      );
    });

    it("does not read a historical war as a current one", () => {
      // Without the HISTORICAL scrub this scores critical on "war".
      expect(classifySeverity("Highest level since the second world war")).toBe(
        "medium"
      );
    });

    it("scrubs other historical spellings too", () => {
      expect(classifySeverity("A cold war comparison")).toBe("medium");
      expect(classifySeverity("Rebuilding in post-war Europe")).toBe("medium");
    });

    it("still scores a real war when a historical phrase is also present", () => {
      expect(
        classifySeverity("Invasion continues, worst since world war two")
      ).toBe("critical");
    });
  });

  describe("findLocation", () => {
    it("finds a country", () => {
      expect(findLocation("Flooding across Pakistan")).toBe("Pakistan");
    });

    it("prefers the longest match", () => {
      // "South Africa" must win over any shorter substring.
      expect(findLocation("Talks in South Africa")).toBe("South Africa");
    });

    it("returns null rather than guessing", () => {
      expect(findLocation("Markets rally on new data")).toBeNull();
    });

    it("holds the longest names first so the longest match wins", () => {
      const lengths = PLACES.map((place) => place.length);

      expect(lengths).toStrictEqual([...lengths].sort((a, b) => b - a));
    });
  });
});

describe("feed parsing", () => {
  describe("decodeEntities", () => {
    it("unwraps CDATA", () => {
      expect(decodeEntities("<![CDATA[Hello]]>")).toBe("Hello");
    });

    it("decodes the ampersand last so a double escape stays inert", () => {
      // &amp;lt; must become &lt; and not <, or an escaped entity would decode
      // into markup.
      expect(decodeEntities("&amp;lt;b&amp;gt;")).toBe("&lt;b&gt;");
    });
  });

  describe("stripTags", () => {
    it("removes markup and collapses whitespace", () => {
      // One space, not two: the tag-to-space pass and the newline between the
      // tags are both whitespace, so the collapse folds them together.
      expect(stripTags("<p>one</p>\n<p>two</p>")).toBe(" one two ");
    });
  });

  describe("parseFeed", () => {
    it("reads an RSS item into a row", () => {
      const [row] = parseFeed(
        rss(
          item(
            "<title>Flooding across Pakistan</title><pubDate>Mon, 08 Dec 2026 10:00:00 GMT</pubDate><link>https://example.com/a</link><description>Thousands evacuated.</description>"
          )
        ),
        "BBC World"
      );

      expect(row).toStrictEqual({
        date: "2026-12-08T10:00:00.000Z",
        title: "Flooding across Pakistan",
        source: "BBC World",
        location: "Pakistan",
        severity: "high",
        link: "https://example.com/a",
        description: "Thousands evacuated.",
      });
    });

    it("reads an Atom entry with published", () => {
      const rows = parseFeed(
        `<feed><entry><title>Summit opens</title><published>2026-12-08T10:00:00Z</published></entry></feed>`,
        "NPR World"
      );

      expect(rows).toHaveLength(1);
    });

    it("falls back to updated when there is no published date", () => {
      const rows = parseFeed(
        `<feed><entry><title>Summit opens</title><updated>2026-12-08T10:00:00Z</updated></entry></feed>`,
        "NPR World"
      );

      expect(rows).toHaveLength(1);
    });

    it("drops an item with no title", () => {
      expect(
        parseFeed(
          rss(item("<pubDate>Mon, 08 Dec 2026 10:00:00 GMT</pubDate>")),
          "s"
        )
      ).toStrictEqual([]);
    });

    it("drops an item whose date cannot be parsed", () => {
      // The ring places markers by time, so a fabricated date would put a real
      // headline in the wrong place on the dial.
      expect(
        parseFeed(
          rss(item("<title>Something</title><pubDate>whenever</pubDate>")),
          "s"
        )
      ).toStrictEqual([]);
    });

    it("keeps the good items when one is unusable", () => {
      const rows = parseFeed(
        rss(
          item("<title>Bad</title><pubDate>whenever</pubDate>") +
            item(
              "<title>Good</title><pubDate>Mon, 08 Dec 2026 10:00:00 GMT</pubDate>"
            )
        ),
        "s"
      );

      expect(rows.map((row) => row.title)).toStrictEqual(["Good"]);
    });

    it("strips markup out of the title", () => {
      const [row] = parseFeed(
        rss(
          item(
            "<title><b>Bold</b> headline</title><pubDate>Mon, 08 Dec 2026 10:00:00 GMT</pubDate>"
          )
        ),
        "s"
      );

      expect(row?.title).toBe("Bold headline");
    });

    it("truncates a long description", () => {
      const [row] = parseFeed(
        rss(
          item(
            `<title>t</title><pubDate>Mon, 08 Dec 2026 10:00:00 GMT</pubDate><description>${"x".repeat(500)}</description>`
          )
        ),
        "s"
      );

      expect(row?.description).toHaveLength(300);
    });

    it("returns nothing for XML with no items", () => {
      expect(parseFeed("<rss><channel></channel></rss>", "s")).toStrictEqual(
        []
      );
    });

    it("returns nothing for input that is not XML at all", () => {
      expect(parseFeed("<html><body>404</body></html>", "s")).toStrictEqual([]);
    });
  });

  describe("sortNewestFirst", () => {
    it("orders by ISO date descending", () => {
      const rows = sortNewestFirst([
        { date: "2026-01-01T00:00:00.000Z" },
        { date: "2026-12-01T00:00:00.000Z" },
        { date: "2026-06-01T00:00:00.000Z" },
      ] as never);

      expect(rows.map((row) => row.date)).toStrictEqual([
        "2026-12-01T00:00:00.000Z",
        "2026-06-01T00:00:00.000Z",
        "2026-01-01T00:00:00.000Z",
      ]);
    });
  });
});
