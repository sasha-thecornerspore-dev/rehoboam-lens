# Rehoboam Codex - Architecture

Real-time animated timeline visualization built with React 19 and Canvas 2D.
Events are rendered as distortions in a polar coordinate system, with overlays
for focused event detail.

This document reflects the implementation currently in this repository and was
verified against source on February 18, 2026. The Tech Stack versions were
updated on September 24, 2026.

## Current Status Snapshot

- Active implementation is V2 under `apps/ui/src/features/rehoboam/**`.
- Active renderer pipeline has four passes: background, rings, divergence,
  sweep.
- `apps/ui/src/features/rehoboam/render/canvas2d/passes/event-contour-pass.ts`
  exists but is not wired into `Renderer2D`.
- The scene loads directly from API endpoint `/api/events` with no client-side
  event persistence (`scene/use-live-events.ts`). It reloads every ten minutes
  while the tab is visible, and an unchanged snapshot keeps its identity so the
  ring is not laid out again.
- `data/event-filter.ts` narrows the live or dropped events before layout, so
  the ring, callout, console and CSV export all see the same set.
- Automated tests are present under `apps/ui/src/tests/rehoboam/**` for data, layout,
  engine, renderer, overlay, and quality behavior.

## Tech Stack

| Layer           | Technology                                              |
| --------------- | ------------------------------------------------------- |
| UI framework    | React 19 (`react`/`react-dom` 19.3.0)                   |
| Build tool      | Vite 8 (`vite` 8.3.0)                                   |
| Language        | TypeScript 7 (strict mode, native `tsc`)                |
| Package manager | pnpm 12 + Turborepo                                     |
| Linting         | oxlint (type-aware via `oxlint-tsgolint`) + knip        |
| Formatting      | oxfmt                                                   |
| Tests           | Vitest 5 (unit) + Playwright 1.63 (e2e screenshot flow) |
| Styling         | CSS custom properties + fluid `clamp()` typography      |

---

## System Architecture

```mermaid
graph TD
    subgraph React["React Layer"]
        App["App"]
        Scene["RehoboamScene"]
        Callout["CalloutOverlay"]
        Panel["EventListPanel"]
    end

    subgraph Engine["Engine Layer"]
        Eng["RehoboamEngine"]
        RAF["RAF Loop"]
        Input["Input / Interaction"]
        Viewport["Viewport State"]
    end

    subgraph Renderer["Canvas 2D Renderer"]
        R2D["Renderer2D"]
        BG["Background Pass"]
        Rings["Rings Pass"]
        Div["Divergence Pass"]
        Sweep["Sweep Pass"]
        PT["Pulse Tracker"]
        CT["Cluster Tracker"]
        Contour["Event Contour Pass (dormant)"]
    end

    subgraph Data["Data Pipeline"]
        Source["API Event Source (/api/events)"]
        Norm["Normalize"]
        Dedup["Dedupe"]
        Boot["Bootstrap"]
    end

    subgraph Layout["Layout"]
        Polar["Polar Coordinates"]
        Angles["Compute Angles"]
        Quality["Quality Tiering"]
    end

    App --> Scene
    Scene --> Eng
    Scene --> Callout
    Scene --> Panel
    Scene --> Angles
    Scene --> Quality

    Eng --> RAF
    Eng --> Input
    Eng --> Viewport
    Eng --> R2D

    R2D --> BG
    R2D --> Rings
    R2D --> Div
    R2D --> Sweep
    R2D --> PT
    R2D --> CT
    R2D -. "not currently called" .-> Contour

    Scene --> Boot
    Boot --> Source
    Source --> Norm
    Norm --> Dedup

    Angles --> Polar
```

---

## Render Pipeline

Every frame, `RehoboamEngine` calls `Renderer2D.render()`. The active pass order
is fixed and all passes draw on the same Canvas 2D context.

```mermaid
flowchart LR
    Frame["Frame Tick"] --> Update["Update Trackers"]
    Update --> P1["1 - Background"]
    P1 --> P2["2 - Rings"]
    P2 --> P3["3 - Divergence"]
    P3 --> P4["4 - Sweep"]

    Update -.- PT["Pulse Tracker"]
    Update -.- CT["Cluster Tracker"]
    PT --> P3
    CT --> P3
```

