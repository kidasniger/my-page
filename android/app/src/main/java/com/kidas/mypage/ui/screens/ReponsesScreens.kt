package com.kidas.mypage.ui.screens

import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kidas.mypage.api.WorkerApi
import com.kidas.mypage.ui.components.MpCard
import kotlinx.coroutines.launch

// Ecran 9 de la maquette.
@Composable
fun ReponsesScreen(api: WorkerApi, pageId: String, reload: Boolean, onRegle: (WorkerApi.Regle) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val c = MaterialTheme.colorScheme
    fun dire(t: String) = Toast.makeText(context, t, Toast.LENGTH_SHORT).show()
    var regles by remember(pageId) { mutableStateOf<List<WorkerApi.Regle>?>(null) }
    var postsIA by remember(pageId) { mutableStateOf<String?>(null) }
    var erreur by remember { mutableStateOf(false) }
    var envoi by remember { mutableStateOf(false) }
    var essai by remember { mutableStateOf(0) }

    LaunchedEffect(pageId, reload, essai) {
        try {
            regles = api.regles(pageId)
            erreur = false
        } catch (e: Exception) {
            erreur = true
        }
        postsIA = runCatching { api.modePostsIA(pageId) }.getOrNull()
    }

    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Column {
            Text("Réponses", fontSize = 26.sp, fontWeight = FontWeight.W800)
            Text("Les règles et les réglages de l'IA", fontSize = 14.5.sp, color = c.onSurfaceVariant)
        }
        Row(Modifier.padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Section("Mes règles")
            Spacer(Modifier.weight(1f))
            TextButton(onClick = { onRegle(WorkerApi.Regle()) }) {
                Text("Ajouter", fontSize = 15.sp, fontWeight = FontWeight.W700)
            }
        }

        if (erreur) Text("Chargement impossible. Tire vers le bas.", color = c.error)
        val liste = regles
        if (liste == null) {
            if (!erreur) Text("…", color = c.onSurfaceVariant)
        } else if (liste.isEmpty()) {
            Vide(Icons.Outlined.Sell, "Aucune règle", "Ajoute une règle par mot-clé pour répondre encore plus vite.")
        } else liste.forEach { r ->
            MpCard(Modifier.fillMaxWidth(), onClick = { onRegle(r) }) {
                Row(Modifier.padding(16.dp)) {
                    Pictogramme(Icons.Outlined.Sell)
                    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(r.motCle, Modifier.weight(1f), fontSize = 16.sp, fontWeight = FontWeight.W700,
                                maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Etiquette(if (r.publication) "Une publication" else "Toute la Page", r.publication)
                        }
                        Text(r.reponse, Modifier.padding(top = 4.dp), fontSize = 14.sp, lineHeight = 21.sp,
                            color = c.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                    Interrupteur(r.active, !envoi) { on ->
                        scope.launch {
                            envoi = true
                            try {
                                api.activerRegle(r.id, on)
                            } catch (e: Exception) {
                                dire("Non enregistré. Réessaie.")
                            }
                            envoi = false
                            essai++
                        }
                    }
                }
            }
        }

        Bouton("Ajouter une règle", Icons.Outlined.Add, principal = false, actif = true, charge = false) {
            onRegle(WorkerApi.Regle())
        }
        Spacer(Modifier.height(6.dp))
        Section("Intelligence")
        CarteLien(Icons.Outlined.SmartToy, "Réglages de l'IA", "Ton, mots interdits, heures de silence", null) {
            dire("Les réglages de l'IA arrivent bientôt.")
        }
        CarteLien(Icons.Outlined.AutoAwesome, "Posts écrits par l'IA", "Automatique ou brouillon à valider", postsIA) {
            dire("Les posts écrits par l'IA arrivent bientôt.")
        }
    }
}

