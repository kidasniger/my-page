// Chiffrement des jetons de Page (AES-GCM, cle maitre TOKEN_KEY en secret du Worker).
// Le page_id sert de donnee authentifiee (AAD) : un jeton chiffre ne peut pas etre
// copie d'une ligne a une autre sans que le dechiffrement echoue.

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64ToBytes(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function bytesToB64(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

async function importKey(keyB64) {
  const raw = b64ToBytes(keyB64);
  if (raw.length !== 32) throw new Error("TOKEN_KEY invalide (32 octets attendus)");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptToken(keyB64, plaintext, pageId) {
  const key = await importKey(keyB64);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(String(pageId)) },
    key,
    enc.encode(plaintext)
  );
  return { token_enc: bytesToB64(new Uint8Array(ct)), token_iv: bytesToB64(iv) };
}

export async function decryptToken(keyB64, tokenEnc, tokenIv, pageId) {
  const key = await importKey(keyB64);
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b64ToBytes(tokenIv), additionalData: enc.encode(String(pageId)) },
    key,
    b64ToBytes(tokenEnc)
  );
  return dec.decode(pt);
}
