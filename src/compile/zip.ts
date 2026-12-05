// Minimal ZIP file writer, without dependencies: a .docx (and later an .epub) is a ZIP with XML
// files inside. It compresses with the browser's `CompressionStream("deflate-raw")` when available;
// otherwise it stores the files uncompressed, which is also a valid ZIP.

/** A file inside the ZIP. */
export interface ZipEntry {
  name: string;
  content: Uint8Array | string;
  /** `false` to store it uncompressed (an EPUB's `mimetype` requires it). */
  compressIt?: boolean;
}

/** CRC-32 table (the integrity check each file in the ZIP carries). */
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let byte = 0; byte < 256; byte++) {
    let value = byte;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[byte] = value >>> 0;
  }
  return table;
})();

/** CRC-32 of some bytes. */
export function computeCrc32(bytes: Uint8Array): number {
  let crcValue = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crcValue = CRC32_TABLE[(crcValue ^ bytes[i]) & 0xff] ^ (crcValue >>> 8);
  return (crcValue ^ 0xffffffff) >>> 0;
}

/** Compresses with the system's `CompressionStream` (`deflate-raw` for ZIP, `deflate` for PDF), or `null` if unavailable. */
export async function compressBytes(bytes: Uint8Array, compressionFormat: "deflate-raw" | "deflate"): Promise<Uint8Array | null> {
  try {
    if (typeof CompressionStream === "undefined") return null;
    const compressedStream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream(compressionFormat as CompressionFormat));
    return new Uint8Array(await new Response(compressedStream).arrayBuffer());
  } catch {
    return null;
  }
}

/** Joins several byte chunks into one. */
export function joinBytes(chunks: Uint8Array[]): Uint8Array {
  const totalLength = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const joinedBytes = new Uint8Array(totalLength);
  let position = 0;
  for (const chunk of chunks) {
    joinedBytes.set(chunk, position);
    position += chunk.length;
  }
  return joinedBytes;
}

/** Builds the ZIP with the files in the given order. */
export async function createZip(files: ZipEntry[]): Promise<Uint8Array> {
  const utf8Encoder = new TextEncoder();
  const localHeaders: Uint8Array[] = [];
  const centralDirectory: Uint8Array[] = [];
  let zipEntryOffset = 0;
  // Date and time in MS-DOS format (those of the export moment).
  const now = new Date();
  const msDosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const msDosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

  for (const file of files) {
    const nameBytes = utf8Encoder.encode(file.name);
    const contentBytesOf = typeof file.content === "string" ? utf8Encoder.encode(file.content) : file.content;
    const compressedContent = file.compressIt === false ? null : await compressBytes(contentBytesOf, "deflate-raw");
    const compressionMethod = compressedContent ? 8 : 0;
    const storedBytes = compressedContent ?? contentBytesOf;
    const contentCrc = computeCrc32(contentBytesOf);

    const localHeader = new DataView(new ArrayBuffer(30));
    localHeader.setUint32(0, 0x04034b50, true);
    localHeader.setUint16(4, 20, true);
    localHeader.setUint16(6, 0x0800, true); // names in UTF-8
    localHeader.setUint16(8, compressionMethod, true);
    localHeader.setUint16(10, msDosTime, true);
    localHeader.setUint16(12, msDosDate, true);
    localHeader.setUint32(14, contentCrc, true);
    localHeader.setUint32(18, storedBytes.length, true);
    localHeader.setUint32(22, contentBytesOf.length, true);
    localHeader.setUint16(26, nameBytes.length, true);
    localHeader.setUint16(28, 0, true);
    localHeaders.push(new Uint8Array(localHeader.buffer), nameBytes, storedBytes);

    const directoryEntry = new DataView(new ArrayBuffer(46));
    directoryEntry.setUint32(0, 0x02014b50, true);
    directoryEntry.setUint16(4, 20, true);
    directoryEntry.setUint16(6, 20, true);
    directoryEntry.setUint16(8, 0x0800, true);
    directoryEntry.setUint16(10, compressionMethod, true);
    directoryEntry.setUint16(12, msDosTime, true);
    directoryEntry.setUint16(14, msDosDate, true);
    directoryEntry.setUint32(16, contentCrc, true);
    directoryEntry.setUint32(20, storedBytes.length, true);
    directoryEntry.setUint32(24, contentBytesOf.length, true);
    directoryEntry.setUint16(28, nameBytes.length, true);
    directoryEntry.setUint32(42, zipEntryOffset, true);
    centralDirectory.push(new Uint8Array(directoryEntry.buffer), nameBytes);
    zipEntryOffset += 30 + nameBytes.length + storedBytes.length;
  }

  const centralDirectoryLength = centralDirectory.reduce((total, chunk) => total + chunk.length, 0);
  const directoryEnd = new DataView(new ArrayBuffer(22));
  directoryEnd.setUint32(0, 0x06054b50, true);
  directoryEnd.setUint16(8, files.length, true);
  directoryEnd.setUint16(10, files.length, true);
  directoryEnd.setUint32(12, centralDirectoryLength, true);
  directoryEnd.setUint32(16, zipEntryOffset, true);
  return joinBytes([...localHeaders, ...centralDirectory, new Uint8Array(directoryEnd.buffer)]);
}
