package com.kidas.mypage.ui.screens

import android.app.DatePickerDialog
import android.app.TimePickerDialog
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kidas.mypage.api.WorkerApi
import com.kidas.mypage.ui.components.MpCard
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlinx.coroutines.launch

// Heure du Niger, comme le dit la maquette.
private val NIGER: TimeZone = TimeZone.getTimeZone("Africa/Niamey")

private fun calendrier(s: Long): Calendar = Calendar.getInstance(NIGER).apply { timeInMillis = s * 1000 }

internal fun affiche(m: String, s: Long): String =
    SimpleDateFormat(m, Locale.FRANCE).apply { timeZone = NIGER }.format(Date(s * 1000))

// Creneau propose : le prochain 19:00.
private fun prochain19h(): Long {
    val c = Calendar.getInstance(NIGER)
    c.set(Calendar.HOUR_OF_DAY, 19); c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0)
    if (c.timeInMillis <= System.currentTimeMillis() + 60_000) c.add(Calendar.DAY_OF_MONTH, 1)
    return c.timeInMillis / 1000
}

// Ecran 12 de la maquette.
@Composable
fun NouvellePublicationScreen(
    api: WorkerApi, page: WorkerApi.Page, onBack: () -> Unit, onDone: () -> Unit,
    post: WorkerApi.Publication? = null
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val c = MaterialTheme.colorScheme
    fun dire(t: String) = Toast.makeText(context, t, Toast.LENGTH_LONG).show()

    var texte by rememberSaveable { mutableStateOf(post?.message ?: "") }
    var programmer by rememberSaveable { mutableStateOf(post != null) }
    var quand by rememberSaveable { mutableStateOf(post?.publishAt ?: prochain19h()) }
    var ecrit by remember { mutableStateOf(false) }
    var envoi by remember { mutableStateOf(false) }
    var pause by remember { mutableStateOf(0L) }
    BackHandler(onBack = onBack)

    LaunchedEffect(page.pageId) {
        pause = runCatching { api.pauseFacebook(page.pageId) }.getOrDefault(0L)
    }

    fun choisirDate() {
        val k = calendrier(quand)
        val d = DatePickerDialog(context, { _, a, m, j ->
            quand = calendrier(quand).apply { set(a, m, j) }.timeInMillis / 1000
        }, k.get(Calendar.YEAR), k.get(Calendar.MONTH), k.get(Calendar.DAY_OF_MONTH))
        d.datePicker.minDate = System.currentTimeMillis() - 1000
        d.datePicker.maxDate = System.currentTimeMillis() + 89L * 86_400_000
        d.show()
    }

    fun choisirHeure() {
        val k = calendrier(quand)
        TimePickerDialog(context, { _, h, min ->
            quand = calendrier(quand).apply { set(Calendar.HOUR_OF_DAY, h); set(Calendar.MINUTE, min) }.timeInMillis / 1000
        }, k.get(Calendar.HOUR_OF_DAY), k.get(Calendar.MINUTE), true).show()
    }

    fun demander() {
        scope.launch {
            ecrit = true
            try {
                texte = api.aidePost(page.pageId, texte).take(5000)
                dire("Voici une proposition — modifie-la si tu veux")
            } catch (e: Exception) {
                dire(
                    when (e.message) {
                        "no_context" -> "Écris d'abord une idée, ou ajoute des sujets à l'IA."
                        "refus" -> "L'IA n'a pas trouvé de texte correct. Réessaie."
                        else -> "L'IA ne répond pas. Réessaie plus tard."
                    }
                )
            }
            ecrit = false
        }
    }

    fun enregistrer() {
        val message = texte.trim()
        val maintenant = System.currentTimeMillis() / 1000
        if (message.isEmpty()) return dire("Écris d'abord ton texte")
        if (programmer && quand <= maintenant) return dire("Choisis une heure à venir.")
        scope.launch {
            envoi = true
            if (post != null) {
                try {
                    api.modifierPost(post.id, message, quand)
                    dire(if (post.statut == "draft") "Brouillon modifié" else "Publication modifiée")
                    onDone()
                } catch (e: Exception) {
                    dire(
                        if (e.message == "erreur 404") "Ce post est déjà parti ou annulé."
                        else "Non confirmé. Vérifie la liste avant de réessayer."
                    )
                    envoi = false
                }
                return@launch
            }
            try {
                api.creerPost(page.pageId, message, if (programmer) quand else maintenant)
                dire(
                    when {
                        !page.botEnabled -> "Post enregistré. Le bot est en pause : il n'est pas parti."
                        programmer -> "Publication programmée"
                        else -> "Post enregistré : il part dans environ une minute"
                    }
                )
                onDone()
            } catch (e: Exception) {
                dire("Non confirmé. Regarde dans Programmées avant de réessayer.")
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
            Text(
                when {
                    post == null -> "Nouvelle publication"
                    post.statut == "draft" -> "Modifier le brouillon"
                    else -> "Modifier la publication"
                }, Modifier.padding(start = 8.dp), fontSize = 19.sp, fontWeight = FontWeight.W800, maxLines = 1)
        }

        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Column {
                OutlinedTextField(
                    value = texte,
                    onValueChange = { texte = it.take(5000) },
                    enabled = !ecrit && !envoi,
                    placeholder = { Text("Écris ton post ici…", fontSize = 16.sp) },
                    textStyle = LocalTextStyle.current.copy(fontSize = 16.sp, lineHeight = 25.sp),
                    shape = RoundedCornerShape(14.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedContainerColor = c.surface, unfocusedContainerColor = c.surface, disabledContainerColor = c.surface,
                        focusedBorderColor = c.primary, unfocusedBorderColor = c.outlineVariant, disabledBorderColor = c.outlineVariant
                    ),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 132.dp)
                )
                Text("${texte.length}/5000", Modifier.fillMaxWidth().padding(top = 5.dp),
                    fontSize = 13.sp, color = c.onSurfaceVariant, textAlign = TextAlign.End)
            }

            if (post == null) Row(
                Modifier.fillMaxWidth().background(c.primaryContainer, RoundedCornerShape(14.dp)).padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                listOf("Publier maintenant", "Programmer").forEachIndexed { i, nom ->
                    val actif = programmer == (i == 1)
                    Box(
                        Modifier.weight(1f).height(42.dp).clip(RoundedCornerShape(11.dp))
                            .background(if (actif) c.surface else Color.Transparent)
                            .clickable { programmer = i == 1 },
                        contentAlignment = Alignment.Center
                    ) {
                        Text(nom, fontSize = 14.5.sp, fontWeight = FontWeight.W700, maxLines = 1,
                            color = if (actif) c.primary else c.onSurfaceVariant)
                    }
                }
            }

            if (programmer) MpCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Champ("Date", affiche("dd/MM/yyyy", quand), Modifier.weight(1f)) { choisirDate() }
                        Champ("Heure", affiche("HH:mm", quand), Modifier.weight(1f)) { choisirHeure() }
                    }
                    Text("Heure du Niger (UTC+1). Le créneau habituel est 19:00, quand ta clientèle est en ligne.",
                        fontSize = 13.sp, lineHeight = 19.sp, color = c.onSurfaceVariant)
                }
            } else Text("Le post part environ une minute après.", fontSize = 13.sp, color = c.onSurfaceVariant)

            if (!page.botEnabled) Alerte(
                "Le bot de cette Page est en pause : rien ne partira tant qu'il n'est pas réactivé. " +
                    "S'il reprend plus de 6 h après l'heure prévue, le post est abandonné."
            )
            val fin = pause
            if (page.botEnabled && fin > System.currentTimeMillis() / 1000) Alerte(
                "Facebook ralentit la Page : aucun post ne part avant " + affiche("HH:mm", fin) + " (heure du Niger)."
            )

            Bouton(
                if (ecrit) "L'IA écrit…" else "Demander à l'IA de m'aider", Icons.Outlined.AutoAwesome,
                principal = false, actif = !ecrit && !envoi, charge = ecrit
            ) { demander() }

            MpCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(14.dp)) {
                    Row(Modifier.padding(bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            Modifier.size(36.dp).background(c.primaryContainer, RoundedCornerShape(11.dp)),
                            contentAlignment = Alignment.Center
                        ) { Icon(Icons.Outlined.Image, null, Modifier.size(18.dp), tint = c.primary) }
                        Column(Modifier.padding(start = 12.dp)) {
                            Text(page.name, fontSize = 15.sp, fontWeight = FontWeight.W700)
                            Text("Aperçu du post", fontSize = 12.5.sp, color = c.onSurfaceVariant)
                        }
                    }
                    if (ecrit) listOf(1f, 0.85f, 0.6f).forEach {
                        Box(Modifier.padding(vertical = 4.dp).fillMaxWidth(it).height(13.dp)
                            .background(c.surfaceVariant, RoundedCornerShape(10.dp)))
                    } else Text(
                        texte.ifEmpty { "Ton texte apparaîtra ici." }, fontSize = 15.sp, lineHeight = 23.sp,
                        color = if (texte.isEmpty()) c.onSurfaceVariant else c.onSurface
                    )
                }
            }

            Bouton(
                if (post != null) "Enregistrer" else if (programmer) "Programmer" else "Publier", null,
                principal = true, actif = !ecrit && !envoi, charge = envoi
            ) { enregistrer() }
        }
    }
}

