// Choix de la Page dans l'appli : les Pages autorisees attendent 10 minutes.
import { encryptToken, decryptToken } from "./crypto.js";
import { subscribePage } from "./facebook.js";

const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const nowSec = () => Math.floor(Date.now() / 1000);

async function uidDe(request, deps) {
  const m = /^Bearer (.+)$/.exec(request.headers.get("Authorization") || "");
  if (!m) return null;
  try { return (await deps.verifyToken(m[1])).uid; } catch { return null; }
}

export async function proposer(env, db, uid, pages, now) {
  await db.prepare("DELETE FROM pending_pages WHERE uid = ?1 OR expires_at < ?2").bind(uid, now).run();
  for (const p of pages) {
    if (!p.id || !p.access_token) continue;
    const { token_enc, token_iv } = await encryptToken(env.TOKEN_KEY, p.access_token, p.id);
    await db.prepare("INSERT INTO pending_pages (uid, page_id, name, picture, token_enc, token_iv, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)")
      .bind(uid, p.id, p.name || "", p.picture?.data?.url || "", token_enc, token_iv, now + 600).run();
  }
  return new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0;url=com.kidas.mypage://connexion"><body style="font-family:sans-serif;padding:24px"><p><a href="com.kidas.mypage://connexion">Retourner dans My Page</a></p></body>',
    { headers: { "content-type": "text/html; charset=utf-8" } });
}

export async function handleAvailable(request, env, deps) {
  const uid = await uidDe(request, deps);
  if (!uid) return json({ error: "unauthorized" }, 401);
  const { results } = await env["my-page-db"]
    .prepare("SELECT page_id, name, picture FROM pending_pages WHERE uid = ?1 AND expires_at >= ?2")
    .bind(uid, nowSec()).all();
  return json({ pages: results });
}

export async function handleChoose(request, env, deps) {
  const uid = await uidDe(request, deps);
  if (!uid) return json({ error: "unauthorized" }, 401);
  let id = "";
  try { id = String((await request.json()).page_id || ""); } catch {}
  const db = env["my-page-db"];
  const now = nowSec();
  const p = await db.prepare("SELECT * FROM pending_pages WHERE uid = ?1 AND page_id = ?2 AND expires_at >= ?3")
    .bind(uid, id, now).first();
  if (!p) return json({ error: "expired" }, 404);
  // La mise a jour n'a lieu que si la Page appartient deja a cet utilisateur.
  const r = await db.prepare("INSERT INTO pages (page_id, uid, name, picture, token_enc, token_iv, bot_enabled, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7) ON CONFLICT(page_id) DO UPDATE SET name = excluded.name, picture = excluded.picture, token_enc = excluded.token_enc, token_iv = excluded.token_iv WHERE pages.uid = excluded.uid")
    .bind(id, uid, p.name, p.picture, p.token_enc, p.token_iv, now).run();
  if (!r.meta || r.meta.changes === 0) return json({ error: "taken" }, 409);
  try {
    const pageToken = await decryptToken(env.TOKEN_KEY, p.token_enc, p.token_iv, id);
    await subscribePage(deps.fetchFn, { version: env.GRAPH_VERSION, pageId: id, pageToken, fields: "feed,messages,messaging_postbacks" });
  } catch (e) {
    console.log("abonnement webhook refuse", e.message);
    return json({ error: "subscribe" }, 502);
  }
  await db.prepare("DELETE FROM pending_pages WHERE uid = ?1").bind(uid).run();
  return json({ ok: true });
}
