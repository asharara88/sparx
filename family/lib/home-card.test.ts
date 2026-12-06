import { test } from "node:test";
import assert from "node:assert/strict";
import { headlineWith, homeCardKind, setHomeCardKind, subscribeHomeCardKind } from "./home-card.ts";

test("Sleep today's headline is drawn only while the state card says nothing of sleep", () => {
  assert.deepEqual(
    ["feeding", "nothing", "asleep", "window", "last_woke", "awake"].map((k) => [k, headlineWith(k)]),
    [["feeding", true], ["nothing", true], ["asleep", false], ["window", false], ["last_woke", false], ["awake", false]],
  );
});

test("the card's kind on the phone: set by the state card, heard by the headline, null once the card is gone", () => {
  const heard: (string | null)[] = [];
  const stop = subscribeHomeCardKind(() => heard.push(homeCardKind()));
  assert.equal(homeCardKind(), null);
  setHomeCardKind("window");
  setHomeCardKind("window"); // the same kind again tells no one
  setHomeCardKind("feeding"); // a feed started with no signal
  setHomeCardKind(null); // Home left
  stop();
  setHomeCardKind("asleep");
  assert.deepEqual(heard, ["window", "feeding", null]);
  setHomeCardKind(null);
});
