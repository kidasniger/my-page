// Sondage des commentaires (plan B quand l'app Meta n'est pas publiee : aucun webhook reel n'arrive).
// Declenche par le Cron du Worker (toutes les minutes, comme la boucle du bot facebook-manager).
// Pour chaque Page avec le bot actif, on lit les publications recentes avec leurs commentaires ET
// leurs sous-reponses en une seule requete Graph, puis on passe chaque nouveau commentaire au meme
// traitement que les webhooks (handleFeedChange). L'anti-doublon (table processed_events) et le
// controle « la Page a deja repondu dans ce fil » empechent toute double reponse, y compris si les
// webhooks fonctionnent plus tard en parallele.

import { decryptToken } from "./crypto.js";
import { handleFeedChange } from "./bot.js";
import { threadEntries } from "./context.js";
import { likeComment } from "./facebook.js";
import { pollMessages } from "./messages.js";
import { isQuiet, quietSeconds } from "./settings.js";
import { readUsage, pauseAfterUsage, pauseAfterError, setPause } from "./quota.js";

const GRAPH = "https://graph.facebook.com";
const MAX_PAGES = 5; // Pages traitees par passage (limite de sous-requetes du forfait gratuit)
const MAX_POSTS = 10; // publications recentes lues par Page
const MAX_ATTEMPTS = 15; // commentaires examines par passage, toutes Pages confondues
const MAX_REPLIES = 5; // reponses publiees par passage (chacune coute 3 sous-requetes)
const MAX_LIKES = 3; // likes par passage (comme le bot facebook-manager)
const WINDOW_S = 3 * 3600; // on ne regarde que les commentaires des 3 dernieres heures

// user_likes (la Page a-t-elle deja aime ?) n'est demande que si les likes sont actives.
const fieldsFor = (likes) => {
  const c = `id,message,created_time,from{id,name}${likes ? ",user_likes" : ""}`;
  return `id,message,comments.order(reverse_chronological).limit(25){${c},comments.limit(25){${c}}}`;
};

function toEpoch(t) {
  if (typeof t !== "string") return NaN;
  // Facebook renvoie "+0000" sans deux-points : on normalise pour Date.parse.
  return Date.parse(t.replace(/([+-]\d{2})(\d{2})$/, "$1:$2")) / 1000;
}

// Les erreurs ne contiennent que le code Facebook, jamais de jeton.
export async function fetchRecentComments(fetchFn, { version, pageId, pageToken, since, likeable, onUsage }) {
  const url =
    `${GRAPH}/${version}/${pageId}/feed?` +
    new URLSearchParams({ fields: fieldsFor(Boolean(likeable)), limit: String(MAX_POSTS), access_token: pageToken }).toString();
  const res = await fetchFn(url);
  if (onUsage) onUsage(readUsage(res));
  let data = {};
  try {
    data = await res.json();
  } catch {}
  if (!res.ok || data.error) {
    throw new Error(`graph feed ${data.error && data.error.code !== undefined ? data.error.code : "erreur"}`);
  }
  const out = [];
  const add = (post, c, root, thread) => {
    const ts = toEpoch(c.created_time);
    if (!c.id || typeof c.message !== "string" || c.message.length === 0) return;
    if (!Number.isFinite(ts) || ts < since) return;
    out.push({
      postId: post.id,
      postMessage: post.message || "",
      id: c.id,
      message: c.message,
      from: c.from || null,
      ts,
      rootId: root ? root.id : null,
      parentMessage: root ? root.message || "" : "",
      thread: thread || [],
    });
  };
  for (const post of Array.isArray(data.data) ? data.data : []) {
    const roots = post.comments && Array.isArray(post.comments.data) ? post.comments.data : [];
    for (const root of roots) {
      const replies = root.comments && Array.isArray(root.comments.data) ? root.comments.data : [];
      const pageReplied = replies.some((r) => r.from && String(r.from.id) === String(pageId));
      if (likeable) {
        for (const c of [root, ...replies]) {
          const visitor = c.id && !(c.from && String(c.from.id) === String(pageId));
          if (visitor && toEpoch(c.created_time) >= since && c.user_likes !== true) likeable.push(c.id);
        }
      }
      if (!pageReplied) add(post, root, null);
      for (const r of replies) {
        add(post, r, root, threadEntries([root, ...replies], { pageId, excludeId: r.id, beforeTs: toEpoch(r.created_time) }));
      }
    }
  }
  out.sort((a, b) => b.ts - a.ts);
  return out;
}

