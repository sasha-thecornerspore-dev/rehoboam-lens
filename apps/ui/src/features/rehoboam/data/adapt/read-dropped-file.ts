import type { AdaptedDataset } from "./adapt-dropped-data";
import { adaptDropped, adaptRows } from "./adapt-dropped-data";
import type { Advisory } from "./inspect-dropped";
import { BLOCKED_ADVICE } from "./inspect-dropped";
import { isWorkbook, readWorkbook } from "./read-workbook";
import type { ByteBudget, ZipEntry } from "./read-zip";
import { extractZipEntry, isZip, readZipEntries } from "./read-zip";

type LoadedFile = Readonly<{ fileName: string; dataset: AdaptedDataset }>;

type BlockedFile = Readonly<{
  fileName: string;
  advisories: readonly Advisory[];
}>;

type ReadOutcome = Readonly<{
  loaded: readonly LoadedFile[];
  blocked: readonly BlockedFile[];
}>;

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_INFLATED_BYTES = 64 * 1024 * 1024;
const MAX_ARCHIVE_FILES = 20;

const blockedOutcome = (
  fileName: string,
  title: string,
  detail: string
): ReadOutcome => ({
  loaded: [],
  blocked: [{ fileName, advisories: [{ kind: "blocked", title, detail }] }],
});

const mergeOutcomes = (outcomes: readonly ReadOutcome[]): ReadOutcome => ({
  loaded: outcomes.flatMap((outcome) => outcome.loaded),
  blocked: outcomes.flatMap((outcome) => outcome.blocked),
});

/** Excel's "Unicode text" export is UTF-16, which decodes to noise as UTF-8. */
const decodeText = (bytes: Uint8Array): string => {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes);
  }

  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes);
  }

  return new TextDecoder().decode(bytes);
};

const readText = (fileName: string, text: string): ReadOutcome => {
  const result = adaptDropped(fileName, text);

  return result.status === "ok"
    ? { loaded: [{ fileName, dataset: result.dataset }], blocked: [] }
    : { loaded: [], blocked: [{ fileName, advisories: result.advisories }] };
};

/** Folders, and the metadata macOS adds to every archive it makes. */
const isArchiveContent = ({ name }: ZipEntry): boolean =>
  !name.endsWith("/") &&
  !name.startsWith("__MACOSX/") &&
  !(name.split("/").pop() ?? "").startsWith(".");

const readBytes = async (
  fileName: string,
  bytes: Uint8Array,
  budget: ByteBudget,
  isNested: boolean
): Promise<ReadOutcome> => {
  if (!isZip(bytes)) {
    return readText(fileName, decodeText(bytes));
  }

  const entries = readZipEntries(bytes);

  if (isWorkbook(entries)) {
    const sheets = await readWorkbook(bytes, entries, budget);

    if (sheets.length === 0) {
      return blockedOutcome(
        fileName,
        "This workbook has no rows",
        "Every sheet is empty, or holds only a header row."
      );
    }

    return {
      loaded: sheets.map((sheet) => ({
        fileName:
          sheets.length === 1 ? fileName : `${fileName} / ${sheet.name}`,
        dataset: adaptRows(sheet.rows, "spreadsheet"),
      })),
      blocked: [],
    };
  }

  // Word, PowerPoint and OpenDocument files are zips too, but what is inside
  // them is markup rather than files anyone meant to drop.
  const isDocument = entries.some(
    ({ name }) => name === "[Content_Types].xml" || name === "mimetype"
  );

  if (isDocument || isNested) {
    return {
      loaded: [],
      blocked: [{ fileName, advisories: [BLOCKED_ADVICE.archive] }],
    };
  }

  const contents = entries.filter(isArchiveContent);
  const outcomes: ReadOutcome[] = [];

  for (const entry of contents.slice(0, MAX_ARCHIVE_FILES)) {
    // One at a time, so the byte budget stops the archive at the first file
    // that exceeds it.
    const content = await extractZipEntry(bytes, entry, budget);

    outcomes.push(await readBytes(entry.name, content, budget, true));
  }

  if (contents.length > MAX_ARCHIVE_FILES) {
    outcomes.push(
      blockedOutcome(
        fileName,
        `${contents.length - MAX_ARCHIVE_FILES} more files were not read`,
        `Only the first ${MAX_ARCHIVE_FILES} files of an archive are opened.`
      )
    );
  }

  return contents.length === 0
    ? blockedOutcome(fileName, "This archive is empty", "It holds no files.")
    : mergeOutcomes(outcomes);
};

const readDroppedFile = async (
  file: File,
  maxInflatedBytes: number
): Promise<ReadOutcome> => {
  if (file.size > MAX_BYTES) {
    return blockedOutcome(
      file.name,
      "File is larger than 8 MB",
      "Everything is read in this tab, so size is capped. Split the file or export fewer columns."
    );
  }

  try {
    return await readBytes(
      file.name,
      new Uint8Array(await file.arrayBuffer()),
      { remaining: maxInflatedBytes },
      false
    );
  } catch (error) {
    return blockedOutcome(
      file.name,
      "Could not read this file",
      error instanceof Error ? error.message : "The file may be damaged."
    );
  }
};

const readDroppedFiles = async (
  files: readonly File[],
  maxInflatedBytes = MAX_INFLATED_BYTES
): Promise<ReadOutcome> =>
  mergeOutcomes(
    await Promise.all(
      files.map((file) => readDroppedFile(file, maxInflatedBytes))
    )
  );

export { readDroppedFiles, readText };
export type { BlockedFile, LoadedFile, ReadOutcome };
