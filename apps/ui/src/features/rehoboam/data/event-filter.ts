import type {
  WorldEvent,
  WorldEventSeverity,
} from "~/features/rehoboam/engine/types";

type EventFilter = Readonly<{
  text: string;
  // Empty means every severity.
  severities: readonly WorldEventSeverity[];
  category: string | null;
  // Inclusive UTC days as YYYY-MM-DD, or empty for no bound.
  fromDate: string;
  toDate: string;
}>;

const EMPTY_FILTER: EventFilter = {
  text: "",
  severities: [],
  category: null,
  fromDate: "",
  toDate: "",
};

const isFilterActive = (filter: EventFilter): boolean =>
  filter.text.trim() !== "" ||
  filter.severities.length > 0 ||
  filter.category !== null ||
  filter.fromDate !== "" ||
  filter.toDate !== "";

const toUtcDay = (timestampMs: number): string => {
  const date = new Date(timestampMs);

  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
};

/** Every word has to appear somewhere in the event, in any order. */
const filterEvents = (
  events: readonly WorldEvent[],
  filter: EventFilter
): readonly WorldEvent[] => {
  if (!isFilterActive(filter)) {
    // The same array, so nothing downstream lays the ring out again.
    return events;
  }

  const words = filter.text.toLowerCase().split(/\s+/).filter(Boolean);

  return events.filter((event) => {
    const day = toUtcDay(event.timestampMs);
    const haystack = [
      event.title,
      event.summary,
      event.location?.label,
      event.category,
    ]
      .join(" ")
      .toLowerCase();

    return (
      (filter.severities.length === 0 ||
        filter.severities.includes(event.severity)) &&
      (filter.category === null || event.category === filter.category) &&
      (filter.fromDate === "" || day >= filter.fromDate) &&
      (filter.toDate === "" || day <= filter.toDate) &&
      words.every((word) => haystack.includes(word))
    );
  });
};

const listCategories = (events: readonly WorldEvent[]): readonly string[] =>
  [...new Set(events.map((event) => event.category))].sort((left, right) =>
    left.localeCompare(right)
  );

export { EMPTY_FILTER, filterEvents, isFilterActive, listCategories, toUtcDay };
export type { EventFilter };
