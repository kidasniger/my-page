import test from "node:test";
import assert from "node:assert/strict";
import {
  parseSlots, slotTimes, pickTopic, similarity, validatePost, assemble, parsePostJson, planPosts,
} from "../src/aiposts.js";

// 2027-01-15 08:00:00 UTC = vendredi, 09:00 a Niamey (UTC+1).
const NOW = 1_800_000_000;
const LONG =
  "Astuce du jour : pensez à vérifier régulièrement les autorisations de vos applications. " +
  "Un réflexe simple, cinq minutes par mois, et votre téléphone reste plus sûr. Et vous, quelle appli avez-vous nettoyée en dernier ? 😊";

test("créneaux : lecture du texte, lignes invalides ignorées", () => {
  assert.deepEqual(parseSlots("mar 09:00, jeu 18:30\nxxx\nsam 25:00"), [
    { day: 2, h: 9, min: 0 },
    { day: 4, h: 18, min: 30 },
  ]);
});

test("créneaux : heure locale convertie, créneau trop proche ou hors des 6 jours ignoré", () => {
  const page = { ai_posts_slots: "ven 09:00,sam 09:00,sam 08:00,ven 10:00", tz_offset: 1 };
  // ven 09:00 local = maintenant (trop proche) ; ven 10:00 local = +1 h ; sam 08:00 et 09:00 locales = demain.
  assert.deepEqual(slotTimes(page, NOW), [NOW + 3600, NOW + 86400 - 3600, NOW + 86400]);
  assert.deepEqual(slotTimes({ ai_posts_slots: "", tz_offset: 1 }, NOW), []);
  // Un créneau du même jour de la semaine, 7 jours plus tard, est hors de l'horizon de 6 jours.
  assert.deepEqual(slotTimes({ ai_posts_slots: "ven 09:00", tz_offset: 1 }, NOW), []);
});

test("sujets : rotation dans l'ordre, vide = aucun sujet imposé", () => {
  assert.equal(pickTopic("a\nb\n\nc", 0), "a");
  assert.equal(pickTopic("a\nb\n\nc", 4), "b");
  assert.equal(pickTopic("  ", 3), "");
});

test("similarité : textes identiques proches de 1, textes différents proches de 0", () => {
  assert.equal(similarity(LONG, LONG), 1);
  assert.ok(similarity(LONG, "Recette de gâteau au chocolat avec des noisettes grillées") < 0.1);
});

test("validation : longueur, phrase IA, liens, ressemblance", () => {
  assert.equal(validatePost(LONG), null);
  assert.equal(validatePost("trop court"), "longueur hors limites");
  assert.match(validatePost(LONG + " Ce texte a été généré par une IA."), /IA/);
  assert.equal(validatePost(LONG + " https://mauvais.example/x"), "lien non autorisé");
  assert.equal(validatePost(LONG + " https://bon.example/x.", { links: "https://bon.example" }), null);
  assert.match(validatePost(LONG, { recents: [LONG] }), /trop proche/);
});

test("assemblage : signature, hashtags de la Page d'abord, doublons retirés, 8 au maximum", () => {
  const page = { ai_posts_signature: "— Ma Page", ai_posts_hashtags: "#Un #deux" };
  const tags = ["#UN", "trois", "#quatre", "5", "6", "7", "8", "9", "10"];
  const msg = assemble("Bonjour — Ma Page", page, tags);
  const lines = msg.split("\n\n");
  assert.equal(lines[0], "Bonjour");
  assert.equal(lines[1], "— Ma Page");
  const hashtags = lines[2].split(" ");
  assert.deepEqual(hashtags.slice(0, 3), ["#Un", "#deux", "#trois"]);
  assert.equal(hashtags.length, 8);
  assert.equal(assemble("Texte", {}, null), "Texte");
});

test("réponse de l'IA : JSON extrait, réflexion retirée, JSON invalide refusé", () => {
  assert.deepEqual(parsePostJson('<think>x</think> {"texte": " Salut ", "hashtags": ["#a"]}'), { text: "Salut", tags: ["#a"] });
  assert.equal(parsePostJson("pas de json"), null);
  assert.equal(parsePostJson('{"autre": 1}'), null);
  assert.equal(parsePostJson(null), null);
});

function fakeDb({ pages, planned = [], count = 0, recents = [] }) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const c = { sql, args: [] };
      calls.push(c);
      return {
        bind(...a) { c.args = a; return this; },
        first: async () => ({ n: count }),
        all: async () => ({
          results: sql.includes("FROM pages") ? pages : sql.includes("SELECT publish_at") ? planned : recents,
        }),
        run: async () => ({ meta: { changes: 1 } }),
      };
    },
  };
}

