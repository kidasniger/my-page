package com.kidas.mypage

import android.content.res.Configuration
import android.graphics.Color
import android.os.Bundle
import androidx.activity.SystemBarStyle
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalConfiguration
import com.kidas.mypage.ui.theme.LocalChangerSombre
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import com.google.firebase.auth.FirebaseAuth
import com.kidas.mypage.auth.AuthRepository
import com.kidas.mypage.ui.components.AppUpdateDialog
import com.kidas.mypage.ui.screens.Intro
import com.kidas.mypage.ui.screens.LoginScreen
import com.kidas.mypage.ui.screens.PagesScreen
import com.kidas.mypage.ui.theme.MyPageTheme
import com.kidas.mypage.updater.AppUpdateManager
import com.kidas.mypage.updater.UpdateCheckState
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val prefs = getSharedPreferences("reglages", MODE_PRIVATE)
        setContent {
            // Sans choix enregistre, l'appli suit le telephone.
            val systeme = isSystemInDarkTheme()
            var choix by remember {
                mutableStateOf(if (prefs.contains("sombre")) prefs.getBoolean("sombre", false) else null)
            }
            val sombre = choix ?: systeme
            // Ainsi isSystemInDarkTheme() suit aussi le choix, dans tous les ecrans.
            val config = Configuration(LocalConfiguration.current).apply {
                uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or
                    if (sombre) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
            }
            DisposableEffect(sombre) {
                val barres = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT) { sombre }
                enableEdgeToEdge(statusBarStyle = barres, navigationBarStyle = barres)
                onDispose { }
            }
            CompositionLocalProvider(
                LocalConfiguration provides config,
                LocalChangerSombre provides { v: Boolean ->
                    prefs.edit().putBoolean("sombre", v).apply()
                    choix = v
                }
            ) {
                MyPageTheme(darkTheme = sombre) {
                    Surface(
                        modifier = Modifier.fillMaxSize(),
                        color = MaterialTheme.colorScheme.background
                    ) {
                        Intro { Root() }
                    }
                }
            }
        }
    }
}

@Composable
fun Root() {
    val context = LocalContext.current
    val auth = remember { AuthRepository(context) }
    val updateManager = remember { AppUpdateManager(context) }
    val checkState by updateManager.updateCheckState.collectAsState()
    val downloadState by updateManager.downloadState.collectAsState()
    val scope = rememberCoroutineScope()
    var user by remember { mutableStateOf(auth.currentUser) }
    var dismissedVersion by rememberSaveable { mutableStateOf<String?>(null) }

    // Suivi de la session Firebase ; sans google-services.json, pas d'ecouteur.
    DisposableEffect(auth) {
        val firebaseAuth = auth.firebaseAuth
        if (firebaseAuth != null) {
            val listener = FirebaseAuth.AuthStateListener { user = it.currentUser }
            firebaseAuth.addAuthStateListener(listener)
            onDispose { firebaseAuth.removeAuthStateListener(listener) }
        } else {
            onDispose { }
        }
    }

    // Verification automatique au demarrage, comme dans MusicPro (delai de 900 ms).
    LaunchedEffect(Unit) {
        delay(900L)
        updateManager.checkForUpdates()
    }

    if (user == null) {
        LoginScreen(auth)
    } else {
        PagesScreen(
            auth = auth,
            updateManager = updateManager,
            updateCheckState = checkState,
            onCheckUpdates = {
                // Une verification manuelle reaffiche la boite de dialogue meme fermee avant.
                dismissedVersion = null
                scope.launch { updateManager.checkForUpdates() }
            }
        )
    }

    // Boite de dialogue de mise a jour, au niveau de l'Activity (comme MusicPro).
    val currentUpdate = checkState
    if (currentUpdate is UpdateCheckState.UpdateAvailable &&
        dismissedVersion != currentUpdate.latestVersion
    ) {
        AppUpdateDialog(
            updateInfo = currentUpdate,
            downloadState = downloadState,
            onDismiss = { dismissedVersion = currentUpdate.latestVersion },
            onDownloadAndInstall = { url -> scope.launch { updateManager.downloadAndInstallApk(url) } },
            onInstallExisting = { updateManager.installDownloadedApk() }
        )
    }
}
