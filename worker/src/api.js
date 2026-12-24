// Routes de l'appli : reglages d'une Page, regles, et file "a traiter".
// L'uid vient toujours du jeton Firebase verifie ; chaque requete est filtree par uid.
// Les jetons de Page ne sortent jamais d'ici.

import { parseSlots } from "./aiposts.js";

const MAX_RULES = 100;

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });

// Chaque validateur retourne la valeur a enregistrer, ou undefined si elle est refusee.
const flag = (v) => (v === true || v === 1 ? 1 : v === false || v === 0 ? 0 : undefined);
const int = (min, max) => (v) => (Number.isInteger(v) && v >= min && v <= max ? v : undefined);
const hour = (v) => (v === null ? null : int(0, 23)(v));
const text = (max) => (v) => (typeof v === "string" && v.length <= max ? v.trim() : undefined);
const oneOf = (...list) => (v) => (list.includes(v) ? v : undefined);

const slots = (v) => {
  if (typeof v !== "string") return undefined;
  const parts = v.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
  if (parts.length > 14 || parseSlots(v).length !== parts.length) return undefined;
  return parts.join(",");
};
const links = (v) => {
  const t = text(500)(v);
  if (t === undefined) return undefined;
  return t.split(/[,\s]+/).filter(Boolean).every((u) => /^https:\/\/[^/]+\.[^/]+/.test(u)) ? t : undefined;
};

// Les noms de colonnes viennent uniquement de cette liste, jamais de la requete.
const SETTINGS = {
  bot_enabled: flag,
  ai_enabled: flag,
  ai_messages: flag,
  auto_like: flag,
  ai_instructions: text(3000),
  ai_persona: text(4000),
  ai_daily_cap: int(0, 1000),
  ai_tone: oneOf("chaleureux", "neutre", "direct"),
  ai_max_len: int(80, 450),
  banned_words: text(2000),
  quiet_start: hour,
  quiet_end: hour,
  tz_offset: int(-12, 14),
  ai_posts: flag,
  ai_posts_mode: oneOf("auto", "draft"),
  ai_posts_slots: slots,
  ai_posts_topics: text(3000),
  ai_posts_signature: text(200),
  ai_posts_hashtags: text(300),
  ai_posts_links: links,
};

const RULE = {
  keyword: (v) => text(100)(v) || undefined,
  reply: (v) => text(5000)(v) || undefined,
  active: flag,
};

async function authUid(request, deps) {
  const m = /^Bearer (.+)$/.exec(request.headers.get("Authorization") || "");
  if (!m) return null;
  try {
    return (await deps.verifyToken(m[1])).uid || null;
  } catch {
    return null;
  }
}

async function readBody(request) {
  try {
    const b = await request.json();
    return b && typeof b === "object" && !Array.isArray(b) ? b : null;
  } catch {
    return null;
  }
}

// { values } ou { error: nom du champ refuse }.
function validate(body, spec) {
  const values = {};
  for (const [k, v] of Object.entries(body)) {
    const clean = Object.hasOwn(spec, k) ? spec[k](v) : undefined;
    if (clean === undefined) return { error: k };
    values[k] = clean;
  }
  return Object.keys(values).length ? { values } : { error: "vide" };
}

const ownsPage = (db, pageId, uid) =>
  db.prepare("SELECT page_id FROM pages WHERE page_id = ?1 AND uid = ?2").bind(pageId, uid).first();

const changed = (r) => Boolean(r.meta && r.meta.changes > 0);

async function getSettings(db, uid, pageId) {
  const row = await db
    .prepare("SELECT page_id, name, " + Object.keys(SETTINGS).join(", ") + " FROM pages WHERE page_id = ?1 AND uid = ?2")
    .bind(pageId, uid)
    .first();
  return row ? json({ page: row }) : json({ error: "page" }, 404);
}

async function patchSettings(request, db, uid, pageId, now) {
  const body = await readBody(request);
  if (!body) return json({ error: "body" }, 400);
  const { values, error } = validate(body, SETTINGS);
  if (error) return json({ error }, 400);
  const keys = Object.keys(values);
  const set = keys.map((k, i) => `${k} = ?${i + 3}`).join(", ");
  const r = await db
    .prepare(`UPDATE pages SET ${set} WHERE page_id = ?1 AND uid = ?2`)
    .bind(pageId, uid, ...keys.map((k) => values[k]))
    .run();
  if (!changed(r)) return json({ error: "page" }, 404);
  // Posts IA desactives : les posts IA pas encore publies sont supprimes (ils seront
  // reprepares si l'option est reactivee).
  if (values.ai_posts === 0) {
    await db
      .prepare(
        "DELETE FROM scheduled_posts WHERE page_id = ?1 AND uid = ?2 AND source = 'ai' " +
          "AND status IN ('pending', 'draft') AND publish_at > ?3"
      )
      .bind(pageId, uid, now)
      .run();
  }
  return json({ ok: true });
}

async function listRules(db, uid, pageId) {
  if (!(await ownsPage(db, pageId, uid))) return json({ error: "page" }, 404);
  const { results } = await db
    .prepare("SELECT id, keyword, reply, active, post_id FROM rules WHERE page_id = ?1 AND uid = ?2 ORDER BY id")
    .bind(pageId, uid)
    .all();
  return json({ rules: results });
}

