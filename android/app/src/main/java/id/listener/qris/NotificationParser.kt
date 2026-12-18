package id.listener.qris

import android.service.notification.StatusBarNotification
import org.json.JSONObject
import java.security.MessageDigest
import java.time.Instant

data class ParsedPayment(
  val reference: String,
  val amount: Long,
  val source: String?,
  val occurredAt: String
)

object NotificationParser {
  private val amountPattern = Regex("""(?:Rp\.?|IDR)\s*([0-9][0-9.,]*)""", RegexOption.IGNORE_CASE)
  private val inboundPattern = Regex(
    """\b(masuk|diterima|menerima|received|incoming|credited|credit|pembayaran masuk|pembayaran(?:\s+\w+){0,4}\s+diterima|payment received)\b""",
    RegexOption.IGNORE_CASE
  )
  private val successPattern = Regex(
    """\b(berhasil|sukses|success(?:ful)?|diterima|received|paid)\b""",
    RegexOption.IGNORE_CASE
  )
  private val failurePattern = Regex(
    """\b(gagal|failed|failure|dibatalkan|cancelled|canceled|pending|menunggu)\b""",
    RegexOption.IGNORE_CASE
  )
  private val transactionPattern = Regex(
    """(?:transaction(?:[\s_-]*id)?|transaksi(?:[\s_-]*(?:id|no|nomor))?|reference|ref)\s*[:#-]?\s*([A-Za-z0-9_-]{3,80})""",
    RegexOption.IGNORE_CASE
  )

  fun parse(notification: StatusBarNotification, text: String): ParsedPayment? {
    if (rejectionReason(text) != null) return null
    val structured = runCatching { JSONObject(text) }.getOrNull()
    val amount = structured?.opt("amount")?.let(::parseAmount)
      ?: amountPattern.find(text)?.groupValues?.getOrNull(1)?.let(::parseAmount)
    if (amount == null || amount <= 0) return null
    val transactionId = structured?.optString("transaction_id")?.takeIf(String::isNotBlank)
      ?: transactionPattern.find(text)?.groupValues?.getOrNull(1)
    val reference = transactionId?.let { "${notification.packageName}:$it" }
      ?: "${notification.packageName}:${digest("${notification.key}:${notification.postTime}").take(32)}"
    val source = structured?.optString("payment_source")?.takeIf(String::isNotBlank)
      ?: structured?.optString("source")?.takeIf(String::isNotBlank)
    val timestamp = structured?.opt("timestamp")?.let(::parseTimestamp)
    return ParsedPayment(
      reference.take(160),
      amount,
      source?.take(100),
      timestamp ?: Instant.ofEpochMilli(notification.postTime).toString()
    )
  }

  fun rejectionReason(text: String): String? = when {
    failurePattern.containsMatchIn(text) -> "failure_keyword"
    !successPattern.containsMatchIn(text) -> "success_keyword_missing"
    !inboundPattern.containsMatchIn(text) -> "inbound_keyword_missing"
    amountPattern.find(text) == null && runCatching {
      JSONObject(text).opt("amount")?.let(::parseAmount)
    }.getOrNull() == null -> "amount_missing"
    else -> null
  }

  private fun parseAmount(value: Any): Long? = when (value) {
    is Number -> value.toLong().takeIf {
      it in 1L..MAX_SAFE_AMOUNT && value.toDouble() == it.toDouble()
    }
    is String -> value.filter(Char::isDigit).toLongOrNull()?.takeIf { it in 1L..MAX_SAFE_AMOUNT }
    else -> null
  }

  private fun parseTimestamp(value: Any): String? = when (value) {
    is Number -> runCatching { Instant.ofEpochMilli(value.toLong()).toString() }.getOrNull()
    is String -> runCatching { Instant.parse(value).toString() }.getOrNull()
    else -> null
  }

  private fun digest(value: String): String = MessageDigest.getInstance("SHA-256")
    .digest(value.toByteArray(Charsets.UTF_8))
    .joinToString("") { "%02x".format(it) }

  private const val MAX_SAFE_AMOUNT = 9_007_199_254_740_991L
}
