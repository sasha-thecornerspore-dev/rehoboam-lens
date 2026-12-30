import type { WorldEvent } from "~/features/rehoboam/engine/types";

import {
  formatCoordinates,
  parseNumber,
  parseTimestamp,
  resolveSeverity,
  toSafeUrl,
  toText,
} from "./cell-values";
import type { FieldMapping } from "./infer-mapping";
import { inferMapping, profileColumns } from "./infer-mapping";
import type {
  Advisory,
  CoordinateColumns,
  DroppedFormat,
} from "./inspect-dropped";
import {
  BLOCKED_ADVICE,
  buildAdvisories,
  detectFormat,
  findCoordinateColumns,
} from "./inspect-dropped";
import type { Row } from "./parse-rows";
import { parseRows } from "./parse-rows";

type AdaptedDataset = Readonly<{
  events: readonly WorldEvent[];
  mapping: FieldMapping;
  columns: readonly string[];
  // Kept so a re-map can rebuild events without asking for the file again.
  rows: readonly Row[];
  notes: readonly string[];
  format: DroppedFormat;
  advisories: readonly Advisory[];
}>;

type AdaptResult =
  | Readonly<{ status: "ok"; dataset: AdaptedDataset }>
  | Readonly<{
      status: "blocked";
      format: DroppedFormat;
      advisories: readonly Advisory[];
    }>;

const findNumericBounds = (
  rows: readonly Row[],
  field: string | null
): Readonly<{ min: number; max: number }> | null => {
  if (field === null) {
    return null;
  }

  // A loop, because spreading a large file's values into Math.min overflows
  // the call stack.
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;

  for (const row of rows) {
    const value = parseNumber(row[field]);

    if (value !== null) {
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
  }

  return min > max ? null : { min, max };
};

const readField = (row: Row, field: string | null): string =>
  field === null ? "" : toText(row[field]);

const resolveLocation = (
  row: Row,
  locationField: string | null,
  coordinates: CoordinateColumns | null
): WorldEvent["location"] => {
  const label = readField(row, locationField);
  const latitude =
    coordinates === null ? null : parseNumber(row[coordinates.latitude]);
  const longitude =
    coordinates === null ? null : parseNumber(row[coordinates.longitude]);

  if (
    latitude === null ||
    longitude === null ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return label.length > 0 ? { label } : undefined;
  }

  return {
    label: label.length > 0 ? label : formatCoordinates(latitude, longitude),
    latitude,
    longitude,
  };
};

const applyMapping = (
  rows: readonly Row[],
  mapping: FieldMapping,
  coordinates: CoordinateColumns | null
): readonly WorldEvent[] => {
  const numericBounds = findNumericBounds(rows, mapping.severityField);
  const fallbackStart = Date.now() - rows.length * 86_400_000;

  return rows.map((row, index) => {
    const rawTime =
      mapping.timeField === null
        ? null
        : parseTimestamp(row[mapping.timeField]);
    const summary = readField(row, mapping.summaryField);
    const url = toSafeUrl(readField(row, mapping.linkField));
    const location = resolveLocation(row, mapping.locationField, coordinates);

    return {
      id: `dropped-${index}`,
      title: readField(row, mapping.titleField) || `Row ${index + 1}`,
      // Rows without a usable time are spread evenly so nothing is silently dropped.
      timestampMs: rawTime ?? fallbackStart + index * 86_400_000,
      severity: resolveSeverity(
        mapping.severityField === null ? null : row[mapping.severityField],
        numericBounds
      ),
      category: readField(row, mapping.categoryField) || "general",
      ...(summary.length > 0 ? { summary } : {}),
      ...(location === undefined ? {} : { location }),
      ...(url === null ? {} : { url }),
    };
  });
};

const describeMapping = (
  mapping: FieldMapping,
  rowCount: number
): readonly string[] => {
  const notes: string[] = [`${rowCount} rows`];

  if (mapping.timeField === null) {
    notes.push("no date column found - rows spread evenly over time");
  }

  if (mapping.severityField === null) {
    notes.push("no severity column found - all rows set to medium");
  }

  return notes;
};

const buildDataset = (
  rows: readonly Row[],
  format: DroppedFormat,
  columns: readonly string[],
  mapping: FieldMapping
): AdaptedDataset => {
  const coordinates = findCoordinateColumns(columns);

  return {
    events: applyMapping(rows, mapping, coordinates),
    mapping,
    columns,
    rows,
    notes: describeMapping(mapping, rows.length),
    format,
    advisories: buildAdvisories(format, mapping, columns),
  };
};

const adaptRows = (
  rows: readonly Row[],
  format: DroppedFormat
): AdaptedDataset => {
  const profiles = profileColumns(rows);

  return buildDataset(
    rows,
    format,
    profiles.map((profile) => profile.name),
    inferMapping(profiles, rows.length)
  );
};

const adaptDropped = (fileName: string, text: string): AdaptResult => {
  const format = detectFormat(fileName, text);
  const rows = parseRows(text, format);

  if (rows.length === 0) {
    return {
      status: "blocked",
      format,
      advisories: [
        format === "pdf" || format === "spreadsheet-binary"
          ? BLOCKED_ADVICE[format]
          : BLOCKED_ADVICE.unknown,
      ],
    };
  }

  return { status: "ok", dataset: adaptRows(rows, format) };
};

const remapDataset = (
  dataset: AdaptedDataset,
  mapping: FieldMapping
): AdaptedDataset =>
  buildDataset(dataset.rows, dataset.format, dataset.columns, mapping);

export { adaptDropped, adaptRows, remapDataset };
export type { AdaptedDataset };
