package id.listener.qris

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

object ListenerConfig {
  const val ENVIRONMENT = "environment"
  const val BASE_URL = "base_url"
  const val ALLOWED_PACKAGES = "allowed_packages"
  const val SELECTED_PACKAGES = "selected_packages"
  const val LISTENER_ENABLED = "listener_enabled"
  const val FORWARD_ALL_APPS = "forward_all_apps"
  const val DEVICE_ID = "device_id"

  fun apiKeyPreference(environment: String) = "api_key_$environment"

  fun deviceId(context: Context): String {
    val prefs = preferences(context)
    prefs.getString(DEVICE_ID, null)?.let { return it }
    val id = java.util.UUID.randomUUID().toString()
    prefs.edit().putString(DEVICE_ID, id).apply()
    return id
  }
  fun accountPreference(environment: String) = "account_id_$environment"

  fun selectedPackages(prefs: android.content.SharedPreferences): Set<String> {
    val selected = prefs.getStringSet(SELECTED_PACKAGES, null)
    if (selected != null) return selected.toSet()
    return prefs.getString(ALLOWED_PACKAGES, "")
      .orEmpty()
      .split(',')
      .map(String::trim)
      .filter(String::isNotEmpty)
      .toSet()
  }

  fun preferences(context: Context) = EncryptedSharedPreferences.create(
    context,
    "listener_config",
    MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
  )

  fun endpoint(context: Context, environment: String): String {
    val baseUrl = preferences(context).getString(BASE_URL, "").orEmpty().trimEnd('/')
    require(baseUrl.startsWith("https://", ignoreCase = true)) { "Server wajib menggunakan HTTPS" }
    return "$baseUrl/api/listener/$environment/mutations"
  }

  fun accountsEndpoint(baseUrl: String, environment: String): String {
    require(environment == "sandbox" || environment == "production")
    require(baseUrl.startsWith("https://", ignoreCase = true)) { "Server wajib menggunakan HTTPS" }
    return "${baseUrl.trimEnd('/')}/api/listener/$environment/accounts"
  }
}
