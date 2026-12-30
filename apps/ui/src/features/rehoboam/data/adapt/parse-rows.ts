import type { DroppedFormat } from "./inspect-dropped";
import { parseLogLines, parseMarkdownTable, parseXml } from "./inspect-dropped";

type Row = Readonly<Record<string, unknown>>;

const DELIMITERS = [",", "\t", ";", "|"] as const;

/**
 * Splits the whole text rather than line by line, because a quoted cell may
 * contain line breaks. A quote only opens a quoted cell at the cell's start, so
 * a stray one inside text (5" pipe) stays literal.
 */
const splitDelimited = (text: string, delimiter: string): string[][] => {
  const records: string[][] = [];
  let cells: string[] = [];
  let current = "";
  let inQuotes = false;
  let index = 0;

  const endRecord = () => {
    cells.push(current.trim());
    current = "";

    if (cells.some((cell) => cell.length > 0)) {
      records.push(cells);
    }

    cells = [];
  };

  while (index < text.length) {
    const char = text[index];

    if (inQuotes) {
      if (char !== '"') {
        current += char;
      } else if (text[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        inQuotes = false;
      }
    } else if (char === '"' && current.trim() === "") {
      current = "";
      inQuotes = true;
    } else if (char === delimiter) {
      cells.push(current.trim());
      current = "";
    } else if (char === "\n") {
      endRecord();
    } else {
      current += char;
    }

    index += 1;
  }

  endRecord();

  return records;
};

const pickDelimiter = (header: string): string => {
  let delimiter = ",";
  let bestCount = 0;

  for (const candidate of DELIMITERS) {
    const count = header.split(candidate).length - 1;

    if (count > bestCount) {
      bestCount = count;
      delimiter = candidate;
    }
  }

  return delimiter;
};

const parseDelimited = (text: string): Row[] => {
  const firstLine = text.trimStart().split(/\r?\n/, 1)[0] ?? "";
  const records = splitDelimited(text, pickDelimiter(firstLine));
  const columns = records.at(0);

  if (columns === undefined) {
    return [];
  }

  return records.slice(1).map((cells) => {
    const row: Record<string, unknown> = {};

    columns.forEach((column, index) => {
      row[column.length > 0 ? column : `column_${index}`] = cells[index] ?? "";
    });

    return row;
  });
};

const findRowArray = (value: unknown, depth = 0): Row[] | null => {
  if (depth > 4) {
    return null;
  }

  if (Array.isArray(value)) {
    const objects = value.filter(
      (entry): entry is Row =>
        typeof entry === "object" && entry !== null && !Array.isArray(entry)
    );

    return objects.length > 0 ? objects : null;
  }

  if (typeof value === "object" && value !== null) {
    for (const nested of Object.values(value)) {
      const found = findRowArray(nested, depth + 1);

      if (found !== null) {
        return found;
      }
    }
  }

  return null;
};

const parseNdjson = (lines: readonly string[]): Row[] => {
  const rows: Row[] = [];

  for (const line of lines) {
    try {
      const parsed: unknown = JSON.parse(line);

      if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed)
      ) {
        return [];
      }

      rows.push(parsed as Row);
    } catch {
      return [];
    }
  }

  return rows;
};

const parseRows = (text: string, format: DroppedFormat): Row[] => {
  const trimmed = text.trim();

  if (trimmed.length === 0) {
    return [];
  }

  if (format === "xml") {
    const xmlRows = parseXml(trimmed);

    if (xmlRows.length > 0) {
      return xmlRows;
    }
  }

  if (format === "markdown-table") {
    const markdownRows = parseMarkdownTable(trimmed);

    if (markdownRows.length > 0) {
      return markdownRows;
    }
  }

  if (format === "log") {
    return parseLogLines(trimmed);
  }

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      return findRowArray(JSON.parse(trimmed)) ?? [];
    } catch {
      // Not JSON after all; fall through to the line-based parsers.
    }
  }

  const lines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const ndjson = parseNdjson(lines);

  return ndjson.length > 0 ? ndjson : parseDelimited(trimmed);
};

export { parseRows };
export type { Row };
