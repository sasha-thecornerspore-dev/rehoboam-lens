import { z } from "zod";

import { CategorySchema, SeveritySchema } from "#rehoboam";

/**
 * Hard caps on everything the client sends.
 *
 * `/api/chat` is public and unauthenticated, and every request it accepts
 * costs Workers AI inference. The limits below are the first line of defence:
 * they bound the prompt the worker can be made to build, so a caller cannot
 * turn one request into an arbitrarily expensive one. The rate limiter in
 * `routes/chat.ts` bounds how many requests arrive; these bound how big each
 * one gets.
 */
const CHAT_LIMITS = {
  /** Characters in one message. ~500 words, enough for a real question. */
  messageChars: 2000,
  /** Turns of history. The lens is a glance, not a long conversation. */
  messageCount: 12,
  /** Events the client may send as grounding context. */
  contextEvents: 40,
  /** Characters in one context event's title. */
  contextTitleChars: 200,
} as const;

const ChatRoleSchema = z.enum(["user", "assistant"]);

type ChatRole = z.infer<typeof ChatRoleSchema>;

const ChatMessageSchema = z.object({
  role: ChatRoleSchema,
  content: z.string().min(1).max(CHAT_LIMITS.messageChars),
});

type ChatMessage = z.infer<typeof ChatMessageSchema>;

/**
 * One event as the client currently shows it.
 *
 * The worker holds no session, so the ring's contents arrive with the
 * question. That makes the client the source of this context and therefore
 * untrusted: it is quoted into the prompt as data the model may describe, and
 * `chat-client.ts` is where that framing is enforced.
 */
const ChatContextEventSchema = z.object({
  title: z.string().min(1).max(CHAT_LIMITS.contextTitleChars),
  date: z.iso.date(),
  location: z.string().max(120).nullable(),
  severity: SeveritySchema,
  category: CategorySchema.nullable(),
});

type ChatContextEvent = z.infer<typeof ChatContextEventSchema>;

const ChatRequestSchema = z.object({
  messages: z
    .array(ChatMessageSchema)
    .min(1)
    .max(CHAT_LIMITS.messageCount)
    .refine((messages) => messages.at(-1)?.role === "user", {
      message: "the last message must come from the user",
    }),
  context: z.array(ChatContextEventSchema).max(CHAT_LIMITS.contextEvents),
});

type ChatRequest = z.infer<typeof ChatRequestSchema>;

/**
 * `mode` tells the UI what answered, so it can label the reply instead of
 * passing a canned string off as inference. `offline` is the dev stub's
 * deterministic summariser; `model` is Workers AI.
 */
const ChatResponseSchema = z.object({
  reply: z.string().min(1),
  mode: z.enum(["model", "offline"]),
  model: z.string().nullable(),
  groundedEventCount: z.number().int().nonnegative(),
});

type ChatResponse = z.infer<typeof ChatResponseSchema>;

export {
  CHAT_LIMITS,
  ChatContextEventSchema,
  ChatMessageSchema,
  ChatRequestSchema,
  ChatResponseSchema,
  ChatRoleSchema,
};
export type {
  ChatContextEvent,
  ChatMessage,
  ChatRequest,
  ChatResponse,
  ChatRole,
};
