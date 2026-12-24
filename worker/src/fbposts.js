// Dernieres publications de la Page, pour choisir celle d'une regle (ecran 15).
// Une seule lecture Facebook par ouverture de la liste ; le jeton de Page ne sort jamais d'ici.

import { decryptToken } from "./crypto.js";
import { readUsage, pauseAfterUsage, pauseAfterError, setPause } from "./quota.js";

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });

async function authUid(request, deps) {
  const m = /^Bearer (.+)$/.exec(request.headers.get("Authorization") || "");
  if (!m) return null;
  try {
    return (await deps.verifyToken(m[1])).uid || null;
  } catch {
    return null;
  }
}

export async function handleFbPosts(request, env, deps) {
  const uid = await authUid(request, deps);
  if (!uid) return json({ error: "unauthorized" }, 401);
  const pageId = new URL(request.url).searchParams.get("page_id") || "";
  if (!/^\d+$/.test(pageId)) return json({ error: "page" }, 400);
  const db = env["my-page-db"];
  const now = deps.now ? deps.now() : Math.floor(Date.now() / 1000);
  const page = await db
    .prepare("SELECT token_enc, token_iv, paused_until FROM pages WHERE page_id = ?1 AND uid = ?2")
    .bind(pageId, uid)
    .first();
  if (!page) return json({ error: "page" }, 404);
  if (page.paused_until > now) return json({ error: "pause" }, 503);

  let res;
  let data = {};
  try {
    const token = await decryptToken(env.TOKEN_KEY, page.token_enc, page.token_iv, pageId);
    res = await deps.fetchFn(
      "https://graph.facebook.com/" + env.GRAPH_VERSION + "/" + pageId + "/feed?" +
        new URLSearchParams({ fields: "id,message,created_time", limit: "10", access_token: token }).toString()
    );
    data = await res.json();
  } catch {
    // Jamais le detail : l'erreur pourrait contenir le jeton.
    return json({ error: "facebook" }, 502);
  }
  const usage = readUsage(res);
  if (!res.ok || data.error) {
    const code = data.error && data.error.code;
    const wait = pauseAfterError("graph feed " + code, usage ? usage.waitMin : 0);
    if (wait) await setPause(db, pageId, now + wait);
    console.log("fb-posts erreur", code);
    return json({ error: "facebook" }, 502);
  }
  const pause = pauseAfterUsage(usage);
  if (pause) await setPause(db, pageId, now + pause);
  const posts = (Array.isArray(data.data) ? data.data : []).map((p) => ({
    id: String(p.id),
    message: String(p.message || "").slice(0, 200),
    // Facebook renvoie "+0000" sans deux-points.
    created: Math.floor(Date.parse(String(p.created_time).replace(/([+-]\d{2})(\d{2})$/, "$1:$2")) / 1000) || 0,
  }));
  return json({ posts });
}
