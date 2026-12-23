import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { handlePostUpdate } from "../src/posts.js";

const NOW = 1_800_000_000;
const deps = { now: () => NOW, verifyToken: async () => ({ uid: "u1" }) };
const req = (body, auth = "Bearer ok") =>
  new Request("https://x/posts/7", {
    method: "PATCH",
    headers: auth ? { Authorization: auth } : {},
    body: JSON.stringify(body),
  });

function env(post, changes = 1) {
  const calls = [];
  return {
    calls,
    "my-page-db": {
      prepare(sql) {
        const c = { sql, args: [] };
        calls.push(c);
        return {
          bind(...a) { c.args = a; return this; },
          first: async () => post,
          run: async () => ({ meta: { changes } }),
        };
      },
    },
  };
}
const pending = { page_id: "111", publish_at: NOW + 3600, status: "pending", source: "manual" };
const ok = { message: " Nouveau ", publish_at: NOW + 7200 };
const status = async (body, e) => (await handlePostUpdate(req(body), e, deps, "7")).status;

test("modifier : texte et heure changes, filtre par uid", async () => {
  const e = env(pending);
  assert.equal(await status(ok, e), 200);
  const upd = e.calls.find((c) => c.sql.startsWith("UPDATE"));
  assert.deepEqual(upd.args, [7, "u1", "Nouveau", NOW + 7200]);
  assert.ok(!e.calls.some((c) => c.sql.startsWith("INSERT")));
});

test("modifier : refus", async () => {
  assert.equal((await handlePostUpdate(req(ok, null), env(pending), deps, "7")).status, 401);
  assert.equal(await status({ ...ok, message: " " }, env(pending)), 400);
  assert.equal(await status({ ...ok, publish_at: NOW - 3600 }, env(pending)), 400);
  assert.equal(await status({ ...ok, publish_at: NOW }, env({ ...pending, status: "draft" })), 400);
  assert.equal(await status(ok, env(null)), 404);
  assert.equal(await status(ok, env({ ...pending, status: "published" })), 404);
  assert.equal(await status(ok, env(pending, 0)), 404);
});

test("modifier : post IA deplace, ancien creneau garde", async () => {
  const e = env({ ...pending, source: "ai" });
  assert.equal(await status(ok, e), 200);
  const ins = e.calls.find((c) => c.sql.startsWith("INSERT"));
  assert.deepEqual(ins.args, ["u1", "111", "Nouveau", NOW + 3600, NOW]);
});

test("modifier : la route PATCH est branchee", async () => {
  const r = await worker.fetch(new Request("https://x/posts/7", { method: "PATCH" }), {}, {});
  assert.equal(r.status, 401);
});
