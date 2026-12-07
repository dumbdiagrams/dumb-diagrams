/** A minimal ZIP writer (stored, uncompressed) for downloading a handful of small text files. */
const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function record(fields: Array<[width: 2 | 4, value: number]>, tail: Uint8Array): Uint8Array {
  const out = new Uint8Array(fields.reduce((sum, [width]) => sum + width, 0) + tail.length);
  const view = new DataView(out.buffer);
  let offset = 0;
  for (const [width, value] of fields) {
    if (width === 2) view.setUint16(offset, value, true);
    else view.setUint32(offset, value, true);
    offset += width;
  }
  out.set(tail, offset);
  return out;
}

export function createZip(files: ReadonlyArray<{ path: string; content: string }>): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const UTF8_NAMES = 0x0800;
  const DOS_EPOCH = 0x21;
  const body: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.path);
    const data = encoder.encode(file.content);
    const shared: Array<[2 | 4, number]> = [
      [2, 20],
      [2, UTF8_NAMES],
      [2, 0],
      [2, 0],
      [2, DOS_EPOCH],
      [4, crc32(data)],
      [4, data.length],
      [4, data.length],
      [2, name.length],
      [2, 0],
    ];
    const local = record([[4, 0x04034b50], ...shared], name);
    body.push(local, data);
    directory.push(record([[4, 0x02014b50], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]], name));
    offset += local.length + data.length;
  }
  const directorySize = directory.reduce((sum, part) => sum + part.length, 0);
  const end = record(
    [
      [4, 0x06054b50],
      [2, 0],
      [2, 0],
      [2, files.length],
      [2, files.length],
      [4, directorySize],
      [4, offset],
      [2, 0],
    ],
    new Uint8Array(),
  );
  const parts = [...body, ...directory, end];
  const zip = new Uint8Array(offset + directorySize + end.length);
  let position = 0;
  for (const part of parts) {
    zip.set(part, position);
    position += part.length;
  }
  return zip;
}
