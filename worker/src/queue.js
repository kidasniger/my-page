// File "a traiter" : commentaires et messages que le bot ne traite pas seul (mot interdit).
// Un seul enregistrement par element (UNIQUE page_id + item_id).

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });

export async function addToReview(db, { uid, pageId, kind, itemId, message, reason, now, author = "", word = "", postTitle = "" }) {
  await db
    .prepare(
      "INSERT OR IGNORE INTO a_traiter (uid, page_id, kind, item_id, message, reason, created_at, author, word, post_title) " +
        "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)"
    )
    .bind(uid, pageId, kind, String(itemId), String(message).slice(0, 1000), reason, now, author, word, postTitle)
    .run();
}

// GET /a-traiter : l'uid vient toujours du jeton Firebase verifie.
export async function handleReviewList(request, env, deps) {
  const m = /^Bearer (.+)$/.exec(request.headers.get("Authorization") || "");
  let uid = null;
  if (m) {
    try {
      uid = (await deps.verifyToken(m[1])).uid;
    } catch {}
  }
  if (!uid) return json({ error: "unauthorized" }, 401);
  const { results } = await env["my-page-db"]
    .prepare(
      "SELECT id, page_id, kind, item_id, message, reason, created_at, author, word, post_title FROM a_traiter " +
        "WHERE uid = ?1 AND done = 0 ORDER BY created_at DESC LIMIT 100"
    )
    .bind(uid)
    .all();
  return json({ items: results });
}
