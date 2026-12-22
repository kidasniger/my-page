// Endpoints de l'appli : demande de connexion d'une Page, retour de Facebook, liste des Pages.
// Regle de securite : l'uid vient toujours du jeton Firebase verifie (ou du state signe),
// jamais d'un parametre envoye par l'appli.

import { encryptToken } from "./crypto.js";
import { signState, verifyState } from "./state.js";
import { proposer } from "./choix.js";
import { buildLoginUrl, exchangeCode, toLongLived, listPages, subscribePage } from "./facebook.js";

const SUBSCRIBED_FIELDS = "feed,messages,messaging_postbacks";
const STATE_TTL = 600; // secondes

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });

const html = (status, message) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:sans-serif;padding:24px"><p>${message}</p></body>`,
    { status, headers: { "content-type": "text/html; charset=utf-8" } }
  );

const nowSec = () => Math.floor(Date.now() / 1000);

async function authenticate(request, deps) {
  const m = /^Bearer (.+)$/.exec(request.headers.get("Authorization") || "");
  if (!m) return null;
  try {
    const { uid } = await deps.verifyToken(m[1]);
    return uid;
  } catch {
    return null;
  }
}

export async function handleConnectUrl(request, env, deps) {
  const uid = await authenticate(request, deps);
  if (!uid) return json({ error: "unauthorized" }, 401);
  const state = await signState(env.STATE_KEY, { uid, exp: nowSec() + STATE_TTL, n: crypto.randomUUID(),
    choix: new URL(request.url).searchParams.get("choix") === "1",
  });
  const url = buildLoginUrl({
    appId: env.META_APP_ID,
    configId: env.FB_CONFIG_ID,
    redirectUri: `${env.PUBLIC_URL}/auth/facebook/callback`,
    state,
    version: env.GRAPH_VERSION,
  });
  return json({ url });
}

export async function handleCallback(request, env, deps) {
  const url = new URL(request.url);
  if (url.searchParams.get("error")) return html(400, "Connexion annulee.");

  const now = nowSec();
  let payload;
  try {
    payload = await verifyState(env.STATE_KEY, url.searchParams.get("state"), now);
  } catch {
    return html(400, "Lien invalide ou expire. Recommencez depuis l'appli.");
  }
  const code = url.searchParams.get("code");
  if (!code) return html(400, "Code manquant.");

  const fb = { version: env.GRAPH_VERSION, appId: env.META_APP_ID, appSecret: env.META_APP_SECRET };
  let pages;
  try {
    const short = await exchangeCode(deps.fetchFn, {
      ...fb,
      redirectUri: `${env.PUBLIC_URL}/auth/facebook/callback`,
      code,
    });
    const long = await toLongLived(deps.fetchFn, { ...fb, token: short });
    pages = await listPages(deps.fetchFn, { version: fb.version, userToken: long });
  } catch (e) {
    console.log("connexion Facebook refusee", e.message);
    return html(502, "Facebook a refuse la connexion. Reessayez.");
  }

  const db = env["my-page-db"];
  await db
    .prepare("INSERT OR IGNORE INTO users (uid, created_at) VALUES (?1, ?2)")
    .bind(payload.uid, now)
    .run();

  if (payload.choix) return proposer(env, db, payload.uid, pages, now);

  let connected = 0;
  let skipped = 0;
  for (const p of pages) {
    if (!p.id || !p.access_token) {
      skipped++;
      continue;
    }
    const { token_enc, token_iv } = await encryptToken(env.TOKEN_KEY, p.access_token, p.id);
    // La mise a jour n'a lieu que si la Page appartient deja a cet utilisateur.
    const r = await db
      .prepare(
        "INSERT INTO pages (page_id, uid, name, token_enc, token_iv, bot_enabled, created_at) " +
          "VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6) " +
          "ON CONFLICT(page_id) DO UPDATE SET name = excluded.name, token_enc = excluded.token_enc, " +
          "token_iv = excluded.token_iv WHERE pages.uid = excluded.uid"
      )
      .bind(p.id, payload.uid, p.name || "", token_enc, token_iv, now)
      .run();
    if (!r.meta || r.meta.changes === 0) {
      skipped++;
      continue;
    }
    try {
      await subscribePage(deps.fetchFn, {
        version: fb.version,
        pageId: p.id,
        pageToken: p.access_token,
        fields: SUBSCRIBED_FIELDS,
      });
      connected++;
    } catch (e) {
      console.log("abonnement webhook refuse", e.message);
      skipped++;
    }
  }
  return html(200, `Pages connectees : ${connected}. Ignorees : ${skipped}. Vous pouvez retourner dans l'appli.`);
}

export async function handleListPages(request, env, deps) {
  const uid = await authenticate(request, deps);
  if (!uid) return json({ error: "unauthorized" }, 401);
  const { results } = await env["my-page-db"]
    .prepare("SELECT page_id, name, bot_enabled, picture FROM pages WHERE uid = ?1")
    .bind(uid)
    .all();
  return json({ pages: results });
}
