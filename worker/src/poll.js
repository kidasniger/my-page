// Sondage des commentaires (plan B quand l'app Meta n'est pas publiee : aucun webhook reel n'arrive).
// Declenche par le Cron du Worker (toutes les minutes, comme la boucle du bot facebook-manager).
// Pour chaque Page avec le bot actif, on lit les publications recentes avec leurs commentaires ET
// leurs sous-reponses en une seule requete Graph, puis on passe chaque nouveau commentaire au meme
// traitement que les webhooks (handleFeedChange). L'anti-doublon (table processed_events) et le
// controle « la Page a deja repondu dans ce fil » empechent toute double reponse, y compris si les
// webhooks fonctionnent plus tard en parallele.

import { decryptToken } from "./crypto.js";
import { handleFeedChange } from "./bot.js";
import { isQuiet, quietSeconds } from "./settings.js";

const GRAPH = "https://graph.facebook.com";
const MAX_PAGES = 5; // Pages traitees par passage (limite de sous-requetes du forfait gratuit)
const MAX_POSTS = 10; // publications recentes lues par Page
const MAX_ATTEMPTS = 15; // commentaires examines par passage, toutes Pages confondues
const MAX_REPLIES = 5; // reponses publiees par passage (chacune coute 3 sous-requetes)
const WINDOW_S = 3 * 3600; // on ne regarde que les commentaires des 3 dernieres heures

const FIELDS =
  "id,message,comments.order(reverse_chronological).limit(25)" +
  "{id,message,created_time,from{id,name},comments.limit(25){id,message,created_time,from{id,name}}}";

function toEpoch(t) {
  if (typeof t !== "string") return NaN;
  // Facebook renvoie "+0000" sans deux-points : on normalise pour Date.parse.
  return Date.parse(t.replace(/([+-]\d{2})(\d{2})$/, "$1:$2")) / 1000;
}

// Les erreurs ne contiennent que le code Facebook, jamais de jeton.
export async function fetchRecentComments(fetchFn, { version, pageId, pageToken, since }) {
  const url =
    `${GRAPH}/${version}/${pageId}/feed?` +
    new URLSearchParams({ fields: FIELDS, limit: String(MAX_POSTS), access_token: pageToken }).toString();
  const res = await fetchFn(url);
  let data = {};
  try {
    data = await res.json();
  } catch {}
  if (!res.ok || data.error) {
    throw new Error(`graph feed ${data.error && data.error.code !== undefined ? data.error.code : "erreur"}`);
  }
  const out = [];
  const add = (post, c, root) => {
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
    });
  };
  for (const post of Array.isArray(data.data) ? data.data : []) {
    const roots = post.comments && Array.isArray(post.comments.data) ? post.comments.data : [];
    for (const root of roots) {
      const replies = root.comments && Array.isArray(root.comments.data) ? root.comments.data : [];
      const pageReplied = replies.some((r) => r.from && String(r.from.id) === String(pageId));
      if (!pageReplied) add(post, root, null);
      for (const r of replies) add(post, r, root);
    }
  }
  out.sort((a, b) => b.ts - a.ts);
  return out;
}

export async function pollPages(env, deps, now, handle = handleFeedChange) {
  const results = [];
  const db = env["my-page-db"];
  const { results: pages } = await db
    .prepare("SELECT page_id, token_enc, token_iv, quiet_start, quiet_end, tz_offset FROM pages WHERE bot_enabled = 1 LIMIT ?1")
    .bind(MAX_PAGES)
    .all();
  let attempts = MAX_ATTEMPTS;
  let replies = MAX_REPLIES;
  for (const p of pages || []) {
    if (attempts <= 0 || replies <= 0) break;
    const pageId = String(p.page_id);
    if (isQuiet(p, now)) continue;
    try {
      const token = await decryptToken(env.TOKEN_KEY, p.token_enc, p.token_iv, pageId);
      let comments = await fetchRecentComments(deps.fetchFn, {
        version: env.GRAPH_VERSION,
        pageId,
        pageToken: token,
        // Apres un silence, la fenetre remonte assez loin pour reprendre les commentaires en attente.
        since: now - WINDOW_S - quietSeconds(p),
      });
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
          },
        };
        try {
          const r = await handle(env, deps, pageId, change, now);
          results.push(r);
          if (r === "replied" || r === "unverified") replies--;
        } catch (e) {
          console.log("erreur traitement sondage", e.message);
          results.push("error");
        }
      }
    } catch (e) {
      console.log("erreur sondage Page", pageId, e.message);
      results.push("error");
    }
  }
  return results;
}
