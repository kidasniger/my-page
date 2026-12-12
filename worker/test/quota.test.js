import test from "node:test";
import assert from "node:assert/strict";
import { encryptToken } from "../src/crypto.js";
import { pollPages } from "../src/poll.js";
import { readUsage, pauseAfterUsage, pauseAfterError } from "../src/quota.js";

const NOW = 1_800_000_000;
const hdr = (o) => ({ headers: { get: (n) => (o[n] ? JSON.stringify(o[n]) : null) } });

test("quota : lecture des en-tetes Facebook", () => {
  assert.equal(readUsage({}), null);
  assert.deepEqual(readUsage(hdr({ "x-app-usage": { call_count: 40, total_time: 12 } })), { pct: 40, waitMin: 0 });
  const biz = { "x-business-use-case-usage": { "111": [{ call_count: 20, total_cputime: 77, total_time: 5, estimated_time_to_regain_access: 12 }] } };
  assert.deepEqual(readUsage(hdr(biz)), { pct: 77, waitMin: 12 });
});

test("quota : pauses selon le pourcentage et selon l'erreur", () => {
  assert.equal(pauseAfterUsage(null), 0);
  assert.equal(pauseAfterUsage({ pct: 49, waitMin: 0 }), 0);
  assert.equal(pauseAfterUsage({ pct: 50, waitMin: 0 }), 90);
  assert.equal(pauseAfterUsage({ pct: 75, waitMin: 0 }), 300);
  assert.equal(pauseAfterUsage({ pct: 90, waitMin: 0 }), 900);
  assert.equal(pauseAfterError("graph feed 4"), 300);
  assert.equal(pauseAfterError("graph feed 80001", 20), 1200);
  assert.equal(pauseAfterError("graph comments 368"), 1800);
  assert.equal(pauseAfterError("graph feed 190"), 0);
  assert.equal(pauseAfterError("graph feed erreur"), 0);
});

async function setup(over, fetchFn) {
  const TOKEN_KEY = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
  const enc = await encryptToken(TOKEN_KEY, "T", "111");
  const pages = [{ page_id: "111", ...enc, ...over }];
  const updates = [];
  const db = {
    prepare(sql) {
      let args = [];
      return {
        bind(...a) { args = a; return this; },
        all: async () => ({ results: sql.includes("FROM pages") ? pages : [] }),
        run: async () => { if (sql.includes("UPDATE pages")) updates.push(args); return { meta: { changes: 1 } }; },
      };
    },
  };
  return { env: { TOKEN_KEY, GRAPH_VERSION: "v27.0", "my-page-db": db }, deps: { fetchFn }, updates };
}

test("quota : Page en pause -> aucun appel Facebook", async () => {
  const { env, deps, updates } = await setup({ paused_until: NOW + 100 }, async () => { throw new Error("ne doit pas etre appele"); });
  assert.deepEqual(await pollPages(env, deps, NOW), []);
  assert.equal(updates.length, 0);
});

test("quota : 80 % utilise -> pause de 5 minutes enregistree", async () => {
  const fetchFn = async () => ({ ok: true, status: 200, headers: { get: (n) => (n === "x-app-usage" ? JSON.stringify({ call_count: 80 }) : null) }, json: async () => ({ data: [] }) });
  const { env, deps, updates } = await setup({}, fetchFn);
  await pollPages(env, deps, NOW);
  assert.deepEqual(updates, [[NOW + 300, "111"]]);
});

test("quota : erreur de limite Facebook (code 4) -> pause de 5 minutes", async () => {
  const fetchFn = async () => ({ ok: false, status: 400, headers: { get: () => null }, json: async () => ({ error: { code: 4 } }) });
  const { env, deps, updates } = await setup({}, fetchFn);
  assert.deepEqual(await pollPages(env, deps, NOW), ["error"]);
  assert.deepEqual(updates, [[NOW + 300, "111"]]);
});
