import test from "node:test";
import assert from "node:assert/strict";
import { encryptToken, decryptToken } from "../src/crypto.js";

const newKey = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");

test("aller-retour : le jeton dechiffre est identique", async () => {
  const key = newKey();
  const { token_enc, token_iv } = await encryptToken(key, "jeton-de-test", "123");
  assert.equal(await decryptToken(key, token_enc, token_iv, "123"), "jeton-de-test");
});

test("deux chiffrements du meme jeton donnent des resultats differents", async () => {
  const key = newKey();
  const a = await encryptToken(key, "meme-jeton", "123");
  const b = await encryptToken(key, "meme-jeton", "123");
  assert.notEqual(a.token_iv, b.token_iv);
  assert.notEqual(a.token_enc, b.token_enc);
});

test("mauvaise cle : le dechiffrement echoue", async () => {
  const { token_enc, token_iv } = await encryptToken(newKey(), "secret", "123");
  await assert.rejects(() => decryptToken(newKey(), token_enc, token_iv, "123"));
});

test("mauvais page_id : le dechiffrement echoue", async () => {
  const key = newKey();
  const { token_enc, token_iv } = await encryptToken(key, "secret", "123");
  await assert.rejects(() => decryptToken(key, token_enc, token_iv, "456"));
});

test("cle de mauvaise taille : erreur claire", async () => {
  const courte = Buffer.from("trop-courte").toString("base64");
  await assert.rejects(() => encryptToken(courte, "x", "1"), /TOKEN_KEY invalide/);
});
