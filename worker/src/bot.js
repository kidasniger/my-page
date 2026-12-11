// Traitement des webhooks Facebook : reponse automatique aux commentaires.
// Ordre : mots interdits (file « a traiter »), puis regle par mots-cles ; sinon IA si activee sur la Page
// (avec plafond par jour). Toute lecture de regles est filtree par uid ET page_id.
// Avec REPLY_ALL=on, meme fonctionnement que le bot facebook-manager : tous les niveaux de
// commentaires, reponse toujours publiee sous le commentaire racine (prenom ajoute pour une
// sous-reponse), remerciement de remplacement si l'IA est invalide, verification de visibilite.

import { decryptToken } from "./crypto.js";
import { replyToComment, verifyReply } from "./facebook.js";
import { generateReply, generateReplyAll, pickFallback, replyMaxLen } from "./ai.js";

const MAX_CHANGES = 20; // par webhook, pour rester dans le budget de temps
const DEFAULT_AI_CAP = 50;

export function matchRule(rules, message) {
  const m = message.toLowerCase();
  for (const r of rules) {
    if (r.active && typeof r.keyword === "string" && r.keyword.length > 0 && m.includes(r.keyword.toLowerCase())) {
      return r;
    }
  }
  return null;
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

// Texte sans accents ni majuscules (comparaison des mots interdits, comme sans_accents du bot).
const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Premier mot ou expression interdit present dans le texte, ou null. `words` : un mot ou une
// expression par ligne (le point-virgule separe aussi). Un mot d'un seul caractere est ignore.
export function bannedWord(text, words) {
  if (typeof words !== "string" || !words.trim()) return null;
  const t = fold(text);
  for (const raw of words.split(/[\r\n;]+/)) {
    const w = fold(raw).trim();
    if (w.length >= 2 && t.includes(w)) return raw.trim();
  }
  return null;
}

const dayOf = (now) => new Date(now * 1000).toISOString().slice(0, 10);

// Retourne : replied, unverified, blocked, ignored, self, page-replied, thread, disabled, no-rule, duplicate, ai-cap, ai-skip.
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
        "ai_tone, ai_max_len, banned_words FROM pages WHERE page_id = ?1"
    )
    .bind(pageId)
    .first();
  if (!page || !page.bot_enabled) return "disabled";

  // Mot interdit reglé pour la Page : aucune reponse automatique, le commentaire va dans « a traiter ».
  // L'evenement est aussi marque comme traite pour que le sondage ne le relise pas a chaque passage.
  const blocked = bannedWord(v.message, page.banned_words);
  if (blocked) {
    await db
      .prepare(
        "INSERT OR IGNORE INTO a_traiter (uid, page_id, comment_id, message, reason, created_at) " +
          "VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
      )
      .bind(page.uid, pageId, v.comment_id, v.message.slice(0, 300), `mot interdit : ${blocked}`.slice(0, 120), now)
      .run();
    await db
      .prepare("INSERT OR IGNORE INTO processed_events (event_id, page_id, created_at) VALUES (?1, ?2, ?3)")
      .bind(v.comment_id, pageId, now)
      .run();
    return "blocked";
  }

  const { results: rules } = await db
    .prepare("SELECT id, keyword, reply, active FROM rules WHERE page_id = ?1 AND uid = ?2 AND active = 1 ORDER BY id")
    .bind(pageId, page.uid)
    .all();
  const rule = matchRule(rules || [], v.message);

  const day = dayOf(now);
  let text = rule ? rule.reply : null;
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
      try {
        text = await generateReplyAll(
          deps.fetchFn,
          env,
          {
            instructions: page.ai_instructions,
            comment: v.message,
            post: v.post_message,
            parent: v.parent_message,
            firstName,
            tone: page.ai_tone,
            maxLen: page.ai_max_len,
          },
          { sleep: deps.sleep }
        );
      } catch (e) {
        console.log("erreur ia", e.message);
        text = null;
      }
      if (!text) text = pickFallback(); // aucun commentaire ne reste sans reponse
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
  if (replyAll && nested) text = withName(text, firstName, replyMaxLen(page.ai_max_len) + 20);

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
