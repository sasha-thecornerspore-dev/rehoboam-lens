import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent, SubmitEventHandler } from "react";

import type { WorldEvent } from "~/features/rehoboam/engine/types";

import { useChat } from "./use-chat";
import type { ConsoleTurn } from "./use-chat";
import { useSpeech, useVoiceInput } from "./use-voice";

import "./console-panel.css";

const INPUT_ID = "rehoboam-console-input";

const ROLE_LABELS: Record<ConsoleTurn["role"], string> = {
  assistant: "Console",
  user: "You",
};

/**
 * `offline` is surfaced, `model` is not.
 *
 * A reply from the dev stub's deterministic summariser must not read as
 * inference, so it is labelled. A reply from the model needs no badge: that is
 * the expected case, and the standing disclaimer in the scene already says
 * events are machine-parsed.
 */
const describeMode = (turn: ConsoleTurn): string | null =>
  turn.mode === "offline" ? "offline — no language model" : null;

type ConsolePanelProps = Readonly<{
  events: readonly WorldEvent[];
}>;

const ConsolePanel = ({ events }: ConsolePanelProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const transcriptRef = useRef<HTMLDivElement | null>(null);
  const speech = useSpeech();
  const chat = useChat({ onReply: speech.speak });
  const { ask } = chat;

  const submit = useCallback(
    (question: string) => {
      setDraft("");
      void ask(question, events);
    },
    [ask, events]
  );

  const voice = useVoiceInput({ onTranscript: submit });

  // Push-to-talk sends the moment the phrase lands, so the newest turn has to
  // come into view without the operator reaching for the mouse.
  useEffect(() => {
    const transcript = transcriptRef.current;

    if (transcript !== null) {
      transcript.scrollTop = transcript.scrollHeight;
    }
  }, [chat.turns]);

  const handleSubmit = useCallback<SubmitEventHandler<HTMLFormElement>>(
    (event) => {
      event.preventDefault();
      submit(draft);
    },
    [draft, submit]
  );

  const handleDraftChange = useCallback(
    (event: ChangeEvent<HTMLTextAreaElement>) => {
      setDraft(event.target.value);
    },
    []
  );

  const toggleListening = useCallback(() => {
    if (voice.isListening) {
      voice.stop();

      return;
    }

    voice.start();
  }, [voice]);

  const toggleSpeech = useCallback(() => {
    speech.setIsEnabled(!speech.isEnabled);
  }, [speech]);

  const open = useCallback(() => {
    setIsOpen(true);
  }, []);

  const close = useCallback(() => {
    voice.stop();
    speech.cancel();
    setIsOpen(false);
  }, [speech, voice]);

  if (!isOpen) {
    return (
      <button className="console-panel__launch" onClick={open} type="button">
        Ask the console
      </button>
    );
  }

  return (
    <section aria-label="Rehoboam console" className="console-panel">
      <header className="console-panel__header">
        <h2 className="console-panel__title">Console</h2>
        <div className="console-panel__actions">
          {speech.isSupported ? (
            <button
              aria-pressed={speech.isEnabled}
              className="console-panel__chip"
              onClick={toggleSpeech}
              type="button"
            >
              {speech.isEnabled ? "Voice on" : "Voice off"}
            </button>
          ) : null}
          <button
            className="console-panel__chip"
            disabled={chat.turns.length === 0}
            onClick={chat.clear}
            type="button"
          >
            Clear
          </button>
          <button
            aria-label="Close console"
            className="console-panel__chip"
            onClick={close}
            type="button"
          >
            Close
          </button>
        </div>
      </header>

      <div
        aria-live="polite"
        className="console-panel__transcript"
        ref={transcriptRef}
        role="log"
      >
        {chat.turns.length === 0 ? (
          <p className="console-panel__hint">
            {events.length === 0
              ? "The ring is empty. Load a feed, then ask about it."
              : `Reading ${String(events.length)} events on the ring. Ask about counts, severity, locations or the latest entry.`}
          </p>
        ) : (
          chat.turns.map((turn) => {
            const mode = describeMode(turn);

            return (
              <p
                className={`console-panel__turn console-panel__turn--${turn.role}`}
                key={turn.id}
              >
                <span className="console-panel__role">
                  {ROLE_LABELS[turn.role]}
                </span>
                {turn.content}
                {mode === null ? null : (
                  <span className="console-panel__mode">{mode}</span>
                )}
              </p>
            );
          })
        )}
        {chat.isSending ? (
          <p className="console-panel__hint">Thinking...</p>
        ) : null}
      </div>

      {chat.error === null ? null : (
        <p className="console-panel__error" role="alert">
          {chat.error}
        </p>
      )}
      {voice.error === null ? null : (
        <p className="console-panel__error" role="alert">
          {voice.error}
        </p>
      )}

      <form className="console-panel__form" onSubmit={handleSubmit}>
        <label className="visually-hidden" htmlFor={INPUT_ID}>
          Ask the console about the events on the ring
        </label>
        <textarea
          className="console-panel__input"
          id={INPUT_ID}
          onChange={handleDraftChange}
          placeholder="What is the ring showing?"
          rows={2}
          value={draft}
        />
        <div className="console-panel__controls">
          {voice.isSupported ? (
            <button
              aria-pressed={voice.isListening}
              className="console-panel__chip"
              onClick={toggleListening}
              type="button"
            >
              {voice.isListening ? "Listening..." : "Speak"}
            </button>
          ) : (
            <span className="console-panel__hint">
              This browser has no speech recognition.
            </span>
          )}
          <button
            className="console-panel__chip"
            disabled={chat.isSending || draft.trim() === ""}
            type="submit"
          >
            Send
          </button>
        </div>
      </form>
    </section>
  );
};

export { ConsolePanel };
