// Reponses automatiques aux messages prives (Messenger). Interrupteur separe : pages.ai_messages.
// Memes reglages que les commentaires : regles, plafond IA, mots interdits, heures de silence.
// Deux entrees : le webhook (entry.messaging) et le sondage Cron (pollMessages).

import { decryptToken } from "./crypto.js";
import { sendMessage } from "./facebook.js";
import { generateReplyAll } from "./ai.js";
import { matchRule, releaseAfterAiFailure } from "./bot.js";
import { hasBannedWord, findBannedWord, isQuiet } from "./settings.js";
import { addToReview } from "./queue.js";

const MAX_CONVERSATIONS = 10;
const MAX_MESSAGE_REPLIES = 3; // reponses par passage et par Page
const DEFAULT_AI_CAP = 50;

const claim = (db, id, pageId, now) =>
  db
    .prepare("INSERT OR IGNORE INTO processed_events (event_id, page_id, created_at) VALUES (?1, ?2, ?3)")
    .bind(id, pageId, now)
    .run();

// msg : { id, senderId, text, firstName? }
export async function handleMessage(env, deps, pageId, msg, now) {
  if (!msg.id || !msg.senderId || !msg.text || String(msg.senderId) === String(pageId)) return "ignored";
  const db = env["my-page-db"];
  const page = await db
    .prepare(
      "SELECT uid, token_enc, token_iv, bot_enabled, ai_messages, ai_instructions, ai_daily_cap, " +
        "ai_tone, ai_max_len, ai_persona, banned_words, quiet_start, quiet_end, tz_offset FROM pages WHERE page_id = ?1"
    )
    .bind(pageId)
    .first();
  if (!page || !page.bot_enabled || !page.ai_messages) return "disabled";
  // Silence : rien n'est reserve, le sondage reprendra le message a la fin de la plage.
  if (isQuiet(page, now)) return "quiet";

  const { results: rules } = await db
    .prepare("SELECT id, keyword, reply, active, post_id FROM rules WHERE page_id = ?1 AND uid = ?2 AND active = 1 ORDER BY id")
    .bind(pageId, page.uid)
    .all();
  const rule = matchRule(rules || [], msg.text);
  const key = `msg:${msg.id}`;
  if (!rule && hasBannedWord(page.banned_words, msg.text)) {
    await claim(db, key, pageId, now);
    await addToReview(db, { uid: page.uid, pageId, kind: "message", itemId: msg.id, message: msg.text, reason: "mot interdit", now, author: msg.firstName || "", word: findBannedWord(page.banned_words, msg.text) });
    return "banned";
  }

  const day = new Date(now * 1000).toISOString().slice(0, 10);
  if (!rule) {
    if (!env.ZAI_API_KEY) return "no-rule";
    const row = await db
      .prepare("SELECT ai_replies FROM stats_daily WHERE page_id = ?1 AND day = ?2")
      .bind(pageId, day)
      .first();
    const cap = page.ai_daily_cap == null ? DEFAULT_AI_CAP : page.ai_daily_cap;
    if (((row && row.ai_replies) || 0) >= cap) return "ai-cap";
  }

  const claimed = await claim(db, key, pageId, now);
  if (!claimed.meta || claimed.meta.changes === 0) return "duplicate";

  let text = rule ? rule.reply : null;
  let aiReason = "";
  if (!rule) {
    try {
      text = await generateReplyAll(
        deps.fetchFn,
        env,
        {
          instructions: page.ai_instructions,
          comment: msg.text,
          firstName: msg.firstName,
          tone: page.ai_tone,
          maxLen: page.ai_max_len,
          persona: page.ai_persona,
          private: true,
        },
        { sleep: deps.sleep, onReject: (r, extra) => { aiReason = extra ? r + " | " + extra : r; } }
      );
    } catch (e) {
      aiReason = e.message;
    }
    if (!text) {
      // Aucune phrase de secours : rien n'est envoye, le message sera repris au passage suivant.
      const tries = await releaseAfterAiFailure(db, pageId, key, now);
      console.log("ia sans reponse (message)", msg.id, aiReason || "inconnue", "essai " + tries);
      return "ai-fail";
    }
  }

  const token = await decryptToken(env.TOKEN_KEY, page.token_enc, page.token_iv, pageId);
  await sendMessage(deps.fetchFn, {
    version: env.GRAPH_VERSION,
    pageId,
    recipientId: msg.senderId,
    message: text,
    pageToken: token,
  });
  await db
    .prepare(
      "INSERT INTO stats_daily (uid, page_id, day, replies, messages, ai_replies) VALUES (?1, ?2, ?3, 0, 1, ?4) " +
        "ON CONFLICT(page_id, day) DO UPDATE SET messages = messages + 1, ai_replies = ai_replies + ?4"
    )
    .bind(page.uid, pageId, day, rule ? 0 : 1)
    .run();
  return "replied";
}

// Evenement webhook "messaging" : les echos de la Page et les messages sans texte sont ignores.
export function messageFromEvent(ev) {
  const m = ev && ev.message;
  if (!m || m.is_echo || typeof m.text !== "string") return null;
  return { id: m.mid, senderId: ev.sender && ev.sender.id, text: m.text };
}

const toEpoch = (t) => Date.parse(String(t || "").replace(/([+-]\d{2})(\d{2})$/, "$1:$2")) / 1000;

// Une seule requete Graph. On ne repond que si le DERNIER message d'une conversation vient du visiteur.
export async function pollMessages(env, deps, pageId, pageToken, since, now) {
  const url =
    `https://graph.facebook.com/${env.GRAPH_VERSION}/${pageId}/conversations?` +
    new URLSearchParams({
      fields: "updated_time,messages.limit(1){id,message,created_time,from{id,name}}",
      limit: String(MAX_CONVERSATIONS),
      access_token: pageToken,
    }).toString();
  const res = await deps.fetchFn(url);
  let data = {};
  try {
    data = await res.json();
  } catch {}
  if (!res.ok || data.error) {
    throw new Error(`graph conversations ${data.error && data.error.code !== undefined ? data.error.code : "erreur"}`);
  }
  const recent = [];
  for (const conv of Array.isArray(data.data) ? data.data : []) {
    const m = conv.messages && conv.messages.data && conv.messages.data[0];
    if (!m || !m.message || !m.from || String(m.from.id) === String(pageId)) continue;
    if (!(toEpoch(m.created_time) >= since)) continue;
    const firstName = String(m.from.name || "").trim().split(/\s+/)[0] || "";
    recent.push({ id: m.id, senderId: m.from.id, text: m.message, firstName });
  }
  const results = [];
  if (recent.length === 0) return results;
  const marks = recent.map((_, i) => `?${i + 2}`).join(",");
  const { results: done } = await env["my-page-db"]
    .prepare(`SELECT event_id FROM processed_events WHERE page_id = ?1 AND event_id IN (${marks})`)
    .bind(pageId, ...recent.map((m) => `msg:${m.id}`))
    .all();
  const seen = new Set((done || []).map((r) => r.event_id));
  for (const m of recent.filter((m) => !seen.has(`msg:${m.id}`)).slice(0, MAX_MESSAGE_REPLIES)) {
    try {
      results.push(await handleMessage(env, deps, pageId, m, now));
    } catch (e) {
      console.log("erreur message", e.message);
      results.push("error");
    }
  }
  return results;
}
