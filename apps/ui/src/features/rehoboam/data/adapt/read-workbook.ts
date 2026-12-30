import type { Row } from "./parse-rows";
import { extractZipEntry } from "./read-zip";
import type { ByteBudget, ZipEntry } from "./read-zip";

/**
 * Reads the cell values out of an .xlsx. Formulas contribute the result Excel
 * last saved; charts, styling and macros are ignored.
 */
type WorkbookSheet = Readonly<{ name: string; rows: readonly Row[] }>;

type CellContext = Readonly<{
  sharedStrings: readonly string[];
  dateStyles: ReadonlySet<number>;
  epochOffsetDays: number;
}>;

const WORKBOOK_PATH = "xl/workbook.xml";
const RELATIONSHIP_NAMESPACE =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
// Days between Excel's day zero and 1970-01-01 in the default date system.
const EPOCH_1900_DAYS = 25_569;
// Workbooks made by old Mac versions count from 1904 instead.
const EPOCH_1904_DAYS = EPOCH_1900_DAYS - 1462;
const MS_PER_DAY = 86_400_000;

const parseXmlPart = (text: string): Document => {
  const parsed = new DOMParser().parseFromString(text, "application/xml");

  if (parsed.querySelector("parsererror") !== null) {
    throw new Error("workbook part is not valid XML");
  }

  return parsed;
};

const byTag = (parent: Document | Element, tag: string): Element[] => [
  ...parent.getElementsByTagNameNS("*", tag),
];

/** Joins text runs, leaving out the phonetic guides Excel adds to CJK text. */
const readText = (element: Element): string =>
  byTag(element, "t")
    .filter((node) => node.parentElement?.localName !== "rPh")
    .map((node) => node.textContent)
    .join("");

