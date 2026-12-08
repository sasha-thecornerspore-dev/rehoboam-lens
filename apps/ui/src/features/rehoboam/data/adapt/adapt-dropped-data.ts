import type {
  WorldEvent,
  WorldEventSeverity,
} from "~/features/rehoboam/engine/types";

import type { Advisory, DroppedFormat } from "./inspect-dropped";
import {
  BLOCKED_ADVICE,
  buildAdvisories,
  detectFormat,
} from "./inspect-dropped";
import type { Row } from "./parse-rows";
import { parseRows } from "./parse-rows";

const SEVERITY_ORDER: readonly WorldEventSeverity[] = [
  "low",
  "medium",
  "high",
  "critical",
];

// Vocabularies seen in the wild that map onto the four-step severity scale.
const SEVERITY_WORDS: Readonly<Partial<Record<string, WorldEventSeverity>>> = {
  low: "low",
  minor: "low",
  info: "low",
  informational: "low",
  trivial: "low",
  debug: "low",
  p4: "low",
  "4": "low",
  routine: "low",
  ok: "low",
  pass: "low",
  medium: "medium",
  moderate: "medium",
  warn: "medium",
  warning: "medium",
  normal: "medium",
  p3: "medium",
  "3": "medium",
  notice: "medium",
  high: "high",
  major: "high",
  error: "high",
  severe: "high",
  p2: "high",
  "2": "high",
  urgent: "high",
  fail: "high",
  critical: "critical",
  crit: "critical",
  fatal: "critical",
  blocker: "critical",
  emergency: "critical",
  p1: "critical",
  "1": "critical",
  p0: "critical",
  "0": "critical",
  catastrophic: "critical",
};

const TIME_NAME =
  /date|time|when|created|updated|published|filed|occurred|stamp|day/i;
/**
 * A headline column. Kept apart from SUMMARY_NAME because a news feed carries
 * both: `title` is the headline and `description` is the body text. These used
 * to share one pattern, so both scored the same name bonus and the longer body
 * column won the title role on length alone -- the ring then showed a
 * paragraph where a headline belonged.
 */
const TITLE_NAME = /title|headline|subject|name|event|message|label/i;

/** A body column: eligible for the title role, but only if no headline exists. */
const SUMMARY_NAME =
  /summary|description|text|body|content|abstract|excerpt|snippet/i;
const SEVERITY_NAME =
  /severity|level|priority|risk|impact|urgency|status|grade/i;
const CATEGORY_NAME =
  /categor|type|kind|class|group|tag|channel|source|bucket/i;
const LOCATION_NAME =
  /location|place|city|country|region|where|venue|court|site|address/i;

type FieldMapping = Readonly<{
  timeField: string | null;
  titleField: string | null;
  severityField: string | null;
  categoryField: string | null;
  locationField: string | null;
  summaryField: string | null;
}>;

type ColumnProfile = Readonly<{
  name: string;
  distinctCount: number;
  filledRatio: number;
  dateRatio: number;
  numberRatio: number;
  severityWordRatio: number;
  averageLength: number;
}>;

type AdaptedDataset = Readonly<{
  events: readonly WorldEvent[];
  mapping: FieldMapping;
  columns: readonly string[];
  rowCount: number;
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

const toText = (value: unknown): string => {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "string") {
    return value.trim();
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  return "";
};

const parseTimestamp = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) {
    // Heuristic: 10-digit values are seconds, 13-digit are milliseconds.
    if (value > 1e11) {
      return value;
    }

    if (value > 1e8) {
      return value * 1000;
    }

    return null;
  }

  const text = toText(value);

  if (text.length < 4) {
    return null;
  }

  const parsed = Date.parse(text);

  return Number.isFinite(parsed) ? parsed : null;
};

const parseNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  const text = toText(value).replaceAll(/[,$%\s]/g, "");

  if (text.length === 0) {
    return null;
  }

  const parsed = Number(text);

  return Number.isFinite(parsed) ? parsed : null;
};

// --- profiling and inference --------------------------------------------

