import type { FieldMapping } from "./infer-mapping";

type Row = Readonly<Record<string, unknown>>;

type DroppedFormat =
  | "json"
  | "ndjson"
  | "delimited"
  | "xml"
  | "markdown-table"
  | "log"
  | "spreadsheet"
  | "spreadsheet-binary"
  | "pdf"
  | "unknown";

type Advisory = Readonly<{
  // "blocked" means nothing rendered. "offer" means it rendered, but there is
  // more in the file than the instrument is currently using.
  kind: "blocked" | "offer";
  title: string;
  detail: string;
}>;

const LATITUDE_NAME = /^(lat|latitude)$/i;
const LONGITUDE_NAME = /^(lon|lng|long|longitude)$/i;

type CoordinateColumns = Readonly<{ latitude: string; longitude: string }>;

const findCoordinateColumns = (
  columns: readonly string[]
): CoordinateColumns | null => {
  const latitude = columns.find((column) => LATITUDE_NAME.test(column));
  const longitude = columns.find((column) => LONGITUDE_NAME.test(column));

  return latitude === undefined || longitude === undefined
    ? null
    : { latitude, longitude };
};

const detectFormat = (fileName: string, text: string): DroppedFormat => {
  const head = text.slice(0, 2048);
  const trimmed = head.trimStart();
  const extension = fileName.toLowerCase().split(".").pop() ?? "";

  // Zips never get here: read-dropped-file opens those as bytes.
  if (head.startsWith("%PDF") || extension === "pdf") {
    return "pdf";
  }

  if (extension === "xls") {
    return "spreadsheet-binary";
  }

  if (trimmed.startsWith("<?xml") || /^<[a-zA-Z][\w:-]*[\s>]/.test(trimmed)) {
    return "xml";
  }

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    return "json";
  }

  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);

  if (lines.length > 1 && lines.every((line) => line.trim().startsWith("{"))) {
    return "ndjson";
  }

  if (lines.length > 2 && /^\s*\|.*\|\s*$/.test(lines[0] ?? "")) {
    return "markdown-table";
  }

  const firstLine = lines[0] ?? "";

  if (/[,;|\t]/.test(firstLine) && lines.length > 1) {
    return "delimited";
  }

  // Timestamp-led lines are a log, not a table.
  const timestampLed = lines
    .slice(0, 40)
    .filter((line) =>
      /^\s*[[(]?\d{4}-\d{2}-\d{2}|^\s*\d{2}:\d{2}:\d{2}/.test(line)
    );

  if (
    lines.length > 2 &&
    timestampLed.length / Math.min(lines.length, 40) > 0.6
  ) {
    return "log";
  }

  return "unknown";
};

// --- extra parsers --------------------------------------------------------

const splitPipeRow = (line: string): string[] =>
  line
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());

const parseMarkdownTable = (text: string): Row[] => {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("|"));

  if (lines.length < 3) {
    return [];
  }

  const columns = splitPipeRow(lines[0] ?? "");

  return lines.slice(2).map((line) => {
    const values = splitPipeRow(line);
    const row: Record<string, unknown> = {};

    columns.forEach((column, index) => {
      row[column || `column_${index}`] = values[index] ?? "";
    });

    return row;
  });
};

const parseXml = (text: string): Row[] => {
  if (typeof DOMParser === "undefined") {
    return [];
  }

  const document_ = new DOMParser().parseFromString(text, "application/xml");

  if (document_.querySelector("parsererror") !== null) {
    return [];
  }

  const root = document_.documentElement;
  const children = [...root.children];

  if (children.length === 0) {
    return [];
  }

  // The repeated child element is the record; its children and attributes
  // become the columns.
  const counts = new Map<string, number>();

  for (const child of children) {
    counts.set(child.tagName, (counts.get(child.tagName) ?? 0) + 1);
  }

  let recordTag = "";
  let best = 0;

  for (const [tag, count] of counts) {
    if (count > best) {
      best = count;
      recordTag = tag;
    }
  }

  return children
    .filter((child) => child.tagName === recordTag)
    .map((child) => {
      const row: Record<string, unknown> = {};

      for (const attribute of child.attributes) {
        row[attribute.name] = attribute.value;
      }

      for (const field of child.children) {
        row[field.tagName] = field.textContent;
      }

      if (child.children.length === 0) {
        row.value = child.textContent;
      }

      return row;
    });
};

