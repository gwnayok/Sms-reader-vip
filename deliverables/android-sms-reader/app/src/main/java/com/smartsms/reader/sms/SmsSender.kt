package com.smartsms.reader.sms

import android.content.Context
import android.telephony.SmsManager

object SmsSender {
    fun normalizePhone(input: String): String? {
        val cleaned = input.trim().filter { it.isDigit() || it == '+' }
        if (!Regex("^\\+?[0-9]{6,15}$").matches(cleaned)) return null
        return cleaned
    }

    fun send(context: Context, phoneInput: String, message: String): Result<Unit> = runCatching {
        val phone = normalizePhone(phoneInput)
            ?: throw IllegalArgumentException("Enter a valid phone number with 6 to 15 digits.")
        val text = message.trim()
        if (text.isEmpty()) throw IllegalArgumentException("Enter a message.")
        if (text.length > 1000) throw IllegalArgumentException("Message is too long. Use 1000 characters or less.")
        val smsManager = context.getSystemService(SmsManager::class.java) ?: SmsManager.getDefault()
        val parts = smsManager.divideMessage(text)
        if (parts.size > 1) {
            smsManager.sendMultipartTextMessage(phone, null, parts, null, null)
        } else {
            smsManager.sendTextMessage(phone, null, text, null, null)
        }
    }
}
