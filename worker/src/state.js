// Parametre `state` signe (HMAC-SHA256, cle STATE_KEY) pour le flux de connexion Facebook.
// Il lie le retour de Facebook a l'utilisateur Firebase qui a demande la connexion.

const enc = new TextEncoder();
const dec = new TextDecoder();

function toB64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacKey(keyB64, usage) {
  const bin = atob(keyB64);
  const raw = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i);
  if (raw.length !== 32) throw new Error("STATE_KEY invalide (32 octets attendus)");
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, [usage]);
}

export async function signState(keyB64, payload) {
  const body = toB64url(enc.encode(JSON.stringify(payload)));
  const key = await hmacKey(keyB64, "sign");
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(body));
  return body + "." + toB64url(new Uint8Array(sig));
}

// Retourne le contenu { uid, exp, ... } si le state est authentique et non expire.
export async function verifyState(keyB64, state, nowSec) {
  if (typeof state !== "string") throw new Error("state absent");
  const parts = state.split(".");
  if (parts.length !== 2) throw new Error("state mal forme");
  const key = await hmacKey(keyB64, "verify");
  let sig;
  try {
    sig = fromB64url(parts[1]);
  } catch {
    throw new Error("state mal forme");
  }
  const ok = await crypto.subtle.verify("HMAC", key, sig, enc.encode(parts[0]));
  if (!ok) throw new Error("state invalide");
  let payload;
  try {
    payload = JSON.parse(dec.decode(fromB64url(parts[0])));
  } catch {
    throw new Error("state mal forme");
  }
  if (typeof payload.uid !== "string" || typeof payload.exp !== "number" || payload.exp <= nowSec) {
    throw new Error("state expire");
  }
  return payload;
}
