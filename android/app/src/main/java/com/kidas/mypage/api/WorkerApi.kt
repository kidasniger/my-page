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

    data class Page(val pageId: String, val name: String, val botEnabled: Boolean)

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
    suspend fun pages(): List<Page> {
        val arr = get("/pages").getJSONArray("pages")
        return (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            Page(
                pageId = o.optString("page_id"),
                name = o.optString("name"),
                botEnabled = o.optInt("bot_enabled") == 1
            )
        }
    }

    // GET /pages/connect -> { url: "https://..." } ; a ouvrir dans le navigateur.
    suspend fun connectUrl(): String = get("/pages/connect").getString("url")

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
