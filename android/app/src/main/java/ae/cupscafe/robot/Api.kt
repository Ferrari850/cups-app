package ae.cupscafe.robot

import android.content.Context
import android.os.Build
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Talks to the Cups app's server (/api/robot/...). Call from a background thread. */
object Api {
    data class Answer(val status: Int, val body: JSONObject?)

    fun version(ctx: Context): String = try {
        val info = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
        info.versionName ?: "?"
    } catch (_: Exception) {
        "?"
    }

    fun post(ctx: Context, path: String, body: JSONObject, auth: Boolean = true): Answer {
        val conn = URL(Prefs.server(ctx) + path).openConnection() as HttpURLConnection
        try {
            conn.requestMethod = "POST"
            conn.connectTimeout = 20_000
            conn.readTimeout = 90_000
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            conn.setRequestProperty("User-Agent", "CupsRobot/${version(ctx)} Android/${Build.VERSION.RELEASE}")
            if (auth) Prefs.token(ctx)?.let { conn.setRequestProperty("Authorization", "Bearer $it") }
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val status = conn.responseCode
            val stream = if (status in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            val json = try { JSONObject(text) } catch (_: Exception) { null }
            return Answer(status, json)
        } finally {
            conn.disconnect()
        }
    }

    /** Check in, with anything that is wrong on the tablet. */
    fun ping(ctx: Context, problem: String?): Answer =
        post(ctx, "/api/robot/ping", JSONObject().put("version", version(ctx)).put("problem", problem ?: ""))
}
