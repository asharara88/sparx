import { test } from "node:test";
import assert from "node:assert/strict";
import { dailyTotal, decideAllowance } from "./allowance-rule.ts";

const base = { home_calls: 0, member_calls: 0, home_limit: 40, member_limit: 20, total_calls: 0, platform: false };

test("under every limit the call goes ahead", () => {
  assert.deepEqual(decideAllowance(base, {}), { ok: true });
  assert.deepEqual(decideAllowance({ ...base, home_calls: 39, member_calls: 19 }, { dailyTotal: "500" }), { ok: true });
});

test("the home's limit, then the member's, refuse with a plain message", () => {
  const home = decideAllowance({ ...base, home_calls: 40 }, {});
  assert.equal(home.ok, false);
  assert.match((home as { message: string }).message, /40 things for this home today/);
  const member = decideAllowance({ ...base, member_calls: 20 }, {});
  assert.match((member as { message: string }).message, /asked the helper 20 times today/);
});

test("no limit is no limit: the platform home by default", () => {
  assert.deepEqual(decideAllowance({ ...base, home_limit: null, member_limit: null, home_calls: 900, member_calls: 900, platform: true }, {}), { ok: true });
});

test("the deployment switches: other homes off, and a total for all homes", () => {
  assert.equal(decideAllowance(base, { otherHomes: "off" }).ok, false);
  assert.deepEqual(decideAllowance({ ...base, platform: true }, { otherHomes: "off" }), { ok: true }, "the platform home keeps its helper");
  assert.equal(decideAllowance({ ...base, total_calls: 300 }, { dailyTotal: "300" }).ok, false);
  assert.equal(decideAllowance({ ...base, total_calls: 300, platform: true }, { dailyTotal: "300" }).ok, false, "the total covers the platform home too");
  assert.deepEqual(decideAllowance({ ...base, total_calls: 10_000 }, { dailyTotal: "" }), { ok: true }, "blank is no total");
  assert.deepEqual(decideAllowance({ ...base, total_calls: 10_000 }, { dailyTotal: "lots" }), { ok: true }, "not a number is no total");
  assert.equal(dailyTotal(" 300 "), 300);
  assert.equal(dailyTotal("12.5"), null, "a whole number only, as the database is given");
});

test("the log lane: its own limit, never the home's or the member's", () => {
  const log = { ...base, lane: "log" as const, log_calls: 0, log_limit: 30 };
  assert.deepEqual(decideAllowance(log, {}), { ok: true });
  assert.deepEqual(decideAllowance({ ...log, home_calls: 40, member_calls: 20 }, {}), { ok: true }, "a home out of questions can still log");
  const full = decideAllowance({ ...log, log_calls: 30 }, {});
  assert.equal(full.ok, false);
  assert.match((full as { message: string }).message, /^The helper has logged 30 things for this home today\. It starts again at midnight\./);
  assert.match((decideAllowance({ ...log, log_calls: 1, log_limit: 1 }, {}) as { message: string }).message, /logged 1 thing for/);
  assert.deepEqual(decideAllowance({ ...log, log_calls: 900, log_limit: null }, {}), { ok: true }, "no log limit is no limit");
  // The deployment switches hold for the log lane too.
  assert.equal(decideAllowance(log, { otherHomes: "off" }).ok, false);
  assert.equal(decideAllowance({ ...log, total_calls: 300 }, { dailyTotal: "300" }).ok, false);
});

test("the usual lane ignores the log counts", () => {
  assert.deepEqual(decideAllowance({ ...base, log_calls: 900, log_limit: 30 }, {}), { ok: true });
  assert.deepEqual(decideAllowance({ ...base, lane: null, log_calls: 30, log_limit: 30 }, {}), { ok: true });
  assert.equal(decideAllowance({ ...base, lane: null, home_calls: 40, log_calls: 0, log_limit: 30 }, {}).ok, false);
});
