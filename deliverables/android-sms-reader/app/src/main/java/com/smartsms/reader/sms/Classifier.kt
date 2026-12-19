package com.smartsms.reader.sms

data class ParsedSms(
    val financial: Boolean,
    val withheld: Boolean,
    val provider: String,
    val txType: String,
    val status: String,
    val amount: Double?,
    val trxId: String?,
    val counterparty: String?,
    val eligible: Boolean,
    val note: String,
)

object Classifier {
    private val secret = Regex("""(?i)\b(otp|one[-\s]?time password|verification code|password|passcode)\b|\bpin\s*(is|:)?\s*\d{4,8}\b""")
    private val money = Regex("""(?i)\b(tk\.?|bdt|balance|cash\s*in|cash\s*out|send money|trx|txn|refund|credited|debited|payment)\b|৳""")
    private val amount = Regex("""(?i)(?:tk\.?|bdt|৳)\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)""")
    private val trx = Regex("""(?i)(?:trx\s*id|txn\s*id|transaction\s*id)\s*[:#]?\s*([A-Z0-9]{6,20})""")
    private val phone = Regex("""(?i)(?:from|to)\s*:?\s*((?:\+?880|0)1[3-9]\d{8})""")

    fun classify(sender: String, body: String): ParsedSms {
        val blob = "$sender\n$body"
        if (secret.containsMatchIn(body)) {
            return ParsedSms(false, true, provider(blob), "OTHER", "NON_FINANCIAL", null, null, null, false, "Secret withheld")
        }
        val provider = provider(blob)
        val known = provider != "Unknown"
        if (!known && !money.containsMatchIn(body)) {
            return ParsedSms(false, false, provider, "OTHER", "NON_FINANCIAL", null, null, null, false, "Not a payment")
        }
        if (!money.containsMatchIn(body)) {
            return ParsedSms(false, false, provider, "OTHER", "NON_FINANCIAL", null, null, null, false, "Provider notice")
        }
        val amountValue = amount.find(body)?.groupValues?.getOrNull(1)?.replace(",", "")?.toDoubleOrNull()
        val trxId = trx.find(body)?.groupValues?.getOrNull(1)?.uppercase()
        val party = phone.find(body)?.groupValues?.getOrNull(1)
        val type = typeOf(body)
        val status = statusOf(body)
        val eligible = status == "SUCCESS" && amountValue != null && !trxId.isNullOrBlank() && type in setOf("CASH_IN", "RECEIVED", "PAYMENT")
        val note = when {
            status == "UNKNOWN" -> "Unknown financial SMS. Not approved."
            !eligible && status == "SUCCESS" -> "Not incoming credit evidence."
            else -> status
        }
        return ParsedSms(true, false, provider, type, status, amountValue, trxId, party, eligible, note)
    }

    private fun provider(blob: String): String {
        val s = blob.lowercase()
        return when {
            "bkash" in s -> "bKash"
            "nagad" in s -> "Nagad"
            "rocket" in s || "dutch-bangla" in s || Regex("""\bdbbl\b""").containsMatchIn(s) -> "Rocket"
            else -> "Unknown"
        }
    }

    private fun typeOf(body: String): String {
        val s = body.lowercase()
        return when {
            Regex("""cash\s*out""").containsMatchIn(s) -> "CASH_OUT"
            Regex("""cash\s*in""").containsMatchIn(s) -> "CASH_IN"
            "send money" in s -> "SEND_MONEY"
            Regex("""\bpayment\b""").containsMatchIn(s) -> "PAYMENT"
            Regex("""\b(received|credited)\b""").containsMatchIn(s) -> "RECEIVED"
            else -> "OTHER"
        }
    }

    private fun statusOf(body: String): String {
        val s = body.lowercase()
        return when {
            "reversed" in s || "reversal" in s -> "REVERSAL"
            "refund" in s -> "REFUND"
            listOf("failed", "unsuccessful", "declined", "cancelled", "insufficient").any { it in s } -> "FAILED"
            listOf("successful", "success", "received", "credited").any { it in s } -> "SUCCESS"
            else -> "UNKNOWN"
        }
    }
}
