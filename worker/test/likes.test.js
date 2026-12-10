import test from "node:test";
import assert from "node:assert/strict";
import { encryptToken } from "../src/crypto.js";
import { pollPages } from "../src/poll.js";

const NOW = 1_800_000_000;
const iso = new Date((NOW - 60) * 1000).toISOString().replace(/\.\d{3}Z$/, "+0000");

async function run(pageOver) {
  const TOKEN_KEY = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
  const enc = await encryptToken(TOKEN_KEY, "T", "111");
  const page = { page_id: "111", ...enc, auto_like: 1, ...pageOver };
  const claimed = new Set();
  const db = {
    prepare(sql) {
      let args = [];
      return {
        bind(...a) { args = a; return this; },
        all: async () => {
          if (sql.includes("FROM pages")) return { results: [page] };
          return { results: args.slice(1).filter((k) => claimed.has(k)).map((k) => ({ event_id: k })) };
        },
        run: async () => { claimed.add(args[0]); return { meta: { changes: 1 } }; },
      };
    },
  };
  const likes = [];
  const handled = [];
  const c = (id, from, extra = {}) => ({ id, message: "x", created_time: iso, from: { id: from }, ...extra });
  const feed = { data: [{ id: "p1", comments: { data: [
    { ...c("c1", "9"), comments: { data: [c("r1", "111")] } }, // deja repondu : aime quand meme
    c("c2", "9", { user_likes: true }),
    c("c3", "9"),
  ] } }] };
  const fetchFn = async (url, init) => {
    if (init && init.method === "POST") likes.push(new URL(url).pathname);
    return { ok: true, status: 200, json: async () => (init ? { success: true } : feed) };
  };
  const env = { TOKEN_KEY, GRAPH_VERSION: "v27.0", "my-page-db": db };
  const handle = async (e, d, p, change) => { handled.push(change.value.comment_id); return "no-rule"; };
  const pass = () => pollPages(env, { fetchFn }, NOW, handle);
  await pass();
  await pass();
  return { likes, handled };
}

test("likes : commentaires visiteurs non aimes, une seule fois", async () => {
  const { likes } = await run();
  assert.deepEqual(likes, ["/v27.0/c1/likes", "/v27.0/c3/likes"]);
});

test("likes : continuent pendant le silence, sans reponse", async () => {
  const hour = new Date(NOW * 1000).getUTCHours();
  const { likes, handled } = await run({ quiet_start: hour, quiet_end: (hour + 1) % 24, tz_offset: 0 });
  assert.equal(likes.length, 2);
  assert.deepEqual(handled, []);
});

test("likes : desactives par defaut", async () => {
  const { likes } = await run({ auto_like: 0 });
  assert.deepEqual(likes, []);
});