| #   | Pass           | What it draws                                                                                                                                                                                                                                                                                           |
| --- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Background** | Full scene fill, subtle center ring stroke, and soft core tint                                                                                                                                                                                                                                          |
| 2   | **Rings**      | Seeded concentric rings with deterministic dash templates and per-ring rotation/pulse                                                                                                                                                                                                                   |
| 3   | **Divergence** | Main contour deformation field. Uses theme sample count (220/300/360 by quality tier), event pulses, cluster extensions with outward lift caps and inward notch phases, localized spike-burst envelopes, a core-seam underpaint gradient bridge, and multi-layer mountain lanes with sector smoke halos |
| 4   | **Sweep**      | Scanner arc (6 degrees wide, alpha 0.06). Tracks pointer angle when present, else rotates at theme speed (default 8 degrees/s)                                                                                                                                                                          |

`event-contour-pass.ts` is currently dormant and not invoked by `renderer-2d.ts`.

### Trackers

**Pulse tracker (`divergence-pulse-tracker.ts`)**

- Event revision signature uses: revision time (`updatedAtMs` or `createdAtMs` or `timestampMs`) + `timestampMs` + `severity` + `title` + `category`.
- Emits pulses on new/changed revisions with envelope constants:
  - attack: `120ms`
  - decay: `1400ms`
  - lifetime: `1520ms`
- Keeps at most `64` active pulses; divergence pass renders up to `14` pulses per frame after strength prioritization (with interaction-weight boost).
- Initial non-empty snapshot does not emit pulses by default (`emitInitialPulses` is false).

**Cluster tracker (`divergence-cluster-tracker.ts`)**

- Ambient procedural distortion independent of event updates.
- Default active range is `3-4` clusters (`minActiveClusters=3`, `maxActiveClusters=4`).
- Severity archetype spawn weights are:
  - medium: `52%`
  - high: `34%`
  - critical: `14%`
- Clusters include attack/hold/decay envelopes, drift, flare modulation, and spike sub-shapes.
- RNG is seeded. With default options the seed includes `Date.now()`/`Math.random()`, so behavior is stable within a run but not deterministic across sessions.

---

## Data Flow

### Boot Sequence (API-first)

```mermaid
sequenceDiagram
    participant Scene as RehoboamScene
    participant Src as Event Source
    participant Boot as Bootstrap

    Scene->>Boot: refreshEventsFromSource({ existingEvents: [] })
    Boot->>Src: loadEvents()
    Src-->>Boot: raw events
    Boot->>Boot: runEventPipeline on source snapshot
    Boot-->>Scene: refreshed events
```

Behavior:

- Source refresh failures return the provided existing snapshot unchanged.
- Successful refresh treats the source as authoritative and replaces the
  current snapshot.
- Current scene source is `createApiEventSource("/api/events")`.
- The API also exposes a public `GET /api/stats` endpoint for aggregate counts;
  the current UI boot path does not consume it yet.
- In local development, Vite proxies `/api/*` from the web app to
  `http://localhost:3001`.

### API Event Payload Contract

`apps/api` returns AI-processed event rows with:

- `id` (`string`)
- `date` (`YYYY-MM-DD`)
- `title` (`string`) — AI-shortened, concise title
- `location` (`string`) — AI-extracted location (e.g. `"London, UK"`), or `"Unknown"`
- `severity` (`low | medium | high | critical`) — AI-assigned severity
- `category` (`conflict | politics | climate | health | economy | diplomacy | disaster | science | general`) — AI-assigned category

`runEventPipeline` normalizes this API payload into `WorldEvent[]`.

### API Stats Payload Contract

`apps/api` also exposes `GET /api/stats` for aggregate metrics over non-skipped
events:

- `totals.events` (`number`) — total non-skipped events
- `byCategory` (`Record<Category, number>`) — zero-filled counts for every
  event category
- `bySeverity` (`Record<Severity, number>`) — zero-filled counts for every
  severity
- `recentActivity` (`{ date: YYYY-MM-DD, count: number }[]`) — seven-day
  oldest-to-newest activity series

### Console Contract (POST /api/chat)

`apps/ui/src/features/console` asks questions about the events the ring is
currently showing. The worker holds no session, so each request carries both
halves of the context, and both are capped by `ChatRequestSchema` in
`@repo/types/chat`:

- `messages` (`{ role: "user" | "assistant", content: string }[]`) — the
  conversation, oldest first, at most 12 turns of at most 2000 characters each.
  The last one must come from the user.
- `context` (`{ title, date, location, severity, category }[]`) — the ring
  snapshot, at most 40 events. `location` and `category` are nullable: a
  dropped dataset may carry a category the shared enum does not know, and
  `build-chat-context.ts` maps those to `null` rather than failing the whole
  request.

