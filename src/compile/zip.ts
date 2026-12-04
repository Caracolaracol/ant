// Escritor de archivos ZIP mínimo, sin dependencias: un .docx (y más adelante un .epub) es un ZIP
// con archivos XML adentro. Comprime con `CompressionStream("deflate-raw")` del navegador cuando
// existe; si no, guarda los archivos sin comprimir, que también es un ZIP válido.

/** Un archivo dentro del ZIP. */
export interface ZipEntry {
  name: string;
  content: Uint8Array | string;
  /** `false` para guardarlo sin comprimir (el `mimetype` de un EPUB lo exige). */
  compressIt?: boolean;
}

/** Tabla del CRC-32 (el control de integridad que lleva cada archivo del ZIP). */
const TABLA_DEL_CRC32 = (() => {
  const tabla = new Uint32Array(256);
  for (let byte = 0; byte < 256; byte++) {
    let valor = byte;
    for (let bit = 0; bit < 8; bit++) valor = valor & 1 ? 0xedb88320 ^ (valor >>> 1) : valor >>> 1;
    tabla[byte] = valor >>> 0;
  }
  return tabla;
})();

/** CRC-32 de unos bytes. */
export function computeCrc32(bytes: Uint8Array): number {
  let valorDelCrc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) valorDelCrc = TABLA_DEL_CRC32[(valorDelCrc ^ bytes[i]) & 0xff] ^ (valorDelCrc >>> 8);
  return (valorDelCrc ^ 0xffffffff) >>> 0;
}

/** Comprime con el `CompressionStream` del sistema (`deflate-raw` para ZIP, `deflate` para PDF), o `null` si no está. */
export async function compressBytes(bytes: Uint8Array, compressionFormat: "deflate-raw" | "deflate"): Promise<Uint8Array | null> {
  try {
    if (typeof CompressionStream === "undefined") return null;
    const compressedStream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream(compressionFormat as CompressionFormat));
    return new Uint8Array(await new Response(compressedStream).arrayBuffer());
  } catch {
    return null;
  }
}

/** Une varios trozos de bytes en uno. */
export function joinBytes(chunks: Uint8Array[]): Uint8Array {
  const largoTotal = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const joinedBytes = new Uint8Array(largoTotal);
  let position = 0;
  for (const trozo of chunks) {
    joinedBytes.set(trozo, position);
    position += trozo.length;
  }
  return joinedBytes;
}

/** Arma el ZIP con los archivos en el orden dado. */
export async function createZip(files: ZipEntry[]): Promise<Uint8Array> {
  const utf8Encoder = new TextEncoder();
  const localHeaders: Uint8Array[] = [];
  const centralDirectory: Uint8Array[] = [];
  let zipEntryOffset = 0;
  // Fecha y hora en formato MS-DOS (las del momento de exportar).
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
    localHeader.setUint16(6, 0x0800, true); // nombres en UTF-8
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
