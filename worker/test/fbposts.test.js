import test from "node:test";
import assert from "node:assert/strict";
import { handleFbPosts } from "../src/fbposts.js";
import { handleAppApi } from "../src/api.js";
import { encryptToken } from "../src/crypto.js";

const NOW = 1_800_000_000;
const KEY = Buffer.alloc(32, 1).toString("base64");

function setup(page, reponse) {
  const calls = [];
  const urls = [];
  const env = {
    TOKEN_KEY: KEY,
    GRAPH_VERSION: "v1",
    "my-page-db": {
      prepare(sql) {
        const c = { sql, args: [] };
        calls.push(c);
        return {
          bind(...a) { c.args = a; return this; },
          first: async () => page,
          run: async () => ({ meta: { changes: 1 } }),
        };
      },
    },
  };
  const deps = {
    now: () => NOW,
    verifyToken: async () => ({ uid: "u1" }),
    fetchFn: async (u) => { urls.push(u); return new Response(JSON.stringify(reponse.body), { status: reponse.status || 200 }); },
  };
  return { env, deps, calls, urls };
}
const req = (q = "page_id=111") => new Request("https://x/fb-posts?" + q, { headers: { Authorization: "Bearer ok" } });
async function page(extra = {}) {
  const t = await encryptToken(KEY, "JETON", "111");
  return { token_enc: t.enc ?? t.token_enc, token_iv: t.iv ?? t.token_iv, paused_until: 0, ...extra };
}

test("fb-posts : liste sans jeton, filtree par uid", async () => {
  const s = setup(await page(), { body: { data: [{ id: "111_5", message: "Salut", created_time: "2026-12-24T10:00:00+0000" }, { id: "111_6" }] } });
  const r = await handleFbPosts(req(), s.env, s.deps);
  assert.equal(r.status, 200);
  const text = await r.text();
  assert.doesNotMatch(text, /JETON/);
  const { posts } = JSON.parse(text);
  assert.equal(posts[0].created, Date.parse("2026-12-24T10:00:00Z") / 1000);
  assert.equal(posts[1].message, "");
  assert.deepEqual(s.calls[0].args, ["111", "u1"]);
  assert.match(s.urls[0], /\/v1\/111\/feed\?.*limit=10/);
});

test("fb-posts : Page inconnue ou en pause, aucun appel Facebook", async () => {
  for (const [p, code] of [[null, 404], [await page({ paused_until: NOW + 60 }), 503]]) {
    const s = setup(p, { body: {} });
    assert.equal((await handleFbPosts(req(), s.env, s.deps)).status, code);
    assert.equal(s.urls.length, 0);
  }
});

test("fb-posts : limite Facebook, Page mise en pause", async () => {
  const s = setup(await page(), { status: 400, body: { error: { code: 4 } } });
  assert.equal((await handleFbPosts(req(), s.env, s.deps)).status, 502);
  assert.ok(s.calls.some((c) => c.sql.startsWith("UPDATE pages SET paused_until")));
});

test("regle : changer la portee", async () => {
  const s = setup({ page_id: "111" }, { body: {} });
  const patch = async (body) =>
    (await handleAppApi(new Request("https://x/rules/3", { method: "PATCH", headers: { Authorization: "Bearer ok" }, body: JSON.stringify(body) }), s.env, s.deps)).status;
  assert.equal(await patch({ post_id: "111_5" }), 200);
  assert.equal(await patch({ post_id: null, keyword: "a" }), 200);
  assert.equal(await patch({ post_id: "222_5" }), 400);
  assert.equal(await patch({ post_id: "x" }), 400);
  assert.equal(await patch({}), 400);
});
