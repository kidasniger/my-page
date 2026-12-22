package com.kidas.mypage.ui.screens

import android.widget.Toast
import androidx.compose.foundation.*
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
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kidas.mypage.api.WorkerApi
import com.kidas.mypage.ui.components.MpCard
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

private fun format(m: String, s: Long) = SimpleDateFormat(m, Locale.FRANCE).format(Date(s * 1000))

// "Hier · 19:00", "Il y a 3 jours · 19:00", puis la date.
private fun quand(s: Long): String {
    fun minuit(ms: Long) = Calendar.getInstance().apply {
        timeInMillis = ms
        set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
    }.timeInMillis
    val jours = Math.round((minuit(System.currentTimeMillis()) - minuit(s * 1000)) / 86400000.0).toInt()
    val h = format("HH:mm", s)
    return when {
        jours <= 0 -> "Aujourd'hui · " + h
        jours == 1 -> "Hier · " + h
        jours < 7 -> "Il y a " + jours + " jours · " + h
        else -> format("d MMM", s) + " · " + h
    }
}

// Ecran 8 de la maquette.
@Composable
fun PublicationsScreen(
    api: WorkerApi, pageId: String, reload: Boolean,
    onglet: Int, onOnglet: (Int) -> Unit
) {
    val context = LocalContext.current
    fun dire(t: String) = Toast.makeText(context, t, Toast.LENGTH_SHORT).show()
    var posts by remember(pageId) { mutableStateOf<List<WorkerApi.Publication>?>(null) }
    var erreur by remember { mutableStateOf(false) }
    val c = MaterialTheme.colorScheme

    LaunchedEffect(pageId, reload) {
        try {
            posts = api.publications().filter { it.pageId == pageId }
            erreur = false
        } catch (e: Exception) {
            erreur = true
        }
    }

    Column(Modifier.fillMaxWidth().padding(bottom = 80.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Column {
            Text("Publications", fontSize = 26.sp, fontWeight = FontWeight.W800)
            Text("Programme, valide et suis tes posts", fontSize = 14.5.sp, color = c.onSurfaceVariant)
        }
        Row(
            Modifier.fillMaxWidth().background(c.primaryContainer, RoundedCornerShape(14.dp)).padding(4.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            listOf("Programmées", "Brouillons", "Publiées").forEachIndexed { i, nom ->
                val forme = RoundedCornerShape(11.dp)
                Box(
                    Modifier.weight(1f).height(42.dp)
                        .then(if (i == onglet) Modifier.shadow(2.dp, forme) else Modifier)
                        .clip(forme)
                        .background(if (i == onglet) c.surface else Color.Transparent)
                        .clickable { onOnglet(i) },
                    contentAlignment = Alignment.Center
                ) {
                    Text(nom, fontSize = 14.5.sp, fontWeight = FontWeight.W700, maxLines = 1,
                        color = if (i == onglet) c.primary else c.onSurfaceVariant)
                }
            }
        }

        if (erreur) Text("Chargement impossible. Tire vers le bas.", color = c.error)
        val liste = posts
        if (liste == null) {
            if (!erreur) Text("…", color = c.onSurfaceVariant)
            return@Column
        }

        when (onglet) {
            0 -> {
                val prevues = liste.filter { it.statut == "pending" || it.statut == "publishing" }.sortedBy { it.publishAt }
                val ratees = liste.filter { it.statut == "error" || it.statut == "missed" }.sortedByDescending { it.publishAt }
                if (prevues.isEmpty() && ratees.isEmpty()) Vide(
                    Icons.Outlined.CalendarMonth, "Aucune publication programmée", "Crée un post et choisis « Programmer »."
                )
                (prevues + ratees).forEach { p ->
                    val ratee = p.statut == "error" || p.statut == "missed"
                    MpCard(Modifier.fillMaxWidth(), onClick = {
                        dire(if (ratee) "Ce post n'a pas été publié." else "Publication déjà programmée — elle partira à l'heure prévue")
                    }) {
                        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                format("EEE", p.publishAt).removeSuffix(".").replaceFirstChar { it.uppercase() } + "\n" +
                                    format("d MMM", p.publishAt).removeSuffix("."),
                                Modifier.widthIn(min = 60.dp).background(c.primaryContainer, RoundedCornerShape(13.dp))
                                    .padding(horizontal = 6.dp, vertical = 9.dp),
                                color = c.primary, fontSize = 12.sp, lineHeight = 16.sp,
                                fontWeight = FontWeight.W800, textAlign = TextAlign.Center
                            )
                            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                                Texte(p.message)
                                Row(Modifier.padding(top = 7.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Outlined.Schedule, null, Modifier.size(14.dp), tint = c.onSurfaceVariant)
                                    Text(format("HH:mm", p.publishAt), Modifier.padding(start = 6.dp, end = 6.dp),
                                        fontSize = 13.5.sp, color = c.onSurfaceVariant)
                                    if (ratee) Pastille("Non publié", Color(0xFFFDE8E8), Color(0xFFB91C1C))
                                    else Auteur(p.ia)
                                }
                            }
                            Chevron()
                        }
                    }
                }
            }
            1 -> {
                val brouillons = liste.filter { it.statut == "draft" }.sortedBy { it.publishAt }
                if (brouillons.isEmpty()) Vide(
                    Icons.Outlined.Edit, "Aucun brouillon", "Demande à l'IA d'écrire un post, ou crée-le toi-même."
                )
                brouillons.forEach { p ->
                    MpCard(Modifier.fillMaxWidth(), onClick = { dire("L'écran Brouillon arrive bientôt.") }) {
                        Column(Modifier.padding(16.dp)) {
                            Row {
                                Icon(Icons.Outlined.AutoAwesome, null, Modifier.padding(top = 3.dp).size(18.dp), tint = c.primary)
                                Box(Modifier.padding(start = 10.dp)) { Texte(p.message) }
                            }
                            Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                                Auteur(p.ia)
                                Text(
                                    "Prévu " + format("EEEE d MMM", p.publishAt).removeSuffix(".") + " à " + format("HH:mm", p.publishAt),
                                    Modifier.weight(1f).padding(horizontal = 8.dp), fontSize = 12.5.sp, color = c.onSurfaceVariant
                                )
                                Chevron()
                            }
                        }
                    }
                }
            }
            else -> {
                val publiees = liste.filter { it.statut == "published" }.sortedByDescending { it.publishAt }
                if (publiees.isEmpty()) Vide(
                    Icons.Outlined.Description, "Rien publié pour le moment", "Tes posts publiés apparaîtront ici."
                )
                publiees.forEach { p ->
                    MpCard(Modifier.fillMaxWidth(), onClick = { dire("Post déjà publié — à revoir sur Facebook") }) {
                        Column(Modifier.padding(16.dp)) {
                            Texte(p.message)
                            Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                                Auteur(p.ia)
                                Text(quand(p.publishAt), Modifier.padding(start = 8.dp), fontSize = 12.5.sp, color = c.onSurfaceVariant)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Texte(t: String) {
    Text(t, fontSize = 15.sp, lineHeight = 22.sp, fontWeight = FontWeight.W600, maxLines = 2, overflow = TextOverflow.Ellipsis)
}

@Composable
private fun Chevron() {
    Icon(Icons.Outlined.ChevronRight, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun Pastille(t: String, fond: Color, encre: Color) {
    Text(t, Modifier.background(fond, CircleShape).padding(horizontal = 10.dp, vertical = 4.dp),
        color = encre, fontSize = 12.5.sp, fontWeight = FontWeight.W700, maxLines = 1)
}

@Composable
private fun Auteur(ia: Boolean) {
    val c = MaterialTheme.colorScheme
    if (ia) Pastille("Écrit par l'IA", c.primaryContainer, c.primary)
    else Pastille("Écrit par moi", c.surfaceVariant, c.onSurfaceVariant)
}

@Composable
private fun Vide(icone: ImageVector, titre: String, texte: String) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 44.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(92.dp).background(c.primaryContainer, CircleShape), contentAlignment = Alignment.Center) {
            Icon(icone, null, Modifier.size(38.dp), tint = c.primary)
        }
        Text(titre, Modifier.padding(top = 16.dp, bottom = 6.dp), fontSize = 18.sp, fontWeight = FontWeight.W800, textAlign = TextAlign.Center)
        Text(texte, fontSize = 15.sp, lineHeight = 23.sp, color = c.onSurfaceVariant, textAlign = TextAlign.Center)
    }
}
