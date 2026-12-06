// Verification du jeton d'identite Firebase (RS256) pour les appels de l'appli.
// Controles bon marche d'abord (budget CPU de 10 ms), signature RSA ensuite.

const enc = new TextEncoder();
const JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const CLOCK_SKEW = 60; // secondes

function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function parseJson(part) {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(part)));
}

let cache = { keys: null, exp: 0 };

export async function getGoogleKeys(fetchFn = fetch, now = Date.now()) {
  if (cache.keys && now < cache.exp) return cache.keys;
  const res = await fetchFn(JWKS_URL);
  if (!res.ok) throw new Error("cles Google indisponibles");
  const body = await res.json();
  const m = /max-age=(\d+)/.exec(res.headers.get("cache-control") || "");
  const ttl = Math.min(m ? parseInt(m[1], 10) : 3600, 86400) * 1000;
  cache = { keys: body.keys, exp: now + ttl };
  return cache.keys;
}

export function resetKeyCache() {
  cache = { keys: null, exp: 0 };
}

// Retourne { uid, payload } si le jeton est valide, sinon leve une erreur.
export async function verifyFirebaseToken(token, projectId, getKeys, nowSec = Math.floor(Date.now() / 1000)) {
  if (typeof token !== "string") throw new Error("jeton absent");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("jeton mal forme");

  let header, payload;
  try {
    header = parseJson(parts[0]);
    payload = parseJson(parts[1]);
  } catch {
    throw new Error("jeton mal forme");
  }

  if (header.alg !== "RS256") throw new Error("algorithme refuse");
  if (typeof header.kid !== "string") throw new Error("kid absent");

  if (payload.aud !== projectId) throw new Error("audience invalide");
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) throw new Error("emetteur invalide");
  if (typeof payload.sub !== "string" || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error("sub invalide");
  }
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) throw new Error("jeton expire");
  if (typeof payload.iat !== "number" || payload.iat > nowSec + CLOCK_SKEW) throw new Error("iat invalide");
  if (payload.auth_time !== undefined && payload.auth_time > nowSec + CLOCK_SKEW) {
    throw new Error("auth_time invalide");
  }

  const keys = await getKeys();
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("cle inconnue");

  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    b64urlToBytes(parts[2]),
    enc.encode(parts[0] + "." + parts[1])
  );
  if (!ok) throw new Error("signature invalide");

  return { uid: payload.sub, payload };
}