@Composable
private fun Champ(nom: String, valeur: String, modifier: Modifier, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val forme = RoundedCornerShape(14.dp)
    Column(modifier) {
        Text(nom, Modifier.padding(bottom = 7.dp), fontSize = 14.sp, fontWeight = FontWeight.W700)
        Box(
            Modifier.fillMaxWidth().height(50.dp).clip(forme).background(c.surface)
                .border(1.6.dp, c.outlineVariant, forme).clickable(onClick = onClick).padding(horizontal = 14.dp),
            contentAlignment = Alignment.CenterStart
        ) { Text(valeur, fontSize = 16.sp) }
    }
}

// .co-warn de la maquette, clair et sombre.
@Composable
private fun Alerte(texte: String) {
    val sombre = isSystemInDarkTheme()
    val forme = RoundedCornerShape(16.dp)
    Row(
        Modifier.fillMaxWidth().background(Color(if (sombre) 0xFF2E230C else 0xFFFFF7E8), forme)
            .border(1.dp, Color(if (sombre) 0xFF4A3A10 else 0xFFF5E2B8), forme).padding(14.dp)
    ) {
        Icon(Icons.Outlined.WarningAmber, null, Modifier.padding(end = 10.dp).size(18.dp), tint = Color(0xFFF59E0B))
        Text(texte, fontSize = 14.sp, lineHeight = 21.sp, color = Color(if (sombre) 0xFFFCD34D else 0xFF8A5600))
    }
}

// .btn-pri (degrade) et .btn-ghost de la maquette.
@Composable
internal fun Bouton(texte: String, icone: ImageVector?, principal: Boolean, actif: Boolean, charge: Boolean, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val encre = if (principal) Color.White else c.primary
    val fond = if (principal) Brush.linearGradient(listOf(Color(0xFF0A66FF), Color(0xFF00A0FF)))
        else Brush.linearGradient(listOf(c.primaryContainer, c.primaryContainer))
    Row(
        Modifier.fillMaxWidth().heightIn(min = 50.dp).clip(RoundedCornerShape(16.dp)).background(fond)
            .clickable(enabled = actif, onClick = onClick).padding(horizontal = 16.dp),
        horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically
    ) {
        if (charge) CircularProgressIndicator(Modifier.padding(end = 9.dp).size(20.dp), color = encre, strokeWidth = 2.5.dp)
        else if (icone != null) Icon(icone, null, Modifier.padding(end = 9.dp).size(18.dp), tint = encre)
        Text(texte, color = encre, fontSize = 16.sp, fontWeight = FontWeight.W700)
    }
}
