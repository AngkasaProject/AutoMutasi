package id.listener.qris

import android.content.Context
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

object ListenerEventReporter {
  private const val TAG = "QrisListenerEvents"
  private val executor = Executors.newSingleThreadExecutor()

  fun report(
    context: Context,
    environment: String,
    stage: String,
    source: String? = null,
    reference: String? = null,
    amount: Long? = null,
    detail: String? = null
  ) {
    val app = context.applicationContext
    executor.execute {
      runCatching {
        val prefs = ListenerConfig.preferences(app)
        val baseUrl = prefs.getString(ListenerConfig.BASE_URL, "").orEmpty().trimEnd('/')
        val key = prefs.getString(ListenerConfig.apiKeyPreference(environment), "").orEmpty()
        if (!baseUrl.startsWith("https://", true) || key.isBlank()) return@runCatching
        val endpoint = URL("$baseUrl/api/listener/$environment/events")
        val connection = endpoint.openConnection() as HttpURLConnection
        try {
          connection.requestMethod = "POST"
          connection.instanceFollowRedirects = false
          connection.connectTimeout = 8_000
          connection.readTimeout = 8_000
          connection.doOutput = true
          connection.setRequestProperty("Authorization", "Bearer $key")
          connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
          val event = JSONObject().put("stage", stage)
          source?.let { event.put("source", it.take(100)) }
          reference?.let { event.put("reference", it.take(160)) }
          amount?.let { event.put("amount", it) }
          detail?.let { event.put("detail", it.take(160)) }
          val body = JSONObject()
            .put("device_id", ListenerConfig.deviceId(app))
            .put("events", JSONArray().put(event))
          connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
          connection.responseCode
        } finally {
          connection.disconnect()
        }
      }.onFailure { Log.w(TAG, "Could not report listener event", it) }
    }
  }
}
