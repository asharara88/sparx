import { test } from "node:test";
import assert from "node:assert/strict";
import { isClean, jpegMeta, stripJpeg } from "./jpeg.ts";

/** A real 16 x 12 JPEG as a browser's canvas writes it (JFIF header, colour profile, picture). */
const PLAIN =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAMABADASIAAhEBAxEB/8QAFgABAQEAAAAAAAAAAAAAAAAAAAQG/8QAIxAAAAQGAgMBAAAAAAAAAAAAAQIFEQMEEhMUFQAGB1KRof/EABQBAQAAAAAAAAAAAAAAAAAAAAX/xAAYEQACAwAAAAAAAAAAAAAAAAAREgACIf/aAAwDAQACEQMRAD8An8PdFTO6bfaR5yFiWbeMcpXrrd6ij6h+8eYeipnS9Rq485Fy71zJOUzUUM1JQ9h/OYVMWFNJu6tRnJK61zGjmh1s7PSIOzj9HhUWFNWtbRRnJ209vJjmiUOztUIs7B8DhDVUDY4tnJyf/9k=";
const plain = () => new Uint8Array(Buffer.from(PLAIN, "base64"));

function segment(marker: number, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(4 + body.length);
  out.set([0xff, marker, ((body.length + 2) >> 8) & 0xff, (body.length + 2) & 0xff]);
  out.set(body, 4);
  return out;
}
const text = (s: string) => new Uint8Array(Buffer.from(s, "latin1"));
const join = (...parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts));

/**
 * An EXIF block as a phone writes it: the camera's make, and a GPS section with a real
 * position (25.2048 N, 55.2708 E: Dubai). Big-endian TIFF.
 */
