package ae.cupscafe.robot

import android.app.ActivityOptions
import android.app.Notification
import android.os.Build
import android.os.PowerManager
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * When a partner app posts a notification (a new order), wake the screen and open it, so the
 * order screen shows and the order reader can read it. Only for the apps picked in Cups Robot.
 */
class NewOrderListener : NotificationListenerService() {
    private val opened = LinkedHashMap<String, Long>()

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        sbn ?: return
        val channel = Prefs.channelFor(this, sbn.packageName) ?: return
        val n = sbn.notification ?: return
        if (n.flags and Notification.FLAG_ONGOING_EVENT != 0) return
        if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
        // The same notification updated (sound repeats, timers): open it once.
        val key = sbn.key
        if (opened.containsKey(key)) return
        opened[key] = System.currentTimeMillis()
        while (opened.size > 50) opened.remove(opened.keys.first())

        val title = n.extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        Prefs.log(this, "${Prefs.CHANNEL_NAMES[channel]}: ${title.take(60)}")
        if (!Prefs.openOrders(this)) return
        wake()
        val pi = n.contentIntent ?: return
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                val opts = ActivityOptions.makeBasic()
                    .setPendingIntentBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED)
                pi.send(this, 0, null, null, null, null, opts.toBundle())
            } else {
                pi.send()
            }
        } catch (e: Exception) {
            Prefs.log(this, "Couldn't open the order: ${e.javaClass.simpleName}")
        }
    }

    @Suppress("DEPRECATION")
    private fun wake() {
        try {
            val pm = getSystemService(POWER_SERVICE) as PowerManager
            pm.newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP, "cups:neworder")
                .acquire(60_000)
        } catch (_: Exception) { /* screen already on */ }
    }
}
