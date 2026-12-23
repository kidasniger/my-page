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
import kotlinx.coroutines.launch

// Ecran 13 de la maquette.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BrouillonScreen(
    api: WorkerApi, page: WorkerApi.Page, post: WorkerApi.Publication,
    onBack: () -> Unit, onModifier: () -> Unit, onValide: () -> Unit, onAnnule: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val c = MaterialTheme.colorScheme
    fun dire(t: String) = Toast.makeText(context, t, Toast.LENGTH_LONG).show()
    var envoi by remember { mutableStateOf(false) }
    var confirmer by remember { mutableStateOf(false) }
    BackHandler(onBack = onBack)

    Column(Modifier.fillMaxSize().background(c.background).safeDrawingPadding()) {
        Row(Modifier.padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(44.dp).clip(RoundedCornerShape(14.dp)).background(c.primaryContainer).clickable(onClick = onBack),
                contentAlignment = Alignment.Center
            ) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Retour", tint = c.primary) }
            Text("Brouillon", Modifier.padding(start = 8.dp), fontSize = 19.sp, fontWeight = FontWeight.W800)
        }

        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Auteur(post.ia)
                Spacer(Modifier.weight(1f))
                Text("Brouillon", fontSize = 13.sp, color = c.onSurfaceVariant)
            }
            MpCard(Modifier.fillMaxWidth()) {
                Text(post.message, Modifier.padding(16.dp), fontSize = 16.sp, lineHeight = 26.sp)
            }
            MpCard(Modifier.fillMaxWidth()) {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.Schedule, null, Modifier.size(18.dp), tint = c.primary)
                    Text(
                        "Prévu : " + affiche("EEEE d MMM", post.publishAt).removeSuffix(".") + " à " +
                            affiche("HH:mm", post.publishAt) + " (heure du Niger)",
                        Modifier.padding(start = 12.dp), fontSize = 14.5.sp
                    )
                }
            }
            Avertissement("À valider avant l'heure, sinon il ne sort pas.")

            Bouton("Valider", Icons.Outlined.Check, principal = true, actif = !envoi, charge = envoi) {
                scope.launch {
                    envoi = true
                    try {
                        api.validerPost(post.id)
                        dire(
                            if (page.botEnabled) "Brouillon validé — publication programmée"
                            else "Brouillon validé. Le bot est en pause : il ne partira pas."
                        )
                        onValide()
                    } catch (e: Exception) {
                        dire(
                            if (e.message == "erreur 404") "Impossible : l'heure est passée ou le brouillon a été retiré."
                            else "Non confirmé. Vérifie la liste avant de réessayer."
                        )
                        envoi = false
                    }
                }
            }
            Bouton("Modifier", Icons.Outlined.Edit, principal = false, actif = !envoi, charge = false) { onModifier() }

            val sombre = isSystemInDarkTheme()
            val forme = RoundedCornerShape(16.dp)
            Box(
                Modifier.fillMaxWidth().heightIn(min = 50.dp).clip(forme)
                    .background(if (sombre) Color.Transparent else c.surface)
                    .border(1.6.dp, Color(if (sombre) 0xFF5A2222 else 0xFFF1B6B6), forme)
                    .clickable(enabled = !envoi) { confirmer = true },
                contentAlignment = Alignment.Center
            ) { Text("Annuler le brouillon", color = c.error, fontSize = 16.sp, fontWeight = FontWeight.W700) }
        }
    }

    if (confirmer) ModalBottomSheet(onDismissRequest = { confirmer = false }, containerColor = c.surface) {
        Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 26.dp)) {
            Text("Annuler ce brouillon ?", fontSize = 18.sp, fontWeight = FontWeight.W800)
            Text("Le brouillon écrit par l'IA sera supprimé. Il ne sera jamais publié.",
                Modifier.padding(top = 4.dp, bottom = 14.dp), fontSize = 14.sp, lineHeight = 21.sp, color = c.onSurfaceVariant)
            BoutonFeuille("Annuler le brouillon", c.error, Color.White, !envoi) {
                scope.launch {
                    envoi = true
                    try {
                        api.annulerPost(post.id)
                        dire("Brouillon annulé")
                        onAnnule()
                    } catch (e: Exception) {
                        dire("Annulation non confirmée. Vérifie la liste.")
                        envoi = false
                        confirmer = false
                    }
                }
            }
            Spacer(Modifier.height(10.dp))
            BoutonFeuille("Le garder", c.primaryContainer, c.primary, !envoi) { confirmer = false }
        }
    }
}

// .co-warn de la maquette, clair et sombre.
@Composable
private fun Avertissement(texte: String) {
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