// Un seul essai par commentaire (processed_events), au plus MAX_LIKES par passage.
async function likeNew(env, deps, db, pageId, pageToken, ids, now) {
  const marks = ids.map((_, i) => `?${i + 2}`).join(",");
  if (!marks) return;
  const keys = ids.map((id) => `like:${id}`);
  const { results: done } = await db
    .prepare(`SELECT event_id FROM processed_events WHERE page_id = ?1 AND event_id IN (${marks})`)
    .bind(pageId, ...keys)
    .all();
  const seen = new Set((done || []).map((r) => r.event_id));
  let ok = 0;
  let failed = 0;
  for (const id of ids.filter((i) => !seen.has(`like:${i}`)).slice(0, MAX_LIKES)) {
    await db
      .prepare("INSERT OR IGNORE INTO processed_events (event_id, page_id, created_at) VALUES (?1, ?2, ?3)")
      .bind(`like:${id}`, pageId, now)
      .run();
    try {
      await likeComment(deps.fetchFn, { version: env.GRAPH_VERSION, commentId: id, pageToken });
      ok++;
    } catch (e) {
      console.log(e.message);
      failed++;
    }
  }
  if (ok || failed) console.log("likes", ok, "echecs", failed);
}

export async function pollPages(env, deps, now, handle = handleFeedChange) {
  const results = [];
  const db = env["my-page-db"];
  const { results: pages } = await db
    .prepare("SELECT page_id, token_enc, token_iv, quiet_start, quiet_end, tz_offset, auto_like, ai_messages, paused_until FROM pages WHERE bot_enabled = 1 LIMIT ?1")
    .bind(MAX_PAGES)
    .all();
  let attempts = MAX_ATTEMPTS;
  let replies = MAX_REPLIES;
  for (const p of pages || []) {
    if (attempts <= 0 || replies <= 0) break;
    const pageId = String(p.page_id);
    if (p.paused_until && p.paused_until > now) continue; // pause selon le quota Facebook
    const quiet = isQuiet(p, now);
    if (quiet && !p.auto_like) continue; // les likes continuent pendant le silence
    try {
      const token = await decryptToken(env.TOKEN_KEY, p.token_enc, p.token_iv, pageId);
      // Messenger a part : une erreur ici n'arrete jamais les commentaires.
      if (p.ai_messages && !quiet) {
        try {
          const sent = await pollMessages(env, deps, pageId, token, now - WINDOW_S - quietSeconds(p), now);
          if (sent.length) console.log("messages", JSON.stringify(sent));
        } catch (e) {
          console.log("erreur messages", e.message);
        }
      }
      const likeable = p.auto_like ? [] : undefined;
      let usage = null;
      let comments = await fetchRecentComments(deps.fetchFn, {
        version: env.GRAPH_VERSION,
        pageId,
        pageToken: token,
        // Apres un silence, la fenetre remonte assez loin pour reprendre les commentaires en attente.
        since: now - WINDOW_S - quietSeconds(p),
        likeable,
        onUsage: (u) => {
          usage = u;
        },
      });
      const waitUsage = pauseAfterUsage(usage);
      if (waitUsage) await setPause(db, pageId, now + waitUsage);
      if (likeable) await likeNew(env, deps, db, pageId, token, likeable, now);
      if (quiet) continue;
      comments = comments.filter((c) => !(c.from && String(c.from.id) === pageId));
      if (comments.length === 0) continue;

      // Un seul acces base pour ecarter ce qui a deja ete traite.
      const marks = comments.map((_, i) => `?${i + 2}`).join(",");
      const { results: done } = await db
        .prepare(`SELECT event_id FROM processed_events WHERE page_id = ?1 AND event_id IN (${marks})`)
        .bind(pageId, ...comments.map((c) => c.id))
        .all();
      const seen = new Set((done || []).map((r) => r.event_id));

      for (const c of comments) {
        if (seen.has(c.id)) continue;
        if (attempts <= 0 || replies <= 0) break;
        attempts--;
        const change = {
          field: "feed",
          value: {
            item: "comment",
            verb: "add",
            comment_id: c.id,
            post_id: c.postId,
            parent_id: c.rootId || c.postId, // sous-reponse : le commentaire racine
            root_id: c.rootId || undefined,
            from: c.from,
            message: c.message,
            post_message: c.postMessage,
            parent_message: c.parentMessage,
            thread: c.thread,
          },
        };
        try {
          const r = await handle(env, deps, pageId, change, now);
          results.push(r);
          if (r === "replied" || r === "unverified") replies--;
        } catch (e) {
          console.log("erreur traitement sondage", e.message);
          const waitReply = pauseAfterError(e.message);
          if (waitReply) {
            await setPause(db, pageId, now + waitReply);
            results.push("error");
            break;
          }
          results.push("error");
        }
      }
    } catch (e) {
      console.log("erreur sondage Page", pageId, e.message);
      const waitErr = pauseAfterError(e.message);
      if (waitErr) await setPause(db, pageId, now + waitErr);
      results.push("error");
    }
  }
  return results;
}
