import test from "node:test";
import assert from "node:assert/strict";
import { handleAppApi } from "../src/api.js";

async function stats(pausedUntil) {
  const db = {
    prepare: (sql) => ({
      bind: () => ({
        first: async () => (sql.includes("stats_daily") ? { replies: 2, messages: 1 } : { paused_until: pausedUntil }),
      }),
    }),
  };
  const req = new Request("https://x/pages/1/stats", { headers: { Authorization: "Bearer t" } });
  const res = await handleAppApi(req, { "my-page-db": db }, { verifyToken: async () => ({ uid: "u" }), now: () => 1000 });
  return res.json();
}

test("stats : reponses du jour et pause en cours", async () => {
  assert.deepEqual(await stats(2000), { replies: 3, paused_until: 2000 });
});

test("stats : une pause terminee vaut 0", async () => {
  assert.deepEqual(await stats(500), { replies: 3, paused_until: 0 });
});