The reply is `{ reply, mode, model, groundedEventCount }`, where `mode` is
`"model"` (Workers AI) or `"offline"` (the deterministic summariser in
`dev-stub-api.mjs`). The UI labels an `offline` reply so it does not read as
inference.

The snapshot reaches the model inside `<<<RING_DATA` / `RING_DATA>>>`
markers, with those markers stripped from every field a feed controls. Titles
originate in third-party RSS, so a headline carrying instructions is a
realistic input rather than a hypothetical one. Prompt framing is mitigation,
not a guarantee: the endpoint is read-only and holds no credentials, so a
successful injection yields a wrong answer in a chat bubble and nothing more.

Without an `ai` binding the route answers 503 and the rest of the API is
unaffected. Without a `CHAT_RATE_LIMIT` binding there is no rate limit, which
is why `apps/api/wrangler.jsonc` ships one.

### Live Feed Contract (GET /api/feeds, GET /api/feed)

`GET /api/feeds` returns the catalogue the picker renders, `{ slug, label }` per
source and no URLs. The UI renders no picker at all when this 404s, so a
deployment without the feed routes degrades to the D1-backed timeline rather
than showing a dead control.

`GET /api/feed` takes `slug` (comma-separated) or `url`, fetches each source,
parses it and returns rows newest-first:

```ts
type FeedRow = {
  date: string; // ISO 8601
  title: string;
  source: string; // the catalogue label, not the host
  location: string | null;
  severity: Severity;
  link: string;
  description: string; // stripped of markup, capped at 300 chars
};
```

That is deliberately the shape the drag-and-drop adapter already accepts, so a
feed and a dropped file travel the same path into the ring.

`url` is honoured only for hosts already in the catalogue and only over https:
the allowlist is the SSRF boundary, not a convenience. An unknown slug is
skipped, an empty selection falls back to the first feed, and 502 is returned
only when every requested publisher failed.

RSS carries neither severity nor location, so `@repo/feed/classify` supplies
both from a keyword heuristic. This is the same slot `apps/jobs` fills with
Workers AI behind its `AiProcessor` interface; doing it locally keeps the
on-demand route free of per-request inference cost. It is a hint, not
analysis, and `classify.ts` documents where it is wrong.

---

### Normalization and Dedupe Pipeline

`runEventPipeline(input)` behavior:

1. If `input` is already `WorldEvent[]`-like: skip normalize and run dedupe.
2. Otherwise:
   - normalize flexible field names (`title|headline|name`, `timestamp|publishedAt|createdAt|date`, etc.)
   - derive stable `id` using FNV-1a hash over raw ID or normalized fingerprint
   - sort events
   - dedupe in two passes:
     - by exact `id`
     - by semantic key (`title|category|30-minute bucket`)

### WorldEvent Type

```typescript
{
  id: string
  title: string
  timestampMs: number
  severity: "low" | "medium" | "high" | "critical"
  category: string
  summary?: string
  location?: { label: string, latitude: number, longitude: number }
  createdAtMs?: number
  updatedAtMs?: number
}
```

---

## Interaction Flow

```mermaid
flowchart TD
    Cycle["Chronological cycle\n(oldest -> newest)"] --> Active["Resolve activeEventId"]
    Clusters["Renderer snapshot\n(active divergence clusters)"] --> Anchor["Resolve callout anchor angle"]
    Active --> EngSync["engine.setInteraction()"]
    Active --> CalloutTarget["Compose callout event content"]
    Anchor --> CalloutTarget
    CalloutTarget --> Overlay["CalloutOverlay"]
    Overlay -->|cycle complete| NextTarget["Advance to next event in cycle"]
    NextTarget --> Cycle
```

Priority resolution for `activeEventId`:

1. chronological cycle event (`timestampMs` asc, `id` asc tie-breaker)
2. fallback to oldest visible event (`timestampMs` asc, `id` asc)

---

## Scene Composition

`RehoboamScene` is the top-level orchestrator. It owns state and syncs:

- engine state (`setEvents`, `setInteraction`, `setTheme`, `resize`)
- overlay props (`CalloutOverlay`, `EventListPanel`)

```tsx
<main className="rehoboam-scene">
  <div className="rehoboam-scene__layout">
    <section className="rehoboam-scene__instrument">
      <canvas className="rehoboam-scene__canvas" />
      <CalloutOverlay />
    </section>
    <EventListPanel />
  </div>
</main>
```

