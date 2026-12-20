package com.smartsms.reader.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import com.smartsms.reader.data.LocalStore
import com.smartsms.reader.firebase.EvidenceUploader
import java.security.MessageDigest

class SmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        val store = LocalStore(context)
        if (!store.monitoringEnabled()) return
        val pending = goAsync()
        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
        val sender = messages.firstOrNull()?.displayOriginatingAddress ?: "unknown"
        val body = messages.joinToString("") { it.displayMessageBody ?: "" }.take(2000)
        val stamp = messages.firstOrNull()?.timestampMillis ?: System.currentTimeMillis()
        val fingerprint = sha(sender.lowercase() + "|" + body.replace(Regex("\\s+"), " ").trim())
        if (!store.remember(fingerprint)) {
            store.log("Duplicate SMS ignored")
            pending.finish()
            return
        }
        val parsed = Classifier.classify(sender, body)
        if (parsed.withheld || !parsed.financial) {
            store.log(if (parsed.withheld) "Secret SMS withheld from $sender" else "Non-payment SMS from $sender was not uploaded")
            pending.finish()
            return
        }
        store.saveFinancial(sender, parsed, stamp)
        EvidenceUploader.enqueue(context, sender, parsed, stamp)
        pending.finish()
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            LocalStore(context).log("Device restarted. Manifest SMS receiver stays registered unless the app was force-stopped.")
            EvidenceUploader.flush(context)
        }
    }
}

private fun sha(value: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(value.toByteArray())
    return digest.joinToString("") { "%02x".format(it) }
}
