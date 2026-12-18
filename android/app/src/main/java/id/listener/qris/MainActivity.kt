package id.listener.qris

import android.app.Activity
import android.app.AlertDialog
import android.content.ComponentName
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.text.Editable
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.BaseAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import androidx.work.WorkManager
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import org.json.JSONObject
import java.net.URL
import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.concurrent.Executors
import javax.net.ssl.HttpsURLConnection

private data class InstalledApp(
  val packageName: String,
  val label: String,
  val icon: Drawable,
  val isSystem: Boolean
)

class MainActivity : Activity() {
  private val executor = Executors.newSingleThreadExecutor()
  private val mainHandler = Handler(Looper.getMainLooper())
  private lateinit var screen: LinearLayout
  private lateinit var content: LinearLayout
  private var page = "home"
  private var environment = "sandbox"
  private var queueStatusView: TextView? = null
  private var detectedValueView: TextView? = null
  private var lastSentValueView: TextView? = null
  private var lastPaymentStatusView: TextView? = null
  private var lastPaymentAmountView: TextView? = null
  private var lastPaymentSourceView: TextView? = null
  private var lastPaymentTimeView: TextView? = null
  private var activityCountView: TextView? = null
  private var activityListView: LinearLayout? = null
  private var checklistPanelView: LinearLayout? = null
  private var accountOptions = listOf("" to "Rekening aktif default")
  private var activateListenerAfterNotificationPermission = false

  private val queueRefresh = object : Runnable {
    override fun run() {
      refreshQueueStatus()
      refreshHomeData()
      if (queueStatusView != null) mainHandler.postDelayed(this, 3000)
    }
  }

  private fun Switch.styleListenerSwitch() {
    val states = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
    thumbTintList = ColorStateList(states, intArrayOf(TEAL, MUTED))
    trackTintList = ColorStateList(states, intArrayOf(Color.rgb(27, 105, 88), BORDER))
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.statusBarColor = BG
    window.navigationBarColor = BG
    environment = ListenerConfig.preferences(this).getString(ListenerConfig.ENVIRONMENT, "sandbox") ?: "sandbox"
    render("home")
  }

