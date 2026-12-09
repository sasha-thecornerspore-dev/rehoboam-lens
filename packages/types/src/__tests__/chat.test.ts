import { CHAT_LIMITS, ChatRequestSchema, ChatResponseSchema } from "#chat";

const request = (overrides: Record<string, unknown> = {}) => ({
  messages: [{ role: "user", content: "How many events?" }],
  context: [],
  ...overrides,
});

describe("chat contract", () => {
  describe("ChatRequestSchema", () => {
    it("accepts a single user question with no context", () => {
      expect(ChatRequestSchema.safeParse(request()).success).toBe(true);
    });

    it("requires the last message to come from the user", () => {
      // The worker answers the final message. One ending in an assistant turn
      // would have it replying to itself at the caller's expense.
      const parsed = ChatRequestSchema.safeParse(
        request({
          messages: [
            { role: "user", content: "hello" },
            { role: "assistant", content: "hi" },
          ],
        })
      );

      expect(parsed.success).toBe(false);
    });

    it("rejects an empty conversation", () => {
      expect(
        ChatRequestSchema.safeParse(request({ messages: [] })).success
      ).toBe(false);
    });

    it("rejects an empty message", () => {
      expect(
        ChatRequestSchema.safeParse(
          request({ messages: [{ role: "user", content: "" }] })
        ).success
      ).toBe(false);
    });

    it("accepts a message at the character cap and rejects one past it", () => {
      const atCap = "x".repeat(CHAT_LIMITS.messageChars);
      const pastCap = "x".repeat(CHAT_LIMITS.messageChars + 1);

      expect(
        ChatRequestSchema.safeParse(
          request({ messages: [{ role: "user", content: atCap }] })
        ).success
      ).toBe(true);
      expect(
        ChatRequestSchema.safeParse(
          request({ messages: [{ role: "user", content: pastCap }] })
        ).success
      ).toBe(false);
    });

    it("rejects more turns than the history cap", () => {
      const messages = Array.from(
        { length: CHAT_LIMITS.messageCount + 1 },
        () => ({ role: "user", content: "x" })
      );

      expect(ChatRequestSchema.safeParse(request({ messages })).success).toBe(
        false
      );
    });

    it("rejects more context events than the cap", () => {
      const context = Array.from(
        { length: CHAT_LIMITS.contextEvents + 1 },
        () => ({
          title: "Grid instability recorded",
          date: "2026-12-01",
          location: null,
          severity: "high",
          category: null,
        })
      );

      expect(ChatRequestSchema.safeParse(request({ context })).success).toBe(
        false
      );
    });

    it("rejects a context event whose severity is not a known label", () => {
      expect(
        ChatRequestSchema.safeParse(
          request({
            context: [
              {
                title: "Grid instability recorded",
                date: "2026-12-01",
                location: "Oslo",
                severity: "catastrophic",
                category: "economy",
              },
            ],
          })
        ).success
      ).toBe(false);
    });

    it("accepts a context event with no location or category", () => {
      expect(
        ChatRequestSchema.safeParse(
          request({
            context: [
              {
                title: "Grid instability recorded",
                date: "2026-12-01",
                location: null,
                severity: "high",
                category: null,
              },
            ],
          })
        ).success
      ).toBe(true);
    });
  });

  describe("ChatResponseSchema", () => {
    it("accepts a model reply", () => {
      expect(
        ChatResponseSchema.safeParse({
          reply: "One event.",
          mode: "model",
          model: "@cf/meta/llama-3.1-8b-instruct-fast",
          groundedEventCount: 1,
        }).success
      ).toBe(true);
    });

    it("accepts an offline reply with no model name", () => {
      expect(
        ChatResponseSchema.safeParse({
          reply: "One event.",
          mode: "offline",
          model: null,
          groundedEventCount: 1,
        }).success
      ).toBe(true);
    });

    it("rejects an empty reply", () => {
      expect(
        ChatResponseSchema.safeParse({
          reply: "",
          mode: "model",
          model: "m",
          groundedEventCount: 0,
        }).success
      ).toBe(false);
    });

    it("rejects a mode the UI cannot label", () => {
      // The UI labels an offline reply so it does not read as inference. An
      // unknown mode would slip past that.
      expect(
        ChatResponseSchema.safeParse({
          reply: "One event.",
          mode: "guess",
          model: null,
          groundedEventCount: 0,
        }).success
      ).toBe(false);
    });
  });
});
