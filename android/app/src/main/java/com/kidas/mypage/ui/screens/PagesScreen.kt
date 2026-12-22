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
import com.kidas.mypage.ui.components.BarreDuBas
import com.kidas.mypage.ui.components.MpCard
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Inbox
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.Settings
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
    var showConnect by rememberSaveable { mutableStateOf(false) }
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

    if (showConnect) {
        ConnectScreen(api) { showConnect = false; load() }
        return
    }

    var tab by rememberSaveable { mutableStateOf(0) }
    var stats by remember { mutableStateOf<WorkerApi.Accueil?>(null) }
    val currentId = (pages?.firstOrNull { it.pageId == selectedId } ?: pages?.firstOrNull())?.pageId
    var aTraiter by remember(currentId) { mutableStateOf(0) }
    LaunchedEffect(currentId, tab, pages) {
        stats = null
        if (tab == 0 && currentId != null) {
            stats = runCatching { api.accueil(currentId) }.getOrNull()
            stats?.let { aTraiter = it.aTraiter }
        }
    }
    val onglets = listOf(
        "Accueil" to Icons.Outlined.Home,
        "À traiter" to Icons.Outlined.Inbox,
        "Publications" to Icons.Outlined.Description,
        "Réponses" to Icons.Outlined.ChatBubbleOutline,
        "Réglages" to Icons.Outlined.Settings
    )

    Scaffold(
        bottomBar = { BarreDuBas(onglets, tab, aTraiter) { tab = it } }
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
                if (tab == 0) {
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
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            current?.let { PageIcon(it.picture, it.name) }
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
                                        leadingIcon = { PageIcon(p.picture, p.name) },
                                        onClick = { selectedId = p.pageId; menuOpen = false; botError = null }
                                    )
                                }
                            }
                        }
                        }
                    }
                }
                if (current != null) {
                    item {
                        MpCard {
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
                                    colors = SwitchDefaults.colors(
                                        uncheckedThumbColor = Color.White,
                                        uncheckedTrackColor = MaterialTheme.colorScheme.surfaceVariant,
                                        uncheckedBorderColor = MaterialTheme.colorScheme.surfaceVariant
                                    ),
                                    enabled = !saving,
                                    onCheckedChange = { on -> if (on) toEnable = current else setBot(current, false) }
                                )
                            }
                        }
                        botError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                    }
                }
                if (current != null) {
                    item {
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            listOf(
                                Triple(stats?.replies, "Réponses aujourd'hui", 3),
                                Triple(stats?.aTraiter, "À traiter", 1),
                                Triple(stats?.posts?.size, "Posts à venir", 2)
                            ).forEach { (valeur, nom, cible) ->
                                MpCard(onClick = { tab = cible }, modifier = Modifier.weight(1f)) {
                                    Column(Modifier.padding(12.dp)) {
                                        Text(valeur?.toString() ?: "–", fontSize = 24.sp, fontWeight = FontWeight.W800)
                                        Text(nom, fontSize = 12.sp, lineHeight = 15.sp, minLines = 2)
                                    }
                                }
                            }
                        }
                    }
                    item {
                        MpCard(Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text("Prochaines publications", fontWeight = FontWeight.W700)
                                val posts = stats?.posts
                                if (posts == null) Text("Chargement impossible ou en cours.")
                                else if (posts.isEmpty()) Text("Aucune publication prévue.")
                                posts?.take(2)?.forEach { p ->
                                    Column {
                                        Text(
                                            java.text.SimpleDateFormat("EEE d MMM, HH:mm", java.util.Locale.FRANCE).format(java.util.Date(p.publishAt * 1000)),
                                            color = MaterialTheme.colorScheme.primary, fontSize = 13.sp
                                        )
                                        Text(p.message, maxLines = 2)
                                    }
                                }
                            }
                        }
                    }
                }
                }
                if (tab in 1..3) {
                    item { Text(onglets[tab].first + " : bientôt disponible.") }
                }
                if (tab == 4 || (tab == 0 && list?.isEmpty() == true))
                item {
                    Button(onClick = { showConnect = true }, modifier = Modifier.fillMaxWidth()) {
                        Text("Connecter une Page")
                    }
                }
                if (tab == 4) item {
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
    MpCard {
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
