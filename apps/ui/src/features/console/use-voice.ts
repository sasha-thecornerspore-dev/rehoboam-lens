import { useCallback, useEffect, useRef, useState } from "react";

import {
  readFinalTranscript,
  readVoiceRecognitionCtor,
} from "./speech-recognition";
import type { VoiceRecognition } from "./speech-recognition";

/**
 * Read once, at import time, rather than during render.
 *
 * Whether this browser implements the API cannot change while the page is
 * open, and reading a mutable global inside a component body is exactly what
 * the React Compiler purity rules exist to stop.
 */
const VOICE_RECOGNITION_CTOR = readVoiceRecognitionCtor();
const HAS_SPEECH_SYNTHESIS = "speechSynthesis" in globalThis;

const RECOGNITION_LANG = "en-US";

/**
 * `error` codes from the spec, mapped to something a person can act on.
 *
 * `no-speech` fires on a silent timeout and is the common case, so it reads as
 * a prompt rather than a failure.
 */
const VOICE_ERROR_MESSAGES: Record<string, string> = {
  "audio-capture": "No microphone was found.",
  "no-speech": "Nothing was heard. Try again.",
  "not-allowed":
    "Microphone access was denied. Allow it in the browser's site settings.",
  network: "Speech recognition could not reach its service.",
  "service-not-allowed":
    "The browser blocked speech recognition. A secure origin is required.",
};

const describeVoiceError = (code: string): string =>
  VOICE_ERROR_MESSAGES[code] ?? `Speech recognition failed (${code}).`;

type VoiceInput = Readonly<{
  isSupported: boolean;
  isListening: boolean;
  error: string | null;
  start: () => void;
  stop: () => void;
}>;

type UseVoiceInputOptions = Readonly<{
  onTranscript: (transcript: string) => void;
}>;

/**
 * Push-to-talk dictation into the console's input.
 *
 * One recognition object per utterance: Chromium's implementation does not
 * reliably restart a stopped instance, and a fresh one is cheap. The callback
 * is held in a ref so a caller passing an inline arrow does not tear down and
 * rebuild the listener on every render.
 */
const useVoiceInput = ({ onTranscript }: UseVoiceInputOptions): VoiceInput => {
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<VoiceRecognition | null>(null);
  const onTranscriptRef = useRef(onTranscript);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  useEffect(
    () => () => {
      recognitionRef.current?.abort();
      recognitionRef.current = null;
    },
    []
  );

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
  }, []);

  const start = useCallback(() => {
    if (VOICE_RECOGNITION_CTOR === null || recognitionRef.current !== null) {
      return;
    }

    const recognition = new VOICE_RECOGNITION_CTOR();
    recognition.lang = RECOGNITION_LANG;
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = readFinalTranscript(event);

      if (transcript !== "") {
        onTranscriptRef.current(transcript);
      }
    };

    recognition.onerror = (event) => {
      setError(describeVoiceError(event.error));
    };

    // Fires after stop(), after an error, and after a silent timeout, so it is
    // the single place the listening flag is cleared.
    recognition.onend = () => {
      recognitionRef.current = null;
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setError(null);
    setIsListening(true);

    try {
      recognition.start();
    } catch {
      // start() throws synchronously if the browser refuses outright, in which
      // case onend never fires and the flag would stick.
      recognitionRef.current = null;
      setIsListening(false);
      setError("Speech recognition could not start.");
    }
  }, []);

  return {
    isSupported: VOICE_RECOGNITION_CTOR !== null,
    isListening,
    error,
    start,
    stop,
  };
};

type Speech = Readonly<{
  isSupported: boolean;
  isEnabled: boolean;
  setIsEnabled: (next: boolean) => void;
  speak: (text: string) => void;
  cancel: () => void;
}>;

/**
 * Reads replies aloud, off by default.
 *
 * Opt-in is the whole point: a page that starts talking the moment it answers
 * is hostile, and on a shared or public machine it leaks the reply to the
 * room. Nothing is spoken until the operator turns it on.
 */
const useSpeech = (): Speech => {
  const [isEnabled, setIsEnabled] = useState(false);

  const cancel = useCallback(() => {
    if (!HAS_SPEECH_SYNTHESIS) {
      return;
    }

    globalThis.speechSynthesis.cancel();
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (!HAS_SPEECH_SYNTHESIS || !isEnabled || text === "") {
        return;
      }

      // Queued utterances pile up if a reply arrives while the last one is
      // still being read, so the previous one is dropped.
      globalThis.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = RECOGNITION_LANG;
      globalThis.speechSynthesis.speak(utterance);
    },
    [isEnabled]
  );

  const changeIsEnabled = useCallback(
    (next: boolean) => {
      if (!next) {
        cancel();
      }

      setIsEnabled(next);
    },
    [cancel]
  );

  return {
    isSupported: HAS_SPEECH_SYNTHESIS,
    isEnabled,
    setIsEnabled: changeIsEnabled,
    speak,
    cancel,
  };
};

export { describeVoiceError, useSpeech, useVoiceInput };
