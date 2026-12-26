import { deflateRawSync } from "node:zlib";

export const MAX_ZIP_FILES = 1000;
export const MAX_ZIP_BYTES = 200 * 1024 * 1024; // 200 MB

export interface ZipEntryInput {
  /** Ruta relativa dentro del ZIP, usando '/' (ej. "02. Escritos/demanda.pdf") */
  path: string;
  data: Buffer;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function sanitizeZipPath(rawPath: string): string {
  const segments = rawPath
    .replace(/\\/g, "/")
    .split("/")
    .map((seg) =>
      seg
        .replace(/[\x00-\x1f<>:"|?*]/g, "_")
        .replace(/^\.+$/, "")
        .trim()
    )
    .filter(Boolean);
  return segments.join("/") || "archivo";
}

function deduplicateZipPath(path: string, seen: Set<string>): string {
  if (!seen.has(path)) {
    seen.add(path);
    return path;
  }
  const slashIdx = path.lastIndexOf("/");
  const dir = slashIdx >= 0 ? path.slice(0, slashIdx + 1) : "";
  const file = slashIdx >= 0 ? path.slice(slashIdx + 1) : path;
  const dotIdx = file.lastIndexOf(".");
  const base = dotIdx > 0 ? file.slice(0, dotIdx) : file;
  const ext = dotIdx > 0 ? file.slice(dotIdx) : "";

  let counter = 2;
  let candidate = `${dir}${base} (${counter})${ext}`;
  while (seen.has(candidate)) {
    counter++;
    candidate = `${dir}${base} (${counter})${ext}`;
  }
  seen.add(candidate);
  return candidate;
}

function dosDateTime(now: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, now.getFullYear());
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);
  return { dosTime, dosDate };
}

/**
 * Construye un archivo PKZIP estándar (UTF-8) con soporte de carpetas anidadas
 * y compresión DEFLATE sin dependencias externas.
 */
export function buildZipArchive(entries: ZipEntryInput[]): Buffer {
  if (entries.length > MAX_ZIP_FILES) {
    throw new Error(`El ZIP no puede superar los ${MAX_ZIP_FILES} archivos.`);
  }

  const now = new Date();
  const { dosTime, dosDate } = dosDateTime(now);
  const seenPaths = new Set<string>();
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const cleanPath = deduplicateZipPath(sanitizeZipPath(entry.path), seenPaths);
    const nameBuf = Buffer.from(cleanPath, "utf-8");
    const rawData = entry.data;
    const checksum = crc32(rawData);

    // Usar DEFLATE solo si comprime de verdad; si ya viene comprimido (PDF/JPG/PNG) usar STORE
    const deflated = rawData.length > 64 ? deflateRawSync(rawData) : rawData;
    const useDeflate = deflated.length < rawData.length;
    const payload = useDeflate ? deflated : rawData;
    const method = useDeflate ? 8 : 0;

    // Local File Header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, payload);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // local header offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirBuffer = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // End of central directory signature
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // start disk
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localParts, centralDirBuffer, eocd]);
}