async function createRule(request, db, uid, pageId) {
  const body = await readBody(request);
  if (!body) return json({ error: "body" }, 400);
  const { post_id: postId = null, ...rest } = body;
  // Une publication de cette Page uniquement : <page_id>_<numero>.
  if (postId !== null && !(typeof postId === "string" && postId.startsWith(pageId + "_") && /^\d+_\d+$/.test(postId))) {
    return json({ error: "post_id" }, 400);
  }
  const { values, error } = validate(rest, RULE);
  if (error) return json({ error }, 400);
  if (!values.keyword) return json({ error: "keyword" }, 400);
  if (!values.reply) return json({ error: "reply" }, 400);
  if (!(await ownsPage(db, pageId, uid))) return json({ error: "page" }, 404);
  const row = await db.prepare("SELECT COUNT(*) AS n FROM rules WHERE page_id = ?1 AND uid = ?2").bind(pageId, uid).first();
  if (Number(row && row.n) >= MAX_RULES) return json({ error: "trop_de_regles" }, 400);
  const r = await db
    .prepare("INSERT INTO rules (uid, page_id, keyword, reply, active, post_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
    .bind(uid, pageId, values.keyword, values.reply, values.active ?? 1, postId)
    .run();
  return json({ ok: true, id: r.meta && r.meta.last_row_id }, 201);
}

async function patchRule(request, db, uid, id) {
  const body = await readBody(request);
  if (!body) return json({ error: "body" }, 400);
  // post_id : null = toute la Page, sinon une publication de la Page de la regle.
  const { post_id: postId, ...rest } = body;
  const portee = Object.hasOwn(body, "post_id");
  let values = {};
  if (!portee || Object.keys(rest).length) {
    const v = validate(rest, RULE);
    if (v.error) return json({ error: v.error }, 400);
    values = v.values;
  }
  if (portee) {
    if (postId !== null) {
      if (typeof postId !== "string" || !/^\d+_\d+$/.test(postId)) return json({ error: "post_id" }, 400);
      const rule = await db.prepare("SELECT page_id FROM rules WHERE id = ?1 AND uid = ?2").bind(id, uid).first();
      if (!rule) return json({ error: "not_found" }, 404);
      if (!postId.startsWith(rule.page_id + "_")) return json({ error: "post_id" }, 400);
    }
    values.post_id = postId;
  }
  const keys = Object.keys(values);
  const set = keys.map((k, i) => `${k} = ?${i + 3}`).join(", ");
  const r = await db
    .prepare(`UPDATE rules SET ${set} WHERE id = ?1 AND uid = ?2`)
    .bind(id, uid, ...keys.map((k) => values[k]))
    .run();
  return changed(r) ? json({ ok: true }) : json({ error: "not_found" }, 404);
}

async function deleteById(db, sql, id, uid) {
  const r = await db.prepare(sql).bind(id, uid).run();
  return changed(r) ? json({ ok: true }) : json({ error: "not_found" }, 404);
}

async function getStats(db, uid, id, now) {
  const day = new Date(now * 1000).toISOString().slice(0, 10);
  const row = await db
    .prepare("SELECT replies, messages FROM stats_daily WHERE uid = ?1 AND page_id = ?2 AND day = ?3")
    .bind(uid, id, day)
    .first();
  const page = await db
    .prepare("SELECT paused_until FROM pages WHERE page_id = ?1 AND uid = ?2")
    .bind(id, uid)
    .first();
  const paused = page?.paused_until > now ? page.paused_until : 0;
  return json({ replies: (row?.replies || 0) + (row?.messages || 0), paused_until: paused });
}

const ROUTES = [
  ["GET", /^\/pages\/(\d+)\/stats$/, (q, db, uid, id, now) => getStats(db, uid, id, now)],
  ["GET", /^\/pages\/(\d+)\/settings$/, (q, db, uid, id) => getSettings(db, uid, id)],
  ["PATCH", /^\/pages\/(\d+)\/settings$/, (q, db, uid, id, now) => patchSettings(q, db, uid, id, now)],
  ["GET", /^\/pages\/(\d+)\/rules$/, (q, db, uid, id) => listRules(db, uid, id)],
  ["POST", /^\/pages\/(\d+)\/rules$/, (q, db, uid, id) => createRule(q, db, uid, id)],
  ["PATCH", /^\/rules\/(\d+)$/, (q, db, uid, id) => patchRule(q, db, uid, Number(id))],
  ["DELETE", /^\/rules\/(\d+)$/, (q, db, uid, id) => deleteById(db, "DELETE FROM rules WHERE id = ?1 AND uid = ?2", Number(id), uid)],
  [
    "POST",
    /^\/a-traiter\/(\d+)\/done$/,
    (q, db, uid, id) => deleteById(db, "UPDATE a_traiter SET done = 1 WHERE id = ?1 AND uid = ?2 AND done = 0", Number(id), uid),
  ],
];

// Retourne une reponse, ou null si l'adresse n'est pas une de ces routes.
export async function handleAppApi(request, env, deps) {
  const path = new URL(request.url).pathname;
  for (const [method, re, run] of ROUTES) {
    const m = request.method === method && re.exec(path);
    if (!m) continue;
    const uid = await authUid(request, deps);
    if (!uid) return json({ error: "unauthorized" }, 401);
    const now = deps.now ? deps.now() : Math.floor(Date.now() / 1000);
    return run(request, env["my-page-db"], uid, m[1], now);
  }
  return null;
}
