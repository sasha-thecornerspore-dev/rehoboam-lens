# Rehoboam Lens

A drop-any-data visualiser. Put a file on the ring and it works out how to
render it — then tells you what it noticed that it is _not_ using, and what it
cannot read at all.

Derived from [valuecodes/Rehoboam-UI](https://github.com/valuecodes/Rehoboam-UI)
by Juha Kangas (MIT). The renderer, engine and Cloudflare workspace are theirs;
the interaction layer, the data adapter and the launcher are added here. The
original project README is kept as [UPSTREAM-README.md](UPSTREAM-README.md), and
`LICENSE` is unchanged.

## What was added

**Pointer interaction.** Upstream shipped a complete, unit-tested interaction
state machine in `engine/input.ts` — hit-testing, hover dwell, click selection —
that nothing ever called. The scene fed it a frozen literal and drove the
display from a timer instead. It is now wired to real input:

- hover a marker to show its event
- click to pin it, click again or press `Escape` to release
- press and sweep the ring to scrub through time

Scrubbing deliberately ignores radial distance and takes the nearest marker _in
angle_, so the gesture reads as moving through time rather than hunting for dots.
Priority is `selected ?? hovered ?? auto`; the idle cycle keeps running
underneath and simply stops being shown.

**The data adapter.** Drop files onto the instrument, or use **Choose files**.
Several at once share one ring, each with its own column mapping:

| Format          | Notes                                                                |
| --------------- | -------------------------------------------------------------------- |
| JSON            | array, or an array nested up to 4 levels deep                        |
| NDJSON          | one object per line                                                  |
| CSV / TSV       | delimiter sniffed from `,` `\t` `;` `\|`, quoted fields supported    |
| XML             | finds the repeating element; children and attributes become columns  |
| Markdown tables | pipe tables                                                          |
| Log files       | splits timestamp, level and message per line                         |
| Excel `.xlsx`   | each sheet with rows loads as its own table; date cells become dates |
| Zip             | opens the first 20 files inside                                      |

Every column is profiled — fill ratio, distinct count, date-parse ratio, numeric
ratio, severity-vocabulary ratio, average length — and scored for each role.
Name patterns are a bonus, not a requirement: a column called `how_bad` holding
`P1`–`P4` is recognised as severity from its _values_. Severity resolves from
~40 vocabulary words (`fatal`, `warn`, `blocker`, `P0`–`P4`, `1`–`4` …) or
buckets a numeric column into quartiles. Rows with no parseable date are spread
evenly rather than dropped, and the panel says so. Every inferred field is a
dropdown you can override.

**Advisories.** Instead of failing silently, it reports:

- `CANNOT` — why a file could not be read and what would be needed. Drop an
  old `.xls` and it explains that the format predates `.xlsx`, and suggests
  saving it again.
- `COULD` — capability it noticed but is not using. A CSV carrying `lat`/`lon`
  produces _"Coordinates detected"_: they label events that have no place name,
  and could drive a map. Unused columns are reported the same way.

**Source links.** A column of web addresses becomes the event's link. Pin an
event to get an **Open source** link to it.

**Explore.** Search and filter by severity, category or date; the ring, the
callout and the console all follow the filter. Picking a result pins it, and a
pinned event shows its full details in the middle of the ring. The filtered
events save as CSV and the ring as a PNG.

**Live refresh.** The news reloads every ten minutes while the tab is visible,
and leaves the ring alone when nothing changed.

Binary formats are identified by signature (`PK`, `%PDF`), not by extension, so
a mislabelled file is still named correctly.

## Running it

Double-click **`start-rehoboam.cmd`**. Run **`install-desktop-icon.cmd`** once to
get a Desktop shortcut.

By hand:

```
node dev-stub-api.mjs          # serves /api/events on 3001
pnpm --filter rehoboam-ui dev  # UI on 3000
```

`dev-stub-api.mjs` exists because `wrangler dev` needs Cloudflare wiring. It
serves the same contract as the real API Worker, read from
`packages/types/src/rehoboam.ts`, so the UI runs with no Cloudflare account,
no D1 and no keys.

Needs Node matching the workspace `engines` (`^24.22.1 || >=26.12.1`) and
pnpm 12. The intro runs about 8 seconds before interaction arms.

## Known gaps

- The launcher is untested — written on Linux, runs on Windows. It assumes
  portable Node at `D:\tools\node-v26.12.1-win-x64` and falls back to system
  Node, printing the version it found.
- The callout overlaps the nav when the active marker sits near the top of the
  ring. Pre-existing.
- PDFs and pre-2007 `.xls` workbooks are detected and explained, not parsed.
- Files are capped at 8 MB each, and 64 MB once a zip or workbook is expanded.
