package id.listener.qris

import android.content.Context
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest

data class ListenerActivityEntry(
  val id: String,
  val amount: Long,
  val source: String,
  val occurredAt: String,
  val status: String,
  val sentAt: String?
)

object ListenerActivityLog {
  private const val TAG = "ListenerActivityLog"
  private const val ACTIVITY = "listener_activity"
  private const val DETECTED_COUNT = "detected_count"
  private const val LAST_SENT_AT = "last_sent_at"
  private const val MAX_ENTRIES = 20
  private val lock = Any()

  fun detectedCount(context: Context): Int =
    ListenerConfig.preferences(context).getInt(DETECTED_COUNT, 0)

  fun lastSentAt(context: Context): String? =
    ListenerConfig.preferences(context).getString(LAST_SENT_AT, null)

  fun entries(context: Context): List<ListenerActivityEntry> = synchronized(lock) {
    decode(ListenerConfig.preferences(context).getString(ACTIVITY, "[]").orEmpty())
  }

  fun recordDetected(context: Context, reference: String, amount: Long, source: String, occurredAt: String) = synchronized(lock) {
    val prefs = ListenerConfig.preferences(context)
    val id = digest(reference)
    val previous = decode(prefs.getString(ACTIVITY, "[]").orEmpty())
    val existing = previous.firstOrNull { it.id == id }
    val entry = existing?.takeIf { it.sentAt != null } ?: ListenerActivityEntry(
      id = id,
      amount = amount,
      source = source.take(100),
      occurredAt = occurredAt,
      status = "Terdeteksi",
      sentAt = null
    )
    val isNew = existing == null
    val entries = (listOf(entry) + previous.filterNot { it.id == entry.id }).take(MAX_ENTRIES)
    val editor = prefs.edit().putString(ACTIVITY, encode(entries))
    if (isNew) editor.putInt(DETECTED_COUNT, prefs.getInt(DETECTED_COUNT, 0) + 1)
    editor.apply()
  }

  fun recordDelivered(context: Context, reference: String, matched: Boolean, sentAt: String) = synchronized(lock) {
    val prefs = ListenerConfig.preferences(context)
    val id = digest(reference)
    val entries = decode(prefs.getString(ACTIVITY, "[]").orEmpty()).map { entry ->
      if (entry.id == id) entry.copy(status = if (matched) "PAID" else "Terkirim", sentAt = sentAt) else entry
    }
    prefs.edit()
      .putString(ACTIVITY, encode(entries))
      .putString(LAST_SENT_AT, sentAt)
      .apply()
  }

  private fun decode(raw: String): List<ListenerActivityEntry> = try {
    val json = JSONArray(raw)
    (0 until json.length()).mapNotNull { index ->
      val item = json.optJSONObject(index) ?: return@mapNotNull null
      ListenerActivityEntry(
        id = item.getString("id"),
        amount = item.getLong("amount"),
        source = item.getString("source"),
        occurredAt = item.getString("occurred_at"),
        status = item.getString("status"),
        sentAt = if (item.isNull("sent_at")) null else item.getString("sent_at")
      )
    }
  } catch (error: Exception) {
    Log.e(TAG, "Stored listener activity could not be read", error)
    emptyList()
  }

  private fun encode(entries: List<ListenerActivityEntry>): String = JSONArray().apply {
    entries.forEach { entry ->
      put(JSONObject()
        .put("id", entry.id)
        .put("amount", entry.amount)
        .put("source", entry.source)
        .put("occurred_at", entry.occurredAt)
        .put("status", entry.status)
        .put("sent_at", entry.sentAt))
    }
  }.toString()

  private fun digest(value: String): String = MessageDigest.getInstance("SHA-256")
    .digest(value.toByteArray(Charsets.UTF_8))
    .joinToString("") { "%02x".format(it) }
}