function exifWithGps(): Uint8Array {
  const b: number[] = [];
  const u16 = (n: number) => b.push((n >> 8) & 0xff, n & 0xff);
  const u32 = (n: number) => b.push((n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
  const entry = (tag: number, type: number, count: number, value: number) => { u16(tag); u16(type); u32(count); u32(value); };
  b.push(0x4d, 0x4d); u16(42); u32(8);
  // IFD0 at 8: two entries (Make, GPS pointer), then no next IFD. 8 + 2 + 24 + 4 = 38.
  u16(2);
  entry(0x010f, 2, 6, 38); // Make -> "Phone\0" at 38
  entry(0x8825, 4, 1, 44); // GPS IFD at 44
  u32(0);
  b.push(...text("Phone\0"));
  // GPS IFD at 44: four entries, then no next. 44 + 2 + 48 + 4 = 98.
  u16(4);
  u16(0x0001); u16(2); u32(2); b.push(0x4e, 0, 0, 0); // N
  entry(0x0002, 5, 3, 98); // latitude: three rationals at 98
  u16(0x0003); u16(2); u32(2); b.push(0x45, 0, 0, 0); // E
  entry(0x0004, 5, 3, 122); // longitude at 122
  u32(0);
  for (const [n, d] of [[25, 1], [12, 1], [1728, 100], [55, 1], [16, 1], [1488, 100]]) { u32(n); u32(d); }
  return join(text("Exif\0\0"), new Uint8Array(b));
}

/** The plain picture with a phone's extras put in: EXIF with GPS, XMP, a comment, and a second file after the end. */
function fromAPhone(): Uint8Array {
  const p = plain();
  // After the start marker and the JFIF header (2 + 18 bytes).
  return join(
    p.subarray(0, 20),
    segment(0xe1, exifWithGps()),
    segment(0xe1, text("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><rdf:li>Home, 12 Palm Street</rdf:li></x:xmpmeta>")),
    segment(0xfe, text("taken by Dana's phone")),
    p.subarray(20),
    text("MotionPhoto_Data....a video the camera kept beside the picture"),
  );
}

test("a canvas-drawn JPEG carries nothing but the picture", () => {
  const m = jpegMeta(plain());
  assert.deepEqual(m, { jpeg: true, exif: false, gps: false, other: false, comment: false, trailer: 0 });
  assert.equal(isClean(m), true);
});

test("a phone's JPEG is seen for what it carries: EXIF, GPS, XMP, a comment, a trailer", () => {
  const m = jpegMeta(fromAPhone());
  assert.equal(m.jpeg, true);
  assert.equal(m.exif, true);
  assert.equal(m.gps, true);
  assert.equal(m.other, true);
  assert.equal(m.comment, true);
  assert.equal(m.trailer > 0, true);
  assert.equal(isClean(m), false);
});

test("stripping leaves the picture, byte for byte, and none of the rest", () => {
  const dirty = fromAPhone();
  const clean = stripJpeg(dirty);
  assert.ok(clean);
  assert.deepEqual(Buffer.from(clean), Buffer.from(plain()));
  assert.equal(isClean(jpegMeta(clean)), true);
  const asText = Buffer.from(clean).toString("latin1");
  for (const secret of ["Exif", "Palm Street", "Dana's phone", "MotionPhoto", "Phone\0"]) assert.equal(asText.includes(secret), false, secret);
});

test("EXIF without a position is EXIF without GPS", () => {
  const p = plain();
  const tiff = new Uint8Array([0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0]);
  const m = jpegMeta(join(p.subarray(0, 20), segment(0xe1, join(text("Exif\0\0"), tiff)), p.subarray(20)));
  assert.equal(m.exif, true);
  assert.equal(m.gps, false);
  assert.equal(isClean(m), false);
});

test("what is not a JPEG is said to be so, never passed as clean", () => {
  for (const bytes of [new Uint8Array(0), text("GIF89a...."), text("\x89PNG\r\n\x1a\n"), plain().subarray(0, 300)]) {
    assert.equal(jpegMeta(bytes).jpeg, false);
    assert.equal(isClean(jpegMeta(bytes)), false);
    assert.equal(stripJpeg(bytes), null);
  }
});

// ---- When the photo was taken (a library photo offers it as the entry's time)

/** An EXIF block with a DateTimeOriginal, and the camera's offset when `offset` is given. */
function exifWithTime(when: string, offset: string | null, little = false): Uint8Array {
  const b: number[] = [];
  const u16 = (n: number) => (little ? b.push(n & 0xff, (n >> 8) & 0xff) : b.push((n >> 8) & 0xff, n & 0xff));
  const u32 = (n: number) => (little ? b.push(n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff) : b.push((n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >> 8) & 0xff, n & 0xff));
  const entry = (tag: number, type: number, count: number, value: number) => { u16(tag); u16(type); u32(count); u32(value); };
  if (little) b.push(0x49, 0x49); else b.push(0x4d, 0x4d);
  u16(42); u32(8);
  // IFD0 at 8: one entry (the Exif pointer), no next. 8 + 2 + 12 + 4 = 26.
  u16(1); entry(0x8769, 4, 1, 26); u32(0);
  // Exif IFD at 26: one or two entries, no next.
  const n = offset ? 2 : 1;
  const data = 26 + 2 + n * 12 + 4;
  u16(n);
  entry(0x9003, 2, 20, data);
  if (offset) entry(0x9011, 2, 7, data + 20);
  u32(0);
  b.push(...text(`${when}\0`));
  if (offset) b.push(...text(`${offset}\0`));
  return join(text("Exif\0\0"), new Uint8Array(b));
}
const withExif = (exif: Uint8Array) => { const p = plain(); return join(p.subarray(0, 20), segment(0xe1, exif), p.subarray(20)); };

test("a photo says when it was taken, with the camera's offset when it wrote one", async () => {
  const { exifTakenAt } = await import("./jpeg.ts");
  assert.deepEqual(exifTakenAt(withExif(exifWithTime("2026:12:01 14:05:09", "+04:00"))), { wall: "2026-12-01T14:05:09", offset: "+04:00" });
  assert.deepEqual(exifTakenAt(withExif(exifWithTime("2026:12:01 14:05:09", null))), { wall: "2026-12-01T14:05:09", offset: null });
  assert.deepEqual(exifTakenAt(withExif(exifWithTime("2026:11:30 23:59:59", "-05:00", true))), { wall: "2026-11-30T23:59:59", offset: "-05:00" }, "little-endian, as most phones write it");
});

test("the time is read from the file's first part alone (a big photo is not read whole)", async () => {
  const { exifTakenAt } = await import("./jpeg.ts");
  const whole = withExif(exifWithTime("2026:12:01 14:05:09", "+04:00"));
  // Cut inside the picture data, as a 256 kB slice of a 3 MB photo is.
  assert.deepEqual(exifTakenAt(whole.subarray(0, whole.length - 3)), { wall: "2026-12-01T14:05:09", offset: "+04:00" });
});

test("a photo that says nothing usable gives no time", async () => {
  const { exifTakenAt } = await import("./jpeg.ts");
  assert.equal(exifTakenAt(plain()), null, "no EXIF at all");
  assert.equal(exifTakenAt(fromAPhone()), null, "EXIF with a position but no time");
  assert.equal(exifTakenAt(withExif(exifWithTime("0000:00:00 00:00:00", null))), null, "a camera with no clock set");
  assert.equal(exifTakenAt(withExif(exifWithTime("not a date at all!!", null))), null);
  assert.equal(exifTakenAt(new Uint8Array([1, 2, 3, 4])), null, "not a JPEG");
  // A cut-off block must not read past its end.
  const cut = withExif(exifWithTime("2026:12:01 14:05:09", "+04:00").subarray(0, 40));
  assert.equal(exifTakenAt(cut), null);
});

test("the redrawn file would carry no time either: stripping removes it", async () => {
  const { exifTakenAt } = await import("./jpeg.ts");
  const stripped = stripJpeg(withExif(exifWithTime("2026:12:01 14:05:09", "+04:00")));
  assert.ok(stripped);
  assert.equal(exifTakenAt(stripped!), null);
});
