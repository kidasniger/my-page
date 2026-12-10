import test from "node:test";
import assert from "node:assert/strict";
import { hasBannedWord, isQuiet, quietSeconds } from "../src/settings.js";
import { generateReplyAll } from "../src/ai.js";
import { withName } from "../src/bot.js";

const at = (hourUtc) => Date.UTC(2026, 11, 10, hourUtc) / 1000;

test("mots interdits : sans accents ni majuscules, 2 lettres minimum", () => {
  assert.equal(hasBannedWord("arnaque, crédit", "C'est une ARNAQUE"), true);
  assert.equal(hasBannedWord("crédit", "un credit svp"), true);
  assert.equal(hasBannedWord("a", "bonjour a tous"), false);
  assert.equal(hasBannedWord("", "bonjour"), false);
});

test("heures de silence : plage qui passe minuit, heure du Niger", () => {
  const page = { quiet_start: 22, quiet_end: 6, tz_offset: 1 };
  assert.equal(isQuiet(page, at(21)), true); // 22 h a Niamey
  assert.equal(isQuiet(page, at(4)), true); // 5 h
  assert.equal(isQuiet(page, at(5)), false); // 6 h
  assert.equal(isQuiet({ quiet_start: null, quiet_end: null }, at(3)), false);
  assert.equal(quietSeconds(page), 8 * 3600);
});

test("ton et longueur sont transmis a l'IA", async () => {
  let system = "";
  const fetchFn = async (url, init) => {
    system = JSON.parse(init.body).messages[0].content;
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"reponse":"Merci beaucoup !"}' } }] }) };
  };
  await generateReplyAll(fetchFn, {}, { comment: "Salut", tone: "neutre", maxLen: 140 });
  assert.ok(system.includes("vouvoie par défaut"));
  assert.ok(system.includes("1 phrase, 140 caractères maximum"));
});

test("withName : pas de doublon quand le prenom est au milieu de la reponse", () => {
  assert.equal(withName("Salut Aboubacar !", "Aboubacar"), "Salut Aboubacar !");
});
