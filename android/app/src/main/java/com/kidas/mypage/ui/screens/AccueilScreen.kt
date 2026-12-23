package com.kidas.mypage.ui.screens

import android.app.Activity
import android.widget.Toast
import androidx.compose.foundation.*
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import com.kidas.mypage.api.WorkerApi
import com.kidas.mypage.ui.components.MpCard
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val Voile = Color.White.copy(alpha = 0.17f)

// Ecran 6 de la maquette.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AccueilScreen(
    prenom: String,
    pages: List<WorkerApi.Page>,
    current: WorkerApi.Page?,
    stats: WorkerApi.Accueil?,
    saving: Boolean,
    botError: String?,
    onSelect: (String) -> Unit,
    onBot: (Boolean) -> Unit,
    onTab: (Int) -> Unit,
    onNouveau: () -> Unit,
    onConnect: () -> Unit
) {
    val context = LocalContext.current
    fun dire(t: String) = Toast.makeText(context, t, Toast.LENGTH_SHORT).show()
    var feuille by remember { mutableStateOf(false) }
    var alerteFermee by remember(current?.pageId, stats?.pausedUntil) { mutableStateOf(false) }
    val couleurs = MaterialTheme.colorScheme

    // Icones blanches sur l'en-tete bleu, puis retour au theme en quittant.
    val view = LocalView.current
    val sombre = isSystemInDarkTheme()
    DisposableEffect(sombre) {
        val barres = WindowCompat.getInsetsController((view.context as Activity).window, view)
        barres.isAppearanceLightStatusBars = false
        onDispose { barres.isAppearanceLightStatusBars = !sombre }
    }

    Column(Modifier.fillMaxWidth().padding(bottom = 20.dp)) {
        Column(
            Modifier.fillMaxWidth()
                .clip(RoundedCornerShape(bottomStart = 30.dp, bottomEnd = 30.dp))
                .background(Brush.linearGradient(listOf(Color(0xFF0A66FF), Color(0xFF00A0FF))))
                .statusBarsPadding()
                .padding(start = 18.dp, end = 18.dp, top = 14.dp, bottom = 20.dp)
        ) {
            Text("Bonjour $prenom".trim(), color = Color.White.copy(alpha = 0.85f), fontSize = 13.5.sp, fontWeight = FontWeight.W600)
            Spacer(Modifier.height(8.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Row(
                    Modifier.weight(1f).clip(CircleShape).background(Voile)
                        .clickable { feuille = true }.padding(start = 7.dp, end = 16.dp, top = 6.dp, bottom = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    PageIcon(current?.picture.orEmpty(), current?.name ?: "?", 36.dp, RoundedCornerShape(12.dp))
                    Text(
                        current?.name ?: "Aucune Page", Modifier.weight(1f).padding(horizontal = 10.dp),
                        color = Color.White, fontSize = 16.5.sp, fontWeight = FontWeight.W800,
                        maxLines = 1, overflow = TextOverflow.Ellipsis
                    )
                    Icon(Icons.Outlined.KeyboardArrowDown, null, tint = Color.White)
                }
                Spacer(Modifier.width(10.dp))
                Box(
                    Modifier.size(44.dp).clip(RoundedCornerShape(14.dp)).background(Voile)
                        .clickable { dire("Les notifications ne sont pas encore disponibles.") },
                    contentAlignment = Alignment.Center
                ) { Icon(Icons.Outlined.Notifications, "Notifications", tint = Color.White) }
            }
        }

        Column(Modifier.padding(start = 16.dp, end = 16.dp, top = 14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (current == null) {
                Button(onClick = onConnect, Modifier.fillMaxWidth()) { Text("Connecter une Page") }
                return@Column
            }
            val reste = (stats?.pausedUntil ?: 0L) - System.currentTimeMillis() / 1000
            if (reste > 0 && !alerteFermee) {
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color(0xFFFFF7E8))
                        .border(1.dp, Color(0xFFF5E2B8), RoundedCornerShape(16.dp)).padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Outlined.WarningAmber, null, Modifier.size(18.dp), tint = Color(0xFFF59E0B))
                    Text(
                        "Facebook ralentit la Page. Reprise dans ${(reste + 59) / 60} min.",
                        Modifier.weight(1f).padding(horizontal = 10.dp), color = Color(0xFF8A5600), fontSize = 14.sp
                    )
                    Icon(Icons.Outlined.Close, "Fermer", Modifier.size(20.dp).clickable { alerteFermee = true }, tint = Color(0xFF8A5600))
                }
            }

            MpCard(Modifier.fillMaxWidth()) {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Vignette(Icons.Outlined.SmartToy, current.botEnabled)
                    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                        Text(if (current.botEnabled) "Le bot répond" else "Le bot est en pause", fontSize = 16.5.sp, fontWeight = FontWeight.W700)
                        Text(
                            if (current.botEnabled) "L'IA répond aux commentaires et aux messages." else "L'appli n'envoie rien en ce moment.",
                            fontSize = 13.5.sp, lineHeight = 19.sp, color = couleurs.onSurfaceVariant
                        )
                    }
                    Switch(
                        checked = current.botEnabled, enabled = !saving, onCheckedChange = onBot,
                        colors = SwitchDefaults.colors(
                            uncheckedThumbColor = Color.White,
                            uncheckedTrackColor = couleurs.surfaceVariant,
                            uncheckedBorderColor = couleurs.surfaceVariant
                        )
                    )
                }
            }
            botError?.let { Text(it, color = couleurs.error) }

            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                listOf(
                    Triple(stats?.replies, "Réponses aujourd'hui", 0),
                    Triple(stats?.aTraiter, "À traiter", 1),
                    Triple(stats?.posts?.size, "Posts à venir", 2)
                ).forEach { (valeur, nom, cible) ->
                    MpCard(
                        Modifier.weight(1f),
                        onClick = { if (cible == 0) dire("${valeur ?: 0} réponses envoyées aujourd'hui") else onTab(cible) }
                    ) {
                        Column(Modifier.padding(horizontal = 12.dp, vertical = 13.dp)) {
                            Text(valeur?.toString() ?: "–", fontSize = 22.sp, fontWeight = FontWeight.W800)
                            Text(nom, fontSize = 12.sp, lineHeight = 15.sp, fontWeight = FontWeight.W600, color = couleurs.onSurfaceVariant, minLines = 2)
                        }
                    }
                }
            }

            MpCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Prochaines publications", Modifier.weight(1f), fontSize = 16.sp, fontWeight = FontWeight.W700)
                        TextButton(onClick = { onTab(2) }) { Text("Tout voir", fontWeight = FontWeight.W700) }
                    }
                    val posts = stats?.posts
                    if (posts.isNullOrEmpty()) Text(
                        if (posts == null) "Chargement impossible ou en cours." else "Aucune publication prévue.",
                        Modifier.padding(bottom = 10.dp), color = couleurs.onSurfaceVariant
                    )
                    posts?.take(2)?.forEach { p ->
                        val date = Date(p.publishAt * 1000)
                        fun f(m: String) = SimpleDateFormat(m, Locale.FRANCE).format(date)
                        HorizontalDivider()
                        Row(Modifier.fillMaxWidth().clickable { onTab(2) }.padding(vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                f("EEE").removeSuffix(".").replaceFirstChar { it.uppercase() } + "\n" + f("d MMM").removeSuffix("."),
                                Modifier.widthIn(min = 54.dp).background(couleurs.primaryContainer, RoundedCornerShape(13.dp)).padding(6.dp),
                                color = couleurs.primary, fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.W800,
                                textAlign = androidx.compose.ui.text.style.TextAlign.Center
                            )
                            Column(Modifier.padding(start = 12.dp)) {
                                Text(p.message, fontSize = 14.5.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                Text(f("HH:mm") + if (p.ia) " · Écrit par l'IA" else " · Écrit par moi", fontSize = 13.5.sp, color = couleurs.onSurfaceVariant)
                            }
                        }
                    }
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Raccourci(Icons.Outlined.Add, "Nouvelle publication", Modifier.weight(1f)) { onNouveau() }
                Raccourci(Icons.Outlined.Sell, "Ajouter une règle", Modifier.weight(1f)) { onTab(3) }
            }
        }
    }

    if (feuille) ModalBottomSheet(onDismissRequest = { feuille = false }) {
        Column(Modifier.padding(start = 20.dp, end = 20.dp, bottom = 24.dp)) {
            Text("Changer de Page", fontSize = 19.sp, fontWeight = FontWeight.W800)
            Text("L'appli agira sur la Page que tu choisis.", color = couleurs.onSurfaceVariant)
            Spacer(Modifier.height(10.dp))
            pages.forEach { p ->
                Row(
                    Modifier.fillMaxWidth().clickable { onSelect(p.pageId); feuille = false }.padding(vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    PageIcon(p.picture, p.name)
                    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                        Text(p.name, fontSize = 15.5.sp, fontWeight = FontWeight.W700)
                        Text(if (p.botEnabled) "Bot actif" else "En pause", fontSize = 13.5.sp, color = couleurs.onSurfaceVariant)
                    }
                    RadioButton(selected = p.pageId == current?.pageId, onClick = null)
                }
            }
            TextButton(onClick = { feuille = false; onConnect() }) { Text("Ajouter une Page") }
        }
    }
}

@Composable
private fun Vignette(icone: ImageVector, active: Boolean = true) {
    val c = MaterialTheme.colorScheme
    Box(
        Modifier.size(42.dp).background(if (active) c.primaryContainer else c.surfaceVariant, RoundedCornerShape(13.dp)),
        contentAlignment = Alignment.Center
    ) { Icon(icone, null, tint = if (active) c.primary else c.onSurfaceVariant) }
}

@Composable
private fun Raccourci(icone: ImageVector, titre: String, modifier: Modifier, onClick: () -> Unit) {
    MpCard(modifier, onClick = onClick) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
            Vignette(icone)
            Text(titre, fontSize = 14.5.sp, fontWeight = FontWeight.W700, maxLines = 1)
        }
    }
}
