import { CHAT_LIMITS, ChatResponseSchema } from "@repo/types/chat";
import type { ChatMessage, ChatResponse } from "@repo/types/chat";
import { useCallback, useEffect, useRef, useState } from "react";

import type { WorldEvent } from "~/features/rehoboam/engine/types";
import { apiUrl } from "~/shared/utils/api-base";

import { buildChatContext } from "./build-chat-context";

const CHAT_ENDPOINT = apiUrl("/api/chat");

type ConsoleTurn = Readonly<{
  id: string;
  role: ChatMessage["role"];
  content: string;
  mode: ChatResponse["mode"] | null;
}>;

/**
 * Messages the worker is sent, oldest first.
 *
 * Only the tail fits: the contract caps history, and the cap exists because
 * the whole thing is re-sent with every question. Dropping the oldest turns is
 * the honest trade -- the console is a glance at the ring, not a conversation
 * with a memory.
 */
const toRequestMessages = (
  turns: readonly ConsoleTurn[]
): readonly ChatMessage[] =>
  turns.slice(-CHAT_LIMITS.messageCount).map((turn) => ({
    role: turn.role,
    content: turn.content,
  }));

const readErrorMessage = async (response: Response): Promise<string | null> => {
  try {
    const payload: unknown = await response.json();

    if (typeof payload !== "object" || payload === null) {
      return null;
    }

    const message = (payload as Record<string, unknown>).error;

    return typeof message === "string" ? message : null;
  } catch {
    return null;
  }
};

/**
 * `503` and `429` are the two the operator can do something about, so they
 * keep the worker's own wording: one says the deployment has no Workers AI
 * binding, the other says to wait. Everything else is collapsed, because a
 * raw status code in a chat bubble helps nobody.
 */
const describeFailure = (status: number, message: string | null): string => {
  if (status === 503 || status === 429) {
    return message ?? "The console is unavailable right now.";
  }

  if (status === 400) {
    return "That question could not be sent. It may be too long.";
  }

  return `The console failed to answer (${String(status)}).`;
};

type ChatSession = Readonly<{
  turns: readonly ConsoleTurn[];
  isSending: boolean;
  error: string | null;
  ask: (question: string, events: readonly WorldEvent[]) => Promise<void>;
  clear: () => void;
}>;

type UseChatOptions = Readonly<{
  onReply?: (reply: string) => void;
}>;

const useChat = ({ onReply }: UseChatOptions = {}): ChatSession => {
  const [turns, setTurns] = useState<readonly ConsoleTurn[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextTurnIdRef = useRef(0);
  // Held in a ref, and assigned in an effect rather than during render, so a
  // caller passing an inline arrow does not make `ask` a new function on every
  // render -- it is a dependency of the submit handler.
  const onReplyRef = useRef(onReply);

  useEffect(() => {
    onReplyRef.current = onReply;
  }, [onReply]);

  const takeTurnId = useCallback((): string => {
    nextTurnIdRef.current += 1;

    return `turn-${String(nextTurnIdRef.current)}`;
  }, []);

  const clear = useCallback(() => {
    setTurns([]);
    setError(null);
  }, []);

  const ask = useCallback(
    async (question: string, events: readonly WorldEvent[]) => {
      const trimmed = question.trim().slice(0, CHAT_LIMITS.messageChars);

      if (trimmed === "") {
        return;
      }

      const userTurn: ConsoleTurn = {
        id: takeTurnId(),
        role: "user",
        content: trimmed,
        mode: null,
      };

      // The request body is built from the turns plus this one rather than
      // from state, because the state update has not landed yet.
      const history = [...turns, userTurn];

      setTurns(history);
      setError(null);
      setIsSending(true);

      try {
        const response = await fetch(CHAT_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: toRequestMessages(history),
            context: buildChatContext(events),
          }),
        });

        if (!response.ok) {
          setError(
            describeFailure(response.status, await readErrorMessage(response))
          );

          return;
        }

        const parsed = ChatResponseSchema.safeParse(await response.json());

        if (!parsed.success) {
          setError("The console returned a reply this app cannot read.");

          return;
        }

        setTurns([
          ...history,
          {
            id: takeTurnId(),
            role: "assistant",
            content: parsed.data.reply,
            mode: parsed.data.mode,
          },
        ]);
        onReplyRef.current?.(parsed.data.reply);
      } catch {
        setError("The console could not be reached.");
      } finally {
        setIsSending(false);
      }
    },
    [takeTurnId, turns]
  );

  return { turns, isSending, error, ask, clear };
};

export { describeFailure, toRequestMessages, useChat };
export type { ConsoleTurn };
