package com.smartsms.reader.firebase

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.database.FirebaseDatabase
import com.google.firebase.database.ServerValue
import com.smartsms.reader.data.LocalStore
import com.smartsms.reader.sms.ParsedSms
import java.util.ArrayDeque

object EvidenceUploader {
    private val queue = ArrayDeque<Map<String, Any?>>()

    fun enqueue(context: Context, sender: String, parsed: ParsedSms, at: Long) {
        val payload = mapOf(
            "provider" to parsed.provider,
            "transactionId" to parsed.trxId,
            "amount" to parsed.amount,
            "currency" to "BDT",
            "transactionType" to parsed.txType,
            "status" to if (parsed.eligible) "PENDING" else parsed.status,
            "source" to "ANDROID_SMS",
            "senderId" to sender,
            "clientReceivedAt" to at,
            "walletInstruction" to "NONE",
            "receivedAt" to ServerValue.TIMESTAMP,
        )
        queue.add(payload)
        flush(context)
    }

    fun flush(context: Context) {
        val store = LocalStore(context)
        if (FirebaseApp.getApps(context).isEmpty()) {
            store.log("Firebase is not configured. ${queue.size} payment records stay on the phone.")
            return
        }
        if (FirebaseAuth.getInstance().currentUser == null) {
            store.log("Upload waiting for Firebase Auth. ${queue.size} records stay on the phone.")
            return
        }
        val ref = FirebaseDatabase.getInstance().reference.child("smsReader").child("receivedTransactions")
        while (queue.isNotEmpty()) {
            val item = queue.removeFirst()
            ref.push().setValue(item).addOnFailureListener {
                queue.addFirst(item)
                store.log("Firebase rejected evidence: ${it.message}. It stays queued.")
            }.addOnSuccessListener {
                store.log("Evidence sent. Wallet was not written by the phone.")
            }
        }
    }
}
