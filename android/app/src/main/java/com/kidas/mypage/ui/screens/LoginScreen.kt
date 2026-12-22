package com.kidas.mypage.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kidas.mypage.R
import com.kidas.mypage.api.WorkerApi
import com.kidas.mypage.auth.AuthRepository
import kotlinx.coroutines.launch

private val Atouts = listOf(
    "Aucun mot de passe Facebook demandé",
    "L'appli n'agit que sur la Page que tu choisis",
    "Tu peux tout arrêter d'un geste"
)

// Ecran 3 de la maquette : connexion.
@Composable
fun LoginScreen(auth: AuthRepository) {
    val scope = rememberCoroutineScope()
    val uri = LocalUriHandler.current
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val gris = if (isSystemInDarkTheme()) Color(0xFF9AA8BF) else Color(0xFF5B6B82)

    Column(
        modifier = Modifier.fillMaxSize().safeDrawingPadding(),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 28.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Image(
                    painterResource(R.drawable.logo_mypage),
                    contentDescription = "Logo My Page",
                    modifier = Modifier.size(104.dp)
                )
                Spacer(Modifier.height(20.dp))
                Text("Bienvenue", fontSize = 27.sp, fontWeight = FontWeight.W800)
                Spacer(Modifier.height(6.dp))
                Text(
                    "Gère ta Page Facebook sans y passer tes journées.",
                    fontSize = 16.sp, lineHeight = 25.sp, color = gris, textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(28.dp))
                OutlinedButton(
                    onClick = {
                scope.launch {
                    busy = true
                    error = null
                    try {
                        auth.signIn()
                    } catch (e: Exception) {
                        error = "Connexion impossible (${e.javaClass.simpleName}). Réessaie."
                    }
                    busy = false
                }
                    },
                    enabled = auth.ready && !busy,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 54.dp),
                    shape = RoundedCornerShape(16.dp),
                    border = BorderStroke(1.6.dp, MaterialTheme.colorScheme.surfaceVariant),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = MaterialTheme.colorScheme.surface,
                        contentColor = MaterialTheme.colorScheme.onSurface
                    )
                ) {
                    Image(painterResource(R.drawable.ic_google), contentDescription = null, modifier = Modifier.size(22.dp))
                    Spacer(Modifier.width(9.dp))
                    Text(if (busy) "Connexion..." else "Continuer avec Google", fontSize = 16.5.sp, fontWeight = FontWeight.W700)
                }
                val message = if (!auth.ready) "La connexion n'est pas encore configurée dans cette version." else error
                message?.let {
                    Spacer(Modifier.height(12.dp))
                    Text(it, color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center)
                }
                Spacer(Modifier.height(20.dp))
                Atouts.forEach { atout ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Filled.Check, contentDescription = null, tint = Color(0xFF16A34A), modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(9.dp))
                        Text(atout, fontSize = 14.sp)
                    }
                }
            }
        }
        TextButton(
            onClick = { uri.openUri(WorkerApi.BASE + "/privacy") },
            modifier = Modifier.padding(bottom = 18.dp)
        ) {
            Text("Confidentialité", fontWeight = FontWeight.W700)
        }
    }
}
