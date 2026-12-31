import { expect, test } from "@playwright/test";

import { interceptEventsApi } from "./fixtures/mock-api-events";
import { interceptFeedApi } from "./fixtures/mock-api-feeds";

test.describe("UI smoke tests", () => {
  test.beforeEach(async ({ page }) => {
    await interceptEventsApi(page);
    await interceptFeedApi(page);
  });

  test("page loads and scene renders", async ({ page }) => {
    await page.goto("/");

    await expect(page.locator(".rehoboam-scene__instrument")).toBeVisible();
  });

  test("hud route renders the developer hud overlay", async ({ page }) => {
    await page.goto("/hud");

    await expect(page.locator(".rehoboam-scene__instrument")).toBeVisible();
    await expect(page.getByLabel("Developer HUD")).toBeVisible();
  });

  test("privacy route renders the privacy policy panel", async ({ page }) => {
    await page.goto("/privacy");

    await expect(
      page.getByRole("heading", { name: "Privacy Policy" })
    ).toBeVisible();
    await expect(page.locator(".rehoboam-scene__canvas")).toHaveCount(0);
  });

  test("canvas element is present", async ({ page }) => {
    await page.goto("/");

    const canvas = page.locator(".rehoboam-scene__canvas");

    await expect(canvas).toBeAttached();
    await expect(canvas).toHaveAttribute("aria-hidden", "true");
  });

  test("scene has correct aria label", async ({ page }) => {
    await page.goto("/");

    await expect(page.locator(".rehoboam-scene__instrument")).toHaveAttribute(
      "aria-label",
      "Rehoboam V2 scene container"
    );
  });

  test("existing hud query flag still enables the overlay", async ({
    page,
  }) => {
    await page.goto("/?hud");

    await expect(page.locator(".rehoboam-scene__instrument")).toBeVisible();
    await expect(page.getByLabel("Developer HUD")).toBeVisible();
  });

  test("desktop nav switches from home to privacy", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("link", { name: "Privacy policy" }).click();

    await expect(page).toHaveURL("/privacy");
    await expect(
      page.getByRole("heading", { name: "Privacy Policy" })
    ).toBeVisible();
  });

  test("no uncaught exceptions", async ({ page }) => {
    const errors: Error[] = [];

    page.on("pageerror", (error) => {
      errors.push(error);
    });

    await page.goto("/");
    await expect(page.locator(".rehoboam-scene__instrument")).toBeVisible();

    expect(errors).toHaveLength(0);
  });

  test("no console errors during load", async ({ page }) => {
    const consoleErrors: string[] = [];

    page.on("console", (message) => {
      if (message.type() === "error") {
        consoleErrors.push(message.text());
      }
    });

    await page.goto("/");
    await expect(page.locator(".rehoboam-scene__instrument")).toBeVisible();

    expect(consoleErrors).toHaveLength(0);
  });

  test("scene renders with empty API response", async ({ page }) => {
    await page.unrouteAll();
    await interceptEventsApi(page, []);
    // unrouteAll drops the beforeEach stubs, the feed ones included.
    await interceptFeedApi(page);
    await page.goto("/");

    await expect(page.locator(".rehoboam-scene__instrument")).toBeVisible();
  });
});

test.describe("loading files", () => {
  for (const [name, viewport] of [
    ["desktop", { width: 1365, height: 768 }],
    ["phone", { width: 390, height: 844 }],
  ] as const) {
    test(`file and feed controls are on screen on ${name}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await interceptEventsApi(page);
      await interceptFeedApi(page);
      await page.goto("/");

      // A trial click fails when the control is clipped or covered.
      await page
        .getByRole("button", { name: "Choose files" })
        .click({ trial: true });
      await page
        .getByRole("button", { name: "Load", exact: true })
        .click({ trial: true });
    });
  }

  test("chosen files share the ring and a pinned event links out", async ({
    page,
  }) => {
    await interceptEventsApi(page);
    await interceptFeedApi(page);
    await page.goto("/?callout-debug=1");
    await page.getByLabel("Data files").setInputFiles([
      {
        name: "one.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          "when,title,link\n2026-12-01,Alpha,https://example.com/a\n"
        ),
      },
      {
        name: "two.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          "when,title,link\n2026-12-02,Beta,https://example.com/b\n"
        ),
      },
    ]);

    await expect(page.getByLabel("File", { exact: true })).toBeVisible();
    await expect(
      page.getByLabel("File", { exact: true }).locator("option")
    ).toHaveText(["one.csv", "two.csv"]);

    // Sweeping the ring pins the nearest marker.
    const box = await page.locator(".rehoboam-scene__instrument").boundingBox();

    if (box === null) {
      throw new Error("instrument has no size");
    }

    await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.3, {
      steps: 5,
    });
    await page.mouse.up();

    const link = page.getByRole("link", { name: "Open source: example.com" });

    await expect(link).toHaveAttribute("rel", "noopener noreferrer");

    // The click has to land: a press on the link must not unpin the event.
    await page
      .context()
      .route("https://example.com/**", (route) =>
        route.fulfill({ body: "ok" })
      );
    const popup = page.waitForEvent("popup");
    await link.click();
    await popup;
    await expect(link).toBeVisible();
  });
});

test.describe("exploring events", () => {
  test("search narrows the ring, and a result opens its details", async ({
    page,
  }) => {
    await interceptEventsApi(page);
    await interceptFeedApi(page);
    await page.goto("/?callout-debug=1");
    await page.getByRole("button", { name: "Explore" }).click();

    const panel = page.getByLabel("Explore events");

    await expect(panel).toContainText("3 of 3 events");
    await panel.getByLabel("Search events").fill("jakarta");
    await expect(panel).toContainText("1 of 3 events");
    await panel.getByRole("button", { name: /Coastal Barrier/ }).click();

    const details = page.getByLabel("Event details");

    await expect(details).toContainText("Jakarta, Indonesia");

    const download = page.waitForEvent("download");
    await panel.getByRole("button", { name: "Save CSV" }).click();
    expect((await download).suggestedFilename()).toBe("rehoboam-events.csv");

    await details.getByRole("button", { name: "Close" }).click();
    await expect(details).toHaveCount(0);
    await panel.getByRole("button", { name: "Clear filters" }).click();
    await expect(panel).toContainText("3 of 3 events");
  });

  test("a loaded file leaves the controls usable on a phone", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await interceptEventsApi(page);
    await interceptFeedApi(page);
    await page.goto("/?callout-debug=1");
    await page.getByLabel("Data files").setInputFiles({
      name: "one.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("when,title\n2026-12-01,Alpha\n"),
    });

    const panel = page.getByLabel("Loaded data");

    await expect(panel).toContainText("one.csv");
    await expect(panel.getByLabel("Severity")).toHaveCount(0);
    await page.getByRole("button", { name: "Explore" }).click();
    await page.getByRole("button", { name: /Alpha/ }).click();
    await expect(page.getByLabel("Event details")).toContainText("Alpha");
  });
});
