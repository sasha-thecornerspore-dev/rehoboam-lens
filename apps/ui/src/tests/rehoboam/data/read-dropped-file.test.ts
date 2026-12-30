import { DecompressionStream } from "node:stream/web";

import {
  adaptDropped,
  remapDataset,
} from "~/features/rehoboam/data/adapt/adapt-dropped-data";
import { readDroppedFiles } from "~/features/rehoboam/data/adapt/read-dropped-file";

import { buildWorkbook, buildZip } from "./zip-fixture";

// Browsers have this; jsdom does not, and vmThreads hides Node's own.
vi.stubGlobal("DecompressionStream", DecompressionStream);

const CSV = "when,title\n2026-12-01,Alpha outage\n2026-12-02,Beta outage\n";

const SHEET = `
  <row r="1"><c r="A1" t="inlineStr"><is><t>Quarterly report</t></is></c></row>
  <row r="3"><c r="A3" t="s"><v>0</v></c><c r="B3" t="s"><v>1</v></c><c r="D3" t="inlineStr"><is><t>level</t></is></c></row>
  <row r="4"><c r="A4" s="1"><v>46357</v></c><c r="B4" t="s"><v>2</v></c><c r="D4" t="inlineStr"><is><t>high</t></is></c></row>
  <row r="5"><c r="A5" s="1"><v>46358.5</v></c><c r="D5" t="inlineStr"><is><t>low</t></is></c></row>`;

const file = (name: string, content: string | Uint8Array<ArrayBuffer>): File =>
  new File([content], name);

const adapt = (text: string) => {
  const result = adaptDropped("data.csv", text);

  if (result.status !== "ok") {
    throw new Error("expected the file to be readable");
  }

  return result.dataset;
};

describe("readDroppedFiles", () => {
  it("reads an Excel sheet, its dates and its gaps", async () => {
    const { loaded, blocked } = await readDroppedFiles([
      file("report.xlsx", buildWorkbook({ Data: SHEET })),
    ]);

    expect(blocked).toStrictEqual([]);
    expect(loaded.map(({ fileName }) => fileName)).toStrictEqual([
      "report.xlsx",
    ]);

    const events = loaded[0].dataset.events;

    expect(events.map(({ title }) => title)).toStrictEqual([
      "Bridge closed",
      "Row 2",
    ]);
    expect(
      events.map(({ timestampMs }) => new Date(timestampMs).toISOString())
    ).toStrictEqual(["2026-12-01T00:00:00.000Z", "2026-12-02T12:00:00.000Z"]);
    expect(events.map(({ severity }) => severity)).toStrictEqual([
      "high",
      "low",
    ]);
  });

  it("loads each non-empty sheet as its own table", async () => {
    const { loaded } = await readDroppedFiles([
      file("two.xlsx", buildWorkbook({ One: SHEET, Empty: "", Two: SHEET })),
    ]);

    expect(loaded.map(({ fileName }) => fileName)).toStrictEqual([
      "two.xlsx / One",
      "two.xlsx / Two",
    ]);
  });

  it("opens an archive, skipping macOS metadata", async () => {
    const { loaded, blocked } = await readDroppedFiles([
      file(
        "data.zip",
        buildZip({
          "a.csv": CSV,
          "__MACOSX/._a.csv": "junk",
          "in/b.xlsx": buildWorkbook({ Data: SHEET }),
          "notes.txt": "nothing tabular",
        })
      ),
    ]);

    expect(loaded.map(({ fileName }) => fileName)).toStrictEqual([
      "a.csv",
      "in/b.xlsx",
    ]);
    expect(blocked.map(({ fileName }) => fileName)).toStrictEqual([
      "notes.txt",
    ]);
  });

  it("keeps the readable files when another one is not", async () => {
    const { loaded, blocked } = await readDroppedFiles([
      file("a.csv", CSV),
      file("broken.zip", new Uint8Array([0x50, 0x4b, 3, 4, 0, 0])),
      file("paper.pdf", "%PDF-1.7"),
      file("letter.docx", buildZip({ "[Content_Types].xml": "<Types/>" })),
    ]);

    expect(loaded).toHaveLength(1);
    expect(blocked.map(({ fileName }) => fileName)).toStrictEqual([
      "broken.zip",
      "paper.pdf",
      "letter.docx",
    ]);
  });

  it("stops a small archive that expands enormously", async () => {
    const limit = 100_000;
    const bomb = buildZip({ "a.csv": "0".repeat(limit + 1) });

    expect(bomb.byteLength).toBeLessThan(limit / 100);

    const { loaded, blocked } = await readDroppedFiles(
      [file("bomb.zip", bomb)],
      limit
    );

    expect(loaded).toStrictEqual([]);
    expect(blocked[0].advisories[0].detail).toContain("expands to more");
  });

  it("decodes UTF-16 text", async () => {
    const { loaded } = await readDroppedFiles([
      file("excel.txt", new Uint8Array(Buffer.from(`\uFEFF${CSV}`, "utf16le"))),
    ]);

    expect(loaded[0].dataset.events[0].title).toBe("Alpha outage");
  });
});

describe("adaptDropped cell handling", () => {
  it("keeps line breaks and quotes inside CSV cells", () => {
    const { events } = adapt(
      'when,title\n2026-12-01,"Line one\nline ""two"""\n2026-12-02,A 5" pipe\n'
    );

    expect(events.map(({ title }) => title)).toStrictEqual([
      'Line one\nline "two"',
      'A 5" pipe',
    ]);
  });

  it("links events to web addresses only", () => {
    const { events, mapping } = adapt(
      "when,title,link\n2026-12-01,A,https://example.com/a\n2026-12-02,B,https://example.com/b\n2026-12-03,C,javascript:alert(1)\n"
    );

    expect(mapping.linkField).toBe("link");
    expect(events.map(({ url }) => url)).toStrictEqual([
      "https://example.com/a",
      "https://example.com/b",
      undefined,
    ]);
  });

  it("labels an event by coordinates only when it has no place name", () => {
    const { events } = adapt(
      "when,title,city,lat,lon\n2026-12-01,A,Paris,48.85,2.35\n2026-12-02,B,,-33.87,151.21\n2026-12-03,C,,999,0\n"
    );

    expect(events.map(({ location }) => location?.label)).toStrictEqual([
      "Paris",
      "33.87°S 151.21°E",
      undefined,
    ]);
  });

  it("refreshes the unused-column advice after a re-map", () => {
    const dataset = adapt("when,title,extra\n2026-12-01,A,x\n2026-12-02,B,x\n");
    const remapped = remapDataset(dataset, {
      ...dataset.mapping,
      summaryField: "extra",
    });

    expect(dataset.advisories).toHaveLength(1);
    expect(remapped.advisories).toStrictEqual([]);
    expect(remapped.events[0].summary).toBe("x");
  });
});
