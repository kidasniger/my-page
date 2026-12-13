// Contexte donne a l'IA : type de publication, media et fil de discussion complet.
// Tout est facultatif : une erreur Facebook n'empeche jamais la reponse (le contexte est un bonus).
// Les erreurs ne contiennent que le code Facebook, jamais de jeton.

const GRAPH = "https://graph.facebook.com";
const MAX_THREAD = 25; // reponses lues sous un commentaire racine

const KINDS = {
  video: "une vidéo",
  photo: "une photo",
  album: "un album photo",
  link: "un lien",
  share: "un lien partagé",
  event: "un événement",
};

export const kindLabel = (mediaType) => KINDS[String(mediaType || "").toLowerCase()] || "";

export const toEpoch = (t) =>
  typeof t === "string" ? Date.parse(t.replace(/([+-]\d{2})(\d{2})$/, "$1:$2")) / 1000 : NaN;

async function graphGet(fetchFn, version, id, params) {
  const res = await fetchFn(GRAPH + "/" + version + "/" + id + "?" + new URLSearchParams(params).toString());
  let data = {};
  try {
    data = await res.json();
  } catch {}
  if (!res.ok || data.error) {
    throw new Error("graph contexte " + (data.error && data.error.code !== undefined ? data.error.code : "erreur"));
  }
  return data;
}

// Fil d'un commentaire racine : le commentaire racine, puis ses reponses, du plus ancien au plus recent.
// excludeId : le commentaire auquel on repond (retire) ; beforeTs : on ne garde que ce qui le precede.
export function threadEntries(items, { pageId, excludeId, beforeTs } = {}) {
  return (Array.isArray(items) ? items : [])
    .filter((x) => x && typeof x.message === "string" && x.message.trim() && String(x.id) !== String(excludeId))
    .map((x) => ({
      id: x.id,
      ts: toEpoch(x.created_time),
      own: Boolean(x.from && String(x.from.id) === String(pageId)),
      name: String((x.from && x.from.name) || "").trim().split(/\s+/)[0] || "",
      text: x.message,
    }))
    .filter((e) => !(Number.isFinite(beforeTs) && Number.isFinite(e.ts) && e.ts > beforeTs))
    .sort((a, b) => (a.ts || 0) - (b.ts || 0));
}

// Texte, type (video, photo, lien) et titre du media d'une publication.
export async function fetchPostInfo(fetchFn, { version, postId, pageToken }) {
  const d = await graphGet(fetchFn, version, postId, {
    fields: "message,attachments{media_type,title,description}",
    access_token: pageToken,
  });
  const a = d.attachments && Array.isArray(d.attachments.data) ? d.attachments.data[0] : null;
  const media = a
    ? [a.title, a.description].filter((x) => typeof x === "string" && x.trim()).join(" - ")
    : "";
  return { message: typeof d.message === "string" ? d.message : "", kind: a ? kindLabel(a.media_type) : "", media };
}

export async function fetchThread(fetchFn, { version, rootId, pageId, pageToken, excludeId, beforeTs }) {
  const f = "id,message,from{id,name},created_time";
  const d = await graphGet(fetchFn, version, rootId, {
    fields: f + ",comments.limit(" + MAX_THREAD + "){" + f + "}",
    access_token: pageToken,
  });
  const replies = d.comments && Array.isArray(d.comments.data) ? d.comments.data : [];
  return threadEntries([d, ...replies], { pageId, excludeId, beforeTs });
}

// v : la valeur du changement (webhook ou sondage). Le sondage fournit deja le texte et le fil ;
// un webhook n'apporte ni l'un ni l'autre, on les lit alors sur Facebook (1 a 2 appels de plus).
export async function loadContext(fetchFn, { version, pageToken, pageId, v, nested }) {
  const out = {
    post: typeof v.post_message === "string" ? v.post_message : "",
    kind: "",
    media: "",
    thread: Array.isArray(v.thread) ? v.thread : null,
  };
  if (v.post_id) {
    try {
      const info = await fetchPostInfo(fetchFn, { version, postId: v.post_id, pageToken });
      if (!out.post) out.post = info.message;
      out.kind = info.kind;
      out.media = info.media;
    } catch (e) {
      console.log("contexte publication indisponible", e.message);
    }
  }
  if (nested && !out.thread) {
    try {
      const ts = Number(v.created_time);
      out.thread = await fetchThread(fetchFn, {
        version,
        rootId: v.root_id || v.parent_id,
        pageId,
        pageToken,
        excludeId: v.comment_id,
        beforeTs: Number.isFinite(ts) && ts > 0 ? ts : undefined,
      });
    } catch (e) {
      console.log("fil de discussion indisponible", e.message);
    }
  }
  if (!out.thread) out.thread = [];
  return out;
}
