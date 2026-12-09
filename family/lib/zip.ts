/**
 * A zip file written by hand, files stored as they are (JPEGs do not shrink), so the
 * download of a home's photos needs no dependency and can be sent as it is built.
 * Pure: no imports. Limits of this plain format: 65,535 files and 4 GB in all; the
 * caller sends the photos in parts far below both.
 */

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A name safe inside a zip on any computer: no folders, no odd characters, never empty. */
export function zipName(name: string): string {
  const clean = name
    .normalize("NFKD")
    .replace(/[^\w.\- ]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 120);
  return clean || "photo";
}

function dosTime(d: Date): { time: number; date: number } {
  const y = Math.max(1980, d.getUTCFullYear());
  return {
    time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1),
    date: ((y - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate(),
  };
}

interface Entry {
  name: Uint8Array;
  crc: number;
  size: number;
  offset: number;
  time: number;
  date: number;
}

/** Builds a zip piece by piece: `add` returns the bytes to send for one file, `end` the closing index. */
export class ZipWriter {
  private entries: Entry[] = [];
  private offset = 0;
  private names = new Set<string>();

  /** How many files are in so far. */
  get count(): number {
    return this.entries.length;
  }

  add(name: string, data: Uint8Array, when: Date = new Date()): Uint8Array {
    if (this.entries.length >= 65_535) throw new Error("A zip holds at most 65,535 files.");
    // Two photos of the same minute keep both: the second gets "-2".
    let unique = zipName(name);
    for (let n = 2; this.names.has(unique.toLowerCase()); n++) unique = zipName(name).replace(/(\.[^.]*)?$/, (ext) => `-${n}${ext}`);
    this.names.add(unique.toLowerCase());
    const nameBytes = new TextEncoder().encode(unique);
    const { time, date } = dosTime(when);
    const crc = crc32(data);
    const head = new Uint8Array(30 + nameBytes.length);
    const v = new DataView(head.buffer);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 0x0800, true); // names are UTF-8
    v.setUint16(8, 0, true); // stored
    v.setUint16(10, time, true);
    v.setUint16(12, date, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, data.length, true);
    v.setUint32(22, data.length, true);
    v.setUint16(26, nameBytes.length, true);
    v.setUint16(28, 0, true);
    head.set(nameBytes, 30);
    const out = new Uint8Array(head.length + data.length);
    out.set(head);
    out.set(data, head.length);
    this.entries.push({ name: nameBytes, crc, size: data.length, offset: this.offset, time, date });
    this.offset += out.length;
    if (this.offset > 0xffffffff) throw new Error("A zip of this kind holds at most 4 GB.");
    return out;
  }

  end(): Uint8Array {
    const size = this.entries.reduce((n, e) => n + 46 + e.name.length, 0);
    const out = new Uint8Array(size + 22);
    const v = new DataView(out.buffer);
    let at = 0;
    for (const e of this.entries) {
      v.setUint32(at, 0x02014b50, true);
      v.setUint16(at + 4, 20, true);
      v.setUint16(at + 6, 20, true);
      v.setUint16(at + 8, 0x0800, true);
      v.setUint16(at + 10, 0, true);
      v.setUint16(at + 12, e.time, true);
      v.setUint16(at + 14, e.date, true);
      v.setUint32(at + 16, e.crc, true);
      v.setUint32(at + 20, e.size, true);
      v.setUint32(at + 24, e.size, true);
      v.setUint16(at + 28, e.name.length, true);
      v.setUint32(at + 42, e.offset, true);
      out.set(e.name, at + 46);
      at += 46 + e.name.length;
    }
    v.setUint32(at, 0x06054b50, true);
    v.setUint16(at + 8, this.entries.length, true);
    v.setUint16(at + 10, this.entries.length, true);
    v.setUint32(at + 12, size, true);
    v.setUint32(at + 16, this.offset, true);
    return out;
  }
}
