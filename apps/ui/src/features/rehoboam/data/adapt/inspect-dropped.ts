type Row = Readonly<Record<string, unknown>>;

type DroppedFormat =
  | "json"
  | "ndjson"
  | "delimited"
  | "xml"
  | "markdown-table"
  | "log"
  | "spreadsheet-binary"
  | "pdf"
  | "archive"
  | "unknown";

type Advisory = Readonly<{
  // "blocked" means nothing rendered. "offer" means it rendered, but there is
  // more in the file than the instrument is currently using.
  kind: "blocked" | "offer";
  title: string;
  detail: string;
}>;

const LATITUDE_NAME = /^(lat|latitude|y)$/i;
const LONGITUDE_NAME = /^(lon|lng|long|longitude|x)$/i;
const URL_VALUE = /^https?:\/\//i;

const detectFormat = (fileName: string, text: string): DroppedFormat => {
  const head = text.slice(0, 2048);
  const trimmed = head.trimStart();
  const extension = fileName.toLowerCase().split(".").pop() ?? "";

  // Binary formats arrive as mojibake once read as text; sniff the signature.
  if (head.startsWith("%PDF") || extension === "pdf") {
    return "pdf";
  }

  if (head.startsWith("PK")) {
    return extension === "xlsx" || extension === "xlsm" || extension === "ods"
      ? "spreadsheet-binary"
      : "archive";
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

const BLOCKED_ADVICE: Readonly<Partial<Record<DroppedFormat, Advisory>>> = {
  "spreadsheet-binary": {
    kind: "blocked",
    title: "Excel workbooks are not readable yet",
    detail:
      "The file is a zipped XML workbook, which needs a parser this build does not ship. Save the sheet as CSV and drop that, or add a SheetJS dependency and route it through the same adapter.",
  },
  pdf: {
    kind: "blocked",
    title: "PDFs are not readable yet",
    detail:
      "Text extraction needs a PDF library. If the PDF is a table, export it to CSV first. A docket PDF would need per-document extraction rules rather than a generic parser.",
  },
  archive: {
    kind: "blocked",
    title: "Archives are not readable yet",
    detail:
      "Unzip it and drop the file inside. Reading archives in the browser would need an unzip library and a rule for choosing which entry to render.",
  },
  unknown: {
    kind: "blocked",
    title: "No table found in this file",
    detail:
      "Nothing in it looked like JSON, NDJSON, XML, a delimited table, a markdown table or timestamped log lines. If it has a repeating structure, say what it is and it can be taught.",
  },
};

const buildAdvisories = (
  format: DroppedFormat,
  rows: readonly Row[],
  usedColumns: readonly (string | null)[],
  allColumns: readonly string[]
): readonly Advisory[] => {
  const advisories: Advisory[] = [];
  const used = new Set(
    usedColumns.filter((name): name is string => name !== null)
  );
  const unused = allColumns.filter((column) => !used.has(column));
  const sample = rows.slice(0, 200);

  const hasLatitude = allColumns.some((column) => LATITUDE_NAME.test(column));
  const hasLongitude = allColumns.some((column) => LONGITUDE_NAME.test(column));

  if (hasLatitude && hasLongitude) {
    advisories.push({
      kind: "offer",
      title: "Coordinates detected",
      detail:
        "This data carries latitude and longitude. WorldEvent already has optional lat/long on location, so these could drive a real geographic placement instead of an evenly spread ring.",
    });
  }

  const urlColumn = allColumns.find((column) =>
    sample.some((row) => {
      const value = row[column];

      return typeof value === "string" && URL_VALUE.test(value);
    })
  );

  if (urlColumn !== undefined) {
    advisories.push({
      kind: "offer",
      title: `"${urlColumn}" holds links`,
      detail:
        "Each marker could open its source when clicked. Click currently pins the marker instead.",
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
  parseLogLines,
  parseMarkdownTable,
  parseXml,
};
export type { Advisory, DroppedFormat };
