package ae.cupscafe.robot

import android.accessibilityservice.AccessibilityService
import android.content.ComponentName
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

/**
 * Reads the screen of the partner apps picked in Cups Robot (only those) and sends what an order
 * screen says to Cups. It reads text only: no taps, no typing, no screenshots. A screen is sent
 * again only when its words change (clocks and "2 min ago" don't count).
 */
class OrderReaderService : AccessibilityService() {
    private val handler = Handler(Looper.getMainLooper())
    private val lastKey = HashMap<String, String>()
    private var readPlanned = false
    private val read = Runnable { readPlanned = false; readNow() }
    private val ping = object : Runnable {
        override fun run() {
            val ctx = this@OrderReaderService
            Thread {
                try { Api.ping(ctx, problems(ctx)) } catch (_: Exception) { /* offline: try at the next one */ }
            }.start()
            handler.postDelayed(this, 5 * 60_000L)
        }
    }

    override fun onServiceConnected() {
        Prefs.log(this, "Order reader on")
        handler.post(ping)
        Sender.kick(this)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val pkg = event?.packageName?.toString() ?: return
        if (Prefs.channelFor(this, pkg) == null) return
        // Apps redraw many times a second: read once things settle, at most every 1.5 s.
        if (!readPlanned) {
            readPlanned = true
            handler.postDelayed(read, 1500)
        }
    }

    private fun readNow() {
        val root = try { rootInActiveWindow } catch (_: Exception) { null } ?: return
        val pkg = root.packageName?.toString() ?: return
        val channel = Prefs.channelFor(this, pkg) ?: return
        val lines = ArrayList<String>()
        collect(root, lines, 0)
        val text = lines.joinToString("\n").take(15000)
        if (text.length < 15) return
        val key = screenKey(text)
        if (lastKey[pkg] == key) return
        lastKey[pkg] = key
        Sender.send(this, channel, text)
    }

    /** The words on the screen in reading order, one element per line. */
    private fun collect(node: AccessibilityNodeInfo?, out: ArrayList<String>, depth: Int) {
        if (node == null || depth > 80 || out.size > 1500) return
        val t = node.text?.toString()?.trim().orEmpty()
        val d = node.contentDescription?.toString()?.trim().orEmpty()
        for (s in listOf(t, d)) {
            if (s.isNotEmpty() && (out.isEmpty() || out.last() != s)) out.add(s.replace("\n", " "))
        }
        for (i in 0 until node.childCount) collect(node.getChild(i), out, depth + 1)
    }

    override fun onInterrupt() {}

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    companion object {
        /** Same idea as screenKey() in the Cups app: leave out what changes by itself. */
        fun screenKey(text: String): String = text
            .replace(Regex("\\b\\d{1,2}:\\d{2}(:\\d{2})?\\s*(am|pm|ص|م)?", RegexOption.IGNORE_CASE), "")
            .replace(Regex("\\d+\\s*(s|sec|secs|seconds?|m|min|mins|minutes?|h|hr|hrs|hours?|ثانية|ثوان|دقيقة|دقائق|ساعة|ساعات)\\b(\\s*ago)?", RegexOption.IGNORE_CASE), "")
            .replace(Regex("\\s+"), " ")
            .trim()

        /** What is not set up yet, for More > Delivery robot. */
        fun problems(ctx: android.content.Context): String? {
            val out = ArrayList<String>()
            val missing = Prefs.CHANNELS.filter { Prefs.packageFor(ctx, it) == null }.map { Prefs.CHANNEL_NAMES[it] }
            if (missing.isNotEmpty()) out.add("No app picked for ${missing.joinToString(", ")}")
            if (!listenerOn(ctx)) out.add("Notification access is off")
            if (Sender.waiting(ctx) > 3) out.add("${Sender.waiting(ctx)} screens waiting to be sent")
            return out.joinToString(". ").ifEmpty { null }
        }

        fun readerOn(ctx: android.content.Context): Boolean {
            val list = Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
            val me = ComponentName(ctx, OrderReaderService::class.java)
            return list.split(':').any { ComponentName.unflattenFromString(it) == me }
        }

        fun listenerOn(ctx: android.content.Context): Boolean {
            val list = Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners") ?: return false
            val me = ComponentName(ctx, NewOrderListener::class.java)
            return list.split(':').any { ComponentName.unflattenFromString(it) == me }
        }
    }
}