const isDateFormat = (formatId: number, code: string | undefined): boolean => {
  if (code === undefined) {
    // Built-in formats: 14-17 are dates and 22 is a date with a time. The
    // other time formats are durations, which have no place on a calendar.
    return (formatId >= 14 && formatId <= 17) || formatId === 22;
  }

  // Quoted text, escapes and [colour] sections may contain y or d by accident.
  return /[yd]/i.test(code.replaceAll(/"[^"]*"|\\.|\[[^\]]*\]/g, ""));
};

const readDateStyles = (styles: Document): ReadonlySet<number> => {
  const codes = new Map(
    byTag(styles, "numFmt").map((format) => [
      Number(format.getAttribute("numFmtId")),
      format.getAttribute("formatCode") ?? "",
    ])
  );
  const cellFormats = byTag(styles, "cellXfs").at(0);
  const dateStyles = new Set<number>();

  if (cellFormats === undefined) {
    return dateStyles;
  }

  byTag(cellFormats, "xf").forEach((format, index) => {
    const formatId = Number(format.getAttribute("numFmtId"));

    if (isDateFormat(formatId, codes.get(formatId))) {
      dateStyles.add(index);
    }
  });

  return dateStyles;
};

const toIsoDate = (serial: number, epochOffsetDays: number): string | null => {
  const date = new Date(Math.round((serial - epochOffsetDays) * MS_PER_DAY));

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const readCell = (cell: Element, context: CellContext): string | number => {
  const type = cell.getAttribute("t") ?? "n";

  if (type === "inlineStr") {
    return readText(cell);
  }

  const raw = byTag(cell, "v")[0]?.textContent ?? "";

  if (type === "s") {
    return context.sharedStrings[Number(raw)] ?? "";
  }

  if (type === "b") {
    return raw === "1" ? "true" : "false";
  }

  // "e" is a formula error such as #N/A, which is an absent value here.
  if (type === "e" || raw === "") {
    return "";
  }

  const numeric = Number(raw);

  if (type !== "n" || !Number.isFinite(numeric)) {
    return raw;
  }

  if (context.dateStyles.has(Number(cell.getAttribute("s") ?? "0"))) {
    return toIsoDate(numeric, context.epochOffsetDays) ?? numeric;
  }

  return numeric;
};

/** "C12" is column 2. Cells without a reference follow the previous one. */
const readColumnIndex = (cell: Element, fallback: number): number => {
  const letters = /^[A-Z]+/.exec(cell.getAttribute("r") ?? "")?.[0];

  if (letters === undefined) {
    return fallback;
  }

  let index = 0;

  for (const letter of letters) {
    index = index * 26 + (letter.codePointAt(0) ?? 64) - 64;
  }

  return index - 1;
};

const readGrid = (
  sheet: Document,
  context: CellContext
): ReadonlyMap<number, string | number>[] =>
  byTag(sheet, "row")
    .map((row) => {
      const cells = new Map<number, string | number>();
      let next = 0;

      for (const cell of byTag(row, "c")) {
        const column = readColumnIndex(cell, next);
        const value = readCell(cell, context);

        next = column + 1;

        if (value !== "") {
          cells.set(column, value);
        }
      }

      return cells;
    })
    .filter((cells) => cells.size > 0);

/**
 * Sheets often open with a title line above the table, so the header is the
 * first row at least half as wide as the widest one.
 */
const gridToRows = (
  grid: readonly ReadonlyMap<number, string | number>[]
): readonly Row[] => {
  const widest = grid.reduce((width, cells) => Math.max(width, cells.size), 0);
  const headerIndex = grid.findIndex((cells) => cells.size * 2 >= widest);
  // -1 when there are no rows, where at() finds nothing either.
  const header = grid.at(headerIndex);

  if (header === undefined) {
    return [];
  }

  const columnCount = grid.reduce(
    (count, cells) => Math.max(count, ...[...cells.keys()].map((k) => k + 1)),
    0
  );
  const names: string[] = [];
  const taken = new Set<string>();

  for (let column = 0; column < columnCount; column += 1) {
    const base = String(header.get(column) ?? "").trim() || `column_${column}`;
    const name = taken.has(base) ? `${base}_${column}` : base;

    taken.add(name);
    names.push(name);
  }

  return grid
    .slice(headerIndex + 1)
    .map((cells) =>
      Object.fromEntries(
        names.map((name, column) => [name, cells.get(column) ?? ""])
      )
    );
};

const isWorkbook = (entries: readonly ZipEntry[]): boolean =>
  entries.some((entry) => entry.name === WORKBOOK_PATH);

const readWorkbook = async (
  bytes: Uint8Array,
  entries: readonly ZipEntry[],
  budget: ByteBudget
): Promise<readonly WorkbookSheet[]> => {
  const readPart = async (path: string): Promise<Document | null> => {
    const entry = entries.find((candidate) => candidate.name === path);

    return entry === undefined
      ? null
      : parseXmlPart(
          new TextDecoder().decode(await extractZipEntry(bytes, entry, budget))
        );
  };

  const [workbook, relationships, strings, styles] = await Promise.all([
    readPart(WORKBOOK_PATH),
    readPart("xl/_rels/workbook.xml.rels"),
    readPart("xl/sharedStrings.xml"),
    readPart("xl/styles.xml"),
  ]);

  if (workbook === null || relationships === null) {
    throw new Error("workbook is incomplete");
  }

  const uses1904 = ["1", "true"].includes(
    byTag(workbook, "workbookPr")[0]?.getAttribute("date1904") ?? ""
  );
  const context: CellContext = {
    sharedStrings: strings === null ? [] : byTag(strings, "si").map(readText),
    dateStyles: styles === null ? new Set() : readDateStyles(styles),
    epochOffsetDays: uses1904 ? EPOCH_1904_DAYS : EPOCH_1900_DAYS,
  };
  const targets = new Map(
    byTag(relationships, "Relationship").map((relationship) => [
      relationship.getAttribute("Id"),
      relationship.getAttribute("Target") ?? "",
    ])
  );
  const sheets = await Promise.all(
    byTag(workbook, "sheet").map(async (sheet) => {
      const target =
        targets.get(sheet.getAttributeNS(RELATIONSHIP_NAMESPACE, "id")) ?? "";
      const part = await readPart(
        target.startsWith("/") ? target.slice(1) : `xl/${target}`
      );

      return {
        name: sheet.getAttribute("name") ?? "Sheet",
        rows: part === null ? [] : gridToRows(readGrid(part, context)),
      };
    })
  );

  return sheets.filter((sheet) => sheet.rows.length > 0);
};

export { isWorkbook, readWorkbook };
