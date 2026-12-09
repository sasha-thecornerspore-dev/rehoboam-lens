import type { ChatContextEvent, ChatRequest } from "@repo/types/chat";
import { Hono } from "hono";

import { loggerMiddleware } from "~/middleware/logger";
import { chat, resolveRateLimitKey } from "~/routes/chat";
import type { AppEnv } from "~/types";

type AiRun = (model: string, input: unknown) => Promise<unknown>;

// The real `Ai` and `RateLimit` surfaces are far wider than the one method
// the route calls on each. Structural stubs keep these tests honest about what
// they exercise instead of mocking a hundred unused members.
const createAi = (run: AiRun): Ai => {
  const stub: unknown = { run };

  return stub as Ai;
};

const createRateLimit = (success: boolean): RateLimit => {
  const stub: unknown = { limit: () => Promise.resolve({ success }) };

  return stub as RateLimit;
};

const createApp = () => {
  const app = new Hono<AppEnv>();
  app.use("*", loggerMiddleware);
  app.route("/api/chat", chat);

  return app;
};

const CONTEXT: readonly ChatContextEvent[] = [
  {
    title: "Grid instability recorded",
    date: "2026-12-01",
    location: "Oslo",
    severity: "high",
    category: "economy",
  },
];

const createBody = (content: string, context = CONTEXT): string => {
  const request: ChatRequest = {
    messages: [{ role: "user", content }],
    context: [...context],
  };

  return JSON.stringify(request);
};

const post = (body: string, env: Record<string, unknown>) =>
  createApp().request(
    "/api/chat",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    },
    env
  );

describe("POST /api/chat", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("answers from the model and reports the mode", async () => {
    const res = await post(createBody("How many events?"), {
      AI: createAi(() => Promise.resolve({ response: "One event." })),
    });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toStrictEqual({
      reply: "One event.",
      mode: "model",
      model: "@cf/meta/llama-3.1-8b-instruct-fast",
      groundedEventCount: 1,
    });
  });

  it("sends the ring snapshot to the model as delimited data", async () => {
    const run = vi.fn<AiRun>(() => Promise.resolve({ response: "ok" }));

    await post(createBody("What is happening?"), { AI: createAi(run) });

    const input = run.mock.calls[0]?.[1] as {
      messages: { role: string; content: string }[];
    };

    expect(input.messages[0]?.role).toBe("system");
    expect(input.messages[1]?.content).toContain("<<<RING_DATA");
    expect(input.messages[1]?.content).toContain("Grid instability recorded");
    // The operator's question must stay outside the data block.
    expect(input.messages.at(-1)).toStrictEqual({
      role: "user",
      content: "What is happening?",
    });
  });

  it("answers 503 when no Workers AI binding is configured", async () => {
    const res = await post(createBody("Anything?"), {});

    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({
      error: expect.stringContaining("not configured") as unknown,
    });
  });

  it("does not read the body when the binding is missing", async () => {
    // An unconfigured worker should spend nothing on a request it cannot
    // answer, so the 503 must come back even for a body that cannot be parsed.
    const res = await post("{ this is not json", {});

    expect(res.status).toBe(503);
  });

  it("answers 429 when the rate limiter rejects the request", async () => {
    const run = vi.fn<AiRun>(() => Promise.resolve({ response: "ok" }));
    const res = await post(createBody("Anything?"), {
      AI: createAi(run),
      CHAT_RATE_LIMIT: createRateLimit(false),
    });

    expect(res.status).toBe(429);
    // The point of rejecting early is not spending an inference call.
    expect(run).not.toHaveBeenCalled();
  });

  it("answers when the rate limiter allows the request", async () => {
    const res = await post(createBody("Anything?"), {
      AI: createAi(() => Promise.resolve({ response: "ok" })),
      CHAT_RATE_LIMIT: createRateLimit(true),
    });

    expect(res.status).toBe(200);
  });

  it("rejects a conversation that does not end with a user message", async () => {
    const res = await post(
      JSON.stringify({
        messages: [{ role: "assistant", content: "I answered first." }],
        context: [],
      }),
      { AI: createAi(() => Promise.resolve({ response: "ok" })) }
    );

    expect(res.status).toBe(400);
  });

  it("rejects a message past the character cap", async () => {
    const res = await post(createBody("x".repeat(2001)), {
      AI: createAi(() => Promise.resolve({ response: "ok" })),
    });

    expect(res.status).toBe(400);
  });

  it("rejects more context events than the cap allows", async () => {
    const tooMany = Array.from({ length: 41 }, () => CONTEXT[0]).filter(
      (event): event is ChatContextEvent => event !== undefined
    );
    const res = await post(createBody("Anything?", tooMany), {
      AI: createAi(() => Promise.resolve({ response: "ok" })),
    });

    expect(res.status).toBe(400);
  });

  describe("resolveRateLimitKey", () => {
    it("keys on the client IP the edge supplied", () => {
      expect(resolveRateLimitKey("203.0.113.7")).toBe("chat:203.0.113.7");
    });

    it("puts callers with no IP in one shared bucket", () => {
      // The header is absent in local dev and in tests. Giving each such
      // caller its own key would hand every one of them an unlimited bucket,
      // so they share a single strict one instead.
      expect(resolveRateLimitKey(undefined)).toBe("chat:unknown-origin");
      expect(resolveRateLimitKey("")).toBe("chat:unknown-origin");
    });
  });

  it("fails loudly when the model returns no text", async () => {
    const res = await post(createBody("Anything?"), {
      AI: createAi(() => Promise.resolve({ response: "   " })),
    });

    // No handler is installed in this harness, so Hono surfaces the throw as
    // a 500 -- the point is that an empty reply is never passed off as one.
    expect(res.status).toBe(500);
  });
});
