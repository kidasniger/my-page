// Publications programmees : le proprietaire ecrit le texte et l'heure, le Cron publie a l'heure dite.
// Statuts : draft (brouillon IA a valider), pending, publishing (reserve, anti-doublon), published, error,
// missed (plus de 6 h de retard, ou brouillon non valide a l'heure), cancelled.

import { decryptToken } from "./crypto.js";
import { pauseAfterError, setPause } from "./quota.js";

const GRAPH = "https://graph.facebook.com";
const MAX_LEN = 5000;
const MAX_AHEAD_S = 90 * 86400;
const LATE_S = 6 * 3600;
const MAX_PER_PASS = 3;

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });

const nowSec = (deps) => (deps && deps.now ? deps.now() : Math.floor(Date.now() / 1000));

// L'uid vient toujours du jeton Firebase verifie.
async function authUid(request, deps) {
  const m = /^Bearer (.+)$/.exec(request.headers.get("Authorization") || "");
  if (!m) return null;
  try {
    return (await deps.verifyToken(m[1])).uid || null;
  } catch {
    return null;
  }
}

export async function handlePostCreate(request, env, deps) {
  const uid = await authUid(request, deps);
  if (!uid) return json({ error: "unauthorized" }, 401);
  let body = null;
  try {
    body = await request.json();
  } catch {}
  const pageId = String((body && body.page_id) || "");
  const message = String((body && body.message) || "").trim();
  const at = Number(body && body.publish_at);
  const now = nowSec(deps);
  if (!pageId || message.length < 1 || message.length > MAX_LEN) return json({ error: "message" }, 400);
  if (!Number.isInteger(at) || at < now - 60 || at > now + MAX_AHEAD_S) return json({ error: "publish_at" }, 400);
  const db = env["my-page-db"];
  const page = await db.prepare("SELECT page_id FROM pages WHERE page_id = ?1 AND uid = ?2").bind(pageId, uid).first();
  if (!page) return json({ error: "page" }, 404);
  const r = await db
    .prepare(
      "INSERT INTO scheduled_posts (uid, page_id, message, publish_at, status, source, created_at) " +
        "VALUES (?1, ?2, ?3, ?4, 'pending', 'manual', ?5)"
    )
    .bind(uid, pageId, message, at, now)
    .run();
  return json({ ok: true, id: r.meta && r.meta.last_row_id }, 201);
}

export async function handlePostsList(request, env, deps) {
  const uid = await authUid(request, deps);
  if (!uid) return json({ error: "unauthorized" }, 401);
  const { results } = await env["my-page-db"]
    .prepare(
      "SELECT id, page_id, message, publish_at, status, source, post_id, error FROM scheduled_posts " +
        "WHERE uid = ?1 AND status != 'cancelled' ORDER BY publish_at DESC LIMIT 100"
    )
    .bind(uid)
    .all();
  return json({ posts: results });
}

export async function handlePostCancel(request, env, deps, idText) {
  const uid = await authUid(request, deps);
  if (!uid) return json({ error: "unauthorized" }, 401);
  const id = Number(idText);
  if (!Number.isInteger(id) || id < 1) return json({ error: "id" }, 400);
  const r = await env["my-page-db"]
    .prepare("UPDATE scheduled_posts SET status = 'cancelled' WHERE id = ?1 AND uid = ?2 AND status IN ('pending', 'draft')")
    .bind(id, uid)
    .run();
  if (!r.meta || r.meta.changes === 0) return json({ error: "not_found_or_not_pending" }, 404);
  return json({ ok: true });
}

// Modifie le texte et l'heure d'un post en attente ou d'un brouillon.
export async function handlePostUpdate(request, env, deps, idText) {
  const uid = await authUid(request, deps);
  if (!uid) return json({ error: "unauthorized" }, 401);
  const id = Number(idText);
  if (!Number.isInteger(id) || id < 1) return json({ error: "id" }, 400);
  let body = null;
  try {
    body = await request.json();
  } catch {}
  const message = String((body && body.message) || "").trim();
  const at = Number(body && body.publish_at);
  const now = nowSec(deps);
  if (message.length < 1 || message.length > MAX_LEN) return json({ error: "message" }, 400);
  if (!Number.isInteger(at) || at < now - 60 || at > now + MAX_AHEAD_S) return json({ error: "publish_at" }, 400);
  const db = env["my-page-db"];
  const post = await db
    .prepare("SELECT page_id, publish_at, status, source FROM scheduled_posts WHERE id = ?1 AND uid = ?2")
    .bind(id, uid)
    .first();
  if (!post || (post.status !== "pending" && post.status !== "draft")) return json({ error: "not_found_or_not_pending" }, 404);
  // Un brouillon doit rester a venir, sinon le Cron le passe en "missed".
  if (post.status === "draft" && at <= now) return json({ error: "publish_at" }, 400);
  // La condition sur le statut empeche de modifier un post que le Cron vient de reserver.
  const r = await db
    .prepare("UPDATE scheduled_posts SET message = ?3, publish_at = ?4 WHERE id = ?1 AND uid = ?2 AND status IN ('pending', 'draft')")
    .bind(id, uid, message, at)
    .run();
  if (!r.meta || r.meta.changes === 0) return json({ error: "not_found_or_not_pending" }, 404);
  // Post de l'IA deplace : une trace annulee garde l'ancien creneau occupe, sinon l'IA le remplirait a nouveau.
  if (post.source === "ai" && Number(post.publish_at) !== at) {
    await db
      .prepare(
        "INSERT INTO scheduled_posts (uid, page_id, message, publish_at, status, source, created_at) " +
          "VALUES (?1, ?2, ?3, ?4, 'cancelled', 'ai', ?5)"
      )
      .bind(uid, post.page_id, message, post.publish_at, now)
      .run();
  }
  return json({ ok: true });
}

