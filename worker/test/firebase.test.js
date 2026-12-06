import test from "node:test";
import assert from "node:assert/strict";
import { verifyFirebaseToken, getGoogleKeys, resetKeyCache } from "../src/firebase.js";

const PROJECT = "my-page-facebook";
const NOW = 1_800_000_000;

const b64url = (buf) => Buffer.from(buf).toString("base64url");
const enc = new TextEncoder();

async function makePair(kid) {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"]
  );
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  return { privateKey: pair.privateKey, jwk: { ...jwk, kid, alg: "RS256", use: "sig" } };
}

async function sign(privateKey, header, payload) {
  const h = b64url(enc.encode(JSON.stringify(header)));
  const p = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, enc.encode(h + "." + p));
  return h + "." + p + "." + b64url(new Uint8Array(sig));
}

const goodPayload = () => ({
  aud: PROJECT,
  iss: `https://securetoken.google.com/${PROJECT}`,
  sub: "uid-123",
  iat: NOW - 10,
  exp: NOW + 3000,
  auth_time: NOW - 10,
});

test("jeton valide : retourne l'uid", async () => {
  const { privateKey, jwk } = await makePair("k1");
  const token = await sign(privateKey, { alg: "RS256", kid: "k1" }, goodPayload());
  const r = await verifyFirebaseToken(token, PROJECT, async () => [jwk], NOW);
  assert.equal(r.uid, "uid-123");
});

test("mauvaise audience refusee", async () => {
  const { privateKey, jwk } = await makePair("k1");
  const token = await sign(privateKey, { alg: "RS256", kid: "k1" }, { ...goodPayload(), aud: "autre-projet" });
  await assert.rejects(() => verifyFirebaseToken(token, PROJECT, async () => [jwk], NOW), /audience/);
});

test("mauvais emetteur refuse", async () => {
  const { privateKey, jwk } = await makePair("k1");
  const token = await sign(privateKey, { alg: "RS256", kid: "k1" }, { ...goodPayload(), iss: "https://evil.example" });
  await assert.rejects(() => verifyFirebaseToken(token, PROJECT, async () => [jwk], NOW), /emetteur/);
});

test("jeton expire refuse", async () => {
  const { privateKey, jwk } = await makePair("k1");
  const token = await sign(privateKey, { alg: "RS256", kid: "k1" }, { ...goodPayload(), exp: NOW - 1 });
  await assert.rejects(() => verifyFirebaseToken(token, PROJECT, async () => [jwk], NOW), /expire/);
});

test("signature d'une autre cle refusee (meme kid)", async () => {
  const vraie = await makePair("k1");
  const fausse = await makePair("k1");
  const token = await sign(fausse.privateKey, { alg: "RS256", kid: "k1" }, goodPayload());
  await assert.rejects(() => verifyFirebaseToken(token, PROJECT, async () => [vraie.jwk], NOW), /signature/);
});

test("algorithme autre que RS256 refuse", async () => {
  const { jwk } = await makePair("k1");
  const h = b64url(enc.encode(JSON.stringify({ alg: "none", kid: "k1" })));
  const p = b64url(enc.encode(JSON.stringify(goodPayload())));
  await assert.rejects(() => verifyFirebaseToken(h + "." + p + ".", PROJECT, async () => [jwk], NOW), /algorithme/);
});

test("kid inconnu refuse", async () => {
  const { privateKey, jwk } = await makePair("k1");
  const token = await sign(privateKey, { alg: "RS256", kid: "inconnu" }, goodPayload());
  await assert.rejects(() => verifyFirebaseToken(token, PROJECT, async () => [jwk], NOW), /cle inconnue/);
});

test("jeton mal forme refuse", async () => {
  await assert.rejects(() => verifyFirebaseToken("abc", PROJECT, async () => [], NOW), /mal forme/);
  await assert.rejects(() => verifyFirebaseToken(undefined, PROJECT, async () => [], NOW), /absent/);
});

test("cles Google : mises en cache selon max-age", async () => {
  resetKeyCache();
  let appels = 0;
  const fakeFetch = async () => {
    appels++;
    return {
      ok: true,
      headers: { get: () => "public, max-age=600" },
      json: async () => ({ keys: [{ kid: "k1" }] }),
    };
  };
  await getGoogleKeys(fakeFetch, 1000);
  await getGoogleKeys(fakeFetch, 2000);
  assert.equal(appels, 1);
  await getGoogleKeys(fakeFetch, 1000 + 601_000);
  assert.equal(appels, 2);
});
