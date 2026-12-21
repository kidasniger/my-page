package com.kidas.mypage.auth

import android.content.Context
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.auth.auth
import com.kidas.mypage.BuildConfig
import kotlinx.coroutines.tasks.await

// Connexion Google -> Firebase Auth, comme le squelette Flutter supprime
// (login.dart : signInWithProvider(GoogleAuthProvider)).
// Le jeton Firebase obtenu ensuite (idToken()) est envoye en Bearer au Worker.
class AuthRepository(private val context: Context) {

    // Firebase n'est initialise que si google-services.json est present
    // (le plugin google-services est en mode WARN : le build marche sans).
    val firebaseReady: Boolean
        get() = Firebase.getApps(context).isNotEmpty()

    val firebaseAuth: FirebaseAuth?
        get() = if (firebaseReady) Firebase.auth else null

    val currentUser: FirebaseUser?
        get() = firebaseAuth?.currentUser

    // Client OAuth Web : priorite a la valeur injectee au build (WEB_CLIENT_ID),
    // sinon la ressource default_web_client_id generee par google-services.json.
    val webClientId: String
        get() {
            if (BuildConfig.GOOGLE_WEB_CLIENT_ID.isNotBlank()) return BuildConfig.GOOGLE_WEB_CLIENT_ID
            val id = context.resources.getIdentifier("default_web_client_id", "string", context.packageName)
            return if (id != 0) context.getString(id) else ""
        }

    val ready: Boolean
        get() = firebaseReady && webClientId.isNotBlank()

    suspend fun signIn(): FirebaseUser {
        if (!ready) throw IllegalStateException("Connexion non configuree")
        val option = GetGoogleIdOption.Builder()
            .setServerClientId(webClientId)
            .setFilterByAuthorizedAccounts(false)
            .build()
        val request = GetCredentialRequest.Builder()
            .addCredentialOption(option)
            .build()
        val result = CredentialManager.create(context).getCredential(context, request)
        val credential = result.credential
        if (credential is CustomCredential &&
            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
        ) {
            val googleId = GoogleIdTokenCredential.createFrom(credential.data)
            val authCredential = GoogleAuthProvider.getCredential(googleId.idToken, null)
            val user = firebaseAuth?.signInWithCredential(authCredential)?.await()?.user
                ?: throw IllegalStateException("Firebase indisponible")
            return user
        }
        throw IllegalStateException("Identifiants Google invalides")
    }

    suspend fun idToken(): String {
        val user = currentUser ?: throw IllegalStateException("Non connecte")
        return user.getIdToken(true).await().token
            ?: throw IllegalStateException("Jeton indisponible")
    }

    suspend fun signOut() {
        firebaseAuth?.signOut()
        runCatching {
            CredentialManager.create(context).clearCredentialState(ClearCredentialStateRequest())
        }
    }
}