// Valide un brouillon ecrit par l'IA (mode draft) : il passe en attente et sera publie a l'heure prevue.
export async function handlePostApprove(request, env, deps, idText) {
  const uid = await authUid(request, deps);
  if (!uid) return json({ error: "unauthorized" }, 401);
  const id = Number(idText);
  if (!Number.isInteger(id) || id < 1) return json({ error: "id" }, 400);
  const r = await env["my-page-db"]
    .prepare("UPDATE scheduled_posts SET status = 'pending' WHERE id = ?1 AND uid = ?2 AND status = 'draft' AND publish_at > ?3")
    .bind(id, uid, nowSec(deps))
    .run();
  if (!r.meta || r.meta.changes === 0) return json({ error: "not_found_or_not_draft" }, 404);
  return json({ ok: true });
}

// Les erreurs ne contiennent que le code Facebook, jamais de jeton.
async function publishPost(fetchFn, { version, pageId, message, pageToken }) {
  const res = await fetchFn(GRAPH + "/" + version + "/" + pageId + "/feed", {
    method: "POST",
    body: new URLSearchParams({ message, access_token: pageToken }),
  });
  let data = {};
  try {
    data = await res.json();
  } catch {}
  if (!res.ok || data.error || !data.id) {
    throw new Error("graph feed " + (data.error && data.error.code !== undefined ? data.error.code : "erreur"));
  }
  return String(data.id);
}

// Appele par le Cron. Retourne la liste des resultats (published, missed, paused, error).
export async function publishDue(env, deps, now) {
  const db = env["my-page-db"];
  const { results } = await db
    .prepare(
      "SELECT s.id, s.page_id, s.message, s.publish_at, p.token_enc, p.token_iv FROM scheduled_posts s " +
        "JOIN pages p ON p.page_id = s.page_id WHERE s.status = 'pending' AND s.publish_at <= ?1 " +
        "AND p.bot_enabled = 1 AND (p.paused_until IS NULL OR p.paused_until <= ?1) " +
        "ORDER BY s.publish_at LIMIT ?2"
    )
    .bind(now, MAX_PER_PASS)
    .all();
  const out = [];
  for (const s of results || []) {
    const pageId = String(s.page_id);
    if (now - s.publish_at > LATE_S) {
      await db
        .prepare("UPDATE scheduled_posts SET status = 'missed', error = 'trop tard' WHERE id = ?1 AND status = 'pending'")
        .bind(s.id)
        .run();
      out.push("missed");
      continue;
    }
    // Reservation avant l'appel Facebook : une seule execution publie cette ligne.
    const claim = await db
      .prepare("UPDATE scheduled_posts SET status = 'publishing' WHERE id = ?1 AND status = 'pending'")
      .bind(s.id)
      .run();
    if (!claim.meta || claim.meta.changes === 0) continue;
    try {
      const token = await decryptToken(env.TOKEN_KEY, s.token_enc, s.token_iv, pageId);
      const postId = await publishPost(deps.fetchFn, { version: env.GRAPH_VERSION, pageId, message: s.message, pageToken: token });
      await db
        .prepare("UPDATE scheduled_posts SET status = 'published', post_id = ?2, published_at = ?3 WHERE id = ?1")
        .bind(s.id, postId, now)
        .run();
      out.push("published");
    } catch (e) {
      const wait = pauseAfterError(e.message);
      if (wait) {
        await db
          .prepare("UPDATE scheduled_posts SET status = 'pending' WHERE id = ?1 AND status = 'publishing'")
          .bind(s.id)
          .run();
        await setPause(db, pageId, now + wait);
        out.push("paused");
      } else {
        await db
          .prepare("UPDATE scheduled_posts SET status = 'error', error = ?2 WHERE id = ?1")
          .bind(s.id, String(e.message).slice(0, 200))
          .run();
        out.push("error");
      }
    }
  }
  return out;
}
