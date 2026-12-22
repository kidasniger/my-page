// Traitement des webhooks Facebook : reponse automatique aux commentaires.
// Ordre : regle par mots-cles d'abord ; sinon IA si activee sur la Page (avec plafond par jour).
// Toute lecture de regles est filtree par uid ET page_id.
// Avec REPLY_ALL=on, meme fonctionnement que le bot facebook-manager : tous les niveaux de
// commentaires, reponse toujours publiee sous le commentaire racine (prenom ajoute pour une
// sous-reponse), verification de visibilite. Aucune phrase de secours : si l'IA est indisponible ou invalide,
// rien n'est publie et le commentaire est repris au passage suivant (5 essais).

import { decryptToken } from "./crypto.js";
import { replyToComment, verifyReply } from "./facebook.js";
import { generateReply, generateReplyAll } from "./ai.js";
import { loadContext, fetchPostInfo } from "./context.js";
import { hasBannedWord, findBannedWord, isQuiet } from "./settings.js";
import { handleMessage, messageFromEvent } from "./messages.js";
import { addToReview } from "./queue.js";

const MAX_CHANGES = 20; // par webhook, pour rester dans le budget de temps
const DEFAULT_AI_CAP = 50;
const MAX_IA_TRIES = 5; // essais par commentaire quand l'IA est indisponible ou renvoie une reponse invalide

// Aucune phrase de secours : si l'IA ne donne pas de reponse valable, rien n'est publie.
// La reservation est retiree pour que le prochain passage du sondage reessaie ; apres MAX_IA_TRIES essais,
// l'element reste sans reponse. Retourne le numero de l'essai.
export async function releaseAfterAiFailure(db, pageId, eventId, now) {
  const keys = Array.from({ length: MAX_IA_TRIES }, (_, i) => `ia-echec:${eventId}:${i + 1}`);
  const marks = keys.map((_, i) => `?${i + 2}`).join(",");
  const { results } = await db
    .prepare(`SELECT event_id FROM processed_events WHERE page_id = ?1 AND event_id IN (${marks})`)
    .bind(pageId, ...keys)
    .all();
  const tries = ((results && results.length) || 0) + 1;
  await db
    .prepare("INSERT OR IGNORE INTO processed_events (event_id, page_id, created_at) VALUES (?1, ?2, ?3)")
    .bind(`ia-echec:${eventId}:${tries}`, pageId, now)
    .run();
  if (tries < MAX_IA_TRIES) {
    await db.prepare("DELETE FROM processed_events WHERE event_id = ?1 AND page_id = ?2").bind(eventId, pageId).run();
  }
  return tries;
}

// Une regle liee a une publication (post_id) ne vaut que pour elle et passe avant les regles de la Page.
export function matchRule(rules, message, postId) {
  const m = message.toLowerCase();
  const hit = (r) =>
    r.active && typeof r.keyword === "string" && r.keyword.length > 0 && m.includes(r.keyword.toLowerCase());
  return (
    rules.find((r) => r.post_id && String(r.post_id) === String(postId) && hit(r)) ||
    rules.find((r) => !r.post_id && hit(r)) ||
    null
  );
}

// Prefixe le prenom quand la reponse est publiee sous le commentaire racine (comme with_name du bot).
export function withName(message, firstName, maxLen = 300) {
  const name = String(firstName || "").trim();
  if (!name || new RegExp("(^|[^\\p{L}])" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\p{L}])", "iu").test(message)) return message;
  const c = message[1];
  const lower = message.length > 1 && c !== c.toUpperCase() && c === c.toLowerCase();
  const body = lower ? message[0].toLowerCase() + message.slice(1) : message;
  const candidate = `${name}, ${body}`;
  return candidate.length <= maxLen ? candidate : message;
}

const dayOf = (now) => new Date(now * 1000).toISOString().slice(0, 10);

