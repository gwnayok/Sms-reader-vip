import type { ParseResult, TxType } from "./engine";

export interface Check {
  id: string;
  pass: boolean;
  severity: "hard" | "soft";
  detail: string;
}

export interface AssessInput {
  parsed: Pick<
    ParseResult,
    | "financial"
    | "withheld"
    | "provider"
    | "txType"
    | "status"
    | "amountPaisa"
    | "trxId"
    | "eligibleForMatch"
  >;
  request: null | {
    provider: string;
    amountPaisa: number;
    submittedTrxId: string;
    status: string;
    expiresAt: string;
  };
  duplicateTrx: boolean;
  alreadyProcessed: boolean;
  deviceTrusted: boolean;
  source: "device" | "manual" | "sample";
  now?: number;
}

export interface Assessment {
  outcome: "REJECT" | "HOLD" | "READY_FOR_REVIEW";
  checks: Check[];
  summary: string;
}

const CREDIT_TYPES = new Set<TxType>(["CASH_IN", "RECEIVED", "PAYMENT"]);

export function assess(input: AssessInput): Assessment {
  const now = input.now ?? Date.now();
  const checks: Check[] = [];
  const push = (id: string, pass: boolean, severity: "hard" | "soft", detail: string) => {
    checks.push({ id, pass, severity, detail });
  };

  push(
    "secret",
    !input.parsed.withheld,
    "hard",
    input.parsed.withheld ? "Message is an OTP or secret and was withheld" : "Not a secret message",
  );
  push(
    "financial",
    input.parsed.financial,
    "soft",
    input.parsed.financial ? "Classified as financial" : "Not a financial SMS",
  );
  push(
    "status",
    input.parsed.status === "SUCCESS",
    input.parsed.status === "FAILED" ||
      input.parsed.status === "REFUND" ||
      input.parsed.status === "REVERSAL"
      ? "hard"
      : "soft",
    `Parsed status is ${input.parsed.status}`,
  );
  push(
    "trx",
    !!input.parsed.trxId,
    "soft",
    input.parsed.trxId ? `TrxID ${input.parsed.trxId}` : "Transaction ID is missing",
  );
  push(
    "amount",
    input.parsed.amountPaisa != null,
    "soft",
    input.parsed.amountPaisa != null ? "Amount extracted" : "Amount is missing",
  );
  const typeOk = !!input.parsed.txType && CREDIT_TYPES.has(input.parsed.txType);
  push(
    "type",
    typeOk,
    input.parsed.txType === "CASH_OUT" || input.parsed.txType === "SEND_MONEY" ? "hard" : "soft",
    typeOk
      ? `Type ${input.parsed.txType} can be evidence for Add Money`
      : `Type ${input.parsed.txType ?? "unknown"} is not incoming credit evidence`,
  );
  push(
    "duplicate",
    !input.duplicateTrx && !input.alreadyProcessed,
    "hard",
    input.duplicateTrx || input.alreadyProcessed
      ? "This TrxID was already seen or processed"
      : "TrxID is new",
  );
  if (input.source === "device") {
    push(
      "device",
      input.deviceTrusted,
      "hard",
      input.deviceTrusted ? "Trusted device" : "Device is not trusted",
    );
  } else if (input.source === "sample") {
    push("device", false, "hard", "Sample SMS is not authoritative evidence");
  } else {
    push("device", true, "soft", "Entered by the signed-in operator, not a device");
  }

  if (!input.request) {
    push("request", false, "soft", "No pending website payment request matches yet");
  } else {
    const pending = input.request.status === "PENDING" || input.request.status === "MATCHED";
    push(
      "request_open",
      pending,
      "hard",
      pending ? `Request is ${input.request.status}` : `Request is already ${input.request.status}`,
    );
    const expiry = new Date(input.request.expiresAt).getTime();
    const fresh = Number.isFinite(expiry) && expiry > now;
    push("expiry", fresh, "hard", fresh ? "Request has not expired" : "Payment request has expired");
    const providerOk = input.request.provider.toLowerCase() === input.parsed.provider.toLowerCase();
    push(
      "provider",
      providerOk,
      "hard",
      providerOk ? "Provider matches the request" : "Provider does not match the request",
    );
    const amountOk = input.parsed.amountPaisa === input.request.amountPaisa;
    push(
      "amount_match",
      amountOk,
      "hard",
      amountOk ? "Amount matches the request" : "Amount does not match the request",
    );
    const claimed = input.request.submittedTrxId.trim().toUpperCase();
    const trxOk = !claimed || claimed === (input.parsed.trxId ?? "").toUpperCase();
    push(
      "trx_match",
      trxOk,
      "hard",
      !claimed ? "Player has not submitted a TrxID yet" : trxOk ? "TrxID matches the player submission" : "TrxID does not match the player submission",
    );
  }

  push(
    "sms_alone",
    false,
    "soft",
    "SMS text alone is never enough to credit a wallet",
  );

  const hardFail = checks.some((c) => c.id !== "sms_alone" && !c.pass && c.severity === "hard");
  const softFail = checks.some((c) => c.id !== "sms_alone" && !c.pass);
  let outcome: Assessment["outcome"] = "READY_FOR_REVIEW";
  if (hardFail) outcome = "REJECT";
  else if (softFail || !input.parsed.eligibleForMatch) outcome = "HOLD";

  const summary =
    outcome === "READY_FOR_REVIEW"
      ? "Checks passed. This is a review intent only — no wallet balance was changed."
      : outcome === "HOLD"
        ? "Held. Evidence is incomplete, so nothing can be approved."
        : "Rejected. A required check failed, so nothing can be approved.";

  return { outcome, checks, summary };
}
