import com.google.gms.googleservices.GoogleServicesPlugin.MissingGoogleServicesStrategy

plugins {
  alias(libs.plugins.android.application)
  alias(libs.plugins.kotlin.compose)
  alias(libs.plugins.google.services)
}

android {
  namespace = "com.kidas.mypage"
  compileSdk { version = release(36) { minorApiLevel = 1 } }

  val releaseVersionCode = project.findProperty("versionCode")?.toString()?.toIntOrNull() ?: 1
  // Version de base utilisee par le workflow build-release.yml (grep defaultVersionName).
  val defaultVersionName = "1.0"
  val releaseVersionName = project.findProperty("versionName")?.toString() ?: defaultVersionName
  // Client OAuth Web pour la connexion Google (-secret du workflow WEB_CLIENT_ID, sinon
  // la valeur default_web_client_id generee par google-services.json est lue au demarrage).
  val webClientId = System.getenv("WEB_CLIENT_ID") ?: ""

  defaultConfig {
    applicationId = "com.kidas.mypage"
    minSdk = 26
    targetSdk = 35
    versionCode = releaseVersionCode
    versionName = releaseVersionName
    buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"$webClientId\"")
  }

  signingConfigs {
    create("release") {
      val keystorePath = System.getenv("KEYSTORE_PATH") ?: "${rootDir}/release-upload-key.jks"
      storeFile = file(keystorePath)
      storePassword = System.getenv("STORE_PASSWORD")
      keyAlias = "upload"
      keyPassword = System.getenv("KEY_PASSWORD")
    }
  }

  buildTypes {
    release {
      isMinifyEnabled = false
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
      signingConfig = signingConfigs.getByName("release")
    }
  }
  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_11
    targetCompatibility = JavaVersion.VERSION_11
  }
  buildFeatures {
    compose = true
    buildConfig = true
  }
}

googleServices { missingGoogleServicesStrategy = MissingGoogleServicesStrategy.WARN }

dependencies {
  implementation(platform(libs.androidx.compose.bom))
  implementation(platform(libs.firebase.bom))
  implementation(libs.androidx.activity.compose)
  implementation(libs.androidx.compose.material.icons.extended)
  implementation(libs.androidx.compose.material3)
  implementation(libs.androidx.compose.ui)
  implementation(libs.androidx.compose.ui.graphics)
  implementation(libs.androidx.core.ktx)
  implementation(libs.androidx.credentials)
  implementation(libs.androidx.credentials.play.services.auth)
  implementation(libs.androidx.lifecycle.runtime.ktx)
  implementation(libs.firebase.auth)
  implementation(libs.googleid)
  implementation(libs.kotlinx.coroutines.android)
  implementation(libs.kotlinx.coroutines.play.services)
  implementation(libs.moshi.kotlin)
  implementation(libs.okhttp)
}
