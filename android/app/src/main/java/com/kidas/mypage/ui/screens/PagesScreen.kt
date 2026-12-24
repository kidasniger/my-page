package com.kidas.mypage.ui.screens

import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.BackHandler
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
import com.kidas.mypage.ui.components.BoutonNouveau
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

    var tab by rememberSaveable { mutableStateOf(0) }
    // Onglets deja visites, un chiffre par onglet ; vide des qu'on revient a l'Accueil.
    var historique by rememberSaveable { mutableStateOf("") }
    fun aller(i: Int) {
        if (i != tab) {
            historique = if (i == 0) "" else (historique + tab).takeLast(10)
            tab = i
        }
    }

    if (showConnect) {
        ConnectScreen(api) { showConnect = false; load() }
        return
    }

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

    var pubTab by rememberSaveable { mutableStateOf(0) }
    var detail by remember { mutableStateOf<WorkerApi.Item?>(null) }
    var nouveau by rememberSaveable { mutableStateOf(false) }
    val pageChoisie = pages?.firstOrNull { it.pageId == currentId }
    var regle by remember { mutableStateOf<WorkerApi.Regle?>(null) }
    val enCours = regle
    if (enCours != null && pageChoisie != null) {
        RegleScreen(api, pageChoisie.pageId, enCours) { regle = null }
        return
    }
    var aModifier by remember { mutableStateOf<WorkerApi.Publication?>(null) }
    var brouillon by remember { mutableStateOf<WorkerApi.Publication?>(null) }
    val modif = aModifier
    if (modif != null && pageChoisie != null) {
        NouvellePublicationScreen(
            api, pageChoisie, onBack = { aModifier = null },
            onDone = { aModifier = null; brouillon = null }, post = modif
        )
        return
    }
    val vu = brouillon
    if (vu != null && pageChoisie != null) {
        BrouillonScreen(
            api, pageChoisie, vu, onBack = { brouillon = null }, onModifier = { aModifier = vu },
            onValide = { brouillon = null; pubTab = 0 }, onAnnule = { brouillon = null }
        )
        return
    }
    if (nouveau && pageChoisie != null) {
        NouvellePublicationScreen(api, pageChoisie, onBack = { nouveau = false }, onDone = { nouveau = false; aller(2); pubTab = 0 })
        return
    }
    detail?.let { item ->
        DetailScreen(api, item) { detail = null }
        return
    }

    BackHandler(enabled = historique.isNotEmpty()) {
        tab = historique.last().digitToInt()
        historique = historique.dropLast(1)
    }

    Scaffold(
        bottomBar = { BarreDuBas(onglets, tab, aTraiter) { aller(it) } },
        floatingActionButton = {
            if (tab == 2 && currentId != null) BoutonNouveau {
                nouveau = true
            }
        }
    ) { padding ->
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = { load() },
            modifier = if (tab == 0) Modifier.padding(bottom = padding.calculateBottomPadding()) else Modifier.padding(padding)
        ) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(if (tab == 0) 0.dp else 16.dp),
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
                if (tab == 0 && pages != null) item {
                    AccueilScreen(
                        prenom = auth.currentUser?.displayName?.substringBefore(" ").orEmpty(),
                        pages = list.orEmpty(), current = current, stats = stats,
                        saving = saving, botError = botError,
                        onSelect = { selectedId = it; botError = null },
                        onBot = { on -> current?.let { if (on) toEnable = it else setBot(it, false) } },
                        onTab = { aller(it) },
                        onNouveau = { nouveau = true },
                        onConnect = { showConnect = true }
                    )
                }
                if (tab == 1 && currentId != null) item {
                    ATraiterScreen(api, currentId, refreshing, onCount = { aTraiter = it }, onOpen = { detail = it })
                }
                if (tab == 2 && currentId != null) item {
                    PublicationsScreen(api, currentId, refreshing, pubTab, onOnglet = { pubTab = it }, onModifier = { aModifier = it }, onBrouillon = { brouillon = it })
                }
                if (tab == 3 && currentId != null) item {
                    ReponsesScreen(api, currentId, refreshing) { regle = it }
                }
                if (tab == 4) item {
                    ReglagesScreen(
                        nom = auth.currentUser?.displayName.orEmpty(),
                        email = auth.currentUser?.email.orEmpty(),
                        pages = list.orEmpty(), current = current,
                        version = updateManager.getCurrentVersionName(),
                        onSelect = { selectedId = it; botError = null },
                        onPages = { showConnect = true },
                        onDeconnexion = { scope.launch { auth.signOut() } }
                    )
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
