import test from "node:test";
import assert from "node:assert/strict";
import { signState, verifyState } from "../src/state.js";
import { decryptToken } from "../src/crypto.js";
import { handleCallback, handleConnectUrl, handleListPages } from "../src/connect.js";

const key = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const now = () => Math.floor(Date.now() / 1000);

function makeDb(changes = 1, rows = []) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const c = { sql, args: [] };
      calls.push(c);
      return {
        bind(...a) {
          c.args = a;
          return this;
        },
        run: async () => ({ meta: { changes } }),
        all: async () => ({ results: rows }),
      };
    },
  };
}

function makeFetch() {
  const calls = [];
  const fn = async (url, init) => {
    const u = new URL(url);
    calls.push({
      path: u.pathname,
      params: Object.fromEntries(u.searchParams),
      method: (init && init.method) || "GET",
      body: init && init.body ? Object.fromEntries(new URLSearchParams(init.body)) : null,
    });
    let data;
    if (u.pathname.endsWith("/oauth/access_token")) {
      data = { access_token: u.searchParams.get("grant_type") === "fb_exchange_token" ? "long-token" : "short-token" };
    } else if (u.pathname.endsWith("/me/accounts")) {
      data = { data: [{ id: "111", name: "Page A", access_token: "PAGETOKEN" }] };
    } else if (u.pathname.endsWith("/subscribed_apps")) {
      data = { success: true };
    } else {
      data = { error: { code: 1 } };
    }
    return { ok: !data.error, json: async () => data };
  };
  fn.calls = calls;
  return fn;
}

const makeEnv = (db) => ({
  STATE_KEY: key(),
  TOKEN_KEY: key(),
  META_APP_ID: "APPID",
  META_APP_SECRET: "SECRET",
  FIREBASE_PROJECT_ID: "p",
  PUBLIC_URL: "https://w.example",
  FB_CONFIG_ID: "CFG",
  GRAPH_VERSION: "v27.0",
  "my-page-db": db,
});

const verifyToken = async (t) => {
  if (t === "good") return { uid: "u1" };
  throw new Error("bad");
};

const callbackRequest = async (env, state) =>
  new Request(`https://w.example/auth/facebook/callback?code=CODE&state=${encodeURIComponent(state)}`);

test("state : aller-retour, falsification et expiration", async () => {
  const k = key();
  const s = await signState(k, { uid: "u1", exp: now() + 100 });
  assert.equal((await verifyState(k, s, now())).uid, "u1");
  const [body, sig] = s.split(".");
  const autre = Buffer.from(JSON.stringify({ uid: "u2", exp: now() + 100 })).toString("base64url");
  await assert.rejects(() => verifyState(k, autre + "." + sig, now()), /invalide/);
  await assert.rejects(() => verifyState(key(), s, now()), /invalide/);
  const vieux = await signState(k, { uid: "u1", exp: now() - 1 });
  await assert.rejects(() => verifyState(k, vieux, now()), /expire/);
  await assert.rejects(() => verifyState(k, "n-importe-quoi", now()), /mal forme/);
});

test("connect : sans jeton Firebase valide -> 401", async () => {
  const env = makeEnv(makeDb());
  const deps = { verifyToken, fetchFn: makeFetch() };
  const r1 = await handleConnectUrl(new Request("https://w.example/pages/connect"), env, deps);
  assert.equal(r1.status, 401);
  const r2 = await handleConnectUrl(
    new Request("https://w.example/pages/connect", { headers: { Authorization: "Bearer mauvais" } }),
    env,
    deps
  );
  assert.equal(r2.status, 401);
});

