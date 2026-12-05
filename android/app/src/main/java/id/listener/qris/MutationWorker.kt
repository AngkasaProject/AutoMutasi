package id.listener.qris

import android.content.Context
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class MutationWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  override fun doWork(): Result {
    val reference = inputData.getString(REFERENCE) ?: return Result.failure()
    val amount = inputData.getLong(AMOUNT, 0).takeIf { it > 0 } ?: return Result.failure()
    val source = inputData.getString(SOURCE)?.takeIf(String::isNotBlank) ?: return Result.failure()
    val occurredAt = inputData.getString(OCCURRED_AT) ?: return Result.failure()
    val environment = inputData.getString(ENVIRONMENT) ?: return Result.failure()
    if (environment !in setOf("sandbox", "production")) return Result.failure()
    val endpoint = inputData.getString(ENDPOINT)?.takeIf { it.startsWith("https://", ignoreCase = true) }
      ?: return Result.failure()
    val prefs = try {
      ListenerConfig.preferences(applicationContext)
    } catch (error: Exception) {
      android.util.Log.e(TAG, "Encrypted listener configuration is unavailable", error)
      return Result.failure()
    }
    val key = prefs.getString(ListenerConfig.apiKeyPreference(environment), "").orEmpty()
    if (key.isBlank()) return Result.failure()

    val connection = try {
      URL(endpoint).openConnection() as HttpURLConnection
    } catch (_: Exception) {
      return Result.failure()
    }
    return try {
      connection.requestMethod = "POST"
      connection.instanceFollowRedirects = false
      connection.connectTimeout = 10_000
      connection.readTimeout = 10_000
      connection.doOutput = true
      connection.setRequestProperty("Authorization", "Bearer $key")
      connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
      val body = JSONObject()
        .put("reference", reference)
        .put("amount", amount)
        .put("source", source)
        .put("occurred_at", occurredAt)
      inputData.getString(ACCOUNT_ID)?.takeIf(String::isNotBlank)?.let { body.put("account_id", it) }
      connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
      val status = connection.responseCode
      when {
        status in 200..299 -> {
          val responseText = connection.inputStream.bufferedReader().use { it.readText() }
          val response = try {
            JSONObject(responseText)
          } catch (error: org.json.JSONException) {
            android.util.Log.e(TAG, "Listener returned an invalid success response", error)
            return Result.failure()
          }
          ListenerActivityLog.recordDelivered(
            applicationContext,
            reference,
            response.optBoolean("matched"),
            java.time.Instant.now().toString()
          )
          Result.success()
        }
        // Revoked or wrong key: retrying can never succeed, so drop the delivery.
        status == 401 || status == 403 -> Result.failure()
        status == 408 || status == 429 || status >= 500 -> Result.retry()
        else -> Result.failure()
      }
    } catch (_: java.io.IOException) {
      Result.retry()
    } finally {
      connection.disconnect()
    }
  }

  companion object {
    const val REFERENCE = "reference"
    const val AMOUNT = "amount"
    const val SOURCE = "source"
    const val OCCURRED_AT = "occurred_at"
    const val ENVIRONMENT = "environment"
    const val ENDPOINT = "endpoint"
    const val ACCOUNT_ID = "account_id"
    private const val TAG = "QrisMutationWorker"
  }
}
