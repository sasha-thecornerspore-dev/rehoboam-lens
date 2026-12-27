import { Hono } from "hono";

import { loggerMiddleware } from "~/middleware/logger";
import { corsMiddleware, secureHeadersMiddleware } from "~/middleware/security";
import type { AppEnv } from "~/types";

const createApp = () => {
  const app = new Hono<AppEnv>();
  app.use("*", secureHeadersMiddleware);
  app.use("*", corsMiddleware);
  app.use("*", loggerMiddleware);
  app.get("/api/test", (c) => c.json({ ok: true }));
  return app;
};

describe("security middleware", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("corsMiddleware", () => {
    it("does not set CORS headers for the upstream origin", async () => {
      const res = await createApp().request("/api/test", {
        headers: { Origin: "https://rehoboam.valuecodes.fi" },
      });

      expect(res.status).toBe(200);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    });

    it("sets CORS headers for allowed localhost origin", async () => {
      const res = await createApp().request("/api/test", {
        headers: { Origin: "http://localhost:3000" },
      });

      expect(res.status).toBe(200);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBe(
        "http://localhost:3000"
      );
    });

    it("sets CORS headers for the deployed Pages origin", async () => {
      // The UI is served from Pages and the API from workers.dev, so this
      // entry is what makes the deployed site able to read the API at all.
      const res = await createApp().request("/api/test", {
        headers: { Origin: "https://rehoboam-lens.pages.dev" },
      });

      expect(res.status).toBe(200);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBe(
        "https://rehoboam-lens.pages.dev"
      );
    });

    it("sets CORS headers for the custom UI domain", async () => {
      // The UI is served from rehoboam.thecornerspore.dev and the API from
      // api.thecornerspore.dev -- a different host, so this entry is what lets
      // the deployed site read the API cross-origin.
      const res = await createApp().request("/api/test", {
        headers: { Origin: "https://rehoboam.thecornerspore.dev" },
      });

      expect(res.status).toBe(200);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBe(
        "https://rehoboam.thecornerspore.dev"
      );
    });

    it("does not set CORS headers for disallowed origin", async () => {
      const res = await createApp().request("/api/test", {
        headers: { Origin: "https://evil.example.com" },
      });

      expect(res.status).toBe(200);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    });

    it("handles OPTIONS preflight with correct methods", async () => {
      const res = await createApp().request("/api/test", {
        method: "OPTIONS",
        headers: {
          Origin: "http://localhost:3000",
          "Access-Control-Request-Method": "GET",
        },
      });

      expect(res.status).toBe(204);
      const allowMethods = res.headers.get("Access-Control-Allow-Methods");
      expect(allowMethods).toContain("GET");
      expect(allowMethods).toContain("OPTIONS");
    });

    it("exposes X-Request-Id header", async () => {
      const res = await createApp().request("/api/test", {
        headers: { Origin: "http://localhost:3000" },
      });

      expect(res.headers.get("Access-Control-Expose-Headers")).toContain(
        "X-Request-Id"
      );
    });
  });

  describe("secureHeadersMiddleware", () => {
    it("sets X-Content-Type-Options header", async () => {
      const res = await createApp().request("/api/test");

      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    });

    it("sets X-Frame-Options header", async () => {
      const res = await createApp().request("/api/test");

      expect(res.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
    });

    it("removes X-Powered-By header", async () => {
      const res = await createApp().request("/api/test");

      expect(res.headers.get("X-Powered-By")).toBeNull();
    });
  });
});