  @Deprecated("Use Activity Result APIs")
  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    if (requestCode != NOTIFICATION_PERMISSION_REQUEST) return
    val shouldActivate = activateListenerAfterNotificationPermission
    activateListenerAfterNotificationPermission = false
    if (!shouldActivate) return
    if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
      activateListener()
    } else {
      Toast.makeText(this, "Izin notifikasi diperlukan untuk menampilkan status listener.", Toast.LENGTH_LONG).show()
      openAppNotificationSettings()
      render("home")
    }
  }

  override fun onResume() {
    super.onResume()
    if (!::content.isInitialized) return
    if (activateListenerAfterNotificationPermission) {
      activateListenerAfterNotificationPermission = false
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
        checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
      ) {
        activateListener()
      } else {
        Toast.makeText(this, "Izin notifikasi diperlukan untuk menampilkan status listener.", Toast.LENGTH_LONG).show()
        openAppNotificationSettings()
        render("home")
      }
      return
    }
    when (page) {
      "home" -> render("home")
      "settings" -> refreshChecklistPanel()
    }
  }

  override fun onPause() {
    mainHandler.removeCallbacks(queueRefresh)
    super.onPause()
  }

  @Deprecated("Use screen-specific back actions")
  override fun onBackPressed() {
    when (page) {
      "managed-apps" -> render("settings")
      "settings" -> render("home")
      else -> super.onBackPressed()
    }
  }

  private fun render(nextPage: String) {
    mainHandler.removeCallbacks(queueRefresh)
    queueStatusView = null
    checklistPanelView = null
    detectedValueView = null
    lastSentValueView = null
    lastPaymentStatusView = null
    lastPaymentAmountView = null
    lastPaymentSourceView = null
    lastPaymentTimeView = null
    activityCountView = null
    activityListView = null
    page = nextPage

    val root = FrameLayout(this).apply { setBackgroundColor(BG) }
    root.setOnApplyWindowInsetsListener { view, insets ->
      val bottomInset = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        insets.getInsets(android.view.WindowInsets.Type.systemBars()).bottom
      } else {
        insets.systemWindowInsetBottom
      }
      view.setPadding(
        insets.systemWindowInsetLeft,
        insets.systemWindowInsetTop,
        insets.systemWindowInsetRight,
        bottomInset
      )
      insets
    }
    screen = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setBackgroundColor(BG)
    }
    root.addView(screen, FrameLayout.LayoutParams(-1, -1))

    when (nextPage) {
      "home" -> {
        content = LinearLayout(this).apply {
          orientation = LinearLayout.VERTICAL
          setPadding(dp(20), dp(28), dp(20), dp(100))
        }
        val scroll = ScrollView(this).apply {
          clipToPadding = false
          addView(content)
        }
        screen.addView(scroll, LinearLayout.LayoutParams(-1, -1))
        buildHome()
        val settings = Button(this).apply {
          text = "⚙"
          textSize = 25f
          minimumWidth = dp(64)
          minimumHeight = dp(64)
          contentDescription = "Pengaturan"
          setTextColor(Color.WHITE)
          background = rounded(INDIGO, dp(24))
          elevation = dp(8).toFloat()
          setOnClickListener { render("settings") }
        }
        root.addView(settings, FrameLayout.LayoutParams(dp(64), dp(64), Gravity.BOTTOM or Gravity.END).apply {
          setMargins(0, 0, dp(22), dp(22))
        })
      }
      "settings" -> {
        screen.addView(topBar("Settings") { render("home") })
        content = scrollContent(screen)
        buildSettings()
      }
      else -> buildManagedApps(screen)
    }

    setContentView(root)
  }

  private fun buildHome() {
    val prefs = ListenerConfig.preferences(this)
    val serverUrl = prefs.getString(ListenerConfig.BASE_URL, "").orEmpty()
    val key = prefs.getString(ListenerConfig.apiKeyPreference(environment), "").orEmpty()
    val notificationAccess = notificationPermissionGranted()
    val batteryExempt = batteryOptimizationDisabled()
    val selectedPackages = ListenerConfig.selectedPackages(prefs)
    val forwardAllApps = prefs.getBoolean(ListenerConfig.FORWARD_ALL_APPS, false)
    val permissionReady = notificationAccess && (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || batteryExempt)
    val appFilterReady = forwardAllApps || selectedPackages.isNotEmpty()
    val readyToListen = serverUrl.isNotBlank() && key.isNotBlank() && permissionReady && appFilterReady
    val listenerEnabled = prefs.getBoolean(ListenerConfig.LISTENER_ENABLED, false) && readyToListen
    if (prefs.getBoolean(ListenerConfig.LISTENER_ENABLED, false) && !readyToListen) {
      prefs.edit().putBoolean(ListenerConfig.LISTENER_ENABLED, false).apply()
    }
    val entries = ListenerActivityLog.entries(this)

    val hero = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(6), dp(4), dp(2), dp(20))
    }
    val brand = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    brand.addView(label("QRIS LISTENER", 12f, TEAL, true))
    brand.addView(label("Payment monitor", 27f, Color.WHITE, true))
    val active = listenerEnabled && readyToListen
    brand.addView(label(if (active) "● Listening" else "● Paused", 15f, if (active) TEAL else MUTED, true))
    hero.addView(brand, LinearLayout.LayoutParams(0, -2, 1f))
    val masterSwitch = Switch(this).apply {
      text = ""
      isChecked = listenerEnabled && readyToListen
      contentDescription = "Aktifkan atau nonaktifkan listener"
      isEnabled = listenerEnabled || (permissionReady && appFilterReady)
      setOnCheckedChangeListener { _, checked ->
        if (!checked) {
          prefs.edit().putBoolean(ListenerConfig.LISTENER_ENABLED, false).apply()
          render("home")
        } else {
          val configured = serverUrl.isNotBlank() && key.isNotBlank()
          when {
            !configured -> {
              Toast.makeText(this@MainActivity, "Lengkapi koneksi server di Settings.", Toast.LENGTH_LONG).show()
              render("settings")
            }
            !notificationPermissionGranted() -> {
              prefs.edit().putBoolean(ListenerConfig.LISTENER_ENABLED, false).apply()
              render("home")
              Toast.makeText(this@MainActivity, "Akses notifikasi diperlukan untuk membaca mutasi.", Toast.LENGTH_LONG).show()
              openNotificationSettings()
            }
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !batteryOptimizationDisabled() -> {
              prefs.edit().putBoolean(ListenerConfig.LISTENER_ENABLED, false).apply()
              Toast.makeText(this@MainActivity, "Izinkan penggunaan baterai tanpa batasan, lalu aktifkan listener kembali.", Toast.LENGTH_LONG).show()
              openBatterySettings()
            }
            !prefs.getBoolean(ListenerConfig.FORWARD_ALL_APPS, false) && ListenerConfig.selectedPackages(prefs).isEmpty() -> {
              prefs.edit().putBoolean(ListenerConfig.LISTENER_ENABLED, false).apply()
              Toast.makeText(this@MainActivity, "Pilih minimal satu aplikasi pada Managed Apps.", Toast.LENGTH_LONG).show()
              render("managed-apps")
            }
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
              checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED -> {
              activateListenerAfterNotificationPermission = true
              requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), NOTIFICATION_PERMISSION_REQUEST)
            }
            else -> activateListener()
          }
        }
        styleListenerSwitch()
      }
    }
    hero.addView(masterSwitch)
    content.addView(hero)

    val statsRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
    val detectedCard = summaryCard("◉", ListenerActivityLog.detectedCount(this).toString(), "Detected")
    detectedValueView = detectedCard.getChildAt(0) as TextView
    statsRow.addView(detectedCard, LinearLayout.LayoutParams(0, -1, 1f).apply { rightMargin = dp(8) })
    val lastSent = ListenerActivityLog.lastSentAt(this)?.let(::formatClock) ?: "—"
    val sentCard = summaryCard("↥", lastSent, "Last sent")
    lastSentValueView = sentCard.getChildAt(0) as TextView
    statsRow.addView(sentCard, LinearLayout.LayoutParams(0, -1, 1f).apply { leftMargin = dp(8) })
    content.addView(statsRow, LinearLayout.LayoutParams(-1, dp(112)).apply { bottomMargin = dp(18) })

    val lastPayment = entries.firstOrNull()
    panel {
      val top = LinearLayout(this@MainActivity).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
      }
      top.addView(label("Last payment", 15f, MUTED, true), LinearLayout.LayoutParams(0, -2, 1f))
      val paymentStatus = statusPill(lastPayment?.status ?: "WAITING")
      lastPaymentStatusView = paymentStatus
      top.addView(paymentStatus)
      addView(top)
      val amountView = label(lastPayment?.let { formatMoney(it.amount) } ?: "Belum ada pembayaran", 28f, Color.WHITE, true)
      lastPaymentAmountView = amountView
      addView(amountView)
      val sourceView = label(lastPayment?.source ?: "Pembayaran terdeteksi akan tampil di sini", 14f, MUTED, false)
      lastPaymentSourceView = sourceView
      addView(sourceView)
      val timeView = label(lastPayment?.let { formatDateTime(it.sentAt ?: it.occurredAt) } ?: "", 12f, MUTED, false)
      lastPaymentTimeView = timeView
      addView(timeView)
    }

    checklistPanelView = panel { refreshChecklistPanel(this) }

    val activityHeader = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(0, dp(4), 0, dp(8))
      addView(label("Activity", 18f, Color.WHITE, true), LinearLayout.LayoutParams(0, -2, 1f))
      val countView = label("${entries.size} entries", 13f, MUTED, false)
      activityCountView = countView
      addView(countView)
    }
    content.addView(activityHeader)
    panel {
      val rows = LinearLayout(this@MainActivity).apply { orientation = LinearLayout.VERTICAL }
      activityListView = rows
      addView(rows)
    }

    if (environment == "sandbox") {
      content.addView(button("Simulasi pembayaran Sandbox", false) { showSandboxDialog() })
    }

    val queueStatus = label("Memeriksa antrean…", 12f, MUTED, false)
    queueStatusView = queueStatus
    content.addView(queueStatus)
    refreshHomeData()
    refreshQueueStatus()
    mainHandler.postDelayed(queueRefresh, 3000)
  }

  private fun buildSettings() {
    val prefs = ListenerConfig.preferences(this)
    val optionsForEnvironment: (String) -> List<Pair<String, String>> = { env ->
      val savedAccountId = prefs.getString(ListenerConfig.accountPreference(env), "").orEmpty()
      listOf("" to "Rekening aktif default") +
        if (savedAccountId.isBlank()) emptyList() else listOf(savedAccountId to "Rekening tersimpan · muat daftar untuk melihat")
    }
    accountOptions = optionsForEnvironment(environment)
    val environmentPicker = Spinner(this).apply {
      adapter = spinnerAdapter(listOf("Sandbox", "Production"))
      backgroundTintList = ColorStateList.valueOf(INDIGO)
      setSelection(if (environment == "production") 1 else 0)
    }
    val urlField = editText("https://gateway-anda.example", prefs.getString(ListenerConfig.BASE_URL, "").orEmpty())
    val initialEnv = environment
    val keyField = editText(
      "Listener key untuk environment ini",
      prefs.getString(ListenerConfig.apiKeyPreference(initialEnv), "").orEmpty(),
      password = true
    )
    val accountPicker = Spinner(this).apply {
      adapter = accountAdapter(accountOptions)
      backgroundTintList = ColorStateList.valueOf(INDIGO)
      setSelection(accountOptions.indexOfFirst { it.first == prefs.getString(ListenerConfig.accountPreference(environment), "") }.coerceAtLeast(0))
    }
    val allAppsSwitch = Switch(this).apply {
      isChecked = prefs.getBoolean(ListenerConfig.FORWARD_ALL_APPS, false)
      setOnCheckedChangeListener { _, checked ->
        prefs.edit().putBoolean(ListenerConfig.FORWARD_ALL_APPS, checked).apply()
      }
      styleListenerSwitch()
    }
    environmentPicker.onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
      override fun onNothingSelected(parent: android.widget.AdapterView<*>?) = Unit
      override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
        val selected = if (position == 1) "production" else "sandbox"
        keyField.setText(prefs.getString(ListenerConfig.apiKeyPreference(selected), "").orEmpty())
        accountOptions = optionsForEnvironment(selected)
        accountPicker.adapter = accountAdapter(accountOptions)
        val savedId = prefs.getString(ListenerConfig.accountPreference(selected), "").orEmpty()
        accountPicker.setSelection(accountOptions.indexOfFirst { it.first == savedId }.coerceAtLeast(0))
      }
    }

    panel {
      addView(label("Environment", 12f, MUTED, true))
      addView(environmentPicker, matchWidth())
    }
    panel {
      addView(label("Server connection", 17f, Color.WHITE, true))
      addView(label("Alamat dasar HTTPS", 13f, MUTED, true))
      addView(urlField, LinearLayout.LayoutParams(-1, dp(52)).apply {
        topMargin = dp(7)
        bottomMargin = dp(12)
      })
      addView(label("Listener API key", 13f, MUTED, true))
      addView(keyField, LinearLayout.LayoutParams(-1, dp(52)).apply {
        topMargin = dp(7)
        bottomMargin = dp(12)
      })
      addView(button("Pair dari dashboard dengan QR", false) { startDashboardPairing() }, LinearLayout.LayoutParams(-1, dp(52)).apply {
        bottomMargin = dp(8)
      })
      addView(label("Pairing mengisi URL, environment, dan key secara otomatis.", 12f, MUTED, false))
    }
    panel {
      addView(label("Rekening mutasi", 17f, Color.WHITE, true))
      addView(accountPicker, LinearLayout.LayoutParams(-1, dp(52)).apply {
        topMargin = dp(6)
        bottomMargin = dp(8)
      })
      addView(button("Muat rekening aktif", false) {
        val selected = if (environmentPicker.selectedItemPosition == 1) "production" else "sandbox"
        loadAccounts(urlField.text.toString().trim(), keyField.text.toString().trim(), selected, accountPicker, prefs)
      }, LinearLayout.LayoutParams(-1, dp(52)))
    }
    checklistPanelView = panel { refreshChecklistPanel(this) }

    panel {
      addView(label("Notification Filtering", 17f, Color.WHITE, true))
      val row = LinearLayout(this@MainActivity).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
      }
      val copy = LinearLayout(this@MainActivity).apply { orientation = LinearLayout.VERTICAL }
      copy.addView(label("Forward All Apps", 15f, Color.WHITE, true))
      copy.addView(label("Parser tetap hanya mengirim pembayaran yang dikenali.", 12f, MUTED, false))
      copy.setPadding(0, 0, dp(12), 0)
      row.addView(copy, LinearLayout.LayoutParams(0, -2, 1f))
      row.addView(allAppsSwitch)
      addView(row, LinearLayout.LayoutParams(-1, -2).apply {
        topMargin = dp(8)
        bottomMargin = dp(12)
      })
      addView(button("Manage Apps (${ListenerConfig.selectedPackages(prefs).size} selected)", false) {
        render("managed-apps")
      }, LinearLayout.LayoutParams(-1, dp(52)))
    }

    val testStatus = label("Status koneksi belum diuji.", 12f, MUTED, false)
    val actions = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
    actions.addView(button("Save", true) {
      saveSettings(urlField.text.toString(), keyField.text.toString(), environmentPicker.selectedItemPosition, accountPicker)
    }, LinearLayout.LayoutParams(0, dp(52), 1f).apply { rightMargin = dp(6) })
    actions.addView(button("Test", false) {
      val selected = if (environmentPicker.selectedItemPosition == 1) "production" else "sandbox"
      testConnection(urlField.text.toString().trim(), keyField.text.toString().trim(), selected, testStatus)
    }, LinearLayout.LayoutParams(0, dp(52), 1f).apply { leftMargin = dp(6) })
    content.addView(actions, LinearLayout.LayoutParams(-1, dp(58)).apply {
      topMargin = dp(8)
      bottomMargin = dp(16)
    })
    content.addView(testStatus)
  }

  private fun buildManagedApps(target: LinearLayout) {
    target.addView(topBar("Managed Apps") { render("settings") })
    val prefs = ListenerConfig.preferences(this)
    val selectedPackages = ListenerConfig.selectedPackages(prefs).toMutableSet()
    val search = editText("Search by name or package...", "")
    search.inputType = android.text.InputType.TYPE_CLASS_TEXT
    search.showSoftInputOnFocus = false
    target.addView(search, LinearLayout.LayoutParams(-1, -2).apply {
      setMargins(dp(18), dp(12), dp(18), dp(8))
    })

    var showSelected = false
    var showSystemApps = false
    val filters = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      setPadding(dp(18), 0, dp(18), dp(4))
    }
    var apps = emptyList<InstalledApp>()
    val list = ListView(this).apply {
      divider = null
      setBackgroundColor(BG)
      clipToPadding = false
      setPadding(dp(12), dp(4), dp(12), dp(4))
    }
    var visibleApps = apps
    val loading = label("Memuat aplikasi terpasang…", 14f, MUTED, false).apply {
      gravity = Gravity.CENTER
    }
    val selectedCount = label("", 12f, MUTED, false)
    val save = button("", true) {
      prefs.edit()
        .putStringSet(ListenerConfig.SELECTED_PACKAGES, selectedPackages.toSet())
        .putString(ListenerConfig.ALLOWED_PACKAGES, selectedPackages.joinToString(","))
        .apply()
      Toast.makeText(this, "Filter aplikasi tersimpan.", Toast.LENGTH_SHORT).show()
      render("settings")
    }
    val updateList = {
      val query = search.text.toString().trim().lowercase(Locale.ROOT)
      visibleApps = apps.filter { app ->
        (showSystemApps || !app.isSystem) &&
          (!showSelected || app.packageName in selectedPackages) &&
          (query.isBlank() || app.label.lowercase(Locale.ROOT).contains(query) || app.packageName.lowercase(Locale.ROOT).contains(query))
      }
      selectedCount.text = "${selectedPackages.size} selected"
      save.text = "Save ${selectedPackages.size} apps"
      (list.adapter as? BaseAdapter)?.notifyDataSetChanged()
    }
    val adapter = object : BaseAdapter() {
      override fun getCount() = visibleApps.size
      override fun getItem(position: Int) = visibleApps[position]
      override fun getItemId(position: Int) = position.toLong()
      override fun getView(position: Int, convertView: View?, parent: ViewGroup?): View {
        val app = getItem(position)
        val row = LinearLayout(this@MainActivity).apply {
          orientation = LinearLayout.HORIZONTAL
          gravity = Gravity.CENTER_VERTICAL
          setPadding(dp(12), dp(8), dp(10), dp(8))
          background = rounded(SURFACE, dp(16))
        }
        val icon = ImageView(this@MainActivity).apply {
          setImageDrawable(app.icon)
          scaleType = ImageView.ScaleType.FIT_CENTER
        }
        row.addView(icon, LinearLayout.LayoutParams(dp(42), dp(42)).apply { rightMargin = dp(12) })
        val labels = LinearLayout(this@MainActivity).apply { orientation = LinearLayout.VERTICAL }
        labels.addView(label(app.label, 14f, Color.WHITE, true))
        labels.addView(label(app.packageName, 11f, MUTED, false))
        row.addView(labels, LinearLayout.LayoutParams(0, -2, 1f))
        val appSwitch = Switch(this@MainActivity).apply {
          isChecked = app.packageName in selectedPackages
          setOnCheckedChangeListener { _, checked ->
            if (checked) selectedPackages.add(app.packageName) else selectedPackages.remove(app.packageName)
            updateList()
          }
          styleListenerSwitch()
        }
        row.addView(appSwitch)
        return row
      }
    }
    list.adapter = adapter
    target.addView(loading, LinearLayout.LayoutParams(-1, dp(64)))
    list.visibility = View.GONE
    updateList()

    val allButton = filterButton("All", true)
    val selectedButton = filterButton("Selected", false)
    allButton.setOnClickListener {
      showSelected = false
      allButton.background = rounded(INDIGO, dp(14))
      selectedButton.background = rounded(SURFACE, dp(14))
      updateList()
    }
    selectedButton.setOnClickListener {
      showSelected = true
      selectedButton.background = rounded(INDIGO, dp(14))
      allButton.background = rounded(SURFACE, dp(14))
      updateList()
    }
    filters.addView(allButton, LinearLayout.LayoutParams(0, dp(42), 1f).apply { rightMargin = dp(6) })
    filters.addView(selectedButton, LinearLayout.LayoutParams(0, dp(42), 1f).apply { leftMargin = dp(6) })
    target.addView(filters)

    val systemRow = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(20), dp(2), dp(20), dp(2))
      addView(label("Show system apps", 13f, MUTED, false), LinearLayout.LayoutParams(0, -2, 1f))
    }
    val systemSwitch = Switch(this).apply {
      setOnCheckedChangeListener { _, checked ->
        showSystemApps = checked
        updateList()
      }
      styleListenerSwitch()
    }
    systemRow.addView(systemSwitch)
    target.addView(systemRow)
    list.isScrollContainer = false
    list.isNestedScrollingEnabled = false
    list.setOnTouchListener { _, event ->
      if (event.action == android.view.MotionEvent.ACTION_MOVE) {
        if (event.y > list.height - dp(8)) return@setOnTouchListener true
        list.parent.requestDisallowInterceptTouchEvent(true)
      }
      false
    }
    target.addView(list, LinearLayout.LayoutParams(-1, -2))
    executor.execute {
      val result = runCatching { loadInstalledApps() }
      runOnUiThread {
        result.onSuccess { loaded ->
          apps = loaded
          loading.visibility = View.GONE
          list.visibility = View.VISIBLE
          updateList()
        }.onFailure { error ->
          loading.text = "Daftar aplikasi gagal dimuat."
          Toast.makeText(this, "Gagal memuat aplikasi: ${error.message ?: "kesalahan perangkat"}", Toast.LENGTH_LONG).show()
        }
      }
    }
    search.addTextChangedListener(object : TextWatcher {
      override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
      override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) { updateList() }
      override fun afterTextChanged(s: Editable?) = Unit
    })
    target.addView(selectedCount, LinearLayout.LayoutParams(-1, -2).apply {
      setMargins(dp(20), dp(6), dp(20), 0)
    })
    target.addView(save, LinearLayout.LayoutParams(-1, dp(54)).apply {
      setMargins(dp(18), dp(4), dp(18), dp(14))
    })
    updateList()
  }

  private fun loadInstalledApps(): List<InstalledApp> {
    val installed = packageManager.getInstalledApplications(PackageManager.GET_META_DATA)
    return installed
      .filterNot { it.packageName == packageName }
      .map { info ->
        InstalledApp(
          packageName = info.packageName,
          label = packageManager.getApplicationLabel(info).toString(),
          icon = runCatching { packageManager.getApplicationIcon(info) }.getOrElse { packageManager.defaultActivityIcon },
          isSystem = info.flags and ApplicationInfo.FLAG_SYSTEM != 0
        )
      }
      .sortedBy { it.label.lowercase(Locale.ROOT) }
  }

  private fun saveSettings(urlText: String, keyText: String, environmentPosition: Int, accountPicker: Spinner) {
    val url = urlText.trim().trimEnd('/')
    val parsed = runCatching { java.net.URI(url) }.getOrNull()
    if (url.length > 2048 || parsed == null || parsed.scheme != "https" || parsed.host.isNullOrBlank() || parsed.userInfo != null) {
      Toast.makeText(this, "Gunakan alamat server HTTPS yang valid.", Toast.LENGTH_LONG).show()
      return
    }
    val key = keyText.trim()
    if (key.isBlank()) {
      Toast.makeText(this, "Listener key wajib diisi.", Toast.LENGTH_LONG).show()
      return
    }
    environment = if (environmentPosition == 1) "production" else "sandbox"
    ListenerConfig.preferences(this).edit()
      .putString(ListenerConfig.ENVIRONMENT, environment)
      .putString(ListenerConfig.BASE_URL, url)
      .putString(ListenerConfig.apiKeyPreference(environment), key)
      .putString(
        ListenerConfig.accountPreference(environment),
        accountOptions.getOrNull(accountPicker.selectedItemPosition)?.first.orEmpty()
      )
      .apply()
    Toast.makeText(this, "Pengaturan berhasil disimpan.", Toast.LENGTH_SHORT).show()
    render("home")
  }

  private fun testConnection(baseUrl: String, key: String, env: String, statusView: TextView? = null) {
    if (baseUrl.isBlank() || key.isBlank()) {
      val message = "Isi URL server dan listener key terlebih dahulu."
      statusView?.text = message
      Toast.makeText(this, message, Toast.LENGTH_LONG).show()
      return
    }
    executor.execute {
      val result = runCatching {
        val url = URL("${baseUrl.trimEnd('/')}/api/listener/$env/health")
        require(url.protocol == "https") { "URL harus HTTPS" }
        val connection = url.openConnection() as HttpsURLConnection
        connection.requestMethod = "GET"
        connection.instanceFollowRedirects = false
        connection.connectTimeout = 8000
        connection.readTimeout = 8000
        connection.setRequestProperty("Authorization", "Bearer $key")
        val code = connection.responseCode
        connection.disconnect()
        if (code !in 200..299) error("Server merespons HTTP $code")
        "Koneksi $env berhasil."
      }.getOrElse { "Koneksi gagal: ${it.message ?: "kesalahan jaringan"}" }
      runOnUiThread {
        statusView?.text = result
        Toast.makeText(this, result, Toast.LENGTH_LONG).show()
      }
    }
  }

  private fun loadAccounts(
    baseUrl: String,
    key: String,
    env: String,
    picker: Spinner,
    prefs: android.content.SharedPreferences
  ) {
    if (baseUrl.isBlank() || key.isBlank()) {
      Toast.makeText(this, "Isi URL server dan listener key terlebih dahulu.", Toast.LENGTH_LONG).show()
      return
    }
    executor.execute {
      val result = runCatching {
        val url = URL(ListenerConfig.accountsEndpoint(baseUrl, env))
        val connection = url.openConnection() as HttpsURLConnection
        connection.requestMethod = "GET"
        connection.instanceFollowRedirects = false
        connection.connectTimeout = 8000
        connection.readTimeout = 8000
        connection.setRequestProperty("Authorization", "Bearer $key")
        val status = connection.responseCode
        if (status !in 200..299) {
          connection.disconnect()
          error("Server merespons HTTP $status")
        }
        val response = connection.inputStream.bufferedReader().use { it.readText() }
        connection.disconnect()
        val json = org.json.JSONArray(response)
        (0 until json.length()).map { index ->
          val item = json.getJSONObject(index)
          val detail = listOfNotNull(
            item.optString("bank").takeIf { it.isNotBlank() && it != "null" },
            item.optString("account_number_masked").takeIf { it.isNotBlank() && it != "null" }
          ).joinToString(" | ")
          item.getString("id") to if (detail.isBlank()) item.getString("name") else "${item.getString("name")} ($detail)"
        }
      }
      runOnUiThread {
        result.onSuccess { loaded ->
          accountOptions = listOf("" to "Rekening aktif default") + loaded
          picker.adapter = accountAdapter(accountOptions)
          val selected = prefs.getString(ListenerConfig.accountPreference(env), "").orEmpty()
          picker.setSelection(accountOptions.indexOfFirst { it.first == selected }.coerceAtLeast(0))
          Toast.makeText(this, "${loaded.size} rekening aktif dimuat.", Toast.LENGTH_SHORT).show()
        }.onFailure { error ->
          Toast.makeText(this, "Gagal memuat rekening: ${error.message ?: "kesalahan jaringan"}", Toast.LENGTH_LONG).show()
        }
      }
    }
  }

  private fun startDashboardPairing() {
    val options = GmsBarcodeScannerOptions.Builder()
      .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
      .build()
    GmsBarcodeScanning.getClient(this, options).startScan()
      .addOnSuccessListener { barcode ->
        val rawValue = barcode.rawValue
        if (rawValue.isNullOrBlank()) {
          Toast.makeText(this, "QR pairing tidak berisi data.", Toast.LENGTH_LONG).show()
        } else {
          val pairingInfo = runCatching {
            val pairing = JSONObject(rawValue)
            require(pairing.optString("type") == "qris-listener-pairing" && pairing.optInt("version") == 1)
            val serverUrl = pairing.getString("server_url")
            val parsed = java.net.URI(serverUrl)
            require(parsed.scheme == "https" && !parsed.host.isNullOrBlank() && parsed.userInfo == null)
            val env = pairing.getString("environment")
            require(env == "sandbox" || env == "production")
            serverUrl to env
          }
          pairingInfo.onSuccess { (serverUrl, env) ->
            AlertDialog.Builder(this)
              .setTitle("Konfirmasi pairing")
              .setMessage("Pair perangkat ke server berikut?\n\n$serverUrl\nEnvironment: ${environmentName(env)}")
              .setNegativeButton("Batal", null)
              .setPositiveButton("Pair perangkat") { _, _ -> claimDashboardPairing(rawValue) }
              .show()
          }.onFailure { error ->
            Toast.makeText(this, "QR pairing tidak valid: ${error.message ?: "format tidak didukung"}", Toast.LENGTH_LONG).show()
          }
        }
      }
      .addOnCanceledListener { }
      .addOnFailureListener { error ->
        val message = if (error is ApiException && error.statusCode == CommonStatusCodes.SERVICE_DISABLED) {
          "Google Play services perlu memperbarui pemindai QR."
        } else {
          "Pemindai QR gagal: ${error.message ?: "kesalahan perangkat"}"
        }
        Toast.makeText(this, message, Toast.LENGTH_LONG).show()
      }
  }

  private fun claimDashboardPairing(rawValue: String) {
    executor.execute {
      val result = runCatching {
        val pairing = JSONObject(rawValue)
        require(pairing.optString("type") == "qris-listener-pairing" && pairing.optInt("version") == 1) {
          "QR bukan pairing listener yang didukung"
        }
        val serverUrl = pairing.getString("server_url")
        val parsed = java.net.URI(serverUrl)
        require(parsed.scheme == "https" && !parsed.host.isNullOrBlank() && parsed.userInfo == null) {
          "URL pairing harus HTTPS yang valid"
        }
        val env = pairing.getString("environment")
        require(env == "sandbox" || env == "production") { "Environment pairing tidak valid" }
        val token = pairing.getString("token")
        require(token.matches(Regex("^[A-Za-z0-9_-]{43}$"))) { "Token pairing tidak valid" }

        val url = URL("${serverUrl.trimEnd('/')}/api/listener-pairings/claim")
        val connection = url.openConnection() as HttpsURLConnection
        connection.requestMethod = "POST"
        connection.instanceFollowRedirects = false
        connection.connectTimeout = 10_000
        connection.readTimeout = 10_000
        connection.doOutput = true
        connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        val body = JSONObject().put("token", token).toString()
        connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
        val status = connection.responseCode
        val responseText = (if (status in 200..299) connection.inputStream else connection.errorStream)
          ?.bufferedReader()?.use { it.readText() }.orEmpty()
        connection.disconnect()
        val response = JSONObject(responseText)
        if (status !in 200..299) error(response.optString("error").ifBlank { "Server merespons HTTP $status" })
        require(response.getString("environment") == env) { "Environment hasil pairing tidak sesuai" }
        val newKey = response.getString("key")
        require(newKey.startsWith(if (env == "production") "qlk_live_" else "qlk_sandbox_")) {
          "Server memberikan listener key dengan format yang tidak valid"
        }
        ListenerConfig.preferences(this).edit()
          .putString(ListenerConfig.ENVIRONMENT, env)
          .putString(ListenerConfig.BASE_URL, parsed.toString().trimEnd('/'))
          .putString(ListenerConfig.apiKeyPreference(env), newKey)
          .apply()
        env
      }
      runOnUiThread {
        result.onSuccess { pairedEnvironment ->
          environment = pairedEnvironment
          Toast.makeText(
            this,
            "Perangkat berhasil dipair ke ${environmentName(pairedEnvironment)}. Atur allowlist aplikasi di Settings.",
            Toast.LENGTH_LONG
          ).show()
          render("home")
        }.onFailure { error ->
          Toast.makeText(this, "Pairing gagal: ${error.message ?: "kesalahan jaringan"}", Toast.LENGTH_LONG).show()
        }
      }
    }
  }

  private fun showSandboxDialog() {
    if (environment != "sandbox") return
    val amountInput = editText("Contoh: 50137", "")
    amountInput.inputType = android.text.InputType.TYPE_CLASS_NUMBER
    val container = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(24), dp(8), dp(24), 0)
      addView(label("Nominal total yang tercantum pada QR order Sandbox.", 14f, MUTED, false))
      addView(amountInput, matchWidth())
    }
    AlertDialog.Builder(this)
      .setTitle("Simulasi pembayaran")
      .setView(container)
      .setNegativeButton("Batal", null)
      .setPositiveButton("Kirim simulasi", null)
      .create().also { dialog ->
        dialog.setOnShowListener {
          dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            val amount = amountInput.text.toString().trim().toLongOrNull()
            if (amount == null || amount <= 0) {
              amountInput.error = "Masukkan nominal positif"
              return@setOnClickListener
            }
            val reference = "sandbox-test-${System.currentTimeMillis()}"
            val prefs = ListenerConfig.preferences(this)
            val source = "Sandbox test"
            val occurredAt = Instant.now().toString()
            ListenerActivityLog.recordDetected(this, reference, amount, source, occurredAt)
            MutationDelivery.enqueue(
              this,
              reference,
              amount,
              source,
              occurredAt,
              "sandbox",
              prefs.getString(ListenerConfig.accountPreference("sandbox"), null)
            )
            Toast.makeText(this, "Mutasi sintetis dimasukkan ke antrean.", Toast.LENGTH_LONG).show()
            dialog.dismiss()
          }
        }
        dialog.show()
      }
  }

  private fun refreshQueueStatus() {
    val status = queueStatusView ?: return
    WorkManager.getInstance(this).getWorkInfosByTag("listener-delivery").addListener({
      runCatching { WorkManager.getInstance(this).getWorkInfosByTag("listener-delivery").get() }
        .onSuccess { work ->
          val queued = work.count { !it.state.isFinished }
          val failed = work.count { it.state == androidx.work.WorkInfo.State.FAILED }
          runOnUiThread {
            if (queueStatusView === status) {
              status.text = when {
                failed > 0 -> "$queued mutasi menunggu · $failed gagal"
                queued > 0 -> "$queued mutasi dalam antrean"
                else -> "Antrean pengiriman kosong"
              }
            }
          }
        }
        .onFailure { error ->
          android.util.Log.e("QrisListenerHome", "Could not read delivery queue state", error)
          runOnUiThread {
            if (queueStatusView === status) status.text = "Status antrean tidak dapat dimuat."
          }
        }
    }, executor)
  }

  private fun refreshHomeData() {
    if (page != "home" || !::content.isInitialized) return
    val entries = ListenerActivityLog.entries(this)
    detectedValueView?.text = "◉ ${ListenerActivityLog.detectedCount(this)}"
    lastSentValueView?.text = "↥ ${ListenerActivityLog.lastSentAt(this)?.let(::formatClock) ?: "—"}"

    val latest = entries.firstOrNull()
    lastPaymentStatusView?.apply {
      text = latest?.status ?: "WAITING"
      val delivered = latest?.status == "PAID" || latest?.status == "Terkirim"
      setTextColor(if (delivered) TEAL else MUTED)
      background = rounded(if (delivered) Color.rgb(16, 67, 63) else SURFACE_ALT, dp(18))
    }
    lastPaymentAmountView?.text = latest?.let { formatMoney(it.amount) } ?: "Belum ada pembayaran"
    lastPaymentSourceView?.text = latest?.source ?: "Pembayaran terdeteksi akan tampil di sini"
    lastPaymentTimeView?.text = latest?.let { formatDateTime(it.sentAt ?: it.occurredAt) }.orEmpty()
    activityCountView?.text = "${entries.size} entries"

    activityListView?.let { rows ->
      rows.removeAllViews()
      if (entries.isEmpty()) {
        rows.addView(label("Belum ada aktivitas pembayaran.", 14f, MUTED, false))
      } else {
        entries.take(4).forEach { entry ->
          val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(10), dp(10), dp(10), dp(10))
            background = rounded(SURFACE_ALT, dp(14))
          }
          row.addView(label("●", 13f, TEAL, true), LinearLayout.LayoutParams(dp(22), -2))
          val details = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
          details.addView(label("${formatMoney(entry.amount)} · ${entry.source}", 14f, Color.WHITE, true))
          details.addView(label(formatDateTime(entry.sentAt ?: entry.occurredAt), 12f, MUTED, false))
          row.addView(details, LinearLayout.LayoutParams(0, -2, 1f))
          row.addView(statusPill(entry.status))
          rows.addView(row, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(8) })
        }
      }
    }
  }

  private fun notificationPermissionGranted(): Boolean {
    val manager = getSystemService(NOTIFICATION_SERVICE) as android.app.NotificationManager
    return if (Build.VERSION.SDK_INT >= 27) {
      manager.isNotificationListenerAccessGranted(ComponentName(this, PaymentNotificationService::class.java))
    } else {
      Settings.Secure.getString(contentResolver, "enabled_notification_listeners")
        ?.contains(packageName) == true
    }
  }

  private fun batteryOptimizationDisabled(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
    val manager = getSystemService(POWER_SERVICE) as PowerManager
    return manager.isIgnoringBatteryOptimizations(packageName)
  }

  private fun refreshChecklistPanel(target: LinearLayout? = checklistPanelView) {
    val checklist = target ?: return
    checklist.removeAllViews()
    checklist.addView(label("Setup checklist", if (page == "home") 18f else 17f, Color.WHITE, true))

    val prefs = ListenerConfig.preferences(this)
    val notificationReady = notificationPermissionGranted()
    val batteryReady = batteryOptimizationDisabled()
    val forwardAllApps = prefs.getBoolean(ListenerConfig.FORWARD_ALL_APPS, false)
    val selectedPackages = ListenerConfig.selectedPackages(prefs)
    val filterReady = forwardAllApps || selectedPackages.isNotEmpty()
    val serverUrl = prefs.getString(ListenerConfig.BASE_URL, "").orEmpty()
    val apiKey = prefs.getString(ListenerConfig.apiKeyPreference(environment), "").orEmpty()
    val serverReady = serverUrl.isNotBlank() && apiKey.isNotBlank()

    checklist.addView(checklist.checklistRow(
      "Notification access",
      if (notificationReady) "Aktif" else "Belum aktif",
      notificationReady,
      if (notificationReady) "Izin diberikan" else "Buka pengaturan akses notifikasi"
    ) { openNotificationSettings() })
    checklist.addView(checklist.checklistRow(
      "Battery optimization",
      if (batteryReady) "Tidak dibatasi" else "Pembatasan aktif",
      batteryReady,
      if (batteryReady) "Penggunaan latar belakang diizinkan" else "Buka pengaturan optimasi baterai"
    ) { openBatterySettings() })
    checklist.addView(checklist.checklistRow(
      "Auto-start",
      "Periksa pengaturan perangkat",
      false,
      "Status tidak dapat diperiksa otomatis"
    ) { showAutostartGuide() })
    checklist.addView(checklist.checklistRow(
      "Notification filtering",
      if (forwardAllApps) "Semua aplikasi" else "${selectedPackages.size} aplikasi dipilih",
      filterReady,
      if (filterReady) "Atur aplikasi yang diamati" else "Pilih aplikasi yang akan diamati"
    ) { render("managed-apps") })
    checklist.addView(checklist.checklistRow(
      "Server connection",
      if (serverReady) environmentLabel() else "Belum dikonfigurasi",
      serverReady,
      if (serverReady) "Ubah koneksi server" else "Atur koneksi server"
    ) { render("settings") })
  }

  private fun activateListener() {
    ListenerConfig.preferences(this).edit().putBoolean(ListenerConfig.LISTENER_ENABLED, true).apply()
    runCatching {
      startService(Intent(this, PaymentNotificationService::class.java).apply {
        action = PaymentNotificationService.ACTION_SHOW_STATUS
      })
    }.onFailure {
      android.util.Log.e("QrisListenerHome", "Could not show listener status notification", it)
    }
    render("home")
  }

  private fun openAppNotificationSettings() {
    val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
    } else {
      Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))
    }
    startActivity(intent)
  }

  private fun openNotificationSettings() {
    startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
  }

  private fun openBatterySettings() {
    val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
    } else {
      Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))
    }
    startActivity(intent)
  }

  private fun showAutostartGuide() {
    val manufacturer = Build.MANUFACTURER.orEmpty().lowercase(Locale.ROOT)
    val instructions = when {
      manufacturer.contains("xiaomi") || manufacturer.contains("redmi") || manufacturer.contains("poco") ->
        "Buka Security → Permissions → Autostart, lalu izinkan QRIS Listener."
      manufacturer.contains("oppo") || manufacturer.contains("realme") || manufacturer.contains("oneplus") ->
        "Buka App management → QRIS Listener → Battery usage, lalu izinkan aktivitas latar belakang dan auto-launch jika tersedia."
      manufacturer.contains("vivo") || manufacturer.contains("iqoo") ->
        "Buka iManager → App management → Autostart, lalu izinkan QRIS Listener."
      manufacturer.contains("samsung") ->
        "Buka Battery → Background usage limits dan keluarkan QRIS Listener dari Sleeping apps."
      manufacturer.contains("huawei") || manufacturer.contains("honor") ->
        "Buka App launch → QRIS Listener, nonaktifkan pengelolaan otomatis dan izinkan berjalan di latar belakang."
      else ->
        "Buka pengaturan baterai aplikasi dan izinkan aktivitas latar belakang atau autostart jika tersedia."
    }
    AlertDialog.Builder(this)
      .setTitle("Panduan autostart")
      .setMessage(
        "$instructions\n\nMenu dapat berbeda menurut versi Android. Nonaktifkan juga pembatasan baterai untuk aplikasi ini."
      )
      .setNegativeButton("Tutup", null)
      .setPositiveButton("Info aplikasi") { _, _ ->
        startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
      }
      .show()
  }

  private fun scrollContent(parent: LinearLayout): LinearLayout {
    val column = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(18), dp(12), dp(18), dp(20))
    }
    parent.addView(ScrollView(this).apply {
      clipToPadding = false
      addView(column)
    }, LinearLayout.LayoutParams(-1, 0, 1f))
    content = column
    return column
  }

  private fun topBar(title: String, back: () -> Unit) = LinearLayout(this).apply {
    orientation = LinearLayout.HORIZONTAL
    gravity = Gravity.CENTER_VERTICAL
    setPadding(dp(16), dp(12), dp(18), dp(12))
    val backButton = Button(this@MainActivity).apply {
      text = "‹"
      textSize = 30f
      contentDescription = "Kembali"
      setTextColor(Color.WHITE)
      background = rounded(Color.TRANSPARENT, dp(12))
      setOnClickListener { back() }
    }
    addView(backButton, LinearLayout.LayoutParams(dp(48), dp(48)))
    addView(label(title, 22f, Color.WHITE, true), LinearLayout.LayoutParams(0, -2, 1f))
  }

  private fun panel(build: LinearLayout.() -> Unit): LinearLayout {
    val view = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(18), dp(16), dp(18), dp(16))
      background = rounded(SURFACE, dp(22))
      build()
    }
    content.addView(view, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(14) })
    return view
  }

  private fun summaryCard(icon: String, value: String, caption: String) = LinearLayout(this).apply {
    orientation = LinearLayout.VERTICAL
    gravity = Gravity.CENTER_VERTICAL
    setPadding(dp(16), dp(14), dp(14), dp(14))
    background = rounded(SURFACE_ALT, dp(22))
    addView(label("$icon  $value", 19f, Color.WHITE, true))
    addView(label(caption, 12f, MUTED, false))
  }

  private fun LinearLayout.checklistRow(
    title: String,
    state: String,
    ready: Boolean,
    actionLabel: String,
    action: () -> Unit
  ): View {
    val row = LinearLayout(this@MainActivity).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      minimumHeight = dp(56)
      setPadding(0, dp(10), 0, dp(10))
      isClickable = true
      isFocusable = true
      contentDescription = "$title. $state. $actionLabel"
      setOnClickListener { action() }
    }
    val text = LinearLayout(this@MainActivity).apply { orientation = LinearLayout.VERTICAL }
    text.addView(label(title, 14f, Color.WHITE, false))
    text.addView(label("$state · $actionLabel", 11f, if (ready) TEAL else MUTED, false))
    row.addView(text, LinearLayout.LayoutParams(0, -2, 1f))
    row.addView(label(if (ready) "✓" else "›", 20f, if (ready) TEAL else INDIGO, true))
    val container = LinearLayout(this@MainActivity).apply { orientation = LinearLayout.VERTICAL }
    container.addView(row)
    container.addView(View(this@MainActivity).apply { setBackgroundColor(BORDER) }, LinearLayout.LayoutParams(-1, dp(1)))
    return container
  }

  private fun statusPill(text: String) = TextView(this).apply {
    this.text = text
    textSize = 11f
    typeface = Typeface.DEFAULT_BOLD
    setTextColor(if (text == "PAID" || text == "Terkirim") TEAL else MUTED)
    gravity = Gravity.CENTER
    setPadding(dp(10), dp(5), dp(10), dp(5))
    background = rounded(if (text == "PAID" || text == "Terkirim") Color.rgb(16, 67, 63) else SURFACE_ALT, dp(18))
  }

  private fun button(text: String, primary: Boolean, action: () -> Unit) = Button(this).apply {
    this.text = text
    isAllCaps = false
    textSize = 14f
    minHeight = dp(48)
    setTextColor(if (primary) Color.WHITE else Color.rgb(190, 194, 255))
    background = rounded(if (primary) INDIGO else SURFACE_ALT, dp(15))
    setOnClickListener { action() }
  }

  private fun filterButton(text: String, selected: Boolean) = Button(this).apply {
    this.text = text
    isAllCaps = false
    textSize = 13f
    minHeight = dp(42)
    setTextColor(Color.WHITE)
    background = rounded(if (selected) INDIGO else SURFACE, dp(14))
  }

  private fun accountAdapter(options: List<Pair<String, String>>) =
    spinnerAdapter(options.map { it.second })

  private fun spinnerAdapter(values: List<String>) = object : ArrayAdapter<String>(
    this,
    android.R.layout.simple_spinner_item,
    values
  ) {
    override fun getView(position: Int, convertView: View?, parent: ViewGroup): View =
      super.getView(position, convertView, parent).also { view ->
        (view as? TextView)?.apply {
          setTextColor(Color.WHITE)
          textSize = 14f
        }
      }

    override fun getDropDownView(position: Int, convertView: View?, parent: ViewGroup): View =
      super.getDropDownView(position, convertView, parent).also { view ->
        (view as? TextView)?.apply {
          setTextColor(Color.WHITE)
          setBackgroundColor(SURFACE_ALT)
          setPadding(dp(14), dp(12), dp(14), dp(12))
        }
      }
  }.apply { setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item) }

  private fun editText(hintText: String, value: String, password: Boolean = false) = EditText(this).apply {
    hint = hintText
    setText(value)
    textSize = 14f
    setTextColor(Color.WHITE)
    setHintTextColor(MUTED)
    setSingleLine(true)
    inputType = if (password) 129 else android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_URI
    setPadding(dp(14), dp(10), dp(14), dp(10))
    background = rounded(SURFACE_ALT, dp(14))
    val params = LinearLayout.LayoutParams(-1, dp(52)).apply { topMargin = dp(7); bottomMargin = dp(12) }
    layoutParams = params
  }

  private fun label(text: String, size: Float, color: Int, bold: Boolean) = TextView(this).apply {
    this.text = text
    textSize = size
    setTextColor(color)
    if (bold) setTypeface(typeface, Typeface.BOLD)
    setPadding(0, dp(3), 0, dp(6))
  }

  private fun formatMoney(amount: Long): String =
    NumberFormat.getCurrencyInstance(Locale("id", "ID")).format(amount).replace(",00", "")

  private fun formatDateTime(value: String): String = runCatching {
    DateTimeFormatter.ofPattern("HH:mm · dd MMM yyyy", Locale("id", "ID"))
      .withZone(ZoneId.systemDefault())
      .format(Instant.parse(value))
  }.getOrElse { value }

  private fun formatClock(value: String): String = runCatching {
    DateTimeFormatter.ofPattern("HH:mm", Locale("id", "ID"))
      .withZone(ZoneId.systemDefault())
      .format(Instant.parse(value))
  }.getOrElse { value }

  private fun environmentLabel() = environmentName(environment)
  private fun environmentName(value: String) = if (value == "production") "Production" else "Sandbox"

  private fun rounded(color: Int, radius: Int) = GradientDrawable().apply {
    setColor(color)
    cornerRadius = radius.toFloat()
  }

  private fun matchWidth() = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
  private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

  companion object {
    private const val NOTIFICATION_PERMISSION_REQUEST = 42
    private val BG = Color.rgb(9, 14, 28)
    private val SURFACE = Color.rgb(20, 28, 46)
    private val SURFACE_ALT = Color.rgb(38, 45, 70)
    private val BORDER = Color.rgb(42, 52, 78)
    private val MUTED = Color.rgb(164, 174, 193)
    private val TEAL = Color.rgb(12, 185, 143)
    private val INDIGO = Color.rgb(100, 99, 242)
  }
}
