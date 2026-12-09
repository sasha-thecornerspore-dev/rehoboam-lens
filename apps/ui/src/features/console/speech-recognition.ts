/**
 * Minimal structural types for the Web Speech API's recognition half.
 *
 * The constructor has to be read off `globalThis` at runtime rather than
 * imported: it is still vendor-prefixed in Chromium (`webkitSpeechRecognition`)
 * and missing entirely in Firefox, so nothing can be relied on at build time.
 * Only the members this app touches are declared -- a fuller transcription of
 * the spec would be dead weight that drifts away from the browsers.
 *
 * The result lists are read through `item()` rather than by index. Both are
 * WebIDL collections, so the spec gives them both forms, and `item()` is the
 * one whose return type can honestly admit `undefined`: indexed access on this
 * app's `tsconfig` does not (`noUncheckedIndexedAccess` is off in `apps/ui`),
 * which would quietly type a miss as a value.
 *
 * Recognition also needs a secure context. `http://localhost` counts as one,
 * so local dev works over plain HTTP; a bare LAN IP does not, which is what
 * `REHOBOAM_CERT_DIR` in `vite.config.ts` exists for.
 */
type VoiceAlternative = Readonly<{
  transcript: string;
}>;

type VoiceResult = Readonly<{
  isFinal: boolean;
  length: number;
  item: (index: number) => VoiceAlternative | undefined;
}>;

type VoiceResultList = Readonly<{
  length: number;
  item: (index: number) => VoiceResult | undefined;
}>;

type VoiceResultEvent = Readonly<{
  resultIndex: number;
  results: VoiceResultList;
}>;

type VoiceErrorEvent = Readonly<{
  error: string;
}>;

type VoiceRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: VoiceResultEvent) => void) | null;
  onerror: ((event: VoiceErrorEvent) => void) | null;
  onend: (() => void) | null;
};

type VoiceRecognitionCtor = new () => VoiceRecognition;

const readVoiceRecognitionCtor = (): VoiceRecognitionCtor | null => {
  const scope = globalThis as unknown as Record<string, unknown>;
  const candidate = scope.SpeechRecognition ?? scope.webkitSpeechRecognition;

  return typeof candidate === "function"
    ? (candidate as VoiceRecognitionCtor)
    : null;
};

/**
 * Joins the final alternatives from `resultIndex` onwards.
 *
 * The event carries the whole result list every time, not just what is new,
 * so starting from `resultIndex` is what stops earlier phrases being appended
 * again on each fire. Interim results are skipped: they change as the speaker
 * talks, and sending a half-heard question costs an inference call.
 */
const readFinalTranscript = (event: VoiceResultEvent): string => {
  let transcript = "";

  for (let index = event.resultIndex; index < event.results.length; index++) {
    const result = event.results.item(index);

    if (result === undefined || !result.isFinal) {
      continue;
    }

    transcript += result.item(0)?.transcript ?? "";
  }

  return transcript.trim();
};

export { readFinalTranscript, readVoiceRecognitionCtor };
export type { VoiceRecognition, VoiceResult, VoiceResultEvent };
