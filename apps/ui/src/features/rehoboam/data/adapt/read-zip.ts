/**
 * A minimal zip reader: enough to open an .xlsx or a plain archive with the
 * browser's own DecompressionStream, so no unzip dependency has to ship.
 *
 * Entries are located through the central directory rather than by walking
 * local headers, because streamed zips leave the sizes in local headers empty.
 */
type ZipEntry = Readonly<{
  name: string;
  method: number;
  compressedSize: number;
  localHeaderOffset: number;
}>;

type ByteBudget = { remaining: number };

const END_OF_DIRECTORY = 0x06_05_4b_50;
const DIRECTORY_ENTRY = 0x02_01_4b_50;
const LOCAL_HEADER = 0x04_03_4b_50;
const END_RECORD_BYTES = 22;
const MAX_COMMENT_BYTES = 0xff_ff;
const ENCRYPTED_FLAG = 1;

const isZip = (bytes: Uint8Array): boolean =>
  bytes.length >= 4 &&
  bytes[0] === 0x50 &&
  bytes[1] === 0x4b &&
  bytes[2] === 0x03 &&
  bytes[3] === 0x04;

const toView = (bytes: Uint8Array): DataView =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

const findEndRecord = (view: DataView): number => {
  const last = view.byteLength - END_RECORD_BYTES;
  const first = Math.max(0, last - MAX_COMMENT_BYTES);

  for (let offset = last; offset >= first; offset -= 1) {
    if (view.getUint32(offset, true) === END_OF_DIRECTORY) {
      return offset;
    }
  }

  throw new Error("zip directory not found");
};

const readZipEntries = (bytes: Uint8Array): readonly ZipEntry[] => {
  const view = toView(bytes);
  const end = findEndRecord(view);
  const count = view.getUint16(end + 10, true);
  const entries: ZipEntry[] = [];
  let offset = view.getUint32(end + 16, true);

  for (let index = 0; index < count; index += 1) {
    if (view.getUint32(offset, true) !== DIRECTORY_ENTRY) {
      throw new Error("zip directory is damaged");
    }

    if ((view.getUint16(offset + 8, true) & ENCRYPTED_FLAG) !== 0) {
      throw new Error("zip is password protected");
    }

    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const nameStart = offset + 46;

    entries.push({
      name: new TextDecoder().decode(
        bytes.subarray(nameStart, nameStart + nameLength)
      ),
      method: view.getUint16(offset + 10, true),
      compressedSize: view.getUint32(offset + 20, true),
      localHeaderOffset: view.getUint32(offset + 42, true),
    });
    offset = nameStart + nameLength + extraLength + commentLength;
  }

  return entries;
};

const spend = (budget: ByteBudget, byteCount: number): void => {
  budget.remaining -= byteCount;

  if (budget.remaining < 0) {
    throw new Error("zip expands to more than this page will read");
  }
};

/**
 * The budget is charged as bytes come out, not from the size the zip declares:
 * a few kilobytes can inflate to gigabytes, and the declared size is whatever
 * the file's author wrote.
 */
const inflate = async (
  data: Uint8Array<ArrayBuffer>,
  budget: ByteBudget
): Promise<Uint8Array> => {
  const stream = new DecompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  // A failure surfaces through the reader below; these only have to not go
  // unhandled.
  writer.write(data).catch(() => undefined);
  writer.close().catch(() => undefined);

  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  for (;;) {
    // Chunks of one stream have to be read in order.
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    try {
      spend(budget, value.byteLength);
    } catch (error) {
      reader.cancel().catch(() => undefined);
      throw error;
    }

    chunks.push(value);
    total += value.byteLength;
  }

  const output = new Uint8Array(total);
  let position = 0;

  for (const chunk of chunks) {
    output.set(chunk, position);
    position += chunk.byteLength;
  }

  return output;
};

const extractZipEntry = async (
  bytes: Uint8Array,
  entry: ZipEntry,
  budget: ByteBudget
): Promise<Uint8Array> => {
  const view = toView(bytes);
  const header = entry.localHeaderOffset;

  if (view.getUint32(header, true) !== LOCAL_HEADER) {
    throw new Error("zip entry is damaged");
  }

  const start =
    header +
    30 +
    view.getUint16(header + 26, true) +
    view.getUint16(header + 28, true);
  const data = bytes.slice(start, start + entry.compressedSize);

  if (entry.method === 0) {
    spend(budget, data.byteLength);

    return data;
  }

  if (entry.method === 8) {
    return inflate(data, budget);
  }

  throw new Error("zip uses an unsupported compression method");
};

export { extractZipEntry, isZip, readZipEntries };
export type { ByteBudget, ZipEntry };
