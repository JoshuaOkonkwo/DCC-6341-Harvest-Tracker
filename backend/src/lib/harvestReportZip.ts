import { inflateRawSync } from "node:zlib";

const END_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_ENTRY = 0x04034b50;
const MAX_EXPANDED_BYTES = 24 * 1024 * 1024;
const MAX_PARTS = 256;

// XLSX files are ZIP archives. Bound actual expansion before handing an uploaded workbook to
// ExcelJS, which loads the workbook in memory. Normal small ZIPs fit ZIP32; no split or ZIP64
// archives are needed for this report size.
export function checkWorkbookSize(file: Buffer) {
  const end = findEnd(file);
  const disk = file.readUInt16LE(end + 4);
  const directoryDisk = file.readUInt16LE(end + 6);
  const partsOnDisk = file.readUInt16LE(end + 8);
  const partCount = file.readUInt16LE(end + 10);
  const directoryBytes = file.readUInt32LE(end + 12);
  let cursor = file.readUInt32LE(end + 16);
  const directoryStart = cursor;
  if (
    disk ||
    directoryDisk ||
    partsOnDisk !== partCount ||
    partCount > MAX_PARTS ||
    cursor + directoryBytes !== end
  )
    throw new Error("Unsupported workbook archive");

  let expanded = 0;
  for (let i = 0; i < partCount; i++) {
    if (cursor + 46 > end || file.readUInt32LE(cursor) !== DIRECTORY_ENTRY) {
      throw new Error("Invalid workbook archive");
    }
    const flags = file.readUInt16LE(cursor + 8);
    const method = file.readUInt16LE(cursor + 10);
    const size = file.readUInt32LE(cursor + 20);
    const declared = file.readUInt32LE(cursor + 24);
    const local = file.readUInt32LE(cursor + 42);
    if (flags & 1 || local + 30 > directoryStart || file.readUInt32LE(local) !== LOCAL_ENTRY) {
      throw new Error("Invalid workbook entry");
    }
    const start = local + 30 + file.readUInt16LE(local + 26) + file.readUInt16LE(local + 28);
    const remaining = MAX_EXPANDED_BYTES - expanded;
    if (start + size > directoryStart || declared > remaining || (method !== 0 && method !== 8)) {
      throw new Error("Unsupported workbook entry");
    }
    const actual =
      method === 0
        ? size
        : inflateRawSync(file.subarray(start, start + size), {
            maxOutputLength: Math.max(remaining, 1),
          }).length;
    if (actual !== declared) throw new Error("Invalid workbook entry size");
    expanded += actual;
    cursor +=
      46 +
      file.readUInt16LE(cursor + 28) +
      file.readUInt16LE(cursor + 30) +
      file.readUInt16LE(cursor + 32);
  }
  if (cursor !== end) throw new Error("Invalid workbook directory size");
}

function findEnd(file: Buffer) {
  for (let end = file.length - 22; end >= Math.max(0, file.length - 65557); end--) {
    if (
      file.readUInt32LE(end) === END_DIRECTORY &&
      end + 22 + file.readUInt16LE(end + 20) === file.length
    )
      return end;
  }
  throw new Error("Invalid workbook archive");
}
