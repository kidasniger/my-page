import test from "node:test";
import assert from "node:assert/strict";
import { generateReplyAll } from "../src/ai.js";

const env = { ZAI_API_KEY: "ZKEY" };
const ok = (content) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });
const run = async (opts) => {
  const calls = [];
  const f = async (u, i) => {
    calls.push(JSON.parse(i.body));
    return ok(JSON.stringify({ urgence: false, reponse: "Merci beaucoup, ça fait plaisir !" }));
  };
  await generateReplyAll(f, env, { instructions: "", comment: "Merci beaucoup !" }, opts);
  return calls[0].messages[0].content;
};

test("variété : l'angle donné est dans le prompt, sans angle la ligne disparaît", async () => {
  assert.ok((await run({ angle: "sobre et sincère" })).includes("Angle de cette réponse (pour varier) : sobre et sincère."));
  assert.ok(!(await run({ angle: "" })).includes("Angle de cette réponse"));
});

test("variété : sans réglage, un angle est tiré au hasard dans la liste", async () => {
  const sys = await run({});
  assert.ok(/Angle de cette réponse \(pour varier\) : [^.]+\./.test(sys));
});

test("prompt : aucune question de relance après un remerciement, pas de chemin de menus", async () => {
  const sys = await run({ angle: "" });
  assert.ok(sys.includes("N'ajoute PAS de question"));
  assert.ok(sys.includes("« tu es un bot ? »"));
  assert.ok(sys.includes("jamais de « > »"));
});
