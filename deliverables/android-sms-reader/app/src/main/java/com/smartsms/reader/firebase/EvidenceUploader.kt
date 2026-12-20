package com.smartsms.reader.firebase

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.database.FirebaseDatabase
import com.google.firebase.database.ServerValue
import com.smartsms.reader.data.LocalStore
import com.smartsms.reader.sms.ParsedSms
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest

object EvidenceUploader {
    private const val QUEUE_FILE = "upload_queue.json"
    private val lock = Any()
    private var flushing = false

    fun enqueue(context: Context, sender: String, parsed: ParsedSms, at: Long) {
        if (parsed.withheld || !parsed.financial) {
            LocalStore(context).log("Non-payment SMS was not queued for upload.")
            return
        }
        val appContext = context.applicationContext
        val payload = JSONObject()
            .put("id", queueId(sender, parsed, at))
            .put("provider", parsed.provider)
            .put("transactionId", parsed.trxId ?: JSONObject.NULL)
            .put("amount", parsed.amount ?: JSONObject.NULL)
            .put("currency", "BDT")
            .put("transactionType", parsed.txType)
            .put("status", if (parsed.eligible) "PENDING" else parsed.status)
            .put("source", "ANDROID_SMS")
            .put("senderId", sender)
            .put("clientReceivedAt", at)
            .put("walletInstruction", "NONE")
        synchronized(lock) {
            val queue = readQueue(appContext)
            if (queue.none { it.optString("id") == payload.optString("id") }) {
                queue.add(payload)
                writeQueue(appContext, queue)
                LocalStore(appContext).log("Payment SMS saved to offline upload queue (${queue.size} pending).")
            }
        }
        flush(appContext)
    }

    fun pendingCount(context: Context): Int = synchronized(lock) {
        readQueue(context.applicationContext).size
    }

    fun flush(context: Context) {
        val appContext = context.applicationContext
        synchronized(lock) {
            if (flushing) return
            if (readQueue(appContext).isEmpty()) return
            flushing = true
        }
        val store = LocalStore(appContext)
        if (FirebaseApp.getApps(appContext).isEmpty()) {
            store.log("Firebase is not configured. ${pendingCount(appContext)} payment records stay on the phone.")
            finishFlush()
            return
        }
        if (!isOnline(appContext)) {
            store.log("No internet. ${pendingCount(appContext)} payment records stay queued.")
            finishFlush()
            return
        }
        if (FirebaseAuth.getInstance().currentUser == null) {
            store.log("Upload waiting for Firebase Auth. ${pendingCount(appContext)} records stay on the phone.")
            finishFlush()
            return
        }
        uploadNext(appContext)
    }

    private fun finishFlush() {
        synchronized(lock) { flushing = false }
    }

    private fun uploadNext(context: Context) {
        val store = LocalStore(context)
        val item: JSONObject? = synchronized(lock) { readQueue(context).firstOrNull() }
        if (item == null) {
            finishFlush()
            store.log("Offline upload queue is empty.")
            return
        }
        val id = item.optString("id")
        val payload = HashMap<String, Any?>()
        payload["provider"] = item.optString("provider")
        payload["transactionId"] = if (item.isNull("transactionId")) null else item.optString("transactionId")
        payload["amount"] = if (item.isNull("amount")) null else item.optDouble("amount")
        payload["currency"] = item.optString("currency", "BDT")
        payload["transactionType"] = item.optString("transactionType")
        payload["status"] = item.optString("status")
        payload["source"] = item.optString("source", "ANDROID_SMS")
        payload["senderId"] = item.optString("senderId")
        payload["clientReceivedAt"] = item.optLong("clientReceivedAt")
        payload["walletInstruction"] = "NONE"
        payload["receivedAt"] = ServerValue.TIMESTAMP
        val ref = FirebaseDatabase.getInstance().reference
            .child("smsReader").child("receivedTransactions").child(id)
        ref.setValue(payload)
            .addOnSuccessListener {
                synchronized(lock) {
                    val queue = readQueue(context)
                    queue.removeAll { it.optString("id") == id }
                    writeQueue(context, queue)
                    store.log("Evidence sent. Wallet was not written by the phone. ${queue.size} still queued.")
                }
                if (pendingCount(context) > 0) uploadNext(context) else finishFlush()
            }
            .addOnFailureListener { error ->
                store.log("Firebase rejected evidence: ${error.message}. It stays queued.")
                finishFlush()
            }
    }

    private fun isOnline(context: Context): Boolean {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return true
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun readQueue(context: Context): MutableList<JSONObject> {
        val file = File(context.filesDir, QUEUE_FILE)
        if (!file.exists()) return mutableListOf()
        return try {
            val array = JSONArray(file.readText())
            (0 until array.length()).map { array.getJSONObject(it) }.toMutableList()
        } catch (e: Exception) {
            LocalStore(context).log("Could not read offline upload queue: ${e.message}")
            mutableListOf()
        }
    }

    private fun writeQueue(context: Context, queue: List<JSONObject>) {
        val array = JSONArray()
        queue.forEach { array.put(it) }
        val file = File(context.filesDir, QUEUE_FILE)
        val temp = File(context.filesDir, "$QUEUE_FILE.tmp")
        temp.writeText(array.toString())
        if (!temp.renameTo(file)) {
            file.writeText(array.toString())
            temp.delete()
        }
    }

    private fun queueId(sender: String, parsed: ParsedSms, at: Long): String {
        val raw = listOf(
            sender,
            parsed.provider,
            parsed.txType,
            parsed.trxId ?: "",
            parsed.amount?.toString() ?: "",
            at.toString(),
        ).joinToString("|")
        val digest = MessageDigest.getInstance("SHA-256").digest(raw.toByteArray())
        return digest.joinToString("") { "%02x".format(it) }.take(40)
    }
}