const parseLogLines = (text: string): Row[] => {
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);

  return lines.slice(0, 5000).map((line, index) => {
    const timestamp =
      /\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?)?/.exec(line)?.[0] ?? "";
    const level =
      /\b(TRACE|DEBUG|INFO|NOTICE|WARN(?:ING)?|ERROR|FATAL|CRITICAL)\b/i.exec(
        line
      )?.[0] ?? "";
    const message = line
      .replace(timestamp, "")
      .replace(level, "")
      .replace(/^[\s[\]\-:|]+/, "")
      .trim();

    return {
      line: index + 1,
      timestamp,
      level,
      message: message.length > 0 ? message : line.trim(),
    };
  });
};

// --- advisories -----------------------------------------------------------

const BLOCKED_ADVICE = {
  "spreadsheet-binary": {
    kind: "blocked",
    title: "Old .xls workbooks are not readable",
    detail:
      "This is the pre-2007 Excel format. Open it and save it as .xlsx or CSV, then drop that.",
  },
  pdf: {
    kind: "blocked",
    title: "PDFs are not readable yet",
    detail:
      "Text extraction needs a PDF library. If the PDF is a table, export it to CSV first. A docket PDF would need per-document extraction rules rather than a generic parser.",
  },
  archive: {
    kind: "blocked",
    title: "Nothing to plot in this kind of file",
    detail:
      "Word, PowerPoint and OpenDocument files, and archives inside archives, are not opened. Export the table inside to .xlsx or CSV and drop that.",
  },
  unknown: {
    kind: "blocked",
    title: "No table found in this file",
    detail:
      "Nothing in it looked like JSON, NDJSON, XML, a delimited table, a markdown table or timestamped log lines. If it has a repeating structure, say what it is and it can be taught.",
  },
} as const satisfies Readonly<Record<string, Advisory>>;

const buildAdvisories = (
  format: DroppedFormat,
  mapping: FieldMapping,
  allColumns: readonly string[]
): readonly Advisory[] => {
  const advisories: Advisory[] = [];
  const coordinates = findCoordinateColumns(allColumns);
  const used = new Set<string | null>([
    ...Object.values(mapping),
    coordinates?.latitude ?? null,
    coordinates?.longitude ?? null,
  ]);
  const unused = allColumns.filter((column) => !used.has(column));

  if (coordinates !== null) {
    advisories.push({
      kind: "offer",
      title: "Coordinates detected",
      detail:
        "Latitude and longitude label each event that has no place name. A map view could plot them.",
    });
  }

  if (unused.length > 0) {
    advisories.push({
      kind: "offer",
      title: `${unused.length} column${unused.length === 1 ? "" : "s"} unused`,
      detail: `Nothing is reading ${unused.slice(0, 6).join(", ")}${
        unused.length > 6 ? "…" : ""
      }. Any of them can be assigned above, or a second numeric channel could drive marker height independently of severity.`,
    });
  }

  if (format === "log") {
    advisories.push({
      kind: "offer",
      title: "Parsed as log lines",
      detail:
        "Timestamp, level and message were split out per line. A format-specific pattern would do better than the generic one if these logs have a fixed shape.",
    });
  }

  return advisories;
};

export {
  BLOCKED_ADVICE,
  buildAdvisories,
  detectFormat,
  findCoordinateColumns,
  parseLogLines,
  parseMarkdownTable,
  parseXml,
};
export type { Advisory, CoordinateColumns, DroppedFormat };
