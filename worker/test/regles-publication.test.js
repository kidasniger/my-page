import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { matchRule } from "../src/bot.js";

const rules = [
  { id: 1, keyword: "guide", reply: "page", active: 1, post_id: null },
  { id: 2, keyword: "guide", reply: "publication", active: 1, post_id: "1_10" },
];

test("la regle de la publication passe avant celle de la Page", () => {
  assert.equal(matchRule(rules, "Guide svp", "1_10").reply, "publication");
});

test("une regle de publication ne vaut pas ailleurs ni en message", () => {
  assert.equal(matchRule(rules, "guide", "1_99").reply, "page");
  assert.equal(matchRule([rules[1]], "guide", "1_99"), null);
  assert.equal(matchRule([rules[1]], "guide"), null);
});

test("commentaires et messages lisent post_id", () => {
  for (const name of ["bot.js", "messages.js"]) {
    const src = fs.readFileSync(new URL("../src/" + name, import.meta.url), "utf8");
    assert.match(src, /active, post_id FROM rules/);
  }
});
