// Contexte donne a l'IA : fil complet, type de publication, raison detaillee des refus.
import test from "node:test";
import assert from "node:assert/strict";
import { encryptToken } from "../src/crypto.js";
import { generateReplyAll, forbiddenDetail } from "../src/ai.js";
import { fetchPostInfo, fetchThread, loadContext, threadEntries } from "../src/context.js";
import { fetchRecentComments } from "../src/poll.js";
import { handleFeedChange } from "../src/bot.js";

const NOW = 1_800_000_000;
const iso = (secAgo) => new Date((NOW - secAgo) * 1000).toISOString().replace(/\.\d{3}Z$/, "+0000");
const J = (rep) => JSON.stringify({ repondre: true, urgence: false, raison: "x", reponse: rep });
const okAi = (content) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });
const gj = (data, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => data });
const NOSLEEP = { sleep: async () => {} };

async function askAi(params, reply = "Voici plus de details.") {
  const calls = [];
  const f = async (u, i) => {
    calls.push(JSON.parse(i.body));
    return okAi(J(reply));
  };
  await generateReplyAll(f, { ZAI_API_KEY: "Z" }, params, NOSLEEP);
  return calls[0].messages;
}

test("prompt : type de publication, media et fil complet, dans l'ordre", async () => {
  const [sys, user] = await askAi({
    comment: "explique moi en details",
    post: "",
    postKind: "une vidéo",
    media: "Raccourcis Word",
    firstName: "Ki",
    thread: [
      { own: false, name: "Ki", text: "Quel est le raccourci ?" },
      { own: true, name: "Aboubacar", text: "Ctrl + G" },
    ],
  });
  const c = user.content;
  assert.ok(c.includes("Post (une vidéo)"));
  assert.ok(c.includes("aucun texte"));
  assert.ok(c.includes("Raccourcis Word"));
  assert.ok(c.includes("- Visiteur (Ki) : Quel est le raccourci ?"));
  assert.ok(c.includes("- La Page : Ctrl + G"));
  assert.ok(c.indexOf("Quel est le raccourci") < c.indexOf("La Page : Ctrl"));
  assert.ok(sys.content.includes("continuité"));
});

test("prompt : sans fil, l'ancien commentaire parent est utilise", async () => {
  const [, user] = await askAi({ comment: "Merci", post: "Nouveautés", thread: [], parent: "Quel prix ?" });
  assert.ok(user.content.includes("Commentaire parent"));
  assert.ok(user.content.includes("Quel prix ?"));
  assert.ok(!user.content.includes("Fil de discussion"));
});

test("forbiddenDetail : dit quelle partie est refusee", () => {
  assert.ok(forbiddenDetail("C'est gratuit pour toi").includes("gratuit"));
  assert.ok(forbiddenDetail("Voir https://x.com").startsWith("lien"));
  assert.ok(forbiddenDetail("Appelle le 227123456").includes("227123456"));
  assert.equal(forbiddenDetail("Merci beaucoup !"), "");
});

test("onReject : raison, mot refuse et debut du texte", async () => {
  const seen = [];
  const f = async () => okAi(J("C'est gratuit pour toi !"));
  const out = await generateReplyAll(f, { ZAI_API_KEY: "Z" }, { comment: "a" }, {
    ...NOSLEEP,
    onReject: (r, extra) => seen.push([r, extra]),
  });
  assert.equal(out, null);
  assert.equal(seen[0][0], "reponse refusee (contenu interdit)");
  assert.ok(seen[0][1].includes("promesse ou contact : gratuit"));
  assert.ok(seen[0][1].includes("texte : C'est gratuit"));
});

