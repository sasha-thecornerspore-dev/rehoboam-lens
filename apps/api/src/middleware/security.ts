import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";

/**
 * Origins allowed to call this API cross-origin.
 *
 * Upstream listed its own production host here. A fork that keeps that entry
 * grants someone else's domain read access to this API, so it is gone.
 *
 * Only the local dev server is listed. In the intended deployment the UI and
 * the API sit behind one hostname (the Pages project and a `/api/*` route on
 * the same zone), which is same-origin and needs no CORS entry at all. Add a
 * production origin here only if you serve the UI from a different host than
 * the API.
 */
const ALLOWED_ORIGINS = [
  "http://localhost:3000",
  // The Pages project this fork deploys the UI to. It is a different host
  // from the worker, so the browser preflights every call and needs this.
  // Only the production hostname is listed: Pages gives each preview
  // deployment its own subdomain, and matching those would mean accepting a
  // pattern rather than an exact origin.
  "https://rehoboam-lens.pages.dev",
  // The custom domain the UI is served from -- a Pages custom domain on this
  // account's thecornerspore.dev zone. The worker answers on
  // api.thecornerspore.dev, a different host, so this call is preflighted too.
  "https://rehoboam.thecornerspore.dev",
];

// POST is here for `/api/chat`, which takes a JSON body; the other routes are
// read-only. `Content-Type` has to be allowed with it, because a JSON body
// makes the request non-simple and the browser preflights it.
const corsMiddleware = cors({
  origin: ALLOWED_ORIGINS,
  allowMethods: ["GET", "POST", "OPTIONS"],
  allowHeaders: ["Content-Type"],
  exposeHeaders: ["X-Request-Id"],
});

const secureHeadersMiddleware = secureHeaders();

export { corsMiddleware, secureHeadersMiddleware };
