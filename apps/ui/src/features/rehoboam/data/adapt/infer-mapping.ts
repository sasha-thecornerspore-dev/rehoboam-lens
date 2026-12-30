import {
  parseNumber,
  parseTimestamp,
  SEVERITY_WORDS,
  toSafeUrl,
  toText,
} from "./cell-values";
import type { Row } from "./parse-rows";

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

/** Prefers the article over an image when a feed carries both. */
const LINK_NAME = /^(link|url|href|source|permalink)$/i;

type FieldMapping = Readonly<{
  timeField: string | null;
  titleField: string | null;
  severityField: string | null;
  categoryField: string | null;
  locationField: string | null;
  summaryField: string | null;
  linkField: string | null;
}>;

type ColumnProfile = Readonly<{
  name: string;
  distinctCount: number;
  filledRatio: number;
  dateRatio: number;
  numberRatio: number;
  severityWordRatio: number;
  linkRatio: number;
  averageLength: number;
}>;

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
    const linkHits = filled.filter(
      (value) => toSafeUrl(toText(value)) !== null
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
      linkRatio: filled.length === 0 ? 0 : linkHits.length / filled.length,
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
  const linkField = bestBy(profiles, (p) =>
    p.linkRatio < 0.6 ? 0 : p.linkRatio + (LINK_NAME.test(p.name) ? 0.5 : 0)
  );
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

    if (p.averageLength < 2 || p.dateRatio > 0.6 || p.linkRatio > 0.6) {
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
    p.name === titleField || p.linkRatio > 0.6 || p.averageLength < 60
      ? 0
      : p.averageLength / 100
  );

  return {
    timeField,
    titleField,
    severityField,
    categoryField,
    locationField,
    summaryField,
    linkField,
  };
};

export { inferMapping, profileColumns };
export type { FieldMapping };
