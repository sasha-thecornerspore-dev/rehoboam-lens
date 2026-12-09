import { readFinalTranscript } from "~/features/console/speech-recognition";
import type {
  VoiceResult,
  VoiceResultEvent,
} from "~/features/console/speech-recognition";

const result = (transcript: string, isFinal: boolean): VoiceResult => ({
  isFinal,
  length: 1,
  item: (index) => (index === 0 ? { transcript } : undefined),
});

const event = (
  resultIndex: number,
  results: readonly VoiceResult[]
): VoiceResultEvent => ({
  resultIndex,
  results: {
    length: results.length,
    item: (index) => results[index],
  },
});

describe("readFinalTranscript", () => {
  it("returns the final alternative", () => {
    expect(
      readFinalTranscript(event(0, [result("how many events", true)]))
    ).toBe("how many events");
  });

  it("ignores interim results", () => {
    // Interim text changes while the speaker is still talking, and sending a
    // half-heard question costs an inference call.
    expect(readFinalTranscript(event(0, [result("how ma", false)]))).toBe("");
  });

  it("skips results before resultIndex", () => {
    // The event carries the whole list every time it fires, so starting at
    // resultIndex is what stops an earlier phrase being appended twice.
    expect(
      readFinalTranscript(
        event(1, [result("first phrase", true), result("second phrase", true)])
      )
    ).toBe("second phrase");
  });

  it("joins several final results from resultIndex onwards", () => {
    expect(
      readFinalTranscript(
        event(0, [result("how many ", true), result("events", true)])
      )
    ).toBe("how many events");
  });

  it("returns an empty string when the list is empty", () => {
    expect(readFinalTranscript(event(0, []))).toBe("");
  });

  it("survives a result that reports a length but hands back nothing", () => {
    const empty: VoiceResult = {
      isFinal: true,
      length: 1,
      item: () => undefined,
    };

    expect(readFinalTranscript(event(0, [empty]))).toBe("");
  });
});