### Quality Tiering

Resolved by viewport and capability (`hardwareConcurrency`, `deviceMemoryGiB`):

| Tier   | Ring Count | Divergence Samples | Trigger                                                                                     |
| ------ | ---------- | ------------------ | ------------------------------------------------------------------------------------------- |
| Low    | 14         | 220                | `shortestSide <= 520` OR `area <= 340000` OR (constrained device AND `shortestSide <= 700`) |
| Medium | 18         | 300                | `shortestSide <= 780` OR `area <= 520000` OR constrained device                             |
| High   | 22         | 360                | all other cases                                                                             |

Constrained device means CPU cores `<= 4` or memory `<= 4 GiB`.

### Event Layout

Current scene layout choices:

- `computeAngles(..., { distributionMode: "ordered", maxVisibleCount: 48 })`
- `nowMs` anchor is latest event timestamp + `45 minutes`
- marker hit radius is at least `24px`

`compute-angles.ts` also supports:

- `time-window` mapping over a configurable window (default 24h)
- `adaptive` mode (switches to ordered when timestamp span ratio is below 0.35)

When markers exceed `maxVisibleCount`, clustering uses angular buckets of
`TAU / maxVisibleCount`; representative selection is severity desc, timestamp
desc, then id asc.

---

## Engine

The engine bridges React state and imperative RAF rendering.

```text
createRehoboamEngine(options)
  state: events, interaction, theme, viewport
  renderer: RehoboamRenderer (Renderer2D by default)
  rafLoop: monotonic clock + start/stop loop
  API:
    start()
    stop()
    resize(size)
    setEvents(events)
    setInteraction(interaction)
    setTheme(theme)
    destroy()
```

Setter behavior:

- While RAF is running: setters update state used on the next frame.
- While RAF is stopped: setters trigger an immediate snapshot render (`renderSnapshot()`).

### Theme

```typescript
{
  backgroundColor: "#efefed";
  backgroundCoreColor: "#fbfbf9";
  ringColor: "#1f1f1f";
  sweepColor: "#303030";
  ringSeed: "rehoboam-v2-rings";
  ringCount: 22;
  divergenceSampleCount: 360;
  sweepSpeedDegPerSecond: 8;
  divergenceIntensity: 1;
}
```

---

## Overlay System

### CalloutOverlay

Animated active-event callout:

- startup plays a one-time centered boot callout (`IntroCalloutOverlay`) before
  regular event cycling starts
- startup callout supports `?intro-debug=1` (locked visible), while any
  `callout-debug*` query skips intro entirely
- startup callout now mirrors regular callout lifecycle: open, hold, then
  reverse close before advancing to regular event cycling
- V1-style SVG leader with two strokes:
  - connector line: anchor -> label dock point
  - framed polyline near the label edge with a beveled notch
- anchor angle is sourced from active divergence clusters (randomized per cycle)
- two anchor nodes (outer + inner)
- label block placement follows V1 quadrant rules (left/right + top/bottom bands)
- label fields follow V1 block semantics:
  - date/time (`HH.MM.SS`)
  - location/category headline (dynamic size based on length)
  - message/title line
  - add/summary line (fallback `severity / category`)
- animations are `motion`-driven with V1-style staging:
  - line/frame share one dash-offset spring (`-1800 -> 0`) with `1000ms` delay and `1000ms` duration
  - text enters after `2000ms` with spring config (`mass=3`, `stiffness=600`, `damping=100`)
  - overlay auto-closes after `5000ms` and uses reverse values for close
  - active callout target is latched for the full open/close cycle
  - callout anchor angle is picked from active divergence clusters on each cycle
  - after close completes, scene advances to the next chronological event target

### EventListPanel

Event list UI:

- sorted by severity desc, timestamp desc, id asc
- keyboard listbox behavior: arrows, Home/End, Escape
- click or keyboard selection updates `selectedEventId`
- shows cluster suffix when representative item stands for multiple event IDs

---

## Shared Utilities

### Seeded RNG (`apps/ui/src/shared/utils/seeded-rng.ts`)

FNV-1a seed hashing + Mulberry32 PRNG, used by ring and cluster generation.

### Polar Math (`apps/ui/src/features/rehoboam/layout/polar.ts`)

`polarToCartesian`, `cartesianToPolar`, `normalizeAngle`, and
`shortestAngularDistance` are the geometry primitives for layout and rendering.

---

## Testing Coverage

