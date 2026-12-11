import type { Page } from "@playwright/test";

/**
 * The feed catalogue and its rows, stubbed for the smoke suite.
 *
 * The UI asks for /api/feeds on load. Nothing served it under test, so Vite
 * proxied the call to the dev stub that CI does not run, logged "http proxy
 * error: /api/feeds" on every retry, and the browser recorded a console
 * error -- which is exactly what "no console errors during load" exists to
 * catch. That failure gated `checks`, and every deploy job depends on it, so
 * it is also the reason nothing had ever deployed.
 *
 * The suite already stubs /api/events for this reason. These are its feed
 * counterparts, so the smoke tests depend on no backend at all.
 *
 * The shapes are declared here rather than imported from @repo/feed: apps/ui
 * does not depend on that package, and a test fixture is not a reason to make
 * it. They only have to satisfy the UI's own parsing.
 */
type MockFeedOption = Readonly<{
  slug: string;
  label: string;
}>;

type MockFeedRow = Readonly<{
  date: string;
  title: string;
  source: string;
  location: string | null;
  severity: "low" | "medium" | "high" | "critical";
  category: string | null;
}>;

const MOCK_FEED_OPTIONS: readonly MockFeedOption[] = [
  { slug: "bbc-world", label: "BBC World" },
  { slug: "guardian-world", label: "Guardian World" },
];

const MOCK_FEED_ROWS: readonly MockFeedRow[] = [
  {
    date: "2026-12-09T08:00:00.000Z",
    title: "Coastal barrier breach warning widens",
    source: "Guardian World",
    location: "Jakarta, Indonesia",
    severity: "critical",
    category: "climate",
  },
];

const interceptFeedApi = async (page: Page): Promise<void> => {
  // Registration order matters. Playwright matches the most recently added
  // route first, and "**/api/feed**" also matches /api/feeds, so the
  // catalogue is registered last to win for its own path.
  await page.route("**/api/feed**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(MOCK_FEED_ROWS),
    })
  );

  await page.route("**/api/feeds", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(MOCK_FEED_OPTIONS),
    })
  );
};

export { interceptFeedApi };
