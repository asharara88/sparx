import { test } from "node:test";
import assert from "node:assert/strict";
import { childrenNamed, nameKey, namesSaid, whichChild, whichChildQuestion } from "./which-child.ts";

const MAYA = { id: "m", name: "Maya", names: { ar: "مايا", ru: "Майя" } };
const ADAM = { id: "a", name: "Adam", names: { ar: "آدم", ru: "Адам" } };
const TWINS = [MAYA, ADAM];
const id = (m: ReturnType<typeof whichChild>) => (m.ok ? m.child.id : `${m.why}:${m.options.map((o) => o.id).join(",")}`);

test("whichChild: the name as the home wrote it, in any case, with spaces or a possessive", () => {
  assert.equal(id(whichChild(TWINS, "Maya")), "m");
  assert.equal(id(whichChild(TWINS, "  adam ")), "a");
  assert.equal(id(whichChild(TWINS, "ADAM")), "a");
  assert.equal(id(whichChild(TWINS, "Adam's")), "a");
  assert.equal(id(whichChild(TWINS, "Maya’s")), "m");
});

test("whichChild: the Arabic and Russian names the family gave", () => {
  assert.equal(id(whichChild(TWINS, "مايا")), "m");
  assert.equal(id(whichChild(TWINS, "آدم")), "a");
  assert.equal(id(whichChild(TWINS, "ادم")), "a", "the alef forms are one");
  assert.equal(id(whichChild(TWINS, "Адам")), "a");
  assert.equal(id(whichChild(TWINS, "майя")), "m", "Cyrillic in lower case");
  assert.equal(id(whichChild([{ id: "f", name: "Fyodor", names: { ru: "Фёдор" } }, ADAM], "Федор")), "f", "ё read as е");
});

test("whichChild: the start of a name only when it fits exactly one child", () => {
  assert.equal(id(whichChild(TWINS, "May")), "m");
  assert.equal(id(whichChild(TWINS, "Ad")), "a");
  assert.equal(id(whichChild(TWINS, "Ма")), "m", "a Russian start");
  assert.equal(id(whichChild([{ id: "1", name: "Sara" }, { id: "2", name: "Sami" }], "Sa")), "unclear:1,2");
});

test("whichChild: Ali against Ali and Alia is Ali; Al is unclear", () => {
  const kids = [{ id: "alia", name: "Alia" }, { id: "ali", name: "Ali" }];
  assert.equal(id(whichChild(kids, "Ali")), "ali");
  assert.equal(id(whichChild(kids, "alia")), "alia");
  assert.equal(id(whichChild(kids, "Al")), "unclear:alia,ali");
});

test("whichChild: a child named Lana sorted second is found by her name; the module id finds nobody", () => {
  const kids = [
    { id: "first", name: "Maya", module_id: "lana" },
    { id: "second", name: "Lana", module_id: "lana" },
  ];
  assert.equal(id(whichChild(kids, "Lana")), "second");
  assert.equal(id(whichChild(kids, "lana")), "second");
  assert.equal(id(whichChild(TWINS.map((k) => ({ ...k, module_id: "lana" })), "lana")), "unknown:m,a", "the module's id is not the first child");
});

test("whichChild: nothing given, or a name that fits nobody, never picks the first child", () => {
  assert.equal(id(whichChild(TWINS, "")), "none:m,a");
  assert.equal(id(whichChild(TWINS, undefined)), "none:m,a");
  assert.equal(id(whichChild(TWINS, null)), "none:m,a");
  assert.equal(id(whichChild(TWINS, "   ")), "none:m,a");
  assert.equal(id(whichChild(TWINS, "the baby")), "unknown:m,a");
  assert.equal(id(whichChild(TWINS, "both")), "unknown:m,a");
  assert.equal(id(whichChild(TWINS, "Maya and Adam")), "unknown:m,a");
  assert.equal(id(whichChild([{ id: "x", name: "Maya" }, { id: "y", name: "Adam", names: null }], "Zayd")), "unknown:x,y");
});

test("nameKey and the question's words", () => {
  assert.equal(nameKey("  Maya   Rose "), "maya rose");
  assert.equal(nameKey("مَايَا"), "مايا", "the short vowels are dropped");
  assert.equal(whichChildQuestion("en"), "Which child?");
  assert.equal(whichChildQuestion(null), "Which child?");
  assert.equal(whichChildQuestion("ar"), "أي طفل؟");
  assert.equal(whichChildQuestion("ru"), "Какой ребёнок?");
});

test("childrenNamed: a name as a word, in any language the family gave, never a pronoun", () => {
  const ids = (texts: string[]) => childrenNamed(TWINS, texts).map((c) => c.id).join(",");
  assert.equal(ids(["Maya woke up"]), "m");
  assert.equal(ids(["Adam's bottle, 120 ml"]), "a");
  assert.equal(ids(["She woke up"]), "", "a pronoun names nobody");
  assert.equal(ids(["The baby had a bottle", "Gave the drops"]), "");
  assert.equal(ids(["Mayan food", "Adamant"]), "", "only a whole word");
  assert.equal(ids(["Which one?", "Maya"]), "m", "an earlier message counts (a tap on her name)");
  assert.equal(ids(["Maya and Adam both woke"]), "m,a");
  assert.equal(ids(["آدم نام"]), "a");
  assert.equal(ids(["رضعة لمايا"]), "m", "Arabic 'to' joined to the name");
  assert.equal(ids(["Адам проснулся"]), "a");
  assert.equal(ids([]), "");
});

test("namesSaid: 'Both' under a which-child question names every child; under anything else, nobody", () => {
  const named = (q: string, turns: Parameters<typeof namesSaid>[2]) => childrenNamed(TWINS, namesSaid(TWINS, q, turns)).map((c) => c.id).join(",");
  assert.equal(named("Both", [{ role: "user", text: "Gave the vitamin D drops" }, { role: "assistant", text: "Which child?", choice: ["Maya", "Adam", "Both"] }]), "m,a");
  assert.equal(named("Adam", [{ role: "user", text: "Gave the drops" }, { role: "assistant", text: "Which child?", choice: ["Maya", "Adam", "Both"] }]), "a");
  assert.equal(named("Both", [{ role: "user", text: "Changed a diaper" }, { role: "assistant", text: "Wet, dirty or both?", choice: ["Wet", "Dirty", "Both"] }]), "", "a diaper's Both is not the children");
  assert.equal(named("Both", []), "", "typed with no question before it");
  assert.equal(named("She woke up", []), "");
});

test("namesSaid: 'Neither' names nobody, and 'Both' names only the children on the buttons", () => {
  const LILA = { id: "l", name: "Lila" };
  const THREE = [MAYA, ADAM, LILA];
  const named = (q: string, choice: string[]) => childrenNamed(THREE, namesSaid(THREE, q, [{ role: "user", text: "Gave the drops" }, { role: "assistant", text: "Which child?", choice }])).map((c) => c.id).join(",");
  assert.equal(named("Neither", ["Maya", "Adam", "Neither"]), "");
  assert.equal(named("Not sure", ["Maya", "Adam", "Not sure"]), "");
  assert.equal(named("Both", ["Maya", "Adam", "Both"]), "m,a", "Lila was not offered");
  assert.equal(named("All", ["Maya", "Adam", "Lila", "All"]), "m,a,l");
  assert.equal(named("الاثنين", ["Maya", "Adam", "الاثنين"]), "m,a");
  assert.equal(named("Оба", ["Maya", "Adam", "Оба"]), "m,a");
});
