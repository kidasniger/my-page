package com.kidas.mypage.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.SystemUpdate
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kidas.mypage.api.WorkerApi
import com.kidas.mypage.auth.AuthRepository
import com.kidas.mypage.updater.AppUpdateManager
import com.kidas.mypage.updater.UpdateCheckState
import kotlinx.coroutines.launch

// Ecran Mes Pages, equivalent du PagesScreen du squelette Flutter supprime :
// liste des Pages connectees (GET /pages), ouverture du flux de connexion
// (GET /pages/connect dans le navigateur), carte Mise a jour.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PagesScreen(
    auth: AuthRepository,
    updateManager: AppUpdateManager,
    updateCheckState: UpdateCheckState,
    onCheckUpdates: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val api = remember { WorkerApi(auth) }
    var pages by remember { mutableStateOf<List<WorkerApi.Page>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var refreshing by remember { mutableStateOf(false) }
    var connecting by remember { mutableStateOf(false) }
    var connectError by remember { mutableStateOf<String?>(null) }

    fun load() {
        scope.launch {
            refreshing = true
            try {
                pages = api.pages()
                error = null
            } catch (e: Exception) {
                error = "Impossible de charger tes Pages. Tire vers le bas pour réessayer."
            }
            refreshing = false
        }
    }

    LaunchedEffect(Unit) { load() }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Mes Pages", fontWeight = FontWeight.W800) },
                actions = {
                    IconButton(onClick = { scope.launch { auth.signOut() } }) {
                        Icon(Icons.AutoMirrored.Filled.Logout, contentDescription = "Se déconnecter")
                    }
                }
            )
        }
    ) { padding ->
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = { load() },
            modifier = Modifier.padding(padding)
        ) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                if (error != null) {
                    item { Text(error!!) }
                }
                if (pages == null && error == null) {
                    item {
                        Box(
                            modifier = Modifier.fillMaxWidth().padding(top = 48.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            CircularProgressIndicator()
                        }
                    }
                }
                if (pages != null && pages!!.isEmpty()) {
                    item { Text("Aucune Page connectée pour le moment.") }
                }
                val list = pages
                if (list != null) {
                    items(list.size, key = { list[it].pageId }) { i ->
                        val p = list[i]
                        Card {
                            ListItem(
                                headlineContent = { Text(p.name) },
                                supportingContent = {
                                    Text(if (p.botEnabled) "Bot activé" else "Bot en pause")
                                },
                                leadingContent = {
                                    Icon(Icons.Outlined.Flag, contentDescription = null)
                                }
                            )
                        }
                    }
                }
                item {
                    Button(
                        onClick = {
                            scope.launch {
                                connecting = true
                                connectError = null
                                try {
                                    val url = api.connectUrl()
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                                } catch (e: Exception) {
                                    connectError = "Connexion à Facebook impossible. Réessaie."
                                }
                                connecting = false
                            }
                        },
                        enabled = !connecting,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(if (connecting) "Ouverture..." else "Connecter une Page")
                    }
                    connectError?.let {
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(it, color = MaterialTheme.colorScheme.error)
                    }
                }
                item {
                    UpdateCard(updateManager, updateCheckState, onCheckUpdates)
                }
            }
        }
    }
}

// Carte Mise a jour : version actuelle, etat de la verification, bouton manuel.
// La boite de dialogue est affichee au niveau de MainActivity (comme MusicPro).
@Composable
private fun UpdateCard(
    updateManager: AppUpdateManager,
    state: UpdateCheckState,
    onCheckUpdates: () -> Unit
) {
    Card {
        Column(modifier = Modifier.fillMaxWidth().padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.SystemUpdate, contentDescription = null)
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "Mise à jour",
                    fontWeight = FontWeight.W700,
                    fontSize = 16.sp
                )
            }
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = "Version actuelle : v${updateManager.getCurrentVersionName()}",
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(modifier = Modifier.height(4.dp))
            when (state) {
                is UpdateCheckState.Idle -> {}
                is UpdateCheckState.Checking -> {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(16.dp),
                            strokeWidth = 2.dp
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Vérification...", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                is UpdateCheckState.UpToDate -> {
                    Text(
                        text = "Application à jour (v${state.currentVersion})",
                        color = MaterialTheme.colorScheme.primary
                    )
                }
                is UpdateCheckState.UpdateAvailable -> {
                    Text(
                        text = "Nouvelle version v${state.latestVersion} disponible",
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.W700
                    )
                }
                is UpdateCheckState.Error -> {
                    Text(state.message, color = MaterialTheme.colorScheme.error)
                }
            }
            Spacer(modifier = Modifier.height(12.dp))
            FilledTonalButton(
                onClick = onCheckUpdates,
                enabled = state !is UpdateCheckState.Checking,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Vérifier les mises à jour")
            }
        }
    }
}
