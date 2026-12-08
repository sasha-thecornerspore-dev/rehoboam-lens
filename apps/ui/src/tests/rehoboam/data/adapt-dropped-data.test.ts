import { adaptDropped } from "~/features/rehoboam/data/adapt/adapt-dropped-data";

/**
 * A news feed carries a short headline and a long body. The body is always
 * longer, so a scorer that rewards length picks it for the title role and the
 * ring renders a paragraph where a headline belongs.
 */
const newsRows = [
  {
    date: "2026-12-06T09:00:00Z",
    title: "Trade corridor renegotiated",
    description:
      "Negotiators reached a provisional agreement on the northern trade corridor after three days of talks, officials said on Saturday.",
    source: "BBC World",
  },
  {
    date: "2026-12-06T11:30:00Z",
    title: "Seismic swarm detected",
    description:
      "Monitoring stations recorded a sustained sequence of shallow tremors overnight, prompting a review of local readiness plans.",
    source: "NPR World",
  },
  {
    date: "2026-12-07T08:15:00Z",
    title: "Coastal flood warning issued",
    description:
      "Forecasters extended a coastal flood warning through the weekend as a combination of spring tides and onshore winds persists.",
    source: "Guardian World",
  },
];

const bodyOnlyRows = newsRows.map(({ date, description, source }) => ({
  date,
  description,
  source,
}));

describe("adaptDropped field inference", () => {
  it("maps a headline column to the title role, not the longer body column", () => {
    const result = adaptDropped("feed.json", JSON.stringify(newsRows));

    expect(result.status).toBe("ok");
    if (result.status !== "ok") {
      return;
    }

    expect(result.dataset.mapping.titleField).toBe("title");
    expect(result.dataset.mapping.summaryField).toBe("description");
  });

  it("renders the headline, not the body, on the resulting events", () => {
    const result = adaptDropped("feed.json", JSON.stringify(newsRows));

    expect(result.status).toBe("ok");
    if (result.status !== "ok") {
      return;
    }

    expect(result.dataset.events[0]?.title).toBe("Trade corridor renegotiated");
  });

  it("still falls back to a body column when the data carries no headline", () => {
    const result = adaptDropped("feed.json", JSON.stringify(bodyOnlyRows));

    expect(result.status).toBe("ok");
    if (result.status !== "ok") {
      return;
    }

    expect(result.dataset.mapping.titleField).toBe("description");
  });
});
