import test from "node:test";
import assert from "node:assert/strict";
import { generateReplyAll } from "../src/ai.js";

const env = { ZAI_API_KEY: "ZKEY" };
const ok = (content) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });

test("prompt : bot = oui, pas de question à chaque réponse, menus non inventés, tutoiement cohérent", async () => {
  const calls = [];
  const f = async (u, i) => {
    calls.push(JSON.parse(i.body));
    return ok(JSON.stringify({ urgence: false, reponse: "Merci beaucoup, ça fait plaisir !" }));
  };
  await generateReplyAll(f, env, { instructions: "", comment: "Bravo" });
  const sys = calls[0].messages[0].content;
  assert.ok(sys.includes("réponds honnêtement OUI"));
  assert.ok(sys.includes("« oui, je suis l'assistant de la Page »") && sys.includes("(jamais « non »)"));
  assert.ok(sys.includes("Ne termine pas chaque réponse par une question"));
  assert.ok(sys.includes("ne reprends jamais la même question"));
  assert.ok(sys.includes("Garde le même tutoiement ou vouvoiement du début à la fin"));
  assert.ok(sys.includes("sans inventer les noms exacts des menus ou des boutons"));
});
