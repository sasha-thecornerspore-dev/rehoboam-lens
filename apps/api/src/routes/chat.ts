import { ChatRequestSchema } from "@repo/types/chat";
import type { ChatResponse } from "@repo/types/chat";
import { Hono } from "hono";

import { ChatClient } from "~/clients/chat-client";
import { readChatBindings } from "~/types";
import type { AppEnv } from "~/types";

/**
 * Requests that share a rate-limit bucket when the caller's IP is unknown.
 *
 * `CF-Connecting-IP` is set by Cloudflare's edge and cannot be spoofed by the
 * client, so it is the right key in production. It is absent in local dev and
 * in unit tests, and falling back to "no key" would be worse than useless --
 * every caller would then get their own unlimited bucket. They share one
 * instead, which is strict rather than permissive.
 */
const SHARED_RATE_LIMIT_KEY = "chat:unknown-origin";

const resolveRateLimitKey = (header: string | undefined): string =>
  header === undefined || header === ""
    ? SHARED_RATE_LIMIT_KEY
    : `chat:${header}`;

const chat = new Hono<AppEnv>().post("/", async (c) => {
  const logger = c.get("logger");
  const bindings = readChatBindings(c.env);

  // Checked before the body is read: an unconfigured worker should not spend
  // anything parsing a request it cannot answer.
  if (bindings.AI === undefined) {
    logger.warn("chat requested but no Workers AI binding is configured");

    return c.json(
      {
        error:
          "Chat is not configured on this deployment. Add an `ai` binding to apps/api/wrangler.jsonc and redeploy.",
      },
      503
    );
  }

  if (bindings.CHAT_RATE_LIMIT !== undefined) {
    const key = resolveRateLimitKey(c.req.header("CF-Connecting-IP"));
    const { success } = await bindings.CHAT_RATE_LIMIT.limit({ key });

    if (!success) {
      logger.warn("chat rate limit exceeded");

      return c.json({ error: "Too many requests. Wait a minute." }, 429);
    }
  }

  const parsed = ChatRequestSchema.safeParse(await c.req.json());

  if (!parsed.success) {
    return c.json(
      { error: "Invalid request", issues: parsed.error.issues },
      400
    );
  }

  const client = new ChatClient(bindings.AI, logger);
  const answer = await client.answer(parsed.data.messages, parsed.data.context);

  logger.debug("returning chat reply", {
    messageCount: parsed.data.messages.length,
    groundedEventCount: parsed.data.context.length,
  });

  const body: ChatResponse = {
    reply: answer.reply,
    mode: "model",
    model: answer.model,
    groundedEventCount: parsed.data.context.length,
  };

  return c.json(body);
});

export { chat, resolveRateLimitKey };
