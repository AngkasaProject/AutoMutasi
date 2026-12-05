package id.listener.qris

import android.util.Log
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class PaymentNotificationService : NotificationListenerService() {
  override fun onNotificationPosted(sbn: StatusBarNotification) {
    val prefs = try {
      ListenerConfig.preferences(this)
    } catch (error: Exception) {
      Log.e(TAG, "Encrypted listener configuration is unavailable", error)
      return
    }
    if (!prefs.getBoolean(ListenerConfig.LISTENER_ENABLED, false)) return
    val allowedPackages = ListenerConfig.selectedPackages(prefs)
    val forwardAllApps = prefs.getBoolean(ListenerConfig.FORWARD_ALL_APPS, false)
    if ((!forwardAllApps && sbn.packageName !in allowedPackages) || sbn.packageName == packageName) return

    val extras = sbn.notification.extras
    val text = listOf("android.title", "android.text", "android.bigText", "android.subText")
      .mapNotNull { extras.getCharSequence(it)?.toString()?.takeIf(String::isNotBlank) }
      .distinct()
      .joinToString(" ")
      .take(2000)
    val payment = NotificationParser.parse(sbn, text) ?: return
    val appLabel = runCatching {
      packageManager.getApplicationLabel(packageManager.getApplicationInfo(sbn.packageName, 0)).toString()
    }.getOrDefault(sbn.packageName).take(100)
    val source = payment.source ?: appLabel

    val environment = prefs.getString(ListenerConfig.ENVIRONMENT, "sandbox") ?: "sandbox"
    ListenerActivityLog.recordDetected(this, payment.reference, payment.amount, source, payment.occurredAt)
    try {
      val accountId = prefs.getString(ListenerConfig.accountPreference(environment), null)
      MutationDelivery.enqueue(this, payment.reference, payment.amount, source, payment.occurredAt, environment, accountId)
    } catch (error: Exception) {
      Log.e(TAG, "Detected payment could not be queued for delivery", error)
    }
  }

  companion object {
    private const val TAG = "QrisNotificationService"
  }
}
