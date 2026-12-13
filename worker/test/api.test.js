import test from "node:test";
import assert from "node:assert/strict";
import { handleAppApi } from "../src/api.js";

const NOW = 1_800_000_000;

function setup({ owns = true, changes = 1, count = 0 } = {}) {
  const calls = [];
  const db = {
    prepare(sql) {
      const c = { sql, args: [] };
      calls.push(c);
      return {
        bind(...a) { c.args = a; return this; },
        first: async () => (sql.includes("COUNT(*)") ? { n: count } : owns ? { page_id: "111", name: "P" } : null),
        all: async () => ({ results: [] }),
        run: async () => ({ meta: { changes, last_row_id: 7 } }),
      };
    },
  };
  const deps = { now: () => NOW, verifyToken: async (t) => { if (t !== "ok") throw new Error("x"); return { uid: "u1" }; } };
  const call = (method, path, body, token = "ok") =>
    handleAppApi(
      new Request("https://x" + path, {
        method,
        headers: { Authorization: "Bearer " + token },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      { "my-page-db": db },
      deps
    );
  return { calls, call };
}

test("401 sans jeton valide, aucune requete base", async () => {
  const { call, calls } = setup();
  for (const [m, p] of [["GET", "/pages/111/settings"], ["DELETE", "/rules/1"], ["POST", "/a-traiter/1/done"]]) {
    assert.equal((await call(m, p, undefined, "bad")).status, 401);
  }
  assert.equal(calls.length, 0);
});

test("route inconnue : null", async () => {
  assert.equal(await setup().call("GET", "/pages"), null);
});

test("lecture des reglages : filtree par uid, sans jeton de Page", async () => {
  const { call, calls } = setup();
  assert.equal((await call("GET", "/pages/111/settings")).status, 200);
  assert.deepEqual(calls[0].args, ["111", "u1"]);
  assert.doesNotMatch(calls[0].sql, /token/);
  assert.equal((await setup({ owns: false }).call("GET", "/pages/111/settings")).status, 404);
});

test("modification des reglages : valeurs controlees", async () => {
  const { call, calls } = setup();
  const r = await call("PATCH", "/pages/111/settings", { bot_enabled: true, ai_posts_slots: "mar 19:00, jeu 19:00" });
  assert.equal(r.status, 200);
  assert.deepEqual(calls[0].args, ["111", "u1", 1, "mar 19:00,jeu 19:00"]);
  for (const bad of [{ token_enc: "x" }, { uid: "u2" }, { constructor: 1 }, { ai_max_len: 9000 }, { ai_posts_slots: "lundi" }, { ai_posts_links: "http://a.fr" }, {}]) {
    const s = setup();
    assert.equal((await s.call("PATCH", "/pages/111/settings", bad)).status, 400, JSON.stringify(bad));
    assert.equal(s.calls.length, 0);
  }
});

test("desactiver les posts IA supprime ceux pas encore publies", async () => {
  const { call, calls } = setup();
  await call("PATCH", "/pages/111/settings", { ai_posts: false });
  assert.match(calls[1].sql, /DELETE FROM scheduled_posts .*source = 'ai'/);
  assert.deepEqual(calls[1].args, ["111", "u1", NOW]);
  const other = setup({ changes: 0 });
  assert.equal((await other.call("PATCH", "/pages/111/settings", { ai_posts: false })).status, 404);
  assert.equal(other.calls.length, 1);
});

test("regles : creation pour une publication de la Page seulement", async () => {
  const { call, calls } = setup();
  const r = await call("POST", "/pages/111/rules", { keyword: "Guide", reply: "Voici", post_id: "111_5" });
  assert.equal(r.status, 201);
  assert.deepEqual(calls.at(-1).args, ["u1", "111", "Guide", "Voici", 1, "111_5"]);
  assert.equal((await call("POST", "/pages/111/rules", { keyword: "a", reply: "b", post_id: "222_5" })).status, 400);
  assert.equal((await call("POST", "/pages/111/rules", { keyword: " ", reply: "b" })).status, 400);
  assert.equal((await setup({ count: 100 }).call("POST", "/pages/111/rules", { keyword: "a", reply: "b" })).status, 400);
  assert.equal((await setup({ owns: false }).call("POST", "/pages/111/rules", { keyword: "a", reply: "b" })).status, 404);
});

test("regles et file a traiter : modifications filtrees par uid", async () => {
  const { call, calls } = setup();
  await call("PATCH", "/rules/3", { active: false });
  assert.deepEqual(calls[0].args, [3, "u1", 0]);
  await call("DELETE", "/rules/3");
  await call("POST", "/a-traiter/4/done");
  assert.deepEqual(calls[2].args, [4, "u1"]);
  assert.equal((await setup({ changes: 0 }).call("POST", "/a-traiter/4/done")).status, 404);
});