// Ecran 14 de la maquette.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RegleScreen(api: WorkerApi, pageId: String, regle: WorkerApi.Regle, onBack: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val c = MaterialTheme.colorScheme
    fun dire(t: String) = Toast.makeText(context, t, Toast.LENGTH_SHORT).show()
    var motCle by rememberSaveable { mutableStateOf(regle.motCle) }
    var reponse by rememberSaveable { mutableStateOf(regle.reponse) }
    var active by rememberSaveable { mutableStateOf(regle.active) }
    var envoi by remember { mutableStateOf(false) }
    var confirmer by remember { mutableStateOf(false) }
    var portee by rememberSaveable { mutableStateOf(regle.publication) }
    var postId by rememberSaveable { mutableStateOf(regle.postId) }
    var postTitre by rememberSaveable { mutableStateOf<String?>(null) }
    var choisir by remember { mutableStateOf(false) }
    var posts by remember { mutableStateOf<List<WorkerApi.PostPage>?>(null) }
    var selection by remember { mutableStateOf<WorkerApi.PostPage?>(null) }
    var echec by remember { mutableStateOf(false) }
    BackHandler(onBack = onBack)

    // Facebook n'est lu que lorsque la liste est ouverte, une seule fois par ecran.
    LaunchedEffect(choisir) {
        if (choisir && posts == null) {
            echec = false
            try {
                val liste = api.publicationsPage(pageId)
                posts = liste
                selection = liste.firstOrNull { it.id == postId }
            } catch (e: Exception) {
                echec = true
            }
        }
    }

    fun enregistrer() {
        if (motCle.isBlank() || reponse.isBlank()) return dire("Écris un mot-clé et une réponse")
        if (portee && postId == null) return dire("Choisis une publication")
        scope.launch {
            envoi = true
            try {
                api.enregistrerRegle(pageId, regle.copy(
                    motCle = motCle.trim(), reponse = reponse.trim(), active = active,
                    postId = if (portee) postId else null
                ))
                dire("Règle enregistrée")
                onBack()
            } catch (e: Exception) {
                dire("Non confirmé. Vérifie la liste avant de réessayer.")
                envoi = false
            }
        }
    }

    Column(Modifier.fillMaxSize().background(c.background).safeDrawingPadding()) {
        Row(Modifier.padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(44.dp).clip(RoundedCornerShape(14.dp)).background(c.primaryContainer).clickable(onClick = onBack),
                contentAlignment = Alignment.Center
            ) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Retour", tint = c.primary) }
            Text(if (regle.id == 0) "Nouvelle règle" else "Modifier la règle",
                Modifier.padding(start = 8.dp), fontSize = 19.sp, fontWeight = FontWeight.W800)
        }

        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Column {
                Libelle("Mot-clé")
                Saisie(motCle, "Exemple : Guide", !envoi, 1) { motCle = it.take(100) }
                Text("L'appli répond dès que ce mot apparaît dans un commentaire ou un message.",
                    Modifier.padding(top = 6.dp), fontSize = 13.sp, lineHeight = 19.sp, color = c.onSurfaceVariant)
            }
            Column {
                Libelle("Réponse")
                Saisie(reponse, "Exemple : Bonjour ! Voici le guide pour commander en 3 étapes…", !envoi, 4) {
                    reponse = it.take(5000)
                }
            }
            Column {
                Libelle("Portée")
                Row(
                    Modifier.fillMaxWidth().background(c.primaryContainer, RoundedCornerShape(14.dp)).padding(4.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    listOf("Toute la Page", "Une publication").forEachIndexed { i, nom ->
                        val actif = portee == (i == 1)
                        Box(
                            Modifier.weight(1f).height(42.dp).clip(RoundedCornerShape(11.dp))
                                .background(if (actif) c.surface else Color.Transparent)
                                .clickable(enabled = !actif && !envoi) { portee = i == 1 },
                            contentAlignment = Alignment.Center
                        ) {
                            Text(nom, fontSize = 14.5.sp, fontWeight = FontWeight.W700, maxLines = 1,
                                color = if (actif) c.primary else c.onSurfaceVariant)
                        }
                    }
                }
            }
            if (portee) CarteLien(
                Icons.Outlined.Description, "Publication concernée",
                postTitre ?: if (postId == null) "Choisir une publication" else "Publication déjà choisie",
                null
            ) { if (!envoi) choisir = true }
            MpCard(Modifier.fillMaxWidth()) {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f).padding(end = 12.dp)) {
                        Text("Règle active", fontSize = 15.5.sp, fontWeight = FontWeight.W700)
                        Text("Tu peux la suspendre sans la supprimer.", fontSize = 13.5.sp, color = c.onSurfaceVariant)
                    }
                    Interrupteur(active, !envoi) { active = it }
                }
            }
            Bouton("Enregistrer", null, principal = true, actif = !envoi, charge = envoi) { enregistrer() }

            if (regle.id != 0) {
                val sombre = isSystemInDarkTheme()
                val forme = RoundedCornerShape(16.dp)
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 50.dp).clip(forme)
                        .background(if (sombre) Color.Transparent else c.surface)
                        .border(1.6.dp, Color(if (sombre) 0xFF5A2222 else 0xFFF1B6B6), forme)
                        .clickable(enabled = !envoi) { confirmer = true },
                    horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Outlined.Delete, null, Modifier.padding(end = 9.dp).size(18.dp), tint = c.error)
                    Text("Supprimer", color = c.error, fontSize = 16.sp, fontWeight = FontWeight.W700)
                }
            }
        }
    }

    // Ecran 15 de la maquette.
    if (choisir) ModalBottomSheet(
        onDismissRequest = { choisir = false }, containerColor = c.surface,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ) {
        Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 26.dp)) {
            Text("Choisir une publication", fontSize = 18.sp, fontWeight = FontWeight.W800)
            Text("La règle ne répondra que sous cette publication.",
                Modifier.padding(top = 4.dp, bottom = 8.dp), fontSize = 14.sp, color = c.onSurfaceVariant)
            val liste = posts
            Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
                if (echec) Text("Liste indisponible. Réessaie plus tard.", Modifier.padding(vertical = 14.dp), color = c.error)
                else if (liste == null) Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
                else if (liste.isEmpty()) Text("Aucune publication sur cette Page.", Modifier.padding(vertical = 14.dp))
                else liste.forEach { p ->
                    Row(
                        Modifier.fillMaxWidth().clickable { selection = p }.heightIn(min = 60.dp).padding(vertical = 11.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(
                            Modifier.size(44.dp).background(
                                Brush.linearGradient(listOf(Color(0xFF0A66FF), Color(0xFF00A0FF))), RoundedCornerShape(12.dp)
                            ),
                            contentAlignment = Alignment.Center
                        ) { Icon(Icons.Outlined.Image, null, Modifier.size(18.dp), tint = Color.White) }
                        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                            Text(titrePost(p), fontSize = 15.sp, fontWeight = FontWeight.W700,
                                maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(affiche("d MMM", p.cree) + " à " + affiche("HH:mm", p.cree),
                                fontSize = 13.5.sp, color = c.onSurfaceVariant)
                        }
                        RadioButton(selected = selection?.id == p.id, onClick = { selection = p })
                    }
                    HorizontalDivider(color = c.outlineVariant)
                }
            }
            Spacer(Modifier.height(12.dp))
            BoutonFeuille("Choisir", c.primary, Color.White, true) {
                val s = selection
                if (s == null) dire("Choisis une publication")
                else {
                    postId = s.id
                    postTitre = titrePost(s)
                    choisir = false
                    dire("Publication choisie")
                }
            }
        }
    }

    if (confirmer) ModalBottomSheet(onDismissRequest = { confirmer = false }, containerColor = c.surface) {
        Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 26.dp)) {
            Text("Supprimer cette règle ?", fontSize = 18.sp, fontWeight = FontWeight.W800)
            Text("La règle « " + regle.motCle + " » sera supprimée. L'appli ne répondra plus à ce mot-clé.",
                Modifier.padding(top = 4.dp, bottom = 14.dp), fontSize = 14.sp, lineHeight = 21.sp, color = c.onSurfaceVariant)
            BoutonFeuille("Supprimer", c.error, Color.White, !envoi) {
                scope.launch {
                    envoi = true
                    try {
                        api.supprimerRegle(regle.id)
                        dire("Règle supprimée")
                        onBack()
                    } catch (e: Exception) {
                        dire("Suppression non confirmée. Vérifie la liste.")
                        envoi = false
                        confirmer = false
                    }
                }
            }
            Spacer(Modifier.height(10.dp))
            BoutonFeuille("Annuler", c.primaryContainer, c.primary, !envoi) { confirmer = false }
        }
    }
}

