import {
  EMPTY_FILTER,
  filterEvents,
  listCategories,
} from "~/features/rehoboam/data/event-filter";
import { eventsToCsv } from "~/features/rehoboam/data/export-events";
import type { WorldEvent } from "~/features/rehoboam/engine/types";

const EVENTS: readonly WorldEvent[] = [
  {
    id: "a",
    title: "Flood warning",
    timestampMs: Date.parse("2026-12-01T23:59:00Z"),
    severity: "high",
    category: "climate",
    location: { label: "Jakarta, Indonesia", latitude: -6.2, longitude: 106.8 },
  },
  {
    id: "b",
    title: '=HYPERLINK("x")',
    timestampMs: Date.parse("2026-12-03T00:00:00Z"),
    severity: "low",
    category: "economy",
    summary: "Line one\nline two",
    url: "https://example.com/b",
  },
];

const idsFor = (change: Partial<typeof EMPTY_FILTER>): readonly string[] =>
  filterEvents(EVENTS, { ...EMPTY_FILTER, ...change }).map(({ id }) => id);

describe("filterEvents", () => {
  it("returns the same array when nothing is filtered", () => {
    expect(filterEvents(EVENTS, EMPTY_FILTER)).toBe(EVENTS);
  });

  it("matches every word across title, place and summary", () => {
    expect(idsFor({ text: "indonesia FLOOD" })).toStrictEqual(["a"]);
    expect(idsFor({ text: "line two" })).toStrictEqual(["b"]);
    expect(idsFor({ text: "flood economy" })).toStrictEqual([]);
  });

  it("combines severity, category and inclusive dates", () => {
    expect(idsFor({ severities: ["low", "critical"] })).toStrictEqual(["b"]);
    expect(idsFor({ category: "climate" })).toStrictEqual(["a"]);
    expect(idsFor({ toDate: "2026-12-01" })).toStrictEqual(["a"]);
    expect(idsFor({ fromDate: "2026-12-03" })).toStrictEqual(["b"]);
    expect(idsFor({ category: "climate", severities: ["low"] })).toStrictEqual(
      []
    );
  });

  it("lists each category once", () => {
    expect(listCategories([...EVENTS, ...EVENTS])).toStrictEqual([
      "climate",
      "economy",
    ]);
  });
});

describe("eventsToCsv", () => {
  it("quotes cells and disarms formulas, leaving coordinates numeric", () => {
    expect(eventsToCsv(EVENTS)).toBe(
      [
        "date,title,severity,category,location,latitude,longitude,summary,link",
        '2026-12-01,Flood warning,high,climate,"Jakarta, Indonesia",-6.2,106.8,,',
        `2026-12-03,"'=HYPERLINK(""x"")",low,economy,,,,"Line one\nline two",https://example.com/b`,
      ].join("\r\n")
    );
  });
});
