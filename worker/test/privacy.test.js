import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test("privacy : page HTML publique avec le contact", async () => {
  const res = await worker.fetch(new Request("https://x.test/privacy"), {}, {});
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/html/);
  const body = await res.text();
  assert.match(body, /Politique de confidentialité/);
  assert.match(body, /aboubacarsidikmoussagarba8720@gmail\.com/);
});
