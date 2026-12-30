import { crc32, deflateRawSync } from "node:zlib";

const u16 = (value: number): Buffer => {
  const buffer = Buffer.alloc(2);
  buffer.writeUInt16LE(value);

  return buffer;
};

const u32 = (value: number): Buffer => {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32LE(value);

  return buffer;
};

/** Builds a real deflated zip, so the reader is tested against the format. */
const buildZip = (
  files: Readonly<Record<string, string | Uint8Array>>
): Uint8Array<ArrayBuffer> => {
  const locals: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(files)) {
    const raw = Buffer.from(content);
    const data = deflateRawSync(raw);
    const nameBytes = Buffer.from(name);
    const shared = Buffer.concat([
      u16(20),
      u16(0),
      u16(8),
      u32(0),
      u32(crc32(raw)),
      u32(data.length),
      u32(raw.length),
      u16(nameBytes.length),
      u16(0),
    ]);
    const local = Buffer.concat([u32(0x04_03_4b_50), shared, nameBytes, data]);

    directory.push(
      Buffer.concat([
        u32(0x02_01_4b_50),
        u16(20),
        shared,
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(offset),
        nameBytes,
      ])
    );
    locals.push(local);
    offset += local.length;
  }

  const directoryBytes = Buffer.concat(directory);

  return new Uint8Array(
    Buffer.concat([
      ...locals,
      directoryBytes,
      u32(0x06_05_4b_50),
      u16(0),
      u16(0),
      u16(directory.length),
      u16(directory.length),
      u32(directoryBytes.length),
      u32(offset),
      u16(0),
    ])
  );
};

const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELATIONSHIPS =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/** Style 1 is a date. Serial 46357 is 2026-12-01. */
const buildWorkbook = (
  sheets: Readonly<Record<string, string>>
): Uint8Array<ArrayBuffer> => {
  const names = Object.keys(sheets);

  return buildZip({
    "[Content_Types].xml": "<Types/>",
    "xl/workbook.xml": `<workbook xmlns="${MAIN}" xmlns:r="${RELATIONSHIPS}"><sheets>${names
      .map((name, i) => `<sheet name="${name}" sheetId="${i}" r:id="r${i}"/>`)
      .join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships>${names
      .map(
        (_, i) => `<Relationship Id="r${i}" Target="worksheets/sheet${i}.xml"/>`
      )
      .join("")}</Relationships>`,
    "xl/sharedStrings.xml": `<sst xmlns="${MAIN}"><si><t>when</t></si><si><t>title</t></si><si><r><t>Bridge </t></r><r><t>closed</t></r></si></sst>`,
    "xl/styles.xml": `<styleSheet xmlns="${MAIN}"><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>`,
    ...Object.fromEntries(
      names.map((name, i) => [
        `xl/worksheets/sheet${i}.xml`,
        `<worksheet xmlns="${MAIN}"><sheetData>${sheets[name]}</sheetData></worksheet>`,
      ])
    ),
  });
};

export { buildWorkbook, buildZip };