// Retourne : replied, unverified, ignored, self, page-replied, thread, disabled, no-rule, duplicate, ai-cap, ai-skip, ai-fail, quiet, banned.
export async function handleFeedChange(env, deps, pageId, change, now) {
  const v = change && change.value;
  if (!change || change.field !== "feed" || !v || v.item !== "comment" || v.verb !== "add") return "ignored";
  if (!v.comment_id || typeof v.message !== "string" || v.message.length === 0) return "ignored";
  if (v.from && String(v.from.id) === String(pageId)) return "self";
  if (v.page_replied === true) return "page-replied"; // la Page a deja repondu dans ce fil
  const replyAll = env.REPLY_ALL === "on";
  const nested = Boolean(v.parent_id && v.parent_id !== v.post_id);
  if (nested && !replyAll) return "thread"; // mode historique : premier niveau uniquement
  const target = nested ? String(v.root_id || v.parent_id) : String(v.comment_id);
  const firstName = String((v.from && v.from.name) || "").trim().split(/\s+/)[0] || "";

  const db = env["my-page-db"];
  const page = await db
    .prepare(
      "SELECT uid, token_enc, token_iv, bot_enabled, ai_enabled, ai_instructions, ai_daily_cap, " +
        "ai_tone, ai_max_len, ai_persona, banned_words, quiet_start, quiet_end, tz_offset FROM pages WHERE page_id = ?1"
    )
    .bind(pageId)
    .first();
  if (!page || !page.bot_enabled) return "disabled";
  // Silence : rien n'est reserve, le sondage reprendra le commentaire a la fin de la plage.
  if (isQuiet(page, now)) return "quiet";

  const { results: rules } = await db
    .prepare("SELECT id, keyword, reply, active, post_id FROM rules WHERE page_id = ?1 AND uid = ?2 AND active = 1 ORDER BY id")
    .bind(pageId, page.uid)
    .all();
  const rule = matchRule(rules || [], v.message, v.post_id);

  // Mot interdit : aucune reponse automatique (les regles a mots-cles restent prioritaires).
  if (!rule && hasBannedWord(page.banned_words, v.message)) {
    await db
      .prepare("INSERT OR IGNORE INTO processed_events (event_id, page_id, created_at) VALUES (?1, ?2, ?3)")
      .bind(v.comment_id, pageId, now)
      .run();
    // Titre de la publication : un echec de lecture n'empeche pas la mise de cote.
    let postTitle = "";
    try {
      const pageToken = await decryptToken(env.TOKEN_KEY, page.token_enc, page.token_iv, pageId);
      const info = await fetchPostInfo(deps.fetchFn, { version: env.GRAPH_VERSION, postId: v.post_id, pageToken });
      postTitle = (info.message || info.media).slice(0, 120);
    } catch (e) {
      console.log("publication illisible", e.message);
    }
    await addToReview(db, {
      uid: page.uid, pageId, kind: "comment", itemId: v.comment_id, message: v.message, reason: "mot interdit", now,
      author: String(v.from?.name || ""), word: findBannedWord(page.banned_words, v.message), postTitle,
    });
    return "banned";
  }

  const day = dayOf(now);
  let text = rule ? rule.reply : null;
  let aiReason = "";
  let useAi = false;
  if (!rule) {
    if (!page.ai_enabled || !env.ZAI_API_KEY) return "no-rule";
    const row = await db
      .prepare("SELECT ai_replies FROM stats_daily WHERE page_id = ?1 AND day = ?2")
      .bind(pageId, day)
      .first();
    const used = (row && row.ai_replies) || 0;
    const cap = page.ai_daily_cap == null ? DEFAULT_AI_CAP : page.ai_daily_cap;
    if (used >= cap) return "ai-cap";
    useAi = true;
  }

  // Anti-doublon : on reserve l'evenement avant de repondre (et avant d'appeler l'IA).
  const claim = await db
    .prepare("INSERT OR IGNORE INTO processed_events (event_id, page_id, created_at) VALUES (?1, ?2, ?3)")
    .bind(v.comment_id, pageId, now)
    .run();
  if (!claim.meta || claim.meta.changes === 0) return "duplicate";

  if (useAi) {
    if (replyAll) {
      // Contexte facultatif (type de publication, fil complet) : une erreur Facebook ne bloque jamais la reponse.
      const ctxToken = await decryptToken(env.TOKEN_KEY, page.token_enc, page.token_iv, pageId);
      const ctx = await loadContext(deps.fetchFn, { version: env.GRAPH_VERSION, pageToken: ctxToken, pageId, v, nested });
      try {
        text = await generateReplyAll(
          deps.fetchFn,
          env,
          {
            instructions: page.ai_instructions,
            comment: v.message,
            post: ctx.post,
            postKind: ctx.kind,
            media: ctx.media,
            thread: ctx.thread,
            parent: v.parent_message,
            firstName,
            tone: page.ai_tone,
            maxLen: page.ai_max_len,
            persona: page.ai_persona,
          },
          { sleep: deps.sleep, onReject: (r, extra) => { aiReason = extra ? r + " | " + extra : r; } }
        );
      } catch (e) {
        aiReason = e.message;
        text = null;
      }
      if (!text) {
        // Aucune phrase de secours : rien n'est publie, le commentaire sera repris au passage suivant.
        const tries = await releaseAfterAiFailure(db, pageId, v.comment_id, now);
        console.log("ia sans reponse", v.comment_id, aiReason || "inconnue", "essai " + tries + "/" + MAX_IA_TRIES);
        return "ai-fail";
      }
    } else {
      text = await generateReply(
        deps.fetchFn,
        env,
        { instructions: page.ai_instructions, comment: v.message },
        { sleep: deps.sleep }
      );
      if (!text) return "ai-skip";
    }
  }
  if (replyAll && nested) text = withName(text, firstName);

  const token = await decryptToken(env.TOKEN_KEY, page.token_enc, page.token_iv, pageId);
  const sent = await replyToComment(deps.fetchFn, {
    version: env.GRAPH_VERSION,
    commentId: target,
    message: text,
    pageToken: token,
  });

  if (replyAll) {
    const delivery = await verifyReply(deps.fetchFn, {
      version: env.GRAPH_VERSION,
      parentId: target,
      replyId: sent && sent.id,
      pageId,
      message: text,
      pageToken: token,
    });
    if (delivery !== "visible") {
      console.log("reponse non confirmee", delivery);
      return "unverified";
    }
  }

  await db
    .prepare(
      "INSERT INTO stats_daily (uid, page_id, day, replies, messages, ai_replies) VALUES (?1, ?2, ?3, 1, 0, ?4) " +
        "ON CONFLICT(page_id, day) DO UPDATE SET replies = replies + 1, ai_replies = ai_replies + ?4"
    )
    .bind(page.uid, pageId, day, useAi ? 1 : 0)
    .run();
  return "replied";
}

export async function processWebhook(env, deps, body, now) {
  const results = [];
  if (!body || body.object !== "page" || !Array.isArray(body.entry)) return results;
  let n = 0;
  for (const entry of body.entry) {
    for (const ev of entry.messaging || []) {
      const msg = messageFromEvent(ev);
      if (!msg) continue;
      if (++n > MAX_CHANGES) return results;
      try {
        results.push(await handleMessage(env, deps, String(entry.id), msg, now));
      } catch (e) {
        console.log("erreur message", e.message);
        results.push("error");
      }
    }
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
