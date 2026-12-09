import { buildChatContext } from "~/features/console/build-chat-context";
import type { WorldEvent } from "~/features/rehoboam/engine/types";

const DAY_MS = 86_400_000;

const worldEvent = (overrides: Partial<WorldEvent> = {}): WorldEvent => ({
  id: "e1",
  title: "Grid instability recorded",
  timestampMs: Date.UTC(2026, 11, 1),
  severity: "high",
  category: "economy",
  location: { label: "Oslo" },
  ...overrides,
});

describe("buildChatContext", () => {
  it("maps a world event onto the wire contract", () => {
    expect(buildChatContext([worldEvent()])).toStrictEqual([
      {
        title: "Grid instability recorded",
        date: "2026-12-01",
        location: "Oslo",
        severity: "high",
        category: "economy",
      },
    ]);
  });

  it("sorts newest first, whatever order the ring hands over", () => {
    const events = [
      worldEvent({ id: "old", timestampMs: Date.UTC(2026, 0, 1) }),
      worldEvent({ id: "new", timestampMs: Date.UTC(2026, 11, 1) }),
      worldEvent({ id: "mid", timestampMs: Date.UTC(2026, 5, 1) }),
    ];

    expect(buildChatContext(events).map((event) => event.date)).toStrictEqual([
      "2026-12-01",
      "2026-06-01",
      "2026-01-01",
    ]);
  });

  it("keeps the newest 40 when the ring holds more", () => {
    const events = Array.from({ length: 60 }, (_, index) =>
      worldEvent({
        id: `e${String(index)}`,
        timestampMs: Date.UTC(2026, 0, 1) + index * DAY_MS,
      })
    );
    const context = buildChatContext(events);

    expect(context).toHaveLength(40);
    // Truncation must happen after the sort, or the cap would keep the ring's
    // layout order rather than the recent end.
    expect(context[0].date).toBe("2026-03-01");
  });

  it("nulls a category the shared contract does not know", () => {
    // A dropped CSV can carry any value in its category column; sending it
    // through would fail validation for the whole request.
    const [mapped] = buildChatContext([worldEvent({ category: "misc" })]);

    expect(mapped.category).toBeNull();
  });

  it("nulls a missing location rather than inventing one", () => {
    const [mapped] = buildChatContext([worldEvent({ location: undefined })]);

    expect(mapped.location).toBeNull();
  });

  it("drops an event whose timestamp is not a real date", () => {
    expect(
      buildChatContext([worldEvent({ timestampMs: Number.NaN })])
    ).toStrictEqual([]);
  });

  it("drops an event with a blank title", () => {
    expect(buildChatContext([worldEvent({ title: "   " })])).toStrictEqual([]);
  });

  it("truncates a title past the contract cap", () => {
    const [mapped] = buildChatContext([worldEvent({ title: "x".repeat(400) })]);

    expect(mapped.title).toHaveLength(200);
  });
});