const profileColumns = (rows: readonly Row[]): ColumnProfile[] => {
  const names = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const sample = rows.slice(0, 400);

  return names.map((name) => {
    const values = sample.map((row) => row[name]);
    const filled = values.filter((value) => toText(value).length > 0);
    const distinct = new Set(filled.map((value) => toText(value)));
    const dateHits = filled.filter((value) => parseTimestamp(value) !== null);
    const numberHits = filled.filter((value) => parseNumber(value) !== null);
    const severityHits = filled.filter((value) =>
      Object.prototype.hasOwnProperty.call(
        SEVERITY_WORDS,
        toText(value).toLowerCase()
      )
    );
    const totalLength = filled.reduce<number>(
      (sum, value) => sum + toText(value).length,
      0
    );

    return {
      name,
      distinctCount: distinct.size,
      filledRatio: sample.length === 0 ? 0 : filled.length / sample.length,
      dateRatio: filled.length === 0 ? 0 : dateHits.length / filled.length,
      numberRatio: filled.length === 0 ? 0 : numberHits.length / filled.length,
      severityWordRatio:
        filled.length === 0 ? 0 : severityHits.length / filled.length,
      averageLength: filled.length === 0 ? 0 : totalLength / filled.length,
    };
  });
};

const bestBy = (
  profiles: readonly ColumnProfile[],
  score: (profile: ColumnProfile) => number
): string | null => {
  let best: string | null = null;
  let bestScore = 0;

  for (const profile of profiles) {
    const value = score(profile);

    if (value > bestScore) {
      bestScore = value;
      best = profile.name;
    }
  }

  return best;
};

const inferMapping = (
  profiles: readonly ColumnProfile[],
  rowCount: number
): FieldMapping => {
  const timeField = bestBy(profiles, (p) =>
    p.dateRatio < 0.6 ? 0 : p.dateRatio + (TIME_NAME.test(p.name) ? 0.5 : 0)
  );
  const severityField = bestBy(profiles, (p) => {
    if (p.name === timeField) {
      return 0;
    }

    if (p.severityWordRatio > 0.6) {
      return 2 + p.severityWordRatio;
    }

    // A small numeric range also works as a severity scale.
    if (p.numberRatio > 0.8 && p.distinctCount > 1 && p.distinctCount <= 12) {
      return 1 + (SEVERITY_NAME.test(p.name) ? 0.5 : 0);
    }

    return 0;
  });
  const locationField = bestBy(profiles, (p) =>
    p.name === timeField || !LOCATION_NAME.test(p.name) ? 0 : 1 + p.filledRatio
  );
  const categoryField = bestBy(profiles, (p) => {
    // Location is already shown in the callout, so it must not double as the
    // category too - otherwise one column drives two different channels.
    if (
      p.name === timeField ||
      p.name === severityField ||
      p.name === locationField
    ) {
      return 0;
    }

    // A category is something that repeats. A column with a distinct value on
    // almost every row is an identifier or a title, not a grouping.
    const repeatCeiling = Math.min(24, Math.max(2, rowCount * 0.6));

    if (p.distinctCount < 2 || p.distinctCount > repeatCeiling) {
      return 0;
    }

    return 1 + (CATEGORY_NAME.test(p.name) ? 1 : 0) - p.distinctCount / 100;
  });
  const titleField = bestBy(profiles, (p) => {
    if (p.name === timeField || p.name === severityField) {
      return 0;
    }

    if (p.averageLength < 2 || p.dateRatio > 0.6) {
      return 0;
    }

    const uniqueness = p.distinctCount;

    // A headline name outranks a body name by 2.5, which is more than the
    // length and uniqueness terms can close (their combined maximum is 1.5).
    // So a column named `title` always beats one named `description`, while a
    // body column is still picked when the data carries no headline at all.
    let nameBonus = 0;
    if (TITLE_NAME.test(p.name)) {
      nameBonus = 3;
    } else if (SUMMARY_NAME.test(p.name)) {
      nameBonus = 0.5;
    }

    const lengthBonus = Math.min(p.averageLength, 80) / 80;

    return nameBonus + lengthBonus + Math.min(uniqueness, 200) / 400;
  });
  const summaryField = bestBy(profiles, (p) =>
    p.name === titleField || p.averageLength < 60 ? 0 : p.averageLength / 100
  );

  return {
    timeField,
    titleField,
    severityField,
    categoryField,
    locationField,
    summaryField,
  };
};

