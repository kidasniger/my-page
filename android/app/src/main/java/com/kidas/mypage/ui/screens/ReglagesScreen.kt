package com.kidas.mypage.ui.screens

import android.widget.Toast
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.HelpOutline
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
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
import com.kidas.mypage.ui.theme.LocalChangerSombre

// Ecran 10 de la maquette.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReglagesScreen(
    nom: String, email: String, pages: List<WorkerApi.Page>, current: WorkerApi.Page?, version: String,
    onSelect: (String) -> Unit, onPages: () -> Unit, onDeconnexion: () -> Unit
) {
    val context = LocalContext.current
    val c = MaterialTheme.colorScheme
    val sombre = isSystemInDarkTheme()
    val changerSombre = LocalChangerSombre.current
    fun bientot() = Toast.makeText(context, "Bientôt disponible.", Toast.LENGTH_SHORT).show()
    var changer by remember { mutableStateOf(false) }
    var sortir by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Column {
            Text("Réglages", fontSize = 26.sp, fontWeight = FontWeight.W800)
            Text("Ton compte et tes préférences", fontSize = 14.5.sp, color = c.onSurfaceVariant)
        }
        MpCard(Modifier.fillMaxWidth()) {
            Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(54.dp).background(c.primaryContainer, CircleShape), contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.Person, null, Modifier.size(28.dp), tint = c.primary)
                }
                Column(Modifier.weight(1f).padding(start = 12.dp)) {
                    Text(nom, fontSize = 16.5.sp, fontWeight = FontWeight.W700)
                    Text(email, Modifier.padding(top = 1.dp, bottom = 4.dp), fontSize = 14.sp, color = c.onSurfaceVariant)
                    Text("Compte Google", Modifier.background(c.primaryContainer, RoundedCornerShape(50))
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                        fontSize = 12.5.sp, fontWeight = FontWeight.W700, color = c.primary)
                }
            }
        }
        MpCard(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(horizontal = 14.dp, vertical = 4.dp)) {
                Ligne(Icons.Outlined.Public, "Page active", onClick = { if (pages.isEmpty()) onPages() else changer = true }) {
                    Valeur(current?.name ?: "Aucune")
                    Fleche()
                }
                HorizontalDivider(color = c.outlineVariant)
                Ligne(Icons.Outlined.Person, "Mes Pages", onClick = onPages) {
                    Valeur(if (pages.size > 1) "${pages.size} Pages" else "${pages.size} Page")
                    Fleche()
                }
                HorizontalDivider(color = c.outlineVariant)
                Ligne(Icons.Outlined.DarkMode, "Mode sombre") {
                    Switch(checked = sombre, onCheckedChange = changerSombre, colors = couleursInterrupteur())
                }
                HorizontalDivider(color = c.outlineVariant)
                Ligne(Icons.Outlined.Notifications, "Notifications", onClick = { bientot() }) {
                    Valeur("Bientôt")
                    Switch(checked = false, onCheckedChange = null, enabled = false)
                }
                HorizontalDivider(color = c.outlineVariant)
                Ligne(Icons.Outlined.Lock, "Confidentialité et conditions", onClick = { bientot() }) { Fleche() }
                HorizontalDivider(color = c.outlineVariant)
                Ligne(Icons.AutoMirrored.Outlined.HelpOutline, "Aide et à propos", onClick = { bientot() }) { Fleche() }
                HorizontalDivider(color = c.outlineVariant)
                Ligne(Icons.Outlined.Delete, "Supprimer mes données", danger = true, onClick = { bientot() }) { Fleche() }
            }
        }
        val forme = RoundedCornerShape(16.dp)
        Row(
            Modifier.fillMaxWidth().heightIn(min = 50.dp).clip(forme)
                .background(if (sombre) Color.Transparent else c.surface)
                .border(1.6.dp, Color(if (sombre) 0xFF5A2222 else 0xFFF1B6B6), forme)
                .clickable { sortir = true },
            horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(Icons.AutoMirrored.Outlined.Logout, null, Modifier.padding(end = 9.dp).size(18.dp), tint = c.error)
            Text("Se déconnecter", color = c.error, fontSize = 16.sp, fontWeight = FontWeight.W700)
        }
        Text("My Page — version " + version, Modifier.fillMaxWidth(), textAlign = TextAlign.Center,
            fontSize = 13.5.sp, color = c.onSurfaceVariant)
    }

    if (changer) ModalBottomSheet(onDismissRequest = { changer = false }, containerColor = c.surface) {
        Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 26.dp).verticalScroll(rememberScrollState())) {
            Text("Changer de Page", fontSize = 18.sp, fontWeight = FontWeight.W800)
            pages.forEach { p ->
                Row(
                    Modifier.fillMaxWidth().clickable { onSelect(p.pageId); changer = false }.heightIn(min = 60.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(p.name, Modifier.weight(1f), fontSize = 15.sp, fontWeight = FontWeight.W700)
                    RadioButton(selected = p.pageId == current?.pageId, onClick = { onSelect(p.pageId); changer = false })
                }
                HorizontalDivider(color = c.outlineVariant)
            }
        }
    }

    if (sortir) ModalBottomSheet(onDismissRequest = { sortir = false }, containerColor = c.surface) {
        Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 26.dp)) {
            Text("Se déconnecter ?", fontSize = 18.sp, fontWeight = FontWeight.W800)
            Text("Le bot continue de répondre en arrière-plan. Tes réglages sont conservés.",
                Modifier.padding(top = 4.dp, bottom = 14.dp), fontSize = 14.sp, lineHeight = 21.sp, color = c.onSurfaceVariant)
            BoutonFeuille("Se déconnecter", c.error, Color.White, true) { sortir = false; onDeconnexion() }
            Spacer(Modifier.height(10.dp))
            BoutonFeuille("Rester connecté", c.primaryContainer, c.primary, true) { sortir = false }
        }
    }
}

// Ligne de la liste (.lrow) : icone, libelle, puis le contenu de droite.
@Composable
private fun Ligne(
    icone: ImageVector, libelle: String, danger: Boolean = false, onClick: (() -> Unit)? = null,
    fin: @Composable RowScope.() -> Unit
) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .heightIn(min = 56.dp).padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        val fond = if (!danger) c.primaryContainer else c.error.copy(alpha = 0.12f)
        Box(Modifier.size(36.dp).background(fond, RoundedCornerShape(11.dp)), contentAlignment = Alignment.Center) {
            Icon(icone, null, Modifier.size(18.dp), tint = if (danger) c.error else c.primary)
        }
        Text(libelle, Modifier.weight(1f), fontSize = 16.sp, fontWeight = FontWeight.W600,
            color = if (danger) c.error else c.onSurface)
        fin()
    }
}

@Composable
private fun Valeur(t: String) {
    Text(t, Modifier.widthIn(max = 140.dp), fontSize = 13.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant,
        maxLines = 1, overflow = TextOverflow.Ellipsis)
}

@Composable
private fun Fleche() {
    Icon(Icons.Outlined.ChevronRight, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun couleursInterrupteur() = MaterialTheme.colorScheme.let { c ->
    SwitchDefaults.colors(
        checkedThumbColor = Color.White, checkedTrackColor = c.primary,
        uncheckedThumbColor = Color.White, uncheckedTrackColor = c.outlineVariant,
        uncheckedBorderColor = c.outlineVariant
    )
}
