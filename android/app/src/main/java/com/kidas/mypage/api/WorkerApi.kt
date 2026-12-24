package com.kidas.mypage.api

import com.kidas.mypage.auth.AuthRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Request
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

// Client du Worker My Page, equivalent de app/lib/api.dart dans l'ancien squelette Flutter.
// Toute requete porte le jeton Firebase en Authorization: Bearer ; le Worker en tire
// l'uid verifie. Aucun CORS necessaire (application mobile).
class WorkerApi(private val auth: AuthRepository) {

    companion object {
        // Meme adresse que wrangler.toml (PUBLIC_URL).
        const val BASE = "https://my-page-worker.aboubacarsidikmoussagarba8720.workers.dev"
    }

    data class Page(val pageId: String, val name: String, val botEnabled: Boolean, val picture: String = "")

    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    private suspend fun get(path: String): JSONObject = withContext(Dispatchers.IO) {
        val token = auth.idToken()
        val request = Request.Builder()
            .url("$BASE$path")
            .header("Authorization", "Bearer $token")
            .get()
            .build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("erreur ${response.code}")
            JSONObject(response.body?.string().orEmpty())
        }
    }

    // GET /pages -> { pages: [{ page_id, name, bot_enabled }] }
    suspend fun pages(): List<Page> = lire("/pages")

    suspend fun available(): List<Page> = lire("/pages/available")

    suspend fun choose(pageId: String) = withContext(Dispatchers.IO) {
        val body = JSONObject().put("page_id", pageId).toString()
            .toRequestBody("application/json".toMediaType())
        val request = Request.Builder().url("$BASE/pages/choose")
            .header("Authorization", "Bearer ${auth.idToken()}").post(body).build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("erreur ${response.code}")
        }
    }

    private suspend fun lire(path: String): List<Page> {
        val arr = get(path).getJSONArray("pages")
        return (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            Page(
                pageId = o.optString("page_id"),
                name = o.optString("name"),
                botEnabled = o.optInt("bot_enabled") == 1,
                picture = if (o.isNull("picture")) "" else o.optString("picture")
            )
        }
    }

    data class Post(val message: String, val publishAt: Long, val ia: Boolean)
    data class Accueil(val replies: Int, val aTraiter: Int, val posts: List<Post>, val pausedUntil: Long)

    suspend fun accueil(pageId: String): Accueil {
        val stats = get("/pages/$pageId/stats")
        val todo = get("/a-traiter").getJSONArray("items")
        val aTraiter = (0 until todo.length()).count { todo.getJSONObject(it).optString("page_id") == pageId }
        val all = get("/posts").getJSONArray("posts")
        val now = System.currentTimeMillis() / 1000
        val posts = (0 until all.length()).map { all.getJSONObject(it) }
            .filter { it.optString("page_id") == pageId && it.optString("status") == "pending" && it.optLong("publish_at") > now }
            .map { Post(it.optString("message"), it.optLong("publish_at"), it.optString("source") == "ai") }
            .sortedBy { it.publishAt }
        return Accueil(stats.getInt("replies"), aTraiter, posts, stats.optLong("paused_until"))
    }

    data class Item(
        val id: Int, val pageId: String, val message: Boolean, val itemId: String,
        val texte: String, val date: Long, val auteur: String, val mot: String, val publication: String
    )

    suspend fun aTraiter(): List<Item> {
        val a = get("/a-traiter").getJSONArray("items")
        return (0 until a.length()).map { i ->
            val o = a.getJSONObject(i)
            fun s(k: String) = if (o.isNull(k)) "" else o.optString(k)
            Item(o.getInt("id"), s("page_id"), s("kind") == "message", s("item_id"),
                s("message"), o.optLong("created_at"), s("author"), s("word"), s("post_title"))
        }
    }

    data class Publication(
        val id: Int, val pageId: String, val message: String,
        val publishAt: Long, val ia: Boolean, val statut: String
    )

    suspend fun publications(): List<Publication> {
        val a = get("/posts").getJSONArray("posts")
        return (0 until a.length()).map { i ->
            val o = a.getJSONObject(i)
            Publication(o.getInt("id"), o.optString("page_id"), o.optString("message"),
                o.optLong("publish_at"), o.optString("source") == "ai", o.optString("status"))
        }
    }

    suspend fun traiter(id: Int) = withContext(Dispatchers.IO) {
        val request = Request.Builder().url("$BASE/a-traiter/$id/done")
            .header("Authorization", "Bearer ${auth.idToken()}")
            .post("{}".toRequestBody("application/json".toMediaType())).build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("erreur ${response.code}")
        }
    }

    // Ecran 12 : creer un post (publish_at en secondes).
    suspend fun creerPost(pageId: String, message: String, publishAt: Long) = withContext(Dispatchers.IO) {
        val body = JSONObject().put("page_id", pageId).put("message", message).put("publish_at", publishAt)
            .toString().toRequestBody("application/json".toMediaType())
        val request = Request.Builder().url("$BASE/posts")
            .header("Authorization", "Bearer ${auth.idToken()}").post(body).build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("erreur ${response.code}")
        }
    }

    suspend fun annulerPost(id: Int) = withContext(Dispatchers.IO) {
        val request = Request.Builder().url("$BASE/posts/$id")
            .header("Authorization", "Bearer ${auth.idToken()}").delete().build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("erreur ${response.code}")
        }
    }

    suspend fun modifierPost(id: Int, message: String, publishAt: Long) = withContext(Dispatchers.IO) {
        val body = JSONObject().put("message", message).put("publish_at", publishAt)
            .toString().toRequestBody("application/json".toMediaType())
        val request = Request.Builder().url("$BASE/posts/$id")
            .header("Authorization", "Bearer ${auth.idToken()}").patch(body).build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("erreur ${response.code}")
        }
    }

    suspend fun validerPost(id: Int) = withContext(Dispatchers.IO) {
        val request = Request.Builder().url("$BASE/posts/$id/approve")
            .header("Authorization", "Bearer ${auth.idToken()}")
            .post("{}".toRequestBody("application/json".toMediaType())).build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("erreur ${response.code}")
        }
    }

    // Regles par mot-cle. id = 0 : regle pas encore creee.
    data class Regle(
        val id: Int = 0, val motCle: String = "", val reponse: String = "",
        val active: Boolean = true, val postId: String? = null
    ) {
        val publication get() = postId != null
    }

    data class PostPage(val id: String, val message: String, val cree: Long)

    // Les 10 dernieres publications de la Page (une lecture Facebook).
    suspend fun publicationsPage(pageId: String): List<PostPage> {
        val a = get("/fb-posts?page_id=$pageId").getJSONArray("posts")
        return (0 until a.length()).map { i ->
            val o = a.getJSONObject(i)
            PostPage(o.getString("id"), o.optString("message"), o.optLong("created"))
        }
    }

    suspend fun regles(pageId: String): List<Regle> {
        val a = get("/pages/$pageId/rules").getJSONArray("rules")
        return (0 until a.length()).map { i ->
            val o = a.getJSONObject(i)
            Regle(o.getInt("id"), o.optString("keyword"), o.optString("reply"),
                o.optInt("active") == 1,
                if (o.isNull("post_id")) null else o.optString("post_id").ifEmpty { null })
        }
    }

    private suspend fun envoyer(chemin: String, methode: String, corps: JSONObject?) = withContext(Dispatchers.IO) {
        val request = Request.Builder().url("$BASE$chemin")
            .header("Authorization", "Bearer ${auth.idToken()}")
            .method(methode, corps?.toString()?.toRequestBody("application/json".toMediaType())).build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("erreur ${response.code}")
        }
    }

    suspend fun enregistrerRegle(pageId: String, r: Regle) {
        val corps = JSONObject().put("keyword", r.motCle).put("reply", r.reponse).put("active", r.active)
            .put("post_id", r.postId ?: JSONObject.NULL)
        if (r.id == 0) envoyer("/pages/$pageId/rules", "POST", corps)
        else envoyer("/rules/${r.id}", "PATCH", corps)
    }

    suspend fun activerRegle(id: Int, active: Boolean) =
        envoyer("/rules/$id", "PATCH", JSONObject().put("active", active))

    suspend fun supprimerRegle(id: Int) = envoyer("/rules/$id", "DELETE", null)

    // Etiquette de la carte "Posts ecrits par l'IA".
    suspend fun modePostsIA(pageId: String): String {
        val p = get("/pages/$pageId/settings").getJSONObject("page")
        return when {
            p.optInt("ai_posts") != 1 -> "Désactivé"
            p.optString("ai_posts_mode") == "draft" -> "Brouillons"
            else -> "Automatique"
        }
    }

    // Texte propose par l'IA. L'IA peut prendre jusqu'a une minute. Le message de l'erreur est son code.
    suspend fun aidePost(pageId: String, texte: String): String = withContext(Dispatchers.IO) {
        val body = JSONObject().put("page_id", pageId).put("texte", texte)
            .toString().toRequestBody("application/json".toMediaType())
        val request = Request.Builder().url("$BASE/posts/aide")
            .header("Authorization", "Bearer ${auth.idToken()}").post(body).build()
        client.newBuilder().readTimeout(80, TimeUnit.SECONDS).build().newCall(request).execute().use { response ->
            val o = JSONObject(response.body?.string().orEmpty())
            if (!response.isSuccessful) throw IOException(o.optString("error"))
            o.getString("texte")
        }
    }

    // Fin de la pause demandee par Facebook (0 = aucune).
    suspend fun pauseFacebook(pageId: String): Long = get("/pages/$pageId/stats").optLong("paused_until")

    // GET /pages/connect -> { url: "https://..." } ; a ouvrir dans le navigateur.
    suspend fun connectUrl(): String = get("/pages/connect?choix=1").getString("url")

    // PATCH /pages/<id>/settings : active ou met en pause le bot.
    suspend fun setBot(pageId: String, enabled: Boolean) = withContext(Dispatchers.IO) {
        val body = JSONObject().put("bot_enabled", enabled).toString()
            .toRequestBody("application/json".toMediaType())
        val request = Request.Builder()
            .url("$BASE/pages/$pageId/settings")
            .header("Authorization", "Bearer ${auth.idToken()}")
            .patch(body)
            .build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("erreur ${response.code}")
        }
    }
}
