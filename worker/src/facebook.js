// Appels a Facebook (login et API Graph). `fetchFn` est injecte pour pouvoir tester.
// Les erreurs ne contiennent que le code Facebook, jamais de jeton.

const GRAPH = "https://graph.facebook.com";

export function buildLoginUrl({ appId, configId, redirectUri, state, version }) {
  const u = new URL(`https://www.facebook.com/${version}/dialog/oauth`);
  u.search = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    state,
    config_id: configId,
    response_type: "code",
  }).toString();
  return u.toString();
}

async function readGraph(res, label) {
  let data = {};
  try {
    data = await res.json();
  } catch {}
  if (!res.ok || data.error) {
    throw new Error(`graph ${label} ${data.error && data.error.code !== undefined ? data.error.code : "erreur"}`);
  }
  return data;
}

async function graphGet(fetchFn, version, path, params) {
  const url = `${GRAPH}/${version}/${path}?` + new URLSearchParams(params).toString();
  return readGraph(await fetchFn(url), path);
}

export async function exchangeCode(fetchFn, { version, appId, appSecret, redirectUri, code }) {
  const d = await graphGet(fetchFn, version, "oauth/access_token", {
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: redirectUri,
    code,
  });
  if (!d.access_token) throw new Error("graph oauth/access_token sans jeton");
  return d.access_token;
}

export async function toLongLived(fetchFn, { version, appId, appSecret, token }) {
  const d = await graphGet(fetchFn, version, "oauth/access_token", {
    grant_type: "fb_exchange_token",
    client_id: appId,
    client_secret: appSecret,
    fb_exchange_token: token,
  });
  if (!d.access_token) throw new Error("graph fb_exchange_token sans jeton");
  return d.access_token;
}

// Premiere page de resultats seulement (100 Pages maximum) : suffisant pour la v1.
export async function listPages(fetchFn, { version, userToken }) {
  const d = await graphGet(fetchFn, version, "me/accounts", {
    fields: "id,name,access_token,picture{url}",
    limit: "100",
    access_token: userToken,
  });
  return Array.isArray(d.data) ? d.data : [];
}

export async function subscribePage(fetchFn, { version, pageId, pageToken, fields }) {
  const res = await fetchFn(`${GRAPH}/${version}/${pageId}/subscribed_apps`, {
    method: "POST",
    body: new URLSearchParams({ subscribed_fields: fields, access_token: pageToken }),
  });
  return readGraph(res, "subscribed_apps");
}

export async function replyToComment(fetchFn, { version, commentId, message, pageToken }) {
  const res = await fetchFn(`${GRAPH}/${version}/${commentId}/comments`, {
    method: "POST",
    body: new URLSearchParams({ message, access_token: pageToken }),
  });
  return readGraph(res, "comments");
}

// Verifie que la reponse est bien visible dans le fil du commentaire cible (comme fb_verify_reply
// du bot facebook-manager). Retourne : visible, hidden, not_in_thread ou unverified.
export async function verifyReply(fetchFn, { version, parentId, replyId, pageId, message, pageToken }) {
  let d;
  try {
    d = await graphGet(fetchFn, version, `${parentId}/comments`, {
      fields: "id,message,from{id},is_hidden",
      limit: "100",
      access_token: pageToken,
    });
  } catch {
    return "unverified";
  }
  const list = Array.isArray(d.data) ? d.data : [];
  const match = list.find((x) => String(x.id) === String(replyId));
  if (!match) return "not_in_thread";
  if (match.is_hidden === true) return "hidden";
  const author = String((match.from && match.from.id) || "");
  if (author !== String(pageId) || String(match.message || "").trim() !== String(message).trim()) return "unverified";
  return "visible";
}

// Aime un commentaire au nom de la Page. Ne journalise jamais l'URL ni le jeton.
export async function likeComment(fetchFn, { version, commentId, pageToken }) {
  const res = await fetchFn(`https://graph.facebook.com/${version}/${commentId}/likes`, {
    method: "POST",
    body: new URLSearchParams({ access_token: pageToken }),
  });
  let data = {};
  try {
    data = await res.json();
  } catch {}
  if (!res.ok || data.error || data.success !== true) {
    throw new Error(`graph like ${data.error && data.error.code !== undefined ? data.error.code : "erreur"}`);
  }
}

// Reponse privee dans Messenger (fenetre de 24 h apres le message de la personne).
export async function sendMessage(fetchFn, { version, pageId, recipientId, message, pageToken }) {
  const res = await fetchFn(`https://graph.facebook.com/${version}/${pageId}/messages`, {
    method: "POST",
    body: new URLSearchParams({
      recipient: JSON.stringify({ id: recipientId }),
      messaging_type: "RESPONSE",
      message: JSON.stringify({ text: message }),
      access_token: pageToken,
    }),
  });
  let data = {};
  try {
    data = await res.json();
  } catch {}
  if (!res.ok || data.error) {
    throw new Error(`graph messages ${data.error && data.error.code !== undefined ? data.error.code : "erreur"}`);
  }
}
