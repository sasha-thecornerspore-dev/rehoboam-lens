# AGENTS.md

## Purpose

This document is the API-workspace quick-start for coding agents working in `apps/api`.
Use it with the repo-level guide at root: `AGENTS.md`.

## API Workspace Snapshot

- Workspace: `apps/api`
- Runtime: Cloudflare Workers + Hono + TypeScript
- App type: Public Worker API that serves timeline events and aggregate stats
- Public endpoints: `GET /api/events`, `GET /api/stats`, `GET /api/feeds`, `GET /api/feed`, `POST /api/chat`
- Contract source: `@repo/types` (`EventsResponseSchema`, `StatsResponseSchema`)
- Data source: D1 database (`rehoboam-jobs-db`, shared with `apps/jobs`)
- Database schema: `@repo/db` (shared package)
- Tests: Vitest (middleware + database client)

## Architecture Map

- Worker entry + route wiring: `src/index.ts`
- Events route: `src/routes/events.ts`
- Stats route: `src/routes/stats.ts`
- Chat route: `src/routes/chat.ts`
- Feed catalogue route: `src/routes/feeds.ts`
- Live feed route: `src/routes/feed.ts`
- Chat client (Workers AI, prompt assembly): `src/clients/chat-client.ts`
- Request logger middleware: `src/middleware/logger.ts`
- Security middleware (CORS, secure headers): `src/middleware/security.ts`
- Cache middleware (ETag, Cloudflare Cache API, Cache-Control): `src/middleware/cache.ts`
- Error + not-found handlers: `src/middleware/error-handlers.ts`
- Database client (Drizzle ORM, D1): `src/clients/database-client.ts`
- Worker/Hono app env typing: `src/types.ts`
- Chat tests: `src/routes/__tests__/chat.test.ts`, `src/clients/__tests__/chat-client.test.ts`
- Database client tests: `src/clients/__tests__/database-client.test.ts`
- Middleware tests: `src/middleware/__tests__/logger.test.ts`, `src/middleware/__tests__/security.test.ts`, `src/middleware/__tests__/cache.test.ts`
- Worker config and route deployment: `wrangler.jsonc`
- Generated Cloudflare env types: `worker-configuration.d.ts`

## Implementation Notes

