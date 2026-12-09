/**
 * What a JPEG file carries besides the picture, and a copy without it.
 *
 * A phone's camera writes where and when the photo was taken, and on which device, into the
 * file itself (the EXIF block, sometimes XMP, sometimes a whole second picture or a video
 * after the end). lib/photos.ts redraws every photo before upload, which leaves all of that
 * behind; these two functions are how that is checked on the phone and in the unit tests,
 * and `stripJpeg` is the second line should a browser ever write some of it back.
 * Pure: no imports, so the tests run it as it is.
 */

export interface JpegMeta {
  /** False when the bytes are not a JPEG this reader understands. */
  jpeg: boolean;
  /** An EXIF block (camera, time, orientation, and where GPS lives). */
  exif: boolean;
  /** A GPS section inside the EXIF block. */
  gps: boolean;
  /** XMP or any other application block that is not needed to draw the picture (a colour profile is, and is not counted). */
  other: boolean;
  /** A comment block. */
  comment: boolean;
  /** Bytes after the end of the picture (a second picture, a "motion photo" video). */
  trailer: number;
}

const SOI = 0xd8;
const EOI = 0xd9;
const SOS = 0xda;
const COM = 0xfe;
const APP1 = 0xe1;
const APP2 = 0xe2;
const APP14 = 0xee;
const APP15 = 0xef;

interface Segment {
  marker: number;
  /** Where the segment starts (its 0xFF) and ends (exclusive), scan data included for SOS. */
  start: number;
  end: number;
}

/** The file's segments up to and including the end marker, and where the picture ends. Null: not a JPEG. */
function segments(b: Uint8Array): { list: Segment[]; end: number } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== SOI) return null;
  const list: Segment[] = [];
  let i = 2;
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) return null;
    // Fill bytes before a marker are allowed.
    while (i + 1 < b.length && b[i + 1] === 0xff) i++;
    const marker = b[i + 1];
    if (marker === EOI) {
      list.push({ marker, start: i, end: i + 2 });
      return { list, end: i + 2 };
    }
    // Markers with no length: restarts and TEM.
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      list.push({ marker, start: i, end: i + 2 });
      i += 2;
      continue;
    }
    if (i + 3 >= b.length) return null;
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2 || i + 2 + len > b.length) return null;
    let end = i + 2 + len;
    if (marker === SOS) {
      // The compressed picture follows: it runs to the next real marker (0xFF then anything
      // but a stuffed zero, a restart or another 0xFF).
      while (end + 1 < b.length && !(b[end] === 0xff && b[end + 1] !== 0x00 && b[end + 1] !== 0xff && !(b[end + 1] >= 0xd0 && b[end + 1] <= 0xd7))) end++;
      if (end + 1 >= b.length) return null;
    }
    list.push({ marker, start: i, end });
    i = end;
  }
  return null;
}

/**
 * The blocks before the picture itself, as far as the bytes given go. Unlike segments() this
 * does not need the whole file: the caller may hand over only the file's first part (the
 * camera's notes sit at the front), and a block cut off by that is simply not listed.
 */
function headerBlocks(b: Uint8Array): Segment[] {
  const list: Segment[] = [];
  if (b.length < 4 || b[0] !== 0xff || b[1] !== SOI) return list;
  let i = 2;
  while (i + 3 < b.length && b[i] === 0xff) {
    while (i + 1 < b.length && b[i + 1] === 0xff) i++;
    const marker = b[i + 1];
    if (marker === EOI || marker === SOS) break;
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      i += 2;
      continue;
    }
    if (i + 3 >= b.length) break;
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2 || i + 2 + len > b.length) break;
    list.push({ marker, start: i, end: i + 2 + len });
    i += 2 + len;
  }
  return list;
}

function ascii(b: Uint8Array, at: number, text: string): boolean {
  for (let k = 0; k < text.length; k++) if (b[at + k] !== text.charCodeAt(k)) return false;
  return true;
}

/** Does this EXIF block (the bytes after "Exif\0\0") point at a GPS section? */
function hasGps(t: Uint8Array): boolean {
  if (t.length < 8) return false;
  const le = t[0] === 0x49 && t[1] === 0x49;
  if (!le && !(t[0] === 0x4d && t[1] === 0x4d)) return false;
  const u16 = (o: number) => (le ? t[o] | (t[o + 1] << 8) : (t[o] << 8) | t[o + 1]);
  const u32 = (o: number) => (le ? (t[o] | (t[o + 1] << 8) | (t[o + 2] << 16) | (t[o + 3] << 24)) >>> 0 : ((t[o] << 24) | (t[o + 1] << 16) | (t[o + 2] << 8) | t[o + 3]) >>> 0);
  const ifd = u32(4);
  if (ifd + 2 > t.length) return false;
  const n = u16(ifd);
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + k * 12;
    if (e + 12 > t.length) return false;
    if (u16(e) === 0x8825) return true;
  }
  return false;
}

