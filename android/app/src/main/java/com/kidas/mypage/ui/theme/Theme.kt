package com.kidas.mypage.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

// Meme bleu que le squelette Flutter supprime (main.dart, color 0xFF0A66FF).
val MyPageBlue = Color(0xFF0A66FF)
val MyPageSuccess = Color(0xFF2E7D32)

@Composable
fun MyPageTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    val colors = if (darkTheme) {
        darkColorScheme(
            primary = MyPageBlue,
            onPrimary = Color.White,
            surface = Color(0xFF131F33),
            background = Color(0xFF0B1424),
            surfaceVariant = Color(0xFF223047)
        )
    } else {
        lightColorScheme(
            primary = MyPageBlue,
            onPrimary = Color.White,
            surface = Color.White,
            background = Color(0xFFF6F9FE),
            surfaceVariant = Color(0xFFE4EBF5)
        )
    }
    MaterialTheme(colorScheme = colors, content = content)
}
