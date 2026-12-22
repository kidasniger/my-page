package com.kidas.mypage.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// .card de la maquette : bord fin, rayon 20, ombre legere.
@Composable
fun MpCard(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    val forme = RoundedCornerShape(20.dp)
    Column(
        modifier = modifier
            .shadow(2.dp, forme)
            .clip(forme)
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, forme)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier),
        content = content
    )
}

// .fab de la maquette : carre arrondi en degrade.
@Composable
fun BoutonNouveau(onClick: () -> Unit) {
    val forme = RoundedCornerShape(20.dp)
    Box(
        Modifier.size(58.dp).shadow(8.dp, forme).clip(forme)
            .background(Brush.linearGradient(listOf(Color(0xFF0A66FF), Color(0xFF00A0FF))))
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) { Icon(Icons.Outlined.Add, "Nouvelle publication", Modifier.size(26.dp), tint = Color.White) }
}

// .tabbar de la maquette : point bleu sous l'onglet actif, badge sur A traiter.
@Composable
fun BarreDuBas(
    onglets: List<Pair<String, ImageVector>>,
    actif: Int,
    aTraiter: Int,
    onChoisir: (Int) -> Unit
) {
    Column(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface)) {
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        Row(Modifier.navigationBarsPadding().height(76.dp).padding(horizontal = 4.dp)) {
            onglets.forEachIndexed { i, (nom, icone) ->
                val couleur = if (i == actif) MaterialTheme.colorScheme.primary
                    else MaterialTheme.colorScheme.onSurfaceVariant
                Column(
                    Modifier.weight(1f).fillMaxHeight().clickable { onChoisir(i) },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center
                ) {
                    Box {
                        Icon(icone, contentDescription = null, tint = couleur)
                        if (i == 1 && aTraiter > 0) {
                            Box(
                                Modifier.align(Alignment.TopEnd).offset(x = 10.dp, y = (-6).dp)
                                    .defaultMinSize(minWidth = 17.dp, minHeight = 17.dp)
                                    .background(MaterialTheme.colorScheme.error, CircleShape),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(aTraiter.toString(), color = Color.White, fontSize = 10.sp,
                                    lineHeight = 12.sp, fontWeight = FontWeight.W800)
                            }
                        }
                    }
                    Text(nom, color = couleur, fontSize = 11.sp, fontWeight = FontWeight.W700, maxLines = 1)
                    Spacer(Modifier.height(3.dp))
                    Box(Modifier.size(5.dp).background(if (i == actif) couleur else Color.Transparent, CircleShape))
                }
            }
        }
    }
}
