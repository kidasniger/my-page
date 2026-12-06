// Traitement des webhooks Facebook : reponse automatique aux commentaires.
// Toute lecture de regles est filtree par uid ET page_id.

import { decryptToken } from "./crypto.js";
import { replyToComment } from "./facebook.js";

const MAX_CHANGES = 20; // par webhook, pour rester dans le budget de temps

export function matchRule(rules, message) {
  const m = message.toLowerCase();
  for (const r of rules) {
    if (r.active && typeof r.keyword === "string" && r.keyword.length > 0 && m.includes(r.keyword.toLowerCase())) {
      return r;
    }
  }
  return null;
}

// Retourne une chaine decrivant le resultat : replied, ignored, self, thread, disabled, no-rule, duplicate.
export async function handleFeedChange(env, deps, pageId, change, now) {
  const v = change && change.value;
  if (!change || change.field !== "feed" || !v || v.item !== "comment" || v.verb !== "add") return "ignored";
  if (!v.comment_id || typeof v.message !== "string" || v.message.length === 0) return "ignored";
  if (v.from && String(v.from.id) === String(pageId)) return "self";
  if (v.parent_id && v.parent_id !== v.post_id) return "thread"; // uniquement les commentaires de premier niveau

  const db = env["my-page-db"];
  const page = await db
    .prepare("SELECT uid, token_enc, token_iv, bot_enabled FROM pages WHERE page_id = ?1")
    .bind(pageId)
    .first();
  if (!page || !page.bot_enabled) return "disabled";

  const { results: rules } = await db
    .prepare("SELECT id, keyword, reply, active FROM rules WHERE page_id = ?1 AND uid = ?2 AND active = 1 ORDER BY id")
    .bind(pageId, page.uid)
    .all();
  const rule = matchRule(rules || [], v.message);
  if (!rule) return "no-rule";

  // Anti-doublon : on reserve l'evenement avant de repondre.
  const claim = await db
    .prepare("INSERT OR IGNORE INTO processed_events (event_id, page_id, created_at) VALUES (?1, ?2, ?3)")
    .bind(v.comment_id, pageId, now)
    .run();
  if (!claim.meta || claim.meta.changes === 0) return "duplicate";

  const token = await decryptToken(env.TOKEN_KEY, page.token_enc, page.token_iv, pageId);
  await replyToComment(deps.fetchFn, {
    version: env.GRAPH_VERSION,
    commentId: v.comment_id,
    message: rule.reply,
    pageToken: token,
  });

  const day = new Date(now * 1000).toISOString().slice(0, 10);
  await db
    .prepare(
      "INSERT INTO stats_daily (uid, page_id, day, replies, messages) VALUES (?1, ?2, ?3, 1, 0) " +
        "ON CONFLICT(page_id, day) DO UPDATE SET replies = replies + 1"
    )
    .bind(page.uid, pageId, day)
    .run();
  return "replied";
}

export async function processWebhook(env, deps, body, now) {
  const results = [];
  if (!body || body.object !== "page" || !Array.isArray(body.entry)) return results;
  let n = 0;
  for (const entry of body.entry) {
    for (const change of entry.changes || []) {
      if (++n > MAX_CHANGES) return results;
      try {
        results.push(await handleFeedChange(env, deps, String(entry.id), change, now));
      } catch (e) {
        console.log("erreur traitement", e.message);
        results.push("error");
      }
    }
  }
  return results;
}
