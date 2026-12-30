import type { WorldEventSeverity } from "~/features/rehoboam/engine/types";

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

/** Only web links: a dropped file must not be able to supply `javascript:`. */
const toSafeUrl = (text: string): string | null => {
  if (!/^https?:\/\//i.test(text) || !URL.canParse(text)) {
    return null;
  }

  return new URL(text).href;
};

const formatCoordinates = (latitude: number, longitude: number): string =>
  `${Math.abs(latitude).toFixed(2)}°${latitude < 0 ? "S" : "N"} ${Math.abs(
    longitude
  ).toFixed(2)}°${longitude < 0 ? "W" : "E"}`;

export {
  formatCoordinates,
  parseNumber,
  parseTimestamp,
  resolveSeverity,
  SEVERITY_WORDS,
  toSafeUrl,
  toText,
};
