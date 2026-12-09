import { CategorySchema } from "@repo/types";
import { CHAT_LIMITS } from "@repo/types/chat";
import type { ChatContextEvent } from "@repo/types/chat";

import type { WorldEvent } from "~/features/rehoboam/engine/types";

/**
 * `WorldEvent.category` is a free-form string, because a dropped CSV can carry
 * any column value, while the wire contract only accepts the nine known
 * categories. An unrecognised one becomes `null` rather than being sent
 * through: the alternative is a 400 from `/api/chat` for the whole request
 * because one row said "misc".
 */
const toContextCategory = (category: string): ChatContextEvent["category"] => {
  const parsed = CategorySchema.safeParse(category);

  return parsed.success ? parsed.data : null;
};

const toContextDate = (timestampMs: number): string | null => {
  if (!Number.isFinite(timestampMs)) {
    return null;
  }

  const date = new Date(timestampMs);

  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
};

const toContextEvent = (event: WorldEvent): ChatContextEvent | null => {
  const date = toContextDate(event.timestampMs);
  const title = event.title.trim().slice(0, CHAT_LIMITS.contextTitleChars);

  if (date === null || title === "") {
    return null;
  }

  return {
    title,
    date,
    location: event.location?.label.slice(0, 120) ?? null,
    severity: event.severity,
    category: toContextCategory(event.category),
  };
};

/**
 * The slice of the ring the console is allowed to reason about.
 *
 * Newest first and capped, because the cap is a budget rather than a
 * preference: the whole list goes into the prompt, and the operator asking
 * "what's happening" means the recent end. Sorting before truncating is the
 * part that matters -- the caller's order is the ring's layout order, which is
 * not chronological.
 */
const buildChatContext = (
  events: readonly WorldEvent[]
): readonly ChatContextEvent[] =>
  [...events]
    .sort((left, right) => right.timestampMs - left.timestampMs)
    .slice(0, CHAT_LIMITS.contextEvents)
    .flatMap((event) => {
      const mapped = toContextEvent(event);

      return mapped === null ? [] : [mapped];
    });

export { buildChatContext };
