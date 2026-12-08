import type { DroppedFormat } from "./inspect-dropped";
import { parseLogLines, parseMarkdownTable, parseXml } from "./inspect-dropped";

type Row = Readonly<Record<string, unknown>>;

const DELIMITERS = [",", "\t", ";", "|"] as const;

const splitCsvLine = (line: string, delimiter: string): string[] => {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  let index = 0;

  while (index < line.length) {
    const char = line[index];

    if (char === '"') {
      if (inQuotes && line[index + 1] === '"') {
        current += '"';
        index += 2;
        continue;
      }

      inQuotes = !inQuotes;
      index += 1;
      continue;
    }

    if (char === delimiter && !inQuotes) {
      cells.push(current);
      current = "";
      index += 1;
      continue;
    }

    current += char;
    index += 1;
  }

  cells.push(current);

  return cells.map((cell) => cell.trim());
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
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);

  if (lines.length < 2) {
    return [];
  }

  const header = lines[0] ?? "";
  const delimiter = pickDelimiter(header);
  const columns = splitCsvLine(header, delimiter);

  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line, delimiter);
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
