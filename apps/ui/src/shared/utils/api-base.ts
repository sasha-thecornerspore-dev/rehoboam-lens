/**
 * Where API calls go.
 *
 * Every call used to be a bare relative path, which worked because dev and
 * the intended deployment both put the UI and the worker on one origin:
 * vite.config.ts proxies /api/* to the local stub, and upstream served both
 * from a single zone with an /api/* route.
 *
 * This fork serves them from two hosts -- the UI on Pages, the worker on
 * api.thecornerspore.dev -- and relative paths there resolve against the Pages origin,
 * which answers every unmatched path with the SPA fallback. The result was a
 * live site whose API calls returned 200 text/html and failed to parse, with
 * nothing in CI able to notice: the e2e suite stubs these routes, so it never
 * exercises a real cross-origin call.
 *
 * `VITE_API_BASE` is baked in at build time. It is left empty in dev so the
 * proxy keeps working, and set in CI to the worker's origin. The worker's
 * CORS allowlist has to name the Pages origin for this to be allowed; see
 * ALLOWED_ORIGINS in apps/api/src/middleware/security.ts.
 *
 * Put both behind one hostname later and this can go back to relative paths:
 * leave VITE_API_BASE unset and the CORS entry becomes unnecessary too.
 */
/**
 * Narrowed at runtime rather than typed through a vite-env.d.ts
 * augmentation. Augmenting vite/client's own ImportMetaEnv needs an
 * `interface` for declaration merging, which the repo's
 * consistent-type-definitions rule forbids; and this way a variable that is
 * unset, empty or somehow not a string all collapse to the same safe
 * fallback of relative paths instead of producing "undefined/api/feeds".
 */
const configured: unknown = import.meta.env.VITE_API_BASE;

const API_BASE =
  typeof configured === "string" && configured !== "" ? configured : "";

const apiUrl = (path: string): string => `${API_BASE}${path}`;

export { apiUrl };