// --- application ---------------------------------------------------------

const resolveSeverity = (
  value: unknown,
  numericBounds: Readonly<{ min: number; max: number }> | null
): WorldEventSeverity => {
  const word = toText(value).toLowerCase();
  const mapped = SEVERITY_WORDS[word];

  if (mapped !== undefined) {
    return mapped;
  }

  const numeric = parseNumber(value);

  if (numeric !== null && numericBounds !== null) {
    const span = numericBounds.max - numericBounds.min;

    if (span <= 0) {
      return "medium";
    }

    const ratio = (numeric - numericBounds.min) / span;
    const index = Math.min(
      SEVERITY_ORDER.length - 1,
      Math.floor(ratio * SEVERITY_ORDER.length)
    );

    return SEVERITY_ORDER[index] ?? "medium";
  }

  return "medium";
};

const applyMapping = (
  rows: readonly Row[],
  mapping: FieldMapping
): readonly WorldEvent[] => {
  const { severityField } = mapping;
  const severityNumbers =
    severityField === null
      ? []
      : rows
          .map((row) => parseNumber(row[severityField]))
          .filter((value): value is number => value !== null);
  const numericBounds =
    severityNumbers.length > 0
      ? {
          min: Math.min(...severityNumbers),
          max: Math.max(...severityNumbers),
        }
      : null;

  const fallbackStart = Date.now() - rows.length * 86_400_000;

  return rows.flatMap((row, index) => {
    const rawTime =
      mapping.timeField === null
        ? null
        : parseTimestamp(row[mapping.timeField]);
    // Rows without a usable time are spread evenly so nothing is silently dropped.
    const timestampMs = rawTime ?? fallbackStart + index * 86_400_000;
    const title =
      (mapping.titleField === null ? "" : toText(row[mapping.titleField])) ||
      `Row ${index + 1}`;
    const category =
      (mapping.categoryField === null
        ? ""
        : toText(row[mapping.categoryField])) || "general";
    const locationLabel =
      mapping.locationField === null ? "" : toText(row[mapping.locationField]);
    const summary =
      mapping.summaryField === null ? "" : toText(row[mapping.summaryField]);

    const event: WorldEvent = {
      id: `dropped-${index}`,
      title,
      timestampMs,
      severity: resolveSeverity(
        mapping.severityField === null ? null : row[mapping.severityField],
        numericBounds
      ),
      category,
      ...(summary.length > 0 ? { summary } : {}),
      ...(locationLabel.length > 0
        ? { location: { label: locationLabel } }
        : {}),
    };

    return [event];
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

const adaptDropped = (fileName: string, text: string): AdaptResult => {
  const format = detectFormat(fileName, text);
  const rows = parseRows(text, format);

  if (rows.length === 0) {
    const advice = BLOCKED_ADVICE[format] ?? BLOCKED_ADVICE.unknown;

    return {
      status: "blocked",
      format,
      advisories: advice === undefined ? [] : [advice],
    };
  }

  const profiles = profileColumns(rows);
  const mapping = inferMapping(profiles, rows.length);
  const columns = profiles.map((profile) => profile.name);

  return {
    status: "ok",
    dataset: {
      events: applyMapping(rows, mapping),
      mapping,
      columns,
      rowCount: rows.length,
      notes: describeMapping(mapping, rows.length),
      format,
      advisories: buildAdvisories(
        format,
        rows,
        Object.values(mapping),
        columns
      ),
    },
  };
};

const reapplyMapping = (
  text: string,
  format: DroppedFormat,
  mapping: FieldMapping
): readonly WorldEvent[] => applyMapping(parseRows(text, format), mapping);

export { adaptDropped, reapplyMapping };
export type { AdaptedDataset, FieldMapping };
