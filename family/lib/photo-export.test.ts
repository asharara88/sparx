import { test } from "node:test";
import assert from "node:assert/strict";
import { EXPORT_PART, exportName, exportParts } from "./photo-export.ts";
import { CONSENT_SECTIONS, CONSENT_VERSION, consentCurrent, consentOn } from "./photo-consent.ts";
import { erasable } from "./server/photo-removals.ts";

test("the download is cut into parts, never none", () => {
  assert.equal(exportParts(0), 1);
  assert.equal(exportParts(EXPORT_PART), 1);
  assert.equal(exportParts(EXPORT_PART + 1), 2);
});

test("a photo's file is named after its entry, in the home's time", () => {
  assert.equal(exportName({ occurred_at: "2026-12-09T10:05:00Z", type: "feed", child: "Lana" }, "Asia/Dubai"), "2026-12-09 14.05 feed Lana.jpg");
  assert.equal(exportName({ occurred_at: "2026-12-09T22:30:00Z", type: null, child: null }, "Asia/Dubai"), "2026-12-10 02.30.jpg");
  assert.equal(exportName({ occurred_at: "2026-12-09T10:05:00Z", type: "note", child: "Lana" }, "Not/AZone"), "2026-12-09 10.05 note Lana.jpg");
});

test("the consent switch is on only for 1, and an older wording asks again", () => {
  for (const v of [undefined, "", "0", "true", "on"]) assert.equal(consentOn(v), false);
  assert.equal(consentOn("1"), true);
  assert.equal(consentCurrent(null), false);
  assert.equal(consentCurrent({ version: CONSENT_VERSION - 1 }), false);
  assert.equal(consentCurrent({ version: CONSENT_VERSION }), true);
  assert.ok(CONSENT_SECTIONS.length === 3 && CONSENT_SECTIONS.every((s) => s.lines.length > 0));
});

test("a listed file is erased only from the folder of the home that listed it", () => {
  const home = "00000000-0000-4000-8000-00000000aaaa";
  assert.equal(erasable({ household_id: home, path: `home-${home}/entries/a.jpg` }), true);
  assert.equal(erasable({ household_id: home, path: "home-00000000-0000-4000-8000-00000000bbbb/entries/a.jpg" }), false);
  assert.equal(erasable({ household_id: home, path: `home-${home}/../home-x/a.jpg` }), false);
  assert.equal(erasable({ household_id: home, path: "entries/a.jpg" }), false);
  assert.equal(erasable({ household_id: null, path: `home-${home}/entries/a.jpg` }), false);
});
