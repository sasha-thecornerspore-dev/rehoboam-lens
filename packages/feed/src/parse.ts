import { classifySeverity, findLocation } from "#classify";
import type { FeedRow } from "#types";

/**
 * A deliberately small RSS/Atom reader.
 *
 * It runs inside a Cloudflare Worker, which has no DOMParser, and pulling an
 * XML library in to read five known-good feeds would cost more in bundle size
 * and supply-chain surface than it saves. The output is only ever five fields
 * plus a date, so the parsing can be shallow -- and because it is shallow, it
 * never evaluates entities or follows external references, which is the class
 * of bug a full XML parser brings with it.
 */
const DESCRIPTION_CHARS = 300;

const decodeEntities = (text: string): string =>
  text
    .replaceAll(/<!\[CDATA\[([\s\S]*?)\]\]>/gu, "$1")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&apos;", "'")
    // Last, so an escaped entity such as `&amp;lt;` does not decode twice into
    // a tag.
    .replaceAll("&amp;", "&");

const pick = (block: string, tag: string): string => {
  const match = new RegExp(
    `<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`,
    "i"
  ).exec(block);

  return match?.[1] === undefined ? "" : decodeEntities(match[1]).trim();
};

const stripTags = (text: string): string =>
  text.replaceAll(/<[^>]*>/gu, " ").replaceAll(/\s+/gu, " ");

/**
 * Both `<item>` (RSS) and `<entry>` (Atom), with the date read from whichever
 * of the three spellings the publisher used.
 *
 * An item without a title or without a parseable date is dropped rather than
 * given a placeholder: the ring places markers by time, so a fabricated date
 * would put a real headline in the wrong place on the dial.
 */
const parseFeed = (xml: string, source: string): readonly FeedRow[] => {
  const blocks = xml.match(/<(item|entry)(?:\s[^>]*)?>[\s\S]*?<\/\1>/giu) ?? [];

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
      .slice(0, DESCRIPTION_CHARS);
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

const sortNewestFirst = (rows: readonly FeedRow[]): readonly FeedRow[] =>
  [...rows].sort((left, right) => right.date.localeCompare(left.date));

export { decodeEntities, parseFeed, pick, sortNewestFirst, stripTags };
