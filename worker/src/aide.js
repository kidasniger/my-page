// "Demander a l'IA de m'aider" (ecran 12) : propose un texte de publication. Rien n'est enregistre ni publie.
// L'uid vient toujours du jeton Firebase verifie ; les reglages de la Page servent de contexte.

import { generatePost, pickTopic } from "./aiposts.js";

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

// POST /posts/aide { page_id, texte? } -> { texte }
export async function handlePostAide(request, env, deps) {
  const uid = await authUid(request, deps);
  if (!uid) return json({ error: "unauthorized" }, 401);
  let body = null;
  try {
    body = await request.json();
  } catch {}
  const pageId = String((body && body.page_id) || "");
  const draft = String((body && body.texte) || "").trim();
  if (!pageId || draft.length > 5000) return json({ error: "body" }, 400);
  const db = env["my-page-db"];
  const page = await db
    .prepare(
      "SELECT name, ai_instructions, ai_posts_topics, ai_posts_signature, ai_posts_hashtags, ai_posts_links " +
        "FROM pages WHERE page_id = ?1 AND uid = ?2"
    )
    .bind(pageId, uid)
    .first();
  if (!page) return json({ error: "page" }, 404);
  const topics = String(page.ai_posts_topics || "").trim();
  if (!draft && !topics && !String(page.ai_instructions || "").trim()) return json({ error: "no_context" }, 400);
  const { results } = await db
    .prepare("SELECT message FROM scheduled_posts WHERE page_id = ?1 AND status != 'cancelled' ORDER BY id DESC LIMIT 8")
    .bind(pageId)
    .all();
  const recents = (results || []).map((r) => String(r.message));
  const now = deps.now ? deps.now() : Math.floor(Date.now() / 1000);
  const topic = draft ? "" : pickTopic(topics, Math.floor(Math.random() * 1000));
  try {
    const res = await generatePost(
      deps.fetchFn, env, page,
      { topic, at: now, recents, draft },
      { sleep: deps.sleep, timeoutMs: 20000 }
    );
    return res.message ? json({ texte: res.message }) : json({ error: "refus" }, 422);
  } catch {
    return json({ error: "ia" }, 503);
  }
}