test("threadEntries : ordre, vides ignores, commentaire courant et suivants exclus", () => {
  const items = [
    { id: "root", message: "Quel prix ?", from: { id: "9", name: "Awa Diallo" }, created_time: iso(300) },
    { id: "r2", message: "Merci pour votre message", from: { id: "111", name: "Boutique" }, created_time: iso(200) },
    { id: "r1", message: "", from: { id: "9" }, created_time: iso(250) },
    { id: "r3", message: "explique moi", from: { id: "9", name: "Awa" }, created_time: iso(100) },
    { id: "r4", message: "plus tard", from: { id: "9" }, created_time: iso(10) },
  ];
  const t = threadEntries(items, { pageId: "111", excludeId: "r3", beforeTs: NOW - 100 });
  assert.deepEqual(t.map((e) => e.id), ["root", "r2"]);
  assert.equal(t[0].name, "Awa");
  assert.equal(t[0].own, false);
  assert.equal(t[1].own, true);
});

function graph() {
  const urls = [];
  const fetchFn = async (url) => {
    urls.push(url);
    const u = new URL(url);
    if (u.pathname === "/v27.0/p1") {
      return gj({ message: "Raccourcis Word", attachments: { data: [{ media_type: "video", title: "Astuces Word", description: "Ctrl+G" }] } });
    }
    if (u.pathname === "/v27.0/root1") {
      return gj({
        id: "root1",
        message: "Quel est le raccourci ?",
        from: { id: "9", name: "Ki Das" },
        created_time: iso(300),
        comments: {
          data: [
            { id: "rp", message: "Ctrl + G", from: { id: "111", name: "Page" }, created_time: iso(200) },
            { id: "c9", message: "explique moi", from: { id: "9", name: "Ki Das" }, created_time: iso(100) },
          ],
        },
      });
    }
    return gj({ error: { code: 100 } }, false);
  };
  return { urls, fetchFn };
}

test("fetchPostInfo et fetchThread : lecture du type, du media et du fil", async () => {
  const { urls, fetchFn } = graph();
  const info = await fetchPostInfo(fetchFn, { version: "v27.0", postId: "p1", pageToken: "T" });
  assert.deepEqual(info, { message: "Raccourcis Word", kind: "une vidéo", media: "Astuces Word - Ctrl+G" });
  assert.ok(urls[0].includes("attachments") && urls[0].includes("access_token=T"));
  const t = await fetchThread(fetchFn, { version: "v27.0", rootId: "root1", pageId: "111", pageToken: "T", excludeId: "c9", beforeTs: NOW - 100 });
  assert.deepEqual(t.map((e) => [e.id, e.own]), [["root1", false], ["rp", true]]);
});

test("loadContext : un webhook n'apporte rien, le fil et le type sont lus sur Facebook", async () => {
  const { urls, fetchFn } = graph();
  const v = { post_id: "p1", comment_id: "c9", parent_id: "root1", root_id: "root1", message: "explique moi", created_time: NOW - 100 };
  const ctx = await loadContext(fetchFn, { version: "v27.0", pageToken: "T", pageId: "111", v, nested: true });
  assert.equal(ctx.post, "Raccourcis Word");
  assert.equal(ctx.kind, "une vidéo");
  assert.deepEqual(ctx.thread.map((e) => e.id), ["root1", "rp"]);
  assert.equal(urls.length, 2);
});

test("loadContext : le sondage fournit deja le texte et le fil (un seul appel)", async () => {
  const { urls, fetchFn } = graph();
  const thread = [{ id: "root1", own: false, name: "Awa", text: "Quel prix ?" }];
  const v = { post_id: "p1", post_message: "Texte", thread, comment_id: "c9", parent_id: "root1" };
  const ctx = await loadContext(fetchFn, { version: "v27.0", pageToken: "T", pageId: "111", v, nested: true });
  assert.equal(ctx.post, "Texte");
  assert.equal(ctx.kind, "une vidéo");
  assert.deepEqual(ctx.thread, thread);
  assert.equal(urls.length, 1);
});

test("loadContext : une erreur Facebook ne bloque rien", async () => {
  const fetchFn = async () => gj({ error: { code: 100 } }, false);
  const v = { post_id: "p1", comment_id: "c9", parent_id: "root1", root_id: "root1" };
  const ctx = await loadContext(fetchFn, { version: "v27.0", pageToken: "T", pageId: "111", v, nested: true });
  assert.deepEqual(ctx, { post: "", kind: "", media: "", thread: [] });
});

