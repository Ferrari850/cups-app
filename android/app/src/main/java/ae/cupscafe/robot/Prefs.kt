package ae.cupscafe.robot

import android.content.Context
import android.content.SharedPreferences
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Settings kept on the tablet: the Cups address, this tablet's token, and which app is which channel. */
object Prefs {
    /** The delivery channels the robot can enter, by their code in the Cups app. */
    val CHANNELS = listOf("talabat", "beanz", "falik")
    val CHANNEL_NAMES = mapOf("talabat" to "Talabat", "beanz" to "Beanz", "falik" to "Falik")
    const val DEFAULT_SERVER = "https://app.cupscafe.ae"

    private fun sp(ctx: Context): SharedPreferences = ctx.getSharedPreferences("robot", Context.MODE_PRIVATE)

    fun server(ctx: Context): String = (sp(ctx).getString("server", null) ?: DEFAULT_SERVER).trimEnd('/')
    fun setServer(ctx: Context, v: String) = sp(ctx).edit().putString("server", v.trim().trimEnd('/')).apply()

    fun token(ctx: Context): String? = sp(ctx).getString("token", null)
    fun setToken(ctx: Context, token: String?, name: String?) =
        sp(ctx).edit().putString("token", token).putString("name", name).apply()
    fun deviceName(ctx: Context): String? = sp(ctx).getString("name", null)

    /** Open each new order from its notification, so its screen can be read. */
    fun openOrders(ctx: Context): Boolean = sp(ctx).getBoolean("open_orders", true)
    fun setOpenOrders(ctx: Context, on: Boolean) = sp(ctx).edit().putBoolean("open_orders", on).apply()

    fun packageFor(ctx: Context, channel: String): String? = sp(ctx).getString("pkg_$channel", null)
    fun setPackage(ctx: Context, channel: String, pkg: String?) = sp(ctx).edit().putString("pkg_$channel", pkg).apply()
    fun channelFor(ctx: Context, pkg: String?): String? {
        if (pkg == null || pkg == ctx.packageName) return null
        return CHANNELS.firstOrNull { packageFor(ctx, it) == pkg }
    }

    /** The last few things the robot did, shown on its screen. */
    fun log(ctx: Context, msg: String) {
        val time = SimpleDateFormat("dd MMM HH:mm:ss", Locale.US).format(Date())
        val lines = (listOf("$time  $msg") + logLines(ctx)).take(30)
        sp(ctx).edit().putString("log", lines.joinToString("\n")).apply()
    }
    fun logLines(ctx: Context): List<String> = sp(ctx).getString("log", "")!!.split("\n").filter { it.isNotBlank() }

    fun queue(ctx: Context): String = sp(ctx).getString("queue", "[]")!!
    fun setQueue(ctx: Context, json: String) = sp(ctx).edit().putString("queue", json).apply()
}