private fun titrePost(p: WorkerApi.PostPage) =
    p.message.trim().lineSequence().first().ifEmpty { "Publication sans texte" }

@Composable
private fun Section(t: String) {
    Text(t, Modifier.padding(horizontal = 4.dp), fontSize = 14.sp, fontWeight = FontWeight.W800,
        color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun Libelle(t: String) {
    Text(t, Modifier.padding(bottom = 7.dp), fontSize = 14.sp, fontWeight = FontWeight.W700)
}

@Composable
private fun Saisie(valeur: String, exemple: String, actif: Boolean, lignes: Int, onChange: (String) -> Unit) {
    val c = MaterialTheme.colorScheme
    OutlinedTextField(
        value = valeur, onValueChange = onChange, enabled = actif,
        singleLine = lignes == 1, minLines = lignes,
        placeholder = { Text(exemple, fontSize = 16.sp) },
        textStyle = LocalTextStyle.current.copy(fontSize = 16.sp, lineHeight = 25.sp),
        shape = RoundedCornerShape(14.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedContainerColor = c.surface, unfocusedContainerColor = c.surface, disabledContainerColor = c.surface,
            focusedBorderColor = c.primary, unfocusedBorderColor = c.outlineVariant, disabledBorderColor = c.outlineVariant
        ),
        modifier = Modifier.fillMaxWidth()
    )
}

@Composable
private fun Interrupteur(coche: Boolean, actif: Boolean, onChange: (Boolean) -> Unit) {
    val c = MaterialTheme.colorScheme
    Switch(
        checked = coche, onCheckedChange = onChange, enabled = actif,
        colors = SwitchDefaults.colors(
            checkedThumbColor = Color.White, checkedTrackColor = c.primary,
            uncheckedThumbColor = Color.White, uncheckedTrackColor = c.outlineVariant,
            uncheckedBorderColor = c.outlineVariant
        )
    )
}

@Composable
private fun Pictogramme(icone: ImageVector) {
    val c = MaterialTheme.colorScheme
    Box(Modifier.size(42.dp).background(c.primaryContainer, RoundedCornerShape(13.dp)), contentAlignment = Alignment.Center) {
        Icon(icone, null, Modifier.size(18.dp), tint = c.primary)
    }
}

@Composable
private fun Etiquette(t: String, grise: Boolean) {
    val c = MaterialTheme.colorScheme
    Text(t, Modifier.background(if (grise) c.surfaceVariant else c.primaryContainer, RoundedCornerShape(50))
        .padding(horizontal = 10.dp, vertical = 4.dp),
        fontSize = 12.5.sp, fontWeight = FontWeight.W700, maxLines = 1,
        color = if (grise) c.onSurfaceVariant else c.primary)
}

@Composable
private fun CarteLien(icone: ImageVector, titre: String, texte: String, etiquette: String?, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    MpCard(Modifier.fillMaxWidth(), onClick = onClick) {
        Row(Modifier.padding(horizontal = 16.dp, vertical = 15.dp), verticalAlignment = Alignment.CenterVertically) {
            Pictogramme(icone)
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                Text(titre, fontSize = 16.sp, fontWeight = FontWeight.W700)
                Text(texte, Modifier.padding(top = 2.dp), fontSize = 13.5.sp, color = c.onSurfaceVariant)
            }
            if (etiquette != null) Etiquette(etiquette, true)
            Icon(Icons.Outlined.ChevronRight, null, Modifier.padding(start = 8.dp).size(18.dp), tint = c.onSurfaceVariant)
        }
    }
}
