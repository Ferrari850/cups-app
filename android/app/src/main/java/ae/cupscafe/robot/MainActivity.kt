package ae.cupscafe.robot

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Typeface
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.InputType
import android.view.WindowManager
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONObject

/**
 * The robot's one screen: pair with Cups, pick which app is Talabat, Beanz and Falik, switch the
 * reader on, and see what it did last.
 */
class MainActivity : Activity() {
    private lateinit var status: TextView
    private lateinit var log: TextView
    private lateinit var server: EditText
    private lateinit var code: EditText
    private val apps = HashMap<String, TextView>()
    private val ui = Handler(Looper.getMainLooper())
    private val refresher = object : Runnable {
        override fun run() { refresh(); ui.postDelayed(this, 3000) }
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val col = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(20), dp(20), dp(40))
        }
        fun title(s: String) = col.addView(TextView(this).apply {
            text = s; textSize = 20f; setTypeface(typeface, Typeface.BOLD); setPadding(0, dp(18), 0, dp(6))
        })
        fun note(s: String) = col.addView(TextView(this).apply { text = s; textSize = 15f; setPadding(0, 0, 0, dp(6)) })
        fun button(s: String, go: () -> Unit) = Button(this).apply {
            text = s; minHeight = dp(48); setOnClickListener { go() }
        }.also { col.addView(it) }

        col.addView(TextView(this).apply { text = "Cups Robot"; textSize = 26f; setTypeface(typeface, Typeface.BOLD) })
        note("Enters Talabat, Beanz and Falik orders into the Cups POS by itself.")
        status = TextView(this).apply { textSize = 16f; setPadding(0, dp(10), 0, dp(4)) }
        col.addView(status)

        title("1. Pair with Cups")
        note("In Cups: More > Delivery robot > Pair a tablet. Type the 6-digit code here.")
        server = EditText(this).apply {
            setText(Prefs.server(this@MainActivity)); inputType = InputType.TYPE_TEXT_VARIATION_URI; hint = "Cups address"
        }
        col.addView(server)
        code = EditText(this).apply { inputType = InputType.TYPE_CLASS_NUMBER; hint = "Pairing code" }
        col.addView(code)
        button("Pair") { pair() }

        title("2. Which app is which")
        for (ch in Prefs.CHANNELS) {
            val name = Prefs.CHANNEL_NAMES[ch]!!
            val label = TextView(this).apply { textSize = 15f }
            apps[ch] = label
            col.addView(label)
            button("Choose the $name app") { chooseApp(ch) }
        }

        title("3. Switch the robot on")
        note("Turn on \"Cups Robot: read delivery orders\" under Accessibility, and Cups Robot under Notification access.")
        button("Open Accessibility") { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
        button("Open Notification access") { startActivity(Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS")) }
        col.addView(CheckBox(this).apply {
            text = "Open each new order from its notification"
            isChecked = Prefs.openOrders(this@MainActivity)
            minHeight = dp(48)
            setOnCheckedChangeListener { _, on -> Prefs.setOpenOrders(this@MainActivity, on) }
        })
        note("Keep the tablet on the charger and on Wi-Fi. In Developer options, turn on \"Stay awake\".")
        button("Check the connection") { check() }

        title("What the robot did")
        log = TextView(this).apply { textSize = 13f; typeface = Typeface.MONOSPACE; setTextIsSelectable(true) }
        col.addView(log)

        setContentView(ScrollView(this).apply { addView(col); isFillViewport = true })
        autoPick()
    }

    override fun onResume() { super.onResume(); ui.post(refresher) }
    override fun onPause() { super.onPause(); ui.removeCallbacks(refresher) }

    private fun refresh() {
        val paired = Prefs.token(this) != null
        val reader = OrderReaderService.readerOn(this)
        val listener = OrderReaderService.listenerOn(this)
        val lines = listOf(
            if (paired) "✓ Paired as ${Prefs.deviceName(this) ?: "tablet"}" else "✗ Not paired",
            if (reader) "✓ Order reader on" else "✗ Order reader off (Accessibility)",
            if (listener) "✓ New-order notifications on" else "✗ Notification access off",
            "Screens waiting to send: ${Sender.waiting(this)}",
        )
        status.text = lines.joinToString("\n")
        for (ch in Prefs.CHANNELS) {
            val pkg = Prefs.packageFor(this, ch)
            apps[ch]?.text = "${Prefs.CHANNEL_NAMES[ch]}: " + (pkg?.let { labelOf(it) } ?: "not chosen")
        }
        log.text = Prefs.logLines(this).joinToString("\n").ifEmpty { "Nothing yet." }
    }

    private fun labelOf(pkg: String): String = try {
        packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString() + "  ($pkg)"
    } catch (_: Exception) {
        "$pkg (not installed)"
    }

    private fun launchable(): List<Pair<String, String>> {
        val i = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        return packageManager.queryIntentActivities(i, 0)
            .map { it.activityInfo.packageName to it.loadLabel(packageManager).toString() }
            .filter { it.first != packageName }
            .distinctBy { it.first }
            .sortedBy { it.second.lowercase() }
    }

    /** First run: pick the apps whose name gives them away. */
    private fun autoPick() {
        val list = launchable()
        for (ch in Prefs.CHANNELS) {
            if (Prefs.packageFor(this, ch) != null) continue
            val hit = list.filter { (pkg, label) -> pkg.contains(ch, true) || label.contains(ch, true) }
            if (hit.size == 1) Prefs.setPackage(this, ch, hit[0].first)
        }
    }

    private fun chooseApp(channel: String) {
        val list = launchable()
        val names = (listOf("None") + list.map { "${it.second}\n${it.first}" }).toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("Which app is ${Prefs.CHANNEL_NAMES[channel]}?")
            .setItems(names) { _, which ->
                Prefs.setPackage(this, channel, if (which == 0) null else list[which - 1].first)
                refresh()
            }
            .show()
    }

    private fun pair() {
        Prefs.setServer(this, server.text.toString().ifBlank { Prefs.DEFAULT_SERVER })
        val c = code.text.toString().filter { it.isDigit() }
        if (c.length != 6) return toast("The code has 6 digits")
        Thread {
            val msg = try {
                val a = Api.post(this, "/api/robot/pair", JSONObject().put("code", c).put("version", Api.version(this)), auth = false)
                if (a.status == 200 && a.body?.optString("token").orEmpty().isNotEmpty()) {
                    Prefs.setToken(this, a.body!!.getString("token"), a.body.optString("name"))
                    Prefs.log(this, "Paired with ${Prefs.server(this)}")
                    Sender.kick(this)
                    "Paired"
                } else if (a.status == 404) "That code is wrong or expired. Make a new one in Cups." else "Couldn't pair (${a.status})"
            } catch (e: Exception) {
                "No connection to ${Prefs.server(this)}"
            }
            ui.post { toast(msg); code.setText(""); refresh() }
        }.start()
    }

    private fun check() {
        Thread {
            val msg = try {
                val a = Api.ping(this, OrderReaderService.problems(this))
                when (a.status) {
                    200 -> "Connected to Cups"
                    401 -> "Not paired"
                    else -> "Cups answered ${a.status}"
                }
            } catch (_: Exception) {
                "No connection to ${Prefs.server(this)}"
            }
            ui.post { toast(msg) }
        }.start()
    }

    private fun toast(s: String) = android.widget.Toast.makeText(this, s, android.widget.Toast.LENGTH_LONG).show()

}
