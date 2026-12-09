import type { Logger } from "@repo/logger";

/**
 * The bindings `/api/chat` needs, declared optional on purpose.
 *
 * `wrangler types` generates `Env` from `wrangler.jsonc` with every binding
 * required, which would make the route's `=== undefined` guards impossible
 * comparisons -- and `typescript/no-unnecessary-condition` rejects those. A
 * worker running without a Workers AI binding is a real configuration, not a
 * hypothetical: a fork that has not enabled Workers AI on its account should
 * get a clean 503 from `/api/chat` rather than a crash, and the rest of the
 * API should keep working. `readChatBindings` widens `Env` to this type so the
 * guards have something to guard.
 */
type ChatBindings = Readonly<{
  AI?: Ai;
  CHAT_RATE_LIMIT?: RateLimit;
}>;

type AppEnv = {
  Bindings: Env;
  Variables: {
    logger: Logger;
    requestId: string;
  };
};

const readChatBindings = (env: AppEnv["Bindings"]): ChatBindings => env;

export { readChatBindings };
export type { AppEnv };