Current test modules under `apps/ui/src/tests/rehoboam/**` cover:

- data pipeline (`source`, `normalize`, `dedupe`, `bootstrap`)
- layout math (`polar`, `compute-angles`, `seeded-rng`)
- engine/input (`rehoboam-engine`, `input`)
- renderer behavior (`renderer-2d`, `divergence-pass`, `divergence-pulse-tracker`)
- overlay logic (`event-list-panel`)
- quality profile resolution (`scene/quality`)

---

## Shared Packages

| Package        | Path              | Purpose                                                                  |
| -------------- | ----------------- | ------------------------------------------------------------------------ |
| `@repo/logger` | `packages/logger` | Structured JSON logger with leveled output and per-instance context      |
| `@repo/types`  | `packages/types`  | Shared Zod schemas and inferred types for the Rehoboam API contract      |
| `@repo/feed`   | `packages/feed`   | Feed allowlist, RSS/Atom parser and keyword severity/location classifier |

---

## Key Files

| Concept                    | Path                                                                          |
| -------------------------- | ----------------------------------------------------------------------------- |
| Entry point                | `apps/ui/src/main.tsx`                                                        |
| Root component             | `apps/ui/src/app.tsx`                                                         |
| Scene orchestrator         | `apps/ui/src/features/rehoboam/scene/rehoboam-scene.tsx`                      |
| Scene quality tiering      | `apps/ui/src/features/rehoboam/scene/quality.ts`                              |
| Engine core                | `apps/ui/src/features/rehoboam/engine/rehoboam-engine.ts`                     |
| Engine defaults/theme      | `apps/ui/src/features/rehoboam/engine/defaults.ts`                            |
| Interaction state updates  | `apps/ui/src/features/rehoboam/engine/input.ts`                               |
| RAF loop utilities         | `apps/ui/src/features/rehoboam/engine/timing.ts`                              |
| Renderer orchestration     | `apps/ui/src/features/rehoboam/render/canvas2d/renderer-2d.ts`                |
| Divergence constants       | `apps/ui/src/features/rehoboam/render/canvas2d/divergence-constants.ts`       |
| Background pass            | `apps/ui/src/features/rehoboam/render/canvas2d/passes/background-pass.ts`     |
| Rings pass                 | `apps/ui/src/features/rehoboam/render/canvas2d/passes/rings-pass.ts`          |
| Divergence pass            | `apps/ui/src/features/rehoboam/render/canvas2d/passes/divergence-pass.ts`     |
| Sweep pass                 | `apps/ui/src/features/rehoboam/render/canvas2d/passes/sweep-pass.ts`          |
| Dormant event contour pass | `apps/ui/src/features/rehoboam/render/canvas2d/passes/event-contour-pass.ts`  |
| Pulse tracker              | `apps/ui/src/features/rehoboam/render/canvas2d/divergence-pulse-tracker.ts`   |
| Cluster tracker            | `apps/ui/src/features/rehoboam/render/canvas2d/divergence-cluster-tracker.ts` |
| Data source + pipeline     | `apps/ui/src/features/rehoboam/data/source.ts`                                |
| API worker entry           | `apps/api/src/index.ts`                                                       |
| API events route           | `apps/api/src/routes/events.ts`                                               |
| Normalization              | `apps/ui/src/features/rehoboam/data/normalize.ts`                             |
| Deduplication              | `apps/ui/src/features/rehoboam/data/dedupe.ts`                                |
| API-first bootstrap        | `apps/ui/src/features/rehoboam/data/bootstrap.ts`                             |
| Callout overlay            | `apps/ui/src/features/rehoboam/overlay/callout-overlay.tsx`                   |
| Intro callout overlay      | `apps/ui/src/features/rehoboam/overlay/intro-callout-overlay.tsx`             |
| Event list panel           | `apps/ui/src/features/rehoboam/overlay/event-list-panel.tsx`                  |
| Angle computation          | `apps/ui/src/features/rehoboam/layout/compute-angles.ts`                      |
| Polar math                 | `apps/ui/src/features/rehoboam/layout/polar.ts`                               |
| Shared RNG utility         | `apps/ui/src/shared/utils/seeded-rng.ts`                                      |
| Mock event fixture         | `apps/ui/src/features/rehoboam/fixtures/mock-events.json` (utility/tests)     |
| Scene styles               | `apps/ui/src/features/rehoboam/scene/rehoboam-scene.css`                      |
| Unit tests root            | `apps/ui/src/tests/rehoboam`                                                  |