/** A block that is not needed to draw the picture: a comment, or any application block but Adobe's colour marker and a colour profile. */
function dropped(b: Uint8Array, g: Segment): boolean {
  if (g.marker === COM) return true;
  if (g.marker < APP1 || g.marker > APP15 || g.marker === APP14) return false;
  return !(g.marker === APP2 && ascii(b, g.start + 4, "ICC_PROFILE\0"));
}

export function jpegMeta(bytes: Uint8Array): JpegMeta {
  const s = segments(bytes);
  if (!s) return { jpeg: false, exif: false, gps: false, other: false, comment: false, trailer: 0 };
  const out: JpegMeta = { jpeg: true, exif: false, gps: false, other: false, comment: false, trailer: bytes.length - s.end };
  for (const g of s.list) {
    if (g.marker === COM) out.comment = true;
    else if (g.marker === APP1 && ascii(bytes, g.start + 4, "Exif\0\0")) {
      out.exif = true;
      if (hasGps(bytes.subarray(g.start + 10, g.end))) out.gps = true;
    } else if (dropped(bytes, g)) out.other = true;
  }
  return out;
}

/** True when the file carries nothing but the picture. */
export function isClean(m: JpegMeta): boolean {
  return m.jpeg && !m.exif && !m.gps && !m.other && !m.comment && m.trailer === 0;
}

/**
 * The same picture with every block that is not needed to draw it removed: EXIF (and GPS with
 * it), XMP, comments, and anything after the end marker. Kept: the JFIF header (APP0), a
 * colour profile (it says how to show the colours, nothing about the photo) and Adobe's
 * colour marker (APP14). Null: not a JPEG.
 * Note it also drops the orientation, so it is only for a picture already drawn upright.
 */
export function stripJpeg(bytes: Uint8Array): Uint8Array | null {
  const s = segments(bytes);
  if (!s) return null;
  const keep = s.list.filter((g) => !dropped(bytes, g));
  const out = new Uint8Array(2 + keep.reduce((n, g) => n + (g.end - g.start), 0));
  out[0] = 0xff;
  out[1] = SOI;
  let at = 2;
  for (const g of keep) {
    out.set(bytes.subarray(g.start, g.end), at);
    at += g.end - g.start;
  }
  return out;
}


/**
 * When the camera says the photo was taken: EXIF DateTimeOriginal (or, failing that, the
 * file's DateTime), as the wall-clock time the camera wrote ("2026-12-01T14:05:09") and the
 * camera's offset from UTC when it wrote one ("+04:00"). Read from the ORIGINAL file, on the
 * phone, before it is redrawn; the redrawn file that is uploaded carries none of it. Null
 * when the file is not a JPEG or says nothing usable.
 */
export function exifTakenAt(bytes: Uint8Array): { wall: string; offset: string | null } | null {
  for (const g of headerBlocks(bytes)) {
    if (g.marker !== APP1 || !ascii(bytes, g.start + 4, "Exif\0\0")) continue;
    const t = bytes.subarray(g.start + 10, g.end);
    if (t.length < 8) return null;
    const le = t[0] === 0x49 && t[1] === 0x49;
    if (!le && !(t[0] === 0x4d && t[1] === 0x4d)) return null;
    const u16 = (o: number) => (le ? t[o] | (t[o + 1] << 8) : (t[o] << 8) | t[o + 1]);
    const u32 = (o: number) => (le ? (t[o] | (t[o + 1] << 8) | (t[o + 2] << 16) | (t[o + 3] << 24)) >>> 0 : ((t[o] << 24) | (t[o + 1] << 16) | (t[o + 2] << 8) | t[o + 3]) >>> 0);
    /** An ASCII tag's text in the directory at `ifd`, or null. */
    const text = (ifd: number, tag: number): string | null => {
      if (!ifd || ifd + 2 > t.length) return null;
      const n = u16(ifd);
      for (let k = 0; k < n; k++) {
        const e = ifd + 2 + k * 12;
        if (e + 12 > t.length) return null;
        if (u16(e) !== tag || u16(e + 2) !== 2) continue;
        const count = u32(e + 4);
        const at = count <= 4 ? e + 8 : u32(e + 8);
        if (count < 1 || count > 64 || at + count > t.length) return null;
        let out = "";
        for (let c = 0; c < count && t[at + c] !== 0; c++) out += String.fromCharCode(t[at + c]);
        return out.trim();
      }
      return null;
    };
    const pointer = (ifd: number, tag: number): number => {
      if (ifd + 2 > t.length) return 0;
      const n = u16(ifd);
      for (let k = 0; k < n; k++) {
        const e = ifd + 2 + k * 12;
        if (e + 12 > t.length) return 0;
        if (u16(e) === tag) return u32(e + 8);
      }
      return 0;
    };
    const ifd0 = u32(4);
    const exif = pointer(ifd0, 0x8769);
    const raw = text(exif, 0x9003) ?? text(exif, 0x9004) ?? text(ifd0, 0x0132);
    const m = raw ? /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(raw) : null;
    if (!m || m[1] === "0000") return null;
    const off = text(exif, 0x9011) ?? text(exif, 0x9010);
    return { wall: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`, offset: off && /^[+-]\d{2}:\d{2}$/.test(off) ? off : null };
  }
  return null;
}
