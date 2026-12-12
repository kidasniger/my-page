// Pause selon le quota Facebook, comme le bot facebook-manager (pause_selon_quota, pause_apres_erreur).
// La pause est memorisee dans pages.paused_until (secondes) car le Cron repart de zero chaque minute.

const LIMIT_CODES = new Set([4, 17, 32, 613]);
for (let c = 80000; c <= 80014; c++) LIMIT_CODES.add(c);
const BLOCK_CODES = new Set([368]);

// Lit X-Business-Use-Case-Usage et X-App-Usage : pourcentage le plus haut et delai annonce (minutes).
export function readUsage(res) {
  const h = res && res.headers;
  if (!h || typeof h.get !== "function") return null;
  let pct = 0;
  let waitMin = 0;
  for (const name of ["x-business-use-case-usage", "x-app-usage"]) {
    const raw = h.get(name);
    if (!raw) continue;
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      continue;
    }
    const blocks = [];
    if (data && typeof data === "object" && !Array.isArray(data)) {
      if ("call_count" in data) blocks.push(data);
      else for (const list of Object.values(data)) if (Array.isArray(list)) blocks.push(...list.filter((b) => b && typeof b === "object"));
    }
    for (const b of blocks) {
      for (const k of ["call_count", "total_cputime", "total_time"]) {
        const n = parseInt(b[k] || 0, 10);
        if (Number.isFinite(n)) pct = Math.max(pct, n);
      }
      const w = parseInt(b.estimated_time_to_regain_access || 0, 10);
      if (Number.isFinite(w)) waitMin = Math.max(waitMin, w);
    }
  }
  return { pct, waitMin };
}

// Secondes de pause apres une lecture reussie (0 = aucune). A 50 % : on saute une passe (intervalle double).
export function pauseAfterUsage(u) {
  if (!u) return 0;
  if (u.pct >= 90) return 900;
  if (u.pct >= 75) return 300;
  if (u.pct >= 50) return 90;
  return 0;
}

// Secondes de pause apres une erreur Graph du type "graph feed 4" (0 = pas une limite).
export function pauseAfterError(message, waitMin = 0) {
  const m = /^graph \S+ (\d+)$/.exec(String(message || ""));
  if (!m) return 0;
  const code = Number(m[1]);
  if (BLOCK_CODES.has(code)) return 1800;
  if (LIMIT_CODES.has(code)) return Math.min(Math.max(300, waitMin * 60), 3600);
  return 0;
}

export async function setPause(db, pageId, until) {
  try {
    await db.prepare("UPDATE pages SET paused_until = ?1 WHERE page_id = ?2").bind(until, pageId).run();
    console.log("pause quota", pageId, until);
  } catch (e) {
    console.log("pause quota impossible", e.message);
  }
}
