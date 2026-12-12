import test from "node:test";
import assert from "node:assert/strict";
import { encryptToken } from "../src/crypto.js";
import { handlePostCreate, handlePostsList, handlePostCancel, publishDue } from "../src/posts.js";

const NOW = 1_800_000_000;
const deps0 = { now: () => NOW, verifyToken: async (t) => { if (t !== "ok") throw new Error("x"); return { uid: "u1" }; } };
const req = (method, body, auth = "Bearer ok") =>
  new Request("https://x/posts", {
    method,
    headers: auth ? { Authorization: auth, "content-type": "application/json" } : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  });

function fakeDb({ owned = true, due = [], changes = 1 } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const c = { sql, args: [] };
      calls.push(c);
      return {
        bind(...a) { c.args = a; return this; },
        first: async () => (sql.includes("FROM pages") && owned ? { page_id: "111" } : null),
        all: async () => ({ results: sql.includes("FROM scheduled_posts s") ? due : sql.includes("FROM scheduled_posts") ? [{ id: 1, message: "x" }] : [] }),
        run: async () => ({ meta: { changes, last_row_id: 5 } }),
      };
    },
  };
}

test("posts : creation controlee (jeton, date, Page de l'utilisateur)", async () => {
  const db = fakeDb();
  const env = { "my-page-db": db };
  assert.equal((await handlePostCreate(req("POST", {}, null), env, deps0)).status, 401);
  const ok = { page_id: "111", message: "Bonjour", publish_at: NOW + 3600 };
  assert.equal((await handlePostCreate(req("POST", { ...ok, publish_at: NOW - 3600 }), env, deps0)).status, 400);
  assert.equal((await handlePostCreate(req("POST", { ...ok, message: "  " }), env, deps0)).status, 400);
  assert.equal((await handlePostCreate(req("POST", ok), { "my-page-db": fakeDb({ owned: false }) }, deps0)).status, 404);
  const r = await handlePostCreate(req("POST", ok), env, deps0);
  assert.equal(r.status, 201);
  const ins = db.calls.find((c) => c.sql.includes("INSERT INTO scheduled_posts"));
  assert.deepEqual(ins.args, ["u1", "111", "Bonjour", NOW + 3600, NOW]);
});

test("posts : liste filtree par uid, annulation d'une publication en attente", async () => {
  const db = fakeDb();
  const env = { "my-page-db": db };
  const l = await handlePostsList(req("GET", undefined), env, deps0);
  assert.equal(l.status, 200);
  assert.deepEqual((await l.json()).posts, [{ id: 1, message: "x" }]);
  assert.deepEqual(db.calls[0].args, ["u1"]);
  const c = await handlePostCancel(req("DELETE", undefined), env, deps0, "7");
  assert.equal(c.status, 200);
  assert.deepEqual(db.calls.find((x) => x.sql.includes("SET status = 'cancelled'")).args, [7, "u1"]);
  assert.equal((await handlePostCancel(req("DELETE", undefined), { "my-page-db": fakeDb({ changes: 0 }) }, deps0, "7")).status, 404);
  assert.equal((await handlePostCancel(req("DELETE", undefined), env, deps0, "abc")).status, 400);
});

async function due(over, fetchFn, dbOpts = {}) {
  const TOKEN_KEY = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
  const enc = await encryptToken(TOKEN_KEY, "T", "111");
  const row = { id: 3, page_id: "111", message: "Salut", publish_at: NOW - 60, ...enc, ...over };
  const db = fakeDb({ due: [row], ...dbOpts });
  return { env: { TOKEN_KEY, GRAPH_VERSION: "v27.0", "my-page-db": db }, deps: { fetchFn }, db };
}
const noFetch = async () => { throw new Error("ne doit pas etre appele"); };

test("publication : message publie sur la Page, statut published", async () => {
  const sent = [];
  const fetchFn = async (url, init) => {
    sent.push({ path: new URL(url).pathname, body: Object.fromEntries(init.body) });
    return { ok: true, status: 200, json: async () => ({ id: "111_9" }) };
  };
  const { env, deps, db } = await due({}, fetchFn);
  assert.deepEqual(await publishDue(env, deps, NOW), ["published"]);
  assert.equal(sent[0].path, "/v27.0/111/feed");
  assert.equal(sent[0].body.message, "Salut");
  assert.deepEqual(db.calls.find((c) => c.sql.includes("status = 'published'")).args, [3, "111_9", NOW]);
});

test("publication : plus de 6 h de retard -> missed, rien de publie", async () => {
  const { env, deps, db } = await due({ publish_at: NOW - 7 * 3600 }, noFetch);
  assert.deepEqual(await publishDue(env, deps, NOW), ["missed"]);
  assert.ok(db.calls.some((c) => c.sql.includes("status = 'missed'")));
});

test("publication : reservation perdue -> aucune publication (anti-doublon)", async () => {
  const { env, deps } = await due({}, noFetch, { changes: 0 });
  assert.deepEqual(await publishDue(env, deps, NOW), []);
});

test("publication : limite Facebook -> remise en attente et pause de la Page", async () => {
  const fetchFn = async () => ({ ok: false, status: 400, json: async () => ({ error: { code: 4 } }) });
  const { env, deps, db } = await due({}, fetchFn);
  assert.deepEqual(await publishDue(env, deps, NOW), ["paused"]);
  assert.deepEqual(db.calls.find((c) => c.sql.includes("UPDATE pages")).args, [NOW + 300, "111"]);
  assert.deepEqual(db.calls.find((c) => c.sql.includes("SET status = 'pending'")).args, [3]);
});

test("publication : autre erreur Facebook -> statut error, code conserve", async () => {
  const fetchFn = async () => ({ ok: false, status: 400, json: async () => ({ error: { code: 100 } }) });
  const { env, deps, db } = await due({}, fetchFn);
  assert.deepEqual(await publishDue(env, deps, NOW), ["error"]);
  assert.deepEqual(db.calls.find((c) => c.sql.includes("status = 'error'")).args, [3, "graph feed 100"]);
});