test("connect : l'URL Facebook contient la configuration et un state lie a l'uid", async () => {
  const env = makeEnv(makeDb());
  const deps = { verifyToken, fetchFn: makeFetch() };
  const r = await handleConnectUrl(
    new Request("https://w.example/pages/connect", { headers: { Authorization: "Bearer good" } }),
    env,
    deps
  );
  assert.equal(r.status, 200);
  const u = new URL((await r.json()).url);
  assert.equal(u.hostname, "www.facebook.com");
  assert.equal(u.searchParams.get("client_id"), "APPID");
  assert.equal(u.searchParams.get("config_id"), "CFG");
  assert.equal(u.searchParams.get("redirect_uri"), "https://w.example/auth/facebook/callback");
  assert.equal(u.searchParams.get("response_type"), "code");
  const payload = await verifyState(env.STATE_KEY, u.searchParams.get("state"), now());
  assert.equal(payload.uid, "u1");
});

test("callback : state invalide -> 400, aucune ecriture ni appel Facebook", async () => {
  const db = makeDb();
  const env = makeEnv(db);
  const f = makeFetch();
  const r = await handleCallback(await callbackRequest(env, "faux.state"), env, { verifyToken, fetchFn: f });
  assert.equal(r.status, 400);
  assert.equal(db.calls.length, 0);
  assert.equal(f.calls.length, 0);
});

test("callback : state expire -> 400", async () => {
  const env = makeEnv(makeDb());
  const state = await signState(env.STATE_KEY, { uid: "u1", exp: now() - 5 });
  const r = await handleCallback(await callbackRequest(env, state), env, { verifyToken, fetchFn: makeFetch() });
  assert.equal(r.status, 400);
});

test("callback : jeton de Page chiffre, uid issu du state, abonnement aux webhooks", async () => {
  const db = makeDb(1);
  const env = makeEnv(db);
  const f = makeFetch();
  const state = await signState(env.STATE_KEY, { uid: "u1", exp: now() + 100 });
  const r = await handleCallback(await callbackRequest(env, state), env, { verifyToken, fetchFn: f });
  assert.equal(r.status, 200);

  const echange = f.calls[0];
  assert.equal(echange.params.code, "CODE");
  assert.equal(echange.params.client_secret, "SECRET");
  assert.equal(echange.params.redirect_uri, "https://w.example/auth/facebook/callback");

  const ins = db.calls.find((c) => c.sql.includes("INTO pages"));
  assert.equal(ins.args[0], "111");
  assert.equal(ins.args[1], "u1");
  assert.notEqual(ins.args[3], "PAGETOKEN");
  assert.equal(await decryptToken(env.TOKEN_KEY, ins.args[3], ins.args[4], "111"), "PAGETOKEN");

  const abo = f.calls.find((c) => c.path.endsWith("/subscribed_apps"));
  assert.equal(abo.method, "POST");
  assert.equal(abo.body.subscribed_fields, "feed,messages,messaging_postbacks");
  assert.equal(abo.body.access_token, "PAGETOKEN");
});

test("callback : Page deja a un autre utilisateur -> ignoree, pas d'abonnement", async () => {
  const db = makeDb(0);
  const env = makeEnv(db);
  const f = makeFetch();
  const state = await signState(env.STATE_KEY, { uid: "u2", exp: now() + 100 });
  const r = await handleCallback(await callbackRequest(env, state), env, { verifyToken, fetchFn: f });
  assert.equal(r.status, 200);
  assert.equal(f.calls.some((c) => c.path.endsWith("/subscribed_apps")), false);
});

test("liste des Pages : 401 sans jeton, sinon filtree par l'uid du jeton", async () => {
  const db = makeDb(1, [{ page_id: "111", name: "Page A", bot_enabled: 0 }]);
  const env = makeEnv(db);
  const deps = { verifyToken, fetchFn: makeFetch() };
  const non = await handleListPages(new Request("https://w.example/pages"), env, deps);
  assert.equal(non.status, 401);
  const oui = await handleListPages(
    new Request("https://w.example/pages?uid=u2", { headers: { Authorization: "Bearer good" } }),
    env,
    deps
  );
  assert.equal(oui.status, 200);
  const q = db.calls.find((c) => c.sql.includes("FROM pages"));
  assert.deepEqual(q.args, ["u1"]);
});
