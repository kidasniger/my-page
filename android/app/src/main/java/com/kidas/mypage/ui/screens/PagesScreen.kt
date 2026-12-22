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
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Switch
import androidx.compose.material3.TextButton
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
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
    var selectedId by rememberSaveable { mutableStateOf<String?>(null) }
    var menuOpen by remember { mutableStateOf(false) }
    var toEnable by remember { mutableStateOf<WorkerApi.Page?>(null) }
    var saving by remember { mutableStateOf(false) }
    var botError by remember { mutableStateOf<String?>(null) }

    // Apres l'envoi, on relit le serveur : l'interrupteur montre toujours l'etat reel.
    fun setBot(page: WorkerApi.Page, enabled: Boolean) {
        scope.launch {
            saving = true
            botError = null
            try {
                api.setBot(page.pageId, enabled)
            } catch (e: Exception) {
                botError = "Le changement n'a pas été confirmé. Vérifie ta connexion."
            }
            try {
                pages = api.pages()
            } catch (e: Exception) {
                botError = "État du bot inconnu. Tire vers le bas pour actualiser."
            }
            saving = false
        }
    }

    toEnable?.let { page ->
        AlertDialog(
            onDismissRequest = { toEnable = null },
            title = { Text("Activer le bot sur ${page.name} ?") },
            text = { Text("Si cette Page est encore gérée par facebook-manager, chaque personne recevra deux réponses.") },
            confirmButton = {
                TextButton(onClick = { toEnable = null; setBot(page, true) }) { Text("Activer le bot") }
            },
            dismissButton = { TextButton(onClick = { toEnable = null }) { Text("Annuler") } }
        )
    }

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
                val current = list?.firstOrNull { it.pageId == selectedId } ?: list?.firstOrNull()
                item {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(
                                Brush.linearGradient(listOf(Color(0xFF0A66FF), Color(0xFF00A0FF))),
                                RoundedCornerShape(20.dp)
                            )
                            .padding(16.dp)
                    ) {
                        val prenom = auth.currentUser?.displayName?.substringBefore(" ").orEmpty()
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Bonjour $prenom".trim(), color = Color.White, modifier = Modifier.weight(1f))
                            IconButton(onClick = { scope.launch { auth.signOut() } }) {
                                Icon(Icons.AutoMirrored.Filled.Logout, contentDescription = "Se déconnecter", tint = Color.White)
                            }
                        }
                        Box {
                            TextButton(onClick = { menuOpen = true }, enabled = current != null && !saving) {
                                Text(
                                    (current?.name ?: "Aucune Page") + "  ▾",
                                    color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.W800
                                )
                            }
                            DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                                list.orEmpty().forEach { p ->
                                    DropdownMenuItem(
                                        text = { Text(p.name) },
                                        onClick = { selectedId = p.pageId; menuOpen = false; botError = null }
                                    )
                                }
                            }
                        }
                    }
                }
                if (current != null) {
                    item {
                        Card {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(16.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
                                    Text(
                                        if (current.botEnabled) "Le bot répond" else "Le bot est en pause",
                                        fontWeight = FontWeight.W700
                                    )
                                    Text(
                                        if (current.botEnabled) "My Page agit sur cette Page." else "My Page n'envoie rien sur cette Page.",
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                Switch(
                                    checked = current.botEnabled,
                                    enabled = !saving,
                                    onCheckedChange = { on -> if (on) toEnable = current else setBot(current, false) }
                                )
                            }
                        }
                        botError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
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
