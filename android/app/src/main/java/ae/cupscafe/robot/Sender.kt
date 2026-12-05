package ae.cupscafe.robot

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Sends order screens to Cups, one at a time, in order. Screens wait on the tablet (and survive a
 * restart) until Cups has them, so an order read while the internet was down is not lost.
 */
object Sender {
    private val worker = Executors.newSingleThreadScheduledExecutor()
    @Volatile private var retryPlanned = false
    private const val MAX_WAITING = 25
    private const val MAX_TRIES = 4

    fun send(ctx: Context, channel: String, text: String) {
        val app = ctx.applicationContext
        worker.execute {
            val q = JSONArray(Prefs.queue(app))
            // The same screen already waiting: keep one.
            for (i in 0 until q.length()) {
                val o = q.getJSONObject(i)
                if (o.optString("channel") == channel && o.optString("text") == text) return@execute
            }
            q.put(JSONObject().put("channel", channel).put("text", text).put("at", System.currentTimeMillis()).put("tries", 0))
            while (q.length() > MAX_WAITING) q.remove(0)
            Prefs.setQueue(app, q.toString())
            flush(app)
        }
    }

    fun waiting(ctx: Context): Int = JSONArray(Prefs.queue(ctx)).length()

    private fun flush(ctx: Context) {
        while (true) {
            val q = JSONArray(Prefs.queue(ctx))
            if (q.length() == 0) return
            if (Prefs.token(ctx) == null) return
            val item = q.getJSONObject(0)
            val channel = item.optString("channel")
            val name = Prefs.CHANNEL_NAMES[channel] ?: channel
            val answer = try {
                Api.post(ctx, "/api/robot/screen", JSONObject().put("channel", channel).put("text", item.optString("text")))
            } catch (e: Exception) {
                Prefs.log(ctx, "No connection, will try again (${e.javaClass.simpleName})")
                retryLater(ctx)
                return
            }
            when {
                answer.status in 200..299 -> {
                    val result = answer.body?.optString("result") ?: ""
                    when (result) {
                        "placed" -> Prefs.log(ctx, "$name order entered in the POS")
                        "review" -> Prefs.log(ctx, "$name order sent, waits for a check in the POS")
                        "updated" -> Prefs.log(ctx, "$name order updated")
                        "cancelled_after" -> Prefs.log(ctx, "$name order cancelled in the app, managers told")
                        "limit" -> Prefs.log(ctx, "Daily limit reached on the server")
                    }
                    drop(ctx)
                }
                answer.status == 401 -> {
                    Prefs.log(ctx, "Not paired any more. Pair again with a new code.")
                    Prefs.setToken(ctx, null, null)
                    return
                }
                answer.status in 400..499 -> {
                    Prefs.log(ctx, "Cups refused a screen (${answer.status} ${answer.body?.optString("error") ?: ""})")
                    drop(ctx)
                }
                else -> {
                    val tries = item.optInt("tries") + 1
                    if (tries >= MAX_TRIES) {
                        Prefs.log(ctx, "Cups couldn't read a $name screen: ${answer.body?.optString("error") ?: answer.status}")
                        drop(ctx)
                    } else {
                        item.put("tries", tries)
                        Prefs.setQueue(ctx, q.toString())
                        retryLater(ctx)
                        return
                    }
                }
            }
        }
    }

    private fun drop(ctx: Context) {
        val q = JSONArray(Prefs.queue(ctx))
        if (q.length() > 0) q.remove(0)
        Prefs.setQueue(ctx, q.toString())
    }

    private fun retryLater(ctx: Context) {
        if (retryPlanned) return
        retryPlanned = true
        worker.schedule({ retryPlanned = false; flush(ctx) }, 30, TimeUnit.SECONDS)
    }

    /** Try what is waiting now (after pairing, or when the robot starts). */
    fun kick(ctx: Context) {
        val app = ctx.applicationContext
        worker.execute { flush(app) }
    }
}
