import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, zipName, ZipWriter } from "./zip.ts";

test("crc32 is the standard one", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  assert.equal(crc32(new Uint8Array(0)), 0);
});

test("names are made safe and never empty", () => {
  assert.equal(zipName("2026-12-09 14.05 feed Lana.jpg"), "2026-12-09 14.05 feed Lana.jpg");
  assert.equal(zipName("../../etc/passwd"), "etcpasswd");
  assert.equal(zipName("لانا.jpg"), "jpg");
  assert.equal(zipName("///"), "photo");
});

test("a zip written here is read back whole by the system's unzip", () => {
  const z = new ZipWriter();
  const a = new Uint8Array([1, 2, 3, 4, 5]);
  const b = new TextEncoder().encode("a second file, longer than the first");
  const parts = [z.add("one.jpg", a, new Date("2026-12-09T14:05:00Z")), z.add("two.txt", b), z.add("one.jpg", b)];
  parts.push(z.end());
  assert.equal(z.count, 3);
  const dir = mkdtempSync(join(tmpdir(), "zip-"));
  const file = join(dir, "t.zip");
  writeFileSync(file, Buffer.concat(parts));
  let listing: string;
  try {
    listing = execFileSync("python3", ["-c", "import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print('|'.join(z.namelist()));z.extractall(sys.argv[2])", file, dir], { encoding: "utf8" }).trim();
  } catch (e) {
    if ((e as { code?: string }).code === "ENOENT") return; // no python on this machine: the byte checks above stand
    throw e;
  }
  // The same name twice keeps both files.
  assert.equal(listing, "one.jpg|two.txt|one-2.jpg");
  assert.deepEqual(new Uint8Array(readFileSync(join(dir, "one.jpg"))), a);
  assert.deepEqual(new Uint8Array(readFileSync(join(dir, "one-2.jpg"))), b);
});
