package com.smartsms.reader.data

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.smartsms.reader.sms.ParsedSms
import org.json.JSONArray
import org.json.JSONObject

class LocalStore(context: Context) {
    private val master = MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build()
    private val prefs = EncryptedSharedPreferences.create(
        context,
        "smart-sms",
        master,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
    )

    fun monitoringEnabled() = prefs.getBoolean("monitoring", false)

    fun setMonitoring(enabled: Boolean) {
        prefs.edit().putBoolean("monitoring", enabled).apply()
        log(if (enabled) "SMS monitoring enabled" else "SMS monitoring disabled")
    }

    fun saveConfig(url: String, projectId: String, apiKey: String, appId: String) {
        prefs.edit()
            .putString("db", url)
            .putString("project", projectId)
            .putString("api", apiKey)
            .putString("app", appId)
            .apply()
    }

    fun config(): Map<String, String> = mapOf(
        "db" to (prefs.getString("db", "") ?: ""),
        "project" to (prefs.getString("project", "") ?: ""),
        "api" to (prefs.getString("api", "") ?: ""),
        "app" to (prefs.getString("app", "") ?: ""),
    )

    fun remember(fingerprint: String): Boolean {
        val seen = prefs.getStringSet("seen", emptySet())?.toMutableSet() ?: mutableSetOf()
        if (fingerprint in seen) return false
        seen += fingerprint
        val trimmed = if (seen.size > 400) seen.toList().takeLast(300).toSet() else seen
        prefs.edit().putStringSet("seen", trimmed).apply()
        return true
    }

    fun saveFinancial(sender: String, parsed: ParsedSms, at: Long) {
        val list = JSONArray(prefs.getString("history", "[]"))
        val item = JSONObject()
            .put("sender", sender)
            .put("provider", parsed.provider)
            .put("status", parsed.status)
            .put("type", parsed.txType)
            .put("amount", parsed.amount)
            .put("trx", parsed.trxId)
            .put("at", at)
            .put("note", parsed.note)
        list.put(item)
        prefs.edit().putString("history", list.toString()).apply()
    }

    fun history(): List<JSONObject> {
        val list = JSONArray(prefs.getString("history", "[]"))
        return (0 until list.length()).map { list.getJSONObject(it) }.reversed()
    }

    fun log(message: String) {
        val list = JSONArray(prefs.getString("logs", "[]"))
        list.put(JSONObject().put("at", System.currentTimeMillis()).put("message", message))
        prefs.edit().putString("logs", list.toString()).apply()
    }
}