test("sondage : une sous-reponse recoit le commentaire racine et les reponses precedentes", async () => {
  const feed = {
    data: [
      {
        id: "p1",
        message: "Post",
        comments: {
          data: [
            {
              id: "root1",
              message: "Quel prix ?",
              created_time: iso(900),
              from: { id: "9", name: "Awa Diallo" },
              comments: {
                data: [
                  { id: "r1", message: "Merci pour ton message", created_time: iso(600), from: { id: "111", name: "Page" } },
                  { id: "r2", message: "explique moi", created_time: iso(60), from: { id: "9", name: "Awa Diallo" } },
                ],
              },
            },
          ],
        },
      },
    ],
  };
  const fetchFn = async () => ({ ok: true, status: 200, json: async () => feed });
  const r = await fetchRecentComments(fetchFn, { version: "v27.0", pageId: "111", pageToken: "T", since: NOW - 3600 });
  const sub = r.find((c) => c.id === "r2");
  assert.deepEqual(sub.thread.map((e) => [e.id, e.own, e.name]), [["root1", false, "Awa"], ["r1", true, "Page"]]);
  assert.equal(sub.parentMessage, "Quel prix ?");
});

async function harness() {
  const TOKEN_KEY = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
  const enc = await encryptToken(TOKEN_KEY, "PAGETOKEN", "111");
  const page = {
    uid: "u1", token_enc: enc.token_enc, token_iv: enc.token_iv, bot_enabled: 1, ai_enabled: 1,
    ai_instructions: "Page d'astuces numeriques.", ai_daily_cap: 50,
  };
  const events = new Set();
  const db = {
    prepare(sql) {
      let args = [];
      const q = {
        bind(...a) { args = a; return q; },
        first: async () => (sql.includes("FROM stats_daily") ? { ai_replies: 0 } : page),
        all: async () => ({ results: [] }),
        run: async () => {
          if (sql.startsWith("INSERT OR IGNORE INTO processed_events")) {
            if (events.has(args[0])) return { meta: { changes: 0 } };
            events.add(args[0]);
          }
          return { meta: { changes: 1 } };
        },
      };
      return q;
    },
  };
  const g = graph();
  const zai = [];
  const posts = [];
  let last = "";
  const fetchFn = async (url, init) => {
    const u = new URL(url);
    if (u.hostname === "api.z.ai") {
      zai.push(JSON.parse(init.body));
      return okAi(J("Voici quelques details utiles."));
    }
    if (init && init.body) {
      const body = Object.fromEntries(new URLSearchParams(init.body));
      posts.push({ path: u.pathname, body });
      last = body.message;
      return gj({ id: "r1" });
    }
    if (u.pathname === "/v27.0/root1/comments") return gj({ data: [{ id: "r1", message: last, from: { id: "111" } }] });
    return g.fetchFn(url);
  };
  const env = { TOKEN_KEY, GRAPH_VERSION: "v27.0", REPLY_ALL: "on", ZAI_API_KEY: "Z", "my-page-db": db };
  return { env, deps: { fetchFn, sleep: async () => {} }, zai, posts };
}

test("webhook sous un commentaire : l'IA recoit le type de publication et le fil complet", async () => {
  const h = await harness();
  const change = {
    field: "feed",
    value: {
      item: "comment", verb: "add", comment_id: "c9", post_id: "p1", parent_id: "root1",
      from: { id: "9", name: "Ki Das" }, message: "explique moi", created_time: NOW - 100,
    },
  };
  assert.equal(await handleFeedChange(h.env, h.deps, "111", change, NOW), "replied");
  const content = h.zai[0].messages[1].content;
  assert.ok(content.includes("Post (une vidéo)"));
  assert.ok(content.includes("Raccourcis Word"));
  assert.ok(content.includes("Astuces Word"));
  assert.ok(content.includes("- Visiteur (Ki) : Quel est le raccourci ?"));
  assert.ok(content.includes("- La Page : Ctrl + G"));
  assert.ok(!content.split("Commentaire :")[0].includes("explique moi"));
  assert.equal(h.posts[0].path, "/v27.0/root1/comments");
});
