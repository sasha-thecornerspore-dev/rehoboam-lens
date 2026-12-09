import {
  describeFailure,
  toRequestMessages,
} from "~/features/console/use-chat";
import type { ConsoleTurn } from "~/features/console/use-chat";
import { describeVoiceError } from "~/features/console/use-voice";

const turn = (index: number, role: ConsoleTurn["role"]): ConsoleTurn => ({
  id: `turn-${String(index)}`,
  role,
  content: `message ${String(index)}`,
  mode: null,
});

describe("console wire helpers", () => {
  describe("toRequestMessages", () => {
    it("strips display-only fields from each turn", () => {
      expect(
        toRequestMessages([
          { id: "turn-1", role: "user", content: "hello", mode: null },
          {
            id: "turn-2",
            role: "assistant",
            content: "hi",
            mode: "offline",
          },
        ])
      ).toStrictEqual([
        { role: "user", content: "hello" },
        { role: "assistant", content: "hi" },
      ]);
    });

    it("keeps only the newest turns the contract allows", () => {
      const turns = Array.from({ length: 20 }, (_, index) =>
        turn(index, index % 2 === 0 ? "user" : "assistant")
      );
      const messages = toRequestMessages(turns);

      expect(messages).toHaveLength(12);
      // The tail, not the head: the whole history is re-sent with every
      // question, so the oldest turns are the ones that go.
      expect(messages[0]?.content).toBe("message 8");
      expect(messages.at(-1)?.content).toBe("message 19");
    });

    it("returns nothing for an empty transcript", () => {
      expect(toRequestMessages([])).toStrictEqual([]);
    });
  });

  describe("describeFailure", () => {
    it("keeps the worker's wording for an unconfigured deployment", () => {
      expect(describeFailure(503, "Chat is not configured.")).toBe(
        "Chat is not configured."
      );
    });

    it("keeps the worker's wording when rate limited", () => {
      expect(describeFailure(429, "Wait a minute.")).toBe("Wait a minute.");
    });

    it("falls back when the worker sent no message", () => {
      expect(describeFailure(503, null)).toBe(
        "The console is unavailable right now."
      );
    });

    it("explains a rejected request without showing the status", () => {
      expect(describeFailure(400, null)).toBe(
        "That question could not be sent. It may be too long."
      );
    });

    it("collapses every other status", () => {
      expect(describeFailure(500, "Internal Server Error")).toBe(
        "The console failed to answer (500)."
      );
    });
  });

  describe("describeVoiceError", () => {
    it("explains how to undo a denied microphone", () => {
      expect(describeVoiceError("not-allowed")).toContain("site settings");
    });

    it("reads silence as a prompt rather than a failure", () => {
      expect(describeVoiceError("no-speech")).toBe(
        "Nothing was heard. Try again."
      );
    });

    it("names an unmapped code instead of swallowing it", () => {
      expect(describeVoiceError("aborted")).toBe(
        "Speech recognition failed (aborted)."
      );
    });
  });
});
