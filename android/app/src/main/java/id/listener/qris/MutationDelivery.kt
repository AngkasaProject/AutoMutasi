package id.listener.qris

import android.content.Context
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

object MutationDelivery {
  fun enqueue(context: Context, reference: String, amount: Long, source: String, occurredAt: String, environment: String, accountId: String? = null) {
    require(environment == "sandbox" || environment == "production")
    val input = Data.Builder()
      .putString(MutationWorker.REFERENCE, reference)
      .putLong(MutationWorker.AMOUNT, amount)
      .putString(MutationWorker.SOURCE, source)
      .putString(MutationWorker.OCCURRED_AT, occurredAt)
      .putString(MutationWorker.ENVIRONMENT, environment)
      .putString(MutationWorker.ENDPOINT, ListenerConfig.endpoint(context, environment))
    if (!accountId.isNullOrBlank()) input.putString(MutationWorker.ACCOUNT_ID, accountId)
    val data = input.build()
    val request = OneTimeWorkRequestBuilder<MutationWorker>()
      .setInputData(data)
      .addTag("listener-delivery")
      .setBackoffCriteria(androidx.work.BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
      .build()
    WorkManager.getInstance(context).enqueueUniqueWork(
      "mutation-$environment-$reference",
      ExistingWorkPolicy.KEEP,
      request
    )
  }
}
