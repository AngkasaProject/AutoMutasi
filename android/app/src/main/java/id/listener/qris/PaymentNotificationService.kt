package id.listener.qris

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.ComponentName
import android.os.Build
import android.util.Log
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class PaymentNotificationService : NotificationListenerService() {
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    super.onStartCommand(intent, flags, startId)
    if (intent?.action == ACTION_SHOW_STATUS) showActiveNotification()
    return START_NOT_STICKY
  }

  override fun onListenerConnected() {
    super.onListenerConnected()
    val enabled = runCatching {
      ListenerConfig.preferences(this).getBoolean(ListenerConfig.LISTENER_ENABLED, false)
    }.getOrDefault(false)
    if (enabled) showActiveNotification()
  }

  override fun onListenerDisconnected() {
    super.onListenerDisconnected()
    val manager = getSystemService(NotificationManager::class.java)
    manager.cancel(STATUS_NOTIFICATION_ID)
    runCatching { requestRebind(ComponentName(this, PaymentNotificationService::class.java)) }
      .onFailure { Log.e(TAG, "Could not request notification listener rebind", it) }
  }

  override fun onNotificationPosted(sbn: StatusBarNotification) {
    val prefs = try {
      ListenerConfig.preferences(this)
    } catch (error: Exception) {
      Log.e(TAG, "Encrypted listener configuration is unavailable", error)
      return
    }
    if (!prefs.getBoolean(ListenerConfig.LISTENER_ENABLED, false)) return
    if (sbn.packageName == packageName) return
    val environment = prefs.getString(ListenerConfig.ENVIRONMENT, "sandbox") ?: "sandbox"
    val allowedPackages = ListenerConfig.selectedPackages(prefs)
    val forwardAllApps = prefs.getBoolean(ListenerConfig.FORWARD_ALL_APPS, false)
    if (!forwardAllApps && sbn.packageName !in allowedPackages) {
      if (sbn.packageName in PAYMENT_PACKAGE_HINTS) {
        ListenerEventReporter.report(this, environment, "notification_received", sbn.packageName, detail = "package_filter_blocked")
      }
      return
    }

    val extras = sbn.notification.extras
    val textParts = extras.keySet().asSequence()
      .filter { key -> key in NOTIFICATION_TEXT_KEYS }
      .mapNotNull { key -> extras.getCharSequence(key)?.toString()?.takeIf(String::isNotBlank) }
      .distinct()
      .take(12)
      .toList()
    val text = textParts.joinToString(" ").take(4000)
    val appLabel = runCatching {
      packageManager.getApplicationLabel(packageManager.getApplicationInfo(sbn.packageName, 0)).toString()
    }.getOrDefault(sbn.packageName).take(100)
    ListenerEventReporter.report(this, environment, "notification_received", appLabel, detail = "${sbn.packageName} · ${text.length} chars")
    val payment = NotificationParser.parse(sbn, text)
    if (payment == null) {
      ListenerEventReporter.report(this, environment, "parser_rejected", appLabel, detail = NotificationParser.rejectionReason(text))
      return
    }
    val source = payment.source ?: appLabel
    ListenerActivityLog.recordDetected(this, payment.reference, payment.amount, source, payment.occurredAt)
    ListenerEventReporter.report(this, environment, "delivery_queued", source, payment.reference, payment.amount)
    try {
      val accountId = prefs.getString(ListenerConfig.accountPreference(environment), null)
      MutationDelivery.enqueue(this, payment.reference, payment.amount, source, payment.occurredAt, environment, accountId)
    } catch (error: Exception) {
      ListenerEventReporter.report(this, environment, "delivery_failed", source, payment.reference, payment.amount, "Antrean gagal: ${error.javaClass.simpleName}")
      Log.e(TAG, "Detected payment could not be queued for delivery", error)
    }
  }

  private fun showActiveNotification() {
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(
        NotificationChannel(STATUS_CHANNEL_ID, "Status listener", NotificationManager.IMPORTANCE_LOW)
      )
    }
    val openApp = PendingIntent.getActivity(
      this,
      0,
      Intent(this, MainActivity::class.java),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val notification = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, STATUS_CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }.setSmallIcon(applicationInfo.icon)
      .setContentTitle("QRIS Listener aktif")
      .setContentText("Membaca notifikasi pembayaran dari aplikasi terpilih")
      .setContentIntent(openApp)
      .setOngoing(true)
      .setCategory(Notification.CATEGORY_SERVICE)
      .build()
    manager.notify(STATUS_NOTIFICATION_ID, notification)
  }

  companion object {
    const val ACTION_SHOW_STATUS = "id.listener.qris.SHOW_LISTENER_STATUS"
    private const val TAG = "QrisNotificationService"
    private const val STATUS_CHANNEL_ID = "listener_status"
    private const val STATUS_NOTIFICATION_ID = 1001
    private val PAYMENT_PACKAGE_HINTS = setOf("com.dana", "com.gojek.app", "com.gopay.merchant")
    private val NOTIFICATION_TEXT_KEYS = setOf(
      "android.title", "android.text", "android.bigText", "android.subText",
      "android.title.big", "android.summaryText", "android.infoText"
    )
  }
}
