// Reglages par Page, repris du bot facebook-manager : mots interdits et heures de silence.

const simple = (s) => String(s || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// banned_words : mots ou expressions separes par des virgules ou des retours a la ligne.
// Comparaison sans accents ni majuscules ; un mot d'un seul caractere est ignore.
export function hasBannedWord(list, text) {
  const t = simple(text);
  return String(list || "")
    .split(/[,\n]/)
    .map((w) => simple(w).trim())
    .some((w) => w.length >= 2 && t.includes(w));
}

// Le mot interdit trouve, tel qu'il est ecrit dans les reglages ("" si aucun).
export function findBannedWord(list, text) {
  const words = String(list || "").split(/[,\n]/).map((w) => w.trim());
  return words.find((w) => hasBannedWord(w, text)) || "";
}

const isHour = (h) => Number.isInteger(h) && h >= 0 && h <= 23;

// Duree de la plage de silence en secondes (0 = pas de silence). La plage peut passer minuit.
export function quietSeconds(page) {
  const { quiet_start: a, quiet_end: b } = page || {};
  if (!isHour(a) || !isHour(b) || a === b) return 0;
  return ((b - a + 24) % 24) * 3600;
}

// quiet_start / quiet_end : heures locales (0 a 23) ; tz_offset : decalage en heures (Niger = 1).
export function isQuiet(page, now) {
  if (!quietSeconds(page)) return false;
  const { quiet_start: a, quiet_end: b } = page;
  const h = new Date((now + (page.tz_offset || 0) * 3600) * 1000).getUTCHours();
  return a < b ? h >= a && h < b : h >= a || h < b;
}
