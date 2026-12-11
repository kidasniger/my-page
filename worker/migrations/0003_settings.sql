-- Reglages par Page (ton, longueur, mots interdits, heures de silence) et file « a traiter ».
-- NE PAS lancer `wrangler d1 migrations apply` : ces commandes sont appliquees a la main
-- avec `npx wrangler d1 execute my-page-db --remote --command "..."`.
-- Les 6 ALTER TABLE ont ete appliques le 2026-12-09. La table a_traiter reste a creer.

ALTER TABLE pages ADD COLUMN ai_tone TEXT NOT NULL DEFAULT 'chaleureux';   -- chaleureux | neutre | direct
ALTER TABLE pages ADD COLUMN ai_max_len INTEGER NOT NULL DEFAULT 200;      -- <=140 courte, <=280 normale, au-dela detaillee (450)
ALTER TABLE pages ADD COLUMN banned_words TEXT NOT NULL DEFAULT '';        -- un mot ou une expression par ligne (ou separes par ;)
ALTER TABLE pages ADD COLUMN quiet_start INTEGER;                          -- heures de silence (pas encore utilisees)
ALTER TABLE pages ADD COLUMN quiet_end INTEGER;
ALTER TABLE pages ADD COLUMN tz_offset INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS a_traiter (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL,
  page_id TEXT NOT NULL,
  comment_id TEXT NOT NULL UNIQUE,
  message TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_a_traiter_page ON a_traiter (page_id, created_at);