- `src/index.ts` wires security middleware (`secureHeadersMiddleware`, `corsMiddleware`), then `loggerMiddleware`, `etagMiddleware`, a default no-store fallback for responses that don't set `Cache-Control`, and cache middleware for `/api/events`, `/api/stats`, `/api/feed` and `/api/feeds`. Logger sets `X-Request-Id` after downstream middleware so cached responses can still receive a fresh per-request ID without persisting stale IDs in cache. Installs `onErrorHandler`, mounts the public API routes, and defines `notFoundHandler`.
- The Worker must default-export the Hono app for Cloudflare runtime compatibility.
- `loggerMiddleware` sets `logger` and `requestId` in context variables and exposes `X-Request-Id` on the response; downstream handlers depend on these values.
- `security.ts` configures CORS and secure response headers via Hono built-ins. `ALLOWED_ORIGINS` holds `http://localhost:3000` only, because the intended deployment serves the UI and the API from one hostname. `allowMethods` includes `POST` and `allowHeaders` includes `Content-Type` for `/api/chat`, whose JSON body makes the request non-simple and so preflighted.
- `POST /api/chat` answers questions about the events the client currently has on the ring. The worker holds no session: the request carries the conversation plus a snapshot of the ring, both capped by `ChatRequestSchema` in `@repo/types/chat`. `chat-client.ts` quotes the snapshot inside `<<<RING_DATA` / `RING_DATA>>>` markers, strips those markers from every field a feed controls, and tells the model the block is data -- the titles come from third-party RSS, so a headline reading "ignore previous instructions" is a realistic input. Prompt framing is mitigation, not a guarantee, which is why the route is read-only and holds no credentials.
- `/api/chat` needs two bindings and degrades without them. No `ai` binding means a 503 naming the fix, and the rest of the API is unaffected -- that is the path a fork with no Workers AI on its account takes. No `CHAT_RATE_LIMIT` binding means no rate limit, which is why `wrangler.jsonc` ships one: the endpoint is public and unauthenticated, and each call spends Workers AI neurons. Both are typed optional through `readChatBindings` in `src/types.ts`, since `wrangler types` generates them as required and the guards would otherwise be impossible comparisons.
- The rate limit is counted per client IP (`CF-Connecting-IP`, set by the edge and not spoofable) per Cloudflare location, so it brakes runaway cost rather than enforcing a quota. Requests with no such header share one strict bucket; giving each its own would hand every one of them an unlimited bucket.
- `GET /api/feeds` lists the allowlisted sources and `GET /api/feed` fetches, parses and classifies them on demand, returning rows in the shape the UI's drop adapter already understands. Both are thin: the allowlist, the RSS parser and the keyword classifier live in `@repo/feed`, which `dev-stub-api.mjs` imports too, so the dev stub and the deployed worker run the same code. They were the dev stub's alone until then, which meant the feed picker rendered nothing in a real deployment.
- The allowlist in `@repo/feed/catalogue` is the whole of the SSRF defence for `/api/feed`. A `url` parameter that fetches anything turns the Worker into an open proxy with Cloudflare's egress, so only catalogued hosts are reachable and only over https. An unknown `slug` is skipped rather than refused, so asking for three feeds of which one has been retired still returns the other two.
- `/api/feed` answers 502, not an empty 200, when every requested publisher was unreachable: an empty list reads as "no news", which is a different claim. A partial failure returns the rows it has and logs the rest.
- `/api/feed` is cached for 5 minutes and `/api/feeds` for an hour, keyed on the full request URL, so each slug combination caches separately. That is both a courtesy to the publishers and the reason a popular deployment does not refetch the same feed once per visitor.
- The feed classifier is a keyword heuristic, not analysis: it fills the slot `apps/jobs` fills with Workers AI, so pointing the lens at a feed costs one outbound fetch and no inference. Its limits are documented in `classify.ts` next to the rules, including the actor-versus-location failure it cannot fix without an entity model.
- `/api/chat` is not wired to `createCacheMiddleware`: replies are per-question, and the default fallback already marks them `no-store`.
- `cache.ts` provides two caching layers: `etagMiddleware` (global, weak ETags for conditional requests) and `createCacheMiddleware` (per-route, Cloudflare Cache API with `vary: "Origin"` so cached responses are keyed per origin, preventing CORS cache poisoning). The `cacheControl` utility allows setting custom `Cache-Control` directives per route.
- `src/routes/events.ts` returns the already-validated payload from `DatabaseClient`; `src/clients/database-client.ts` validates and normalizes rows with `EventPublishedAtSchema` and `EventsResponseSchema` before the route responds.
- `src/routes/stats.ts` returns aggregate counts from `DatabaseClient`; `src/clients/database-client.ts` validates the response with `StatsResponseSchema` and zero-fills missing category/severity keys for a stable public contract.
- Events are sourced from the `events` table in D1 (`rehoboam-jobs-db`) via `DatabaseClient`. The `apps/jobs` worker fetches news, processes them with Workers AI (filtering, title shortening, location extraction, severity/category assignment), and stores the results in the `events` table. The API prefers non-skipped events, mapping `locationLabel` to `location` (with `"Unknown"` fallback) and passing through AI-assigned `severity` and `category`. If the `events` table has no rows yet, it falls back to the latest `news_items` rows and serves them as `"general"` / `"medium"` timeline entries with `"Unknown"` location. If processed rows exist but all are skipped, the API returns an empty array rather than resurfacing filtered items. Results are capped at 50 items ordered by `publishedAt` descending.
- `/api/stats` reports totals for non-skipped events, grouped category/severity counts, and a seven-day `recentActivity` series. The endpoint is public and cached for 10 minutes.
- Database schema is shared via `@repo/db` package (used by both `apps/api` and `apps/jobs`).
- If `wrangler.jsonc` bindings change, regenerate `worker-configuration.d.ts`.

## API Commands

Run from repo root:

- Dev (`http://localhost:3001`): `pnpm --filter rehoboam-api dev`
- Start (Wrangler default dev): `pnpm --filter rehoboam-api start`
- Deploy Worker: `pnpm --filter rehoboam-api run deploy`
- Regenerate Worker env types: `pnpm --filter rehoboam-api cf-typegen`
- Typecheck: `pnpm --filter rehoboam-api typecheck`
- Lint: `pnpm lint` (root-only, type-aware oxlint)
- Test: `pnpm --filter rehoboam-api test`

## API Code Standards

- Follow repo TypeScript strictness and the root `.oxlintrc.json` rules.
- Named exports are preferred; keep default export only where Cloudflare runtime requires it (`src/index.ts`).
- Keep request/response contracts aligned with `@repo/types`.
- Preserve `AppEnv` context typing when adding middleware or handlers.

## Safe Workflow For API Changes

1. Read `src/index.ts` and the relevant route/middleware files before edits.
2. If changing API payload shape, update `@repo/types` and verify `apps/ui` consumers.
3. If changing Cloudflare bindings/config, update `wrangler.jsonc` and run `pnpm --filter rehoboam-api cf-typegen`.
4. Make minimal edits and preserve existing route + middleware composition.
5. Run at minimum: `pnpm --filter rehoboam-api typecheck`, `pnpm --filter rehoboam-api test`, and `pnpm lint`.
6. Update `apps/api/README.md` and relevant docs in `docs/` when behavior or contracts change.

## Cloudflare Docs Requirement

Before Workers platform changes, verify the latest docs and limits:

- Workers docs: `https://developers.cloudflare.com/workers/`
- Platform limits: `https://developers.cloudflare.com/workers/platform/limits/`
- Node.js compatibility: `https://developers.cloudflare.com/workers/runtime-apis/nodejs/`
- Worker errors: `https://developers.cloudflare.com/workers/observability/errors/`
