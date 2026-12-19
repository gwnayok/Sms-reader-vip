const functions = require("firebase-functions");
const admin = require("firebase-admin");

admin.initializeApp();
const db = admin.database();

const CREDIT_TYPES = new Set(["CASH_IN", "RECEIVED", "PAYMENT"]);

function clean(value) {
  return typeof value === "string" ? value.trim() : "";
}

exports.verifySmsEvidence = functions.database
  .ref("/smsReader/receivedTransactions/{pushId}")
  .onCreate(async (snap) => {
    const evidence = snap.val() || {};
    const provider = clean(evidence.provider);
    const trxId = clean(evidence.transactionId).toUpperCase();
    const amount = Number(evidence.amount);
    const type = clean(evidence.transactionType);
    const status = clean(evidence.status);
    const logRef = db.ref("smsReader/paymentVerificationLogs").push();

    async function record(level, message, extra = {}) {
      await logRef.set({
        level,
        message,
        provider,
        transactionId: trxId,
        at: admin.database.ServerValue.TIMESTAMP,
        ...extra,
      });
    }

    if (evidence.walletInstruction && evidence.walletInstruction !== "NONE") {
      await record("error", "Refused a payload that tried to instruct a wallet write.");
      return null;
    }
    if (!trxId || !Number.isFinite(amount) || amount <= 0) {
      await record("warn", "Held. Transaction id or amount is missing. No balance was changed.");
      return null;
    }
    if (status !== "PENDING" || !CREDIT_TYPES.has(type)) {
      await record("warn", "Held. Status or type is not incoming successful credit evidence.");
      return null;
    }

    const settingsSnap = await db.ref("smsReader/appSettings").get();
    const settings = settingsSnap.val() || {};
    const requestPath = clean(settings.existingPaymentRequestsPath);
    if (!requestPath) {
      await record("warn", "Held. existingPaymentRequestsPath is empty, so the website request cannot be loaded.");
      return null;
    }

    const requestsSnap = await db.ref(requestPath).get();
    const requests = requestsSnap.val() || {};
    const matches = Object.entries(requests).filter(([, row]) => {
      if (!row || typeof row !== "object") return false;
      const sameProvider = clean(row.provider).toLowerCase() === provider.toLowerCase();
      const sameAmount = Number(row.amount) === amount;
      const open = clean(row.status).toUpperCase() === "PENDING";
      const claimed = clean(row.transactionId || row.trxId).toUpperCase();
      const sameTrx = !claimed || claimed === trxId;
      const expiry = Number(row.expiresAt || 0);
      const fresh = !expiry || expiry > Date.now();
      return sameProvider && sameAmount && open && sameTrx && fresh;
    });

    if (matches.length !== 1) {
      await record("warn", matches.length === 0 ? "Held. No single pending website request matched." : "Held. More than one request matched.");
      return null;
    }

    const lockKey = `${provider}_${trxId}`.replace(/[.#$/\[\]]/g, "_");
    const lock = await db.ref(`smsReader/processedTransactions/${lockKey}`).transaction((current) => {
      if (current) return;
      return {
        provider,
        transactionId: trxId,
        amount,
        requestKey: matches[0][0],
        at: Date.now(),
      };
    });
    if (!lock.committed) {
      await record("error", "Duplicate transaction. A second credit was refused.");
      return null;
    }

    const walletPath = clean(settings.existingWalletPath);
    const balanceField = clean(settings.existingBalanceField);
    const mode = clean(settings.walletUpdateMode);
    if (mode !== "INCREMENT_EXISTING_FIELD" || !walletPath || !balanceField) {
      await record("info", "Checks passed. walletUpdateMode is not INCREMENT_EXISTING_FIELD, so no balance was changed.");
      return null;
    }

    const [requestKey, requestRow] = matches[0];
    const userId = clean(requestRow.userId || requestRow.websiteUserId);
    const target = `${walletPath}/${userId}`.replace(/\/+$/g, "");
    try {
      const credit = await db.ref(target).transaction((wallet) => {
        if (!wallet || typeof wallet !== "object" || !(balanceField in wallet)) {
          throw new Error("REFUSED_MISSING_WALLET");
        }
        const current = Number(wallet[balanceField]);
        if (!Number.isFinite(current)) throw new Error("REFUSED_NON_NUMERIC");
        return { ...wallet, [balanceField]: current + amount };
      });
      if (!credit.committed) {
        await record("error", "Wallet transaction did not commit. The lock remains so it cannot be retried blindly.");
        return null;
      }
      await db.ref(`${requestPath}/${requestKey}/status`).set("APPROVED_BY_FUNCTION");
      await record("info", "Existing numeric balance field incremented inside one transaction.");
    } catch (error) {
      await record("error", error.message === "REFUSED_MISSING_WALLET"
        ? "Refused. The existing wallet node or balance field was not found. Nothing was created."
        : "Refused. The balance field is not numeric.");
    }
    return null;
  });
