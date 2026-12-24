package com.kidas.mypage.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

// Couleurs de la maquette (variables CSS).
val MyPageBlue = Color(0xFF0A66FF)
val MyPageSuccess = Color(0xFF16A34A)

// Change et memorise le choix "Mode sombre" (fourni par MainActivity).
val LocalChangerSombre = staticCompositionLocalOf<(Boolean) -> Unit> { {} }

@Composable
fun MyPageTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    val ink = Color(if (darkTheme) 0xFFEDF3FB else 0xFF0F1A2B)
    val sub = Color(if (darkTheme) 0xFF9AA8BF else 0xFF5B6B82)
    val bg = Color(if (darkTheme) 0xFF0B1424 else 0xFFF6F9FE)
    val card = Color(if (darkTheme) 0xFF131F33 else 0xFFFFFFFF)
    val line = Color(if (darkTheme) 0xFF223047 else 0xFFE4EBF5)
    val pale = Color(if (darkTheme) 0xFF1A2A44 else 0xFFEAF3FF)
    val base = if (darkTheme) darkColorScheme() else lightColorScheme()
    val colors = base.copy(
        primary = MyPageBlue, onPrimary = Color.White,
        primaryContainer = pale, onPrimaryContainer = MyPageBlue,
        secondaryContainer = pale, onSecondaryContainer = MyPageBlue,
        background = bg, onBackground = ink,
        surface = card, onSurface = ink,
        surfaceVariant = line, onSurfaceVariant = sub,
        surfaceTint = card,
        surfaceContainerLowest = card, surfaceContainerLow = card,
        surfaceContainer = card, surfaceContainerHigh = card,
        surfaceContainerHighest = card,
        outline = sub, outlineVariant = line,
        error = Color(0xFFDC2626)
    )
    MaterialTheme(colorScheme = colors, content = content)
}
