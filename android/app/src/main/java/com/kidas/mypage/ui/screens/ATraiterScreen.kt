package com.kidas.mypage.ui.screens

import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kidas.mypage.api.WorkerApi
import com.kidas.mypage.ui.components.MpCard
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlinx.coroutines.launch

private fun heure(s: Long): String {
    fun f(m: String, d: Date) = SimpleDateFormat(m, Locale.FRANCE).format(d)
    val d = Date(s * 1000)
    return if (f("yyyyMMdd", d) == f("yyyyMMdd", Date())) f("HH:mm", d) else f("d MMM", d)
}

private fun genre(i: WorkerApi.Item) = if (i.message) "Message" else "Commentaire"

@Composable
private fun Etiquette(mot: String) {
    Text(
        if (mot.isBlank()) "mot interdit" else "mot interdit « $mot »",
        Modifier.background(Color(0xFFFDECEC), CircleShape).padding(horizontal = 10.dp, vertical = 3.dp),
        color = Color(0xFFB91C1C), fontSize = 12.5.sp, fontWeight = FontWeight.W700
    )
}

// Ecran 7 : liste, glisser vers la gauche pour marquer traite.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ATraiterScreen(
    api: WorkerApi, pageId: String, reload: Boolean,
    onCount: (Int) -> Unit, onOpen: (WorkerApi.Item) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var items by remember(pageId) { mutableStateOf<List<WorkerApi.Item>?>(null) }
    var erreur by remember { mutableStateOf(false) }
    var essai by remember { mutableStateOf(0) }
    val c = MaterialTheme.colorScheme

    LaunchedEffect(pageId, reload, essai) {
        try {
            items = api.aTraiter().filter { it.pageId == pageId }
            erreur = false
            onCount(items!!.size)
        } catch (e: Exception) {
            erreur = true
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        val liste = items
        Column {
            Text("À traiter", fontSize = 26.sp, fontWeight = FontWeight.W800)
            Text(
                when {
                    erreur -> "Chargement impossible. Tire vers le bas."
                    liste == null -> "…"
                    liste.isEmpty() -> "Rien pour le moment"
                    liste.size == 1 -> "1 élément attend ta décision"
                    else -> "${liste.size} éléments attendent ta décision"
                },
                fontSize = 14.5.sp, color = c.onSurfaceVariant
            )
        }
        if (liste != null && liste.isEmpty()) {
            Column(Modifier.fillMaxWidth().padding(top = 60.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Icon(Icons.Outlined.Check, null, Modifier.size(40.dp), tint = c.primary)
                Text("Rien à traiter, bravo !", fontSize = 18.sp, fontWeight = FontWeight.W800)
                Text("L'IA a géré les commentaires et les messages.", color = c.onSurfaceVariant)
            }
        }
        liste?.forEach { item ->
            key(item.id, essai) {
                val state = rememberSwipeToDismissBoxState()
                LaunchedEffect(state.currentValue) {
                    if (state.currentValue == SwipeToDismissBoxValue.EndToStart) scope.launch {
                        try {
                            api.traiter(item.id)
                            Toast.makeText(context, "Marqué comme traité", Toast.LENGTH_SHORT).show()
                        } catch (e: Exception) {
                            Toast.makeText(context, "Non enregistré. Réessaie.", Toast.LENGTH_SHORT).show()
                        }
                        essai++
                    }
                }
                SwipeToDismissBox(
                    state = state,
                    enableDismissFromStartToEnd = false,
                    backgroundContent = {
                        Box(
                            Modifier.fillMaxSize().clip(RoundedCornerShape(20.dp)).background(Color(0xFF16A34A)).padding(end = 18.dp),
                            contentAlignment = Alignment.CenterEnd
                        ) { Text("Traité", color = Color.White, fontWeight = FontWeight.W800) }
                    }
                ) {
                    MpCard(Modifier.fillMaxWidth(), onClick = { onOpen(item) }) {
                        Row(Modifier.padding(14.dp)) {
                            Box(
                                Modifier.size(42.dp).background(c.primaryContainer, RoundedCornerShape(13.dp)),
                                contentAlignment = Alignment.Center
                            ) { Icon(if (item.message) Icons.Outlined.ChatBubbleOutline else Icons.Outlined.ModeComment, null, tint = c.primary) }
                            Column(Modifier.padding(start = 12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Row {
                                    Text(item.auteur.ifBlank { genre(item) }, Modifier.weight(1f), fontWeight = FontWeight.W700)
                                    Text(heure(item.date), fontSize = 13.sp, color = c.onSurfaceVariant)
                                }
                                Text(item.texte, fontSize = 15.sp, lineHeight = 22.sp)
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Etiquette(item.mot)
                                    Text(genre(item), Modifier.padding(start = 8.dp), fontSize = 13.sp, color = c.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

// Ecran 11 : detail.
@Composable
fun DetailScreen(api: WorkerApi, item: WorkerApi.Item, onBack: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    val c = MaterialTheme.colorScheme
    BackHandler(onBack = onBack)

    Column(
        Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(44.dp).clip(RoundedCornerShape(14.dp)).background(c.primaryContainer).clickable(onClick = onBack),
                contentAlignment = Alignment.Center
            ) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Retour", tint = c.primary) }
            Text("${genre(item)} à traiter", Modifier.padding(start = 10.dp), fontSize = 19.sp, fontWeight = FontWeight.W800)
        }
        MpCard(Modifier.fillMaxWidth()) {
            Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(46.dp).background(c.primary, CircleShape), contentAlignment = Alignment.Center) {
                    if (item.auteur.isBlank()) Icon(Icons.Outlined.Person, null, tint = Color.White)
                    else Text(item.auteur.take(1).uppercase(), color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.W800)
                }
                Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                    Text(item.auteur.ifBlank { "Auteur inconnu" }, fontSize = 16.sp, fontWeight = FontWeight.W700)
                    Text(heure(item.date) + " · " + if (item.message) "Message privé" else "Commentaire", fontSize = 13.5.sp, color = c.onSurfaceVariant)
                }
                Etiquette(item.mot)
            }
        }
        MpCard(Modifier.fillMaxWidth()) { Text(item.texte, Modifier.padding(16.dp), fontSize = 16.sp, lineHeight = 25.sp) }
        if (item.publication.isNotBlank()) MpCard(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text("Publication concernée", fontSize = 13.5.sp, color = c.onSurfaceVariant)
                Text(item.publication, fontSize = 14.5.sp, fontWeight = FontWeight.W700)
            }
        }
        Row(Modifier.fillMaxWidth().background(Color(0xFFFFF7E8), RoundedCornerShape(16.dp)).padding(14.dp)) {
        Icon(Icons.Outlined.WarningAmber, null, Modifier.padding(end = 10.dp).size(18.dp), tint = Color(0xFFF59E0B))
        Text(
            "Mis de côté automatiquement : ce texte contient " +
                (if (item.mot.isBlank()) "un mot interdit" else "le mot interdit « ${item.mot} »") + ". L'IA n'y a pas répondu.",
            color = Color(0xFF8A5600), fontSize = 14.sp
        )
        }
        Button(
            enabled = !busy, modifier = Modifier.fillMaxWidth().height(50.dp), shape = RoundedCornerShape(16.dp),
            onClick = {
                scope.launch {
                    busy = true
                    try {
                        api.traiter(item.id)
                        onBack()
                    } catch (e: Exception) {
                        Toast.makeText(context, "Non enregistré. Réessaie.", Toast.LENGTH_SHORT).show()
                        busy = false
                    }
                }
            }
        ) {
            Icon(Icons.Outlined.Check, null, Modifier.padding(end = 9.dp).size(18.dp))
            Text("Marquer comme traité", fontWeight = FontWeight.W700)
        }
        FilledTonalButton(
            modifier = Modifier.fillMaxWidth().height(50.dp), shape = RoundedCornerShape(16.dp),
            onClick = {
                val url = if (item.message) "https://business.facebook.com/latest/inbox" else "https://www.facebook.com/" + item.itemId
                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            }
        ) {
            Icon(Icons.Outlined.OpenInNew, null, Modifier.padding(end = 9.dp).size(18.dp))
            Text("Voir sur Facebook", fontWeight = FontWeight.W700)
        }
    }
}
