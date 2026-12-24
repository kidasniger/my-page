import { getGoogleKeys, verifyFirebaseToken } from "./firebase.js";
import { handleCallback, handleConnectUrl, handleListPages } from "./connect.js";
import { handleAvailable, handleChoose } from "./choix.js";
import { processWebhook } from "./bot.js";
import { pollPages } from "./poll.js";
import { handlePrivacy } from "./privacy.js";
import { handleReviewList } from "./queue.js";
import { handlePostCreate, handlePostsList, handlePostCancel, handlePostApprove, handlePostUpdate, publishDue } from "./posts.js";
import { planPosts } from "./aiposts.js";
import { handlePostAide } from "./aide.js";
import { handleAppApi } from "./api.js";
import { handleFbPosts } from "./fbposts.js";

const enc = new TextEncoder();

function hexToBytes(hex) {
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

async function verifySignature(secret, rawBody, header) {
  if (!secret || !header || !header.startsWith("sha256=")) return false;
  const sig = hexToBytes(header.slice(7));
  if (!sig) return false;
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]
  );
  return crypto.subtle.verify("HMAC", key, sig, rawBody);
}

export default {
  // Cron (toutes les minutes) : lit les commentaires recents quand les webhooks ne arrivent pas.
  async scheduled(event, env, ctx) {
    const deps = { fetchFn: (...args) => fetch(...args) };
    // Posts ecrits par l'IA : declencheur separe (toutes les 10 minutes) avec son propre quota de requetes.
    if (event.cron === "*/10 * * * *") {
      ctx.waitUntil(
        planPosts(env, deps, Math.floor(event.scheduledTime / 1000)).then(
          (r) => r.length && console.log("posts IA", JSON.stringify(r)),
          (e) => console.log("posts IA erreur", e.message)
        )
      );
      return;
    }
    ctx.waitUntil(
      pollPages(env, deps, Math.floor(event.scheduledTime / 1000)).then(
        (r) => console.log("sondage", JSON.stringify(r)),
        (e) => console.log("sondage erreur", e.message)
      )
    );
    ctx.waitUntil(
      publishDue(env, deps, Math.floor(event.scheduledTime / 1000)).then(
        (r) => r.length && console.log("publications", JSON.stringify(r)),
        (e) => console.log("publications erreur", e.message)
      )
    );
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const deps = {
      verifyToken: (t) => verifyFirebaseToken(t, env.FIREBASE_PROJECT_ID, () => getGoogleKeys()),
      fetchFn: (...args) => fetch(...args),
    };

    try {
      if (url.pathname === "/webhook" && request.method === "GET") {
        const mode = url.searchParams.get("hub.mode");
        const token = url.searchParams.get("hub.verify_token");
        const challenge = url.searchParams.get("hub.challenge");
        if (mode === "subscribe" && token && token === env.VERIFY_TOKEN) {
          return new Response(challenge, { status: 200 });
        }
        return new Response("Forbidden", { status: 403 });
      }

      if (url.pathname === "/webhook" && request.method === "POST") {
        const raw = await request.arrayBuffer();
        const ok = await verifySignature(
          env.META_APP_SECRET, raw, request.headers.get("X-Hub-Signature-256")
        );
        if (!ok) {
          console.log("signature invalide");
          return new Response("Forbidden", { status: 403 });
        }
        let body = null;
        try {
          body = JSON.parse(new TextDecoder().decode(raw));
        } catch {}
        // Reponse rapide a Meta ; le traitement continue en arriere-plan.
        ctx.waitUntil(
          processWebhook(env, deps, body, Math.floor(Date.now() / 1000)).then(
            (r) => console.log("webhook traite", JSON.stringify(r)),
            (e) => console.log("webhook erreur", e.message)
          )
        );
        return new Response("OK", { status: 200 });
      }

      if (url.pathname === "/pages/available" && request.method === "GET") {
        return await handleAvailable(request, env, deps);
      }
      if (url.pathname === "/pages/choose" && request.method === "POST") {
        return await handleChoose(request, env, deps);
      }
      if (url.pathname === "/pages/connect" && request.method === "GET") {
        return await handleConnectUrl(request, env, deps);
      }
      if (url.pathname === "/auth/facebook/callback" && request.method === "GET") {
        return await handleCallback(request, env, deps);
      }
      if (url.pathname === "/pages" && request.method === "GET") {
        return await handleListPages(request, env, deps);
      }

      const api = await handleAppApi(request, env, deps);
      if (api) return api;

      if (url.pathname === "/fb-posts" && request.method === "GET") {
        return await handleFbPosts(request, env, deps);
      }

      if (url.pathname === "/posts") {
        if (request.method === "GET") return await handlePostsList(request, env, deps);
        if (request.method === "POST") return await handlePostCreate(request, env, deps);
      }
      if (url.pathname === "/posts/aide" && request.method === "POST") {
        return await handlePostAide(request, env, deps);
      }
      const approve = /^\/posts\/(\d+)\/approve$/.exec(url.pathname);
      if (approve && request.method === "POST") {
        return await handlePostApprove(request, env, deps, approve[1]);
      }
      if (url.pathname.startsWith("/posts/") && request.method === "PATCH") {
        return await handlePostUpdate(request, env, deps, url.pathname.slice(7));
      }
      if (url.pathname.startsWith("/posts/") && request.method === "DELETE") {
        return await handlePostCancel(request, env, deps, url.pathname.slice(7));
      }

      if (url.pathname === "/a-traiter" && request.method === "GET") {
        return await handleReviewList(request, env, deps);
      }

      if (url.pathname === "/privacy" && request.method === "GET") {
        return handlePrivacy();
      }

      return new Response("My Page worker", { status: 200 });
    } catch (e) {
      console.log("erreur serveur", e.message);
      return new Response("Erreur serveur", { status: 500 });
    }
  },
};
