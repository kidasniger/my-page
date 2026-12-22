package com.kidas.mypage.ui.screens

import android.content.Context
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kidas.mypage.R
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val Degrade = Brush.linearGradient(listOf(Color(0xFF0A66FF), Color(0xFF00A0FF)))

private val Pages = listOf(
    Triple(R.drawable.intro_1, "Des réponses automatiques", "L'IA répond aux commentaires et aux messages de ta Page, même la nuit et le week-end."),
    Triple(R.drawable.intro_2, "Des posts écrits pour toi", "L'IA propose des posts, tu les valides avant de publier. Ou tout part tout seul, comme tu préfères."),
    Triple(R.drawable.intro_3, "Tu gardes le contrôle", "Un seul geste pour tout mettre en pause. L'appli n'agit que sur la Page que tu choisis.")
)

// Ecrans 1 et 2 de la maquette : splash, puis presentation au premier lancement.
@Composable
fun Intro(content: @Composable () -> Unit) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("mypage", Context.MODE_PRIVATE) }
    var splash by rememberSaveable { mutableStateOf(true) }
    var vue by remember { mutableStateOf(prefs.getBoolean("intro_vue", false)) }
    if (splash) {
        Splash { splash = false }
    } else if (!vue) {
        Presentation {
            prefs.edit().putBoolean("intro_vue", true).apply()
            vue = true
        }
    } else {
        content()
    }
}

@Composable
private fun Splash(onDone: () -> Unit) {
    val pop = remember { Animatable(0.6f) }
    LaunchedEffect(Unit) {
        pop.animateTo(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessLow))
    }
    LaunchedEffect(Unit) {
        delay(1800L)
        onDone()
    }
    Column(
        modifier = Modifier.fillMaxSize().background(Degrade),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Image(
            painterResource(R.drawable.logo_mypage), contentDescription = "Logo My Page",
            modifier = Modifier.size(132.dp).graphicsLayer { scaleX = pop.value; scaleY = pop.value }
        )
        Spacer(Modifier.height(22.dp))
        Text("My Page", color = Color.White, fontSize = 34.sp, fontWeight = FontWeight.W800)
        Spacer(Modifier.height(8.dp))
        Text("Ta Page répond, même quand tu dors", color = Color.White, fontSize = 16.sp)
    }
}

@Composable
private fun Presentation(onDone: () -> Unit) {
    val pager = rememberPagerState { Pages.size }
    val scope = rememberCoroutineScope()
    Surface(color = MaterialTheme.colorScheme.background) {
        Column(modifier = Modifier.fillMaxSize().safeDrawingPadding()) {
            Box(Modifier.fillMaxWidth().padding(horizontal = 12.dp), contentAlignment = Alignment.CenterEnd) {
                TextButton(onClick = onDone) { Text("Passer", fontWeight = FontWeight.W700) }
            }
            HorizontalPager(state = pager, modifier = Modifier.weight(1f)) { i ->
                val (image, titre, texte) = Pages[i]
                Column(
                    modifier = Modifier.fillMaxSize().padding(horizontal = 30.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center
                ) {
                    Image(painterResource(image), contentDescription = null, modifier = Modifier.fillMaxWidth().aspectRatio(4f / 3f))
                    Spacer(Modifier.height(28.dp))
                    Text(titre, fontSize = 24.sp, fontWeight = FontWeight.W800, textAlign = TextAlign.Center)
                    Spacer(Modifier.height(12.dp))
                    Text(texte, fontSize = 16.sp, lineHeight = 24.sp, textAlign = TextAlign.Center, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Row(Modifier.align(Alignment.CenterHorizontally), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                repeat(Pages.size) { i ->
                    val actif = i == pager.currentPage
                    Box(
                        Modifier.size(width = if (actif) 22.dp else 8.dp, height = 8.dp).clip(CircleShape)
                            .background(if (actif) Color(0xFF0A66FF) else MaterialTheme.colorScheme.outlineVariant)
                    )
                }
            }
            Box(
                Modifier.padding(24.dp).fillMaxWidth().height(52.dp).clip(RoundedCornerShape(16.dp)).background(Degrade),
                contentAlignment = Alignment.Center
            ) {
                TextButton(
                    modifier = Modifier.fillMaxSize(),
                    onClick = {
                        if (pager.currentPage == Pages.lastIndex) onDone()
                        else scope.launch { pager.animateScrollToPage(pager.currentPage + 1) }
                    }
                ) {
                    Text(
                        if (pager.currentPage == Pages.lastIndex) "Commencer" else "Suivant",
                        color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.W700
                    )
                }
            }
        }
    }
}
