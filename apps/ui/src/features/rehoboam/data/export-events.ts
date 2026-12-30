import type { WorldEvent } from "~/features/rehoboam/engine/types";

import { toUtcDay } from "./event-filter";

const COLUMNS = [
  "date",
  "title",
  "severity",
  "category",
  "location",
  "latitude",
  "longitude",
  "summary",
  "link",
] as const;

/**
 * Titles come from feeds and other people's files, and a spreadsheet runs a
 * cell that starts with one of these as a formula. The quote makes it text.
 */
const toSafeText = (text: string): string =>
  /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;

const toCsvCell = (text: string): string =>
  /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;

const eventsToCsv = (events: readonly WorldEvent[]): string =>
  [
    COLUMNS.join(","),
    ...events.map((event) =>
      [
        toUtcDay(event.timestampMs),
        toSafeText(event.title),
        event.severity,
        toSafeText(event.category),
        toSafeText(event.location?.label ?? ""),
        String(event.location?.latitude ?? ""),
        String(event.location?.longitude ?? ""),
        toSafeText(event.summary ?? ""),
        event.url ?? "",
      ]
        .map(toCsvCell)
        .join(",")
    ),
  ].join("\r\n");

const downloadBlob = (blob: Blob, fileName: string): void => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  // Revoking in the same task can cancel the download in some browsers.
  globalThis.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
};

const downloadEventsCsv = (events: readonly WorldEvent[]): void => {
  // The byte order mark is what makes Excel read the file as UTF-8.
  downloadBlob(
    new Blob([`\uFEFF${eventsToCsv(events)}`], {
      type: "text/csv;charset=utf-8",
    }),
    "rehoboam-events.csv"
  );
};

const downloadCanvasImage = (canvas: HTMLCanvasElement | null): void => {
  canvas?.toBlob((blob) => {
    if (blob !== null) {
      downloadBlob(blob, "rehoboam-ring.png");
    }
  });
};

export { downloadCanvasImage, downloadEventsCsv, eventsToCsv };
