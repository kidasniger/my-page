package com.kidas.mypage.ui.screens

import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.activity.ComponentActivity
import com.kidas.mypage.api.WorkerApi
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// Photo de la Page, ou son initiale si elle manque.
@Composable
fun PageIcon(url: String, name: String, size: androidx.compose.ui.unit.Dp = 44.dp, shape: androidx.compose.ui.graphics.Shape = CircleShape) {
    val image by produceState<androidx.compose.ui.graphics.ImageBitmap?>(null, url) {
        value = withContext(Dispatchers.IO) {
            runCatching { URL(url).openStream().use { BitmapFactory.decodeStream(it)?.asImageBitmap() } }.getOrNull()
        }
    }
    Box(
        Modifier.size(size).clip(shape).background(MaterialTheme.colorScheme.surfaceVariant),
        contentAlignment = Alignment.Center
    ) {
        val photo = image
        if (photo != null) Image(photo, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        else Text(name.take(1).uppercase(), fontWeight = FontWeight.W800)
    }
}

// Ecrans 4 et 5 de la maquette.
@Composable
fun ConnectScreen(api: WorkerApi, onClose: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val owner = context as ComponentActivity
    var started by rememberSaveable { mutableStateOf(false) }
    var choices by remember { mutableStateOf<List<WorkerApi.Page>>(emptyList()) }
    var selected by rememberSaveable { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    BackHandler(onBack = onClose)

    // Au retour de Facebook, on demande au serveur les Pages autorisees.
    DisposableEffect(owner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME && started) scope.launch {
                try {
                    choices = api.available()
                    error = null
                } catch (e: Exception) {
                    error = "Impossible de lire tes Pages. Réessaie."
                }
            }
        }
        owner.lifecycle.addObserver(observer)
        onDispose { owner.lifecycle.removeObserver(observer) }
    }

    Column(
        Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        TextButton(onClick = onClose) { Text("‹ Retour") }
        Text(if (choices.isEmpty()) "Connecter ta Page" else "Choisis ta Page", fontSize = 24.sp, fontWeight = FontWeight.W800)
        if (choices.isEmpty()) {
            listOf(
                "1. Touche « Se connecter avec Facebook »",
                "2. Facebook te demande l'autorisation",
                "3. Reviens ici et choisis ta Page"
            ).forEach { Card(Modifier.fillMaxWidth()) { Text(it, Modifier.padding(16.dp)) } }
            Text("L'appli pourra lire et envoyer des réponses, publier des posts et voir le nom et la photo de la Page.", color = MaterialTheme.colorScheme.onSurfaceVariant)
        } else {
            Text("L'appli agira sur la Page que tu choisis ici.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            choices.forEach { p ->
                Card(onClick = { selected = p.pageId }, modifier = Modifier.fillMaxWidth()) {
                    Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        PageIcon(p.picture, p.name)
                        Text(p.name, Modifier.weight(1f).padding(horizontal = 12.dp), fontWeight = FontWeight.W700)
                        RadioButton(selected = selected == p.pageId, onClick = { selected = p.pageId })
                    }
                }
            }
            Button(
                enabled = !busy && choices.any { it.pageId == selected },
                modifier = Modifier.fillMaxWidth(),
                onClick = {
                    scope.launch {
                        busy = true
                        try {
                            api.choose(selected!!)
                            onClose()
                        } catch (e: Exception) {
                            error = "La Page n'a pas été connectée (${e.message}). Recommence."
                        }
                        busy = false
                    }
                }
            ) { Text("Continuer") }
        }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        OutlinedButton(
            modifier = Modifier.fillMaxWidth(),
            onClick = {
                scope.launch {
                    try {
                        val url = api.connectUrl()
                        started = true
                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    } catch (e: Exception) {
                        error = "Connexion à Facebook impossible. Réessaie."
                    }
                }
            }
        ) { Text("Se connecter avec Facebook") }
    }
}