const PAGE = {
  page_id: "111", uid: "u1", name: "Ma Page", ai_instructions: "Je parle de sécurité numérique.", tz_offset: 1,
  ai_posts_mode: "auto", ai_posts_slots: "sam 09:00,dim 09:00,lun 09:00", ai_posts_topics: "Sujet A\nSujet B",
  ai_posts_signature: "— Ma Page", ai_posts_hashtags: "#MaPage", ai_posts_links: "",
};
// Réponses de l'IA tournant dans l'ordre : deux appels successifs donnent deux textes différents.
const zai = (contents, sent) => {
  const list = Array.isArray(contents) ? contents : [contents];
  let i = 0;
  return async (url, init) => {
    if (sent) sent.push(JSON.parse(init.body));
    const content = list[i++ % list.length];
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) };
  };
};
const LONG2 =
  "Saviez-vous que changer son mot de passe de messagerie protège aussi vos comptes liés ? Choisissez une phrase longue, " +
  "facile à retenir, activez la double vérification et gardez les codes de secours hors ligne. Quel est votre meilleur truc pour retenir vos accès ? 🔐";
const good = JSON.stringify({ texte: LONG, hashtags: ["#sécurité", "#astuce"] });
const good2 = JSON.stringify({ texte: LONG2, hashtags: ["#mdp"] });

test("planification : 2 créneaux vides -> 2 posts en attente, source ai, sujet qui tourne", async () => {
  const db = fakeDb({ pages: [PAGE], count: 1 });
  const sent = [];
  const out = await planPosts({ "my-page-db": db }, { fetchFn: zai([good, good2], sent) }, NOW);
  assert.deepEqual(out, ["planned", "planned"]);
  const ins = db.calls.filter((c) => c.sql.includes("INSERT INTO scheduled_posts"));
  assert.equal(ins.length, 2);
  assert.equal(ins[0].args[0], "u1");
  assert.equal(ins[0].args[3], NOW + 86400); // sam 09:00 locale
  assert.equal(ins[0].args[4], "pending");
  assert.ok(ins[0].args[2].includes("— Ma Page") && ins[0].args[2].includes("#MaPage"));
  assert.ok(ins[0].sql.includes("'ai'"));
  assert.ok(sent[0].messages[1].content.includes("Sujet B")); // count = 1 -> deuxième sujet
});

test("planification : mode brouillon -> statut draft", async () => {
  const db = fakeDb({ pages: [{ ...PAGE, ai_posts_mode: "draft" }] });
  const out = await planPosts({ "my-page-db": db }, { fetchFn: zai([good, good2]) }, NOW);
  assert.deepEqual(out, ["draft", "draft"]);
  assert.equal(db.calls.find((c) => c.sql.includes("INSERT")).args[4], "draft");
});

test("planification : créneau déjà planifié (même annulé) -> pas de nouvelle génération", async () => {
  const db = fakeDb({ pages: [PAGE], planned: [{ publish_at: NOW + 86400 }, { publish_at: NOW + 2 * 86400 }] });
  const out = await planPosts({ "my-page-db": db }, { fetchFn: zai(good) }, NOW);
  assert.deepEqual(out, ["planned"]);
});

test("planification : sans sujets ni informations -> no_context, aucun appel IA", async () => {
  const db = fakeDb({ pages: [{ ...PAGE, ai_posts_topics: "", ai_instructions: "" }] });
  const noFetch = async () => { throw new Error("ne doit pas être appelé"); };
  assert.deepEqual(await planPosts({ "my-page-db": db }, { fetchFn: noFetch }, NOW), ["no_context"]);
});

test("planification : 3 essais refusés -> skipped, rien d'enregistré", async () => {
  const db = fakeDb({ pages: [{ ...PAGE, ai_posts_slots: "sam 09:00" }] });
  const out = await planPosts({ "my-page-db": db }, { fetchFn: zai(JSON.stringify({ texte: "trop court", hashtags: [] })) }, NOW);
  assert.deepEqual(out, ["skipped"]);
  assert.ok(!db.calls.some((c) => c.sql.includes("INSERT")));
});

test("planification : IA injoignable -> ia_error, arrêt pour cette Page", async () => {
  const db = fakeDb({ pages: [PAGE] });
  const fetchFn = async () => ({ ok: false, status: 500, json: async () => ({}) });
  const out = await planPosts({ "my-page-db": db }, { fetchFn, sleep: async () => {} }, NOW);
  assert.deepEqual(out, ["ia_error"]);
  assert.ok(!db.calls.some((c) => c.sql.includes("INSERT")));
});
