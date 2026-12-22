import test from "node:test";
import assert from "node:assert/strict";
import { findBannedWord } from "../src/settings.js";

test("findBannedWord rend le mot trouve, sinon rien", () => {
  assert.equal(findBannedWord("gratuit, Arnaque", "c'est ARNAQUE"), "Arnaque");
  assert.equal(findBannedWord("gratuit", "bonjour"), "");
});
