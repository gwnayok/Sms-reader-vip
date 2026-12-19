import assert from "node:assert/strict";
import test from "node:test";
import { BUILTIN_TEMPLATES, SAMPLE_MESSAGES } from "./defaults.ts";
import { classify, compileSafe, fingerprint } from "./engine.ts";
import { assess } from "./verify.ts";

const byId = Object.fromEntries(SAMPLE_MESSAGES.map((s) => [s.id, s]));

test("classifies bKash, Nagad, and Rocket credits", () => {
  const bkash = classify(byId["bkash-in"].sender, byId["bkash-in"].body, BUILTIN_TEMPLATES);
  assert.equal(bkash.provider, "bKash");
  assert.equal(bkash.status, "SUCCESS");
  assert.equal(bkash.txType, "RECEIVED");
  assert.equal(bkash.amountPaisa, 50000);
  assert.equal(bkash.trxId, "8HJK2LMN4P");
  assert.equal(bkash.counterparty, "01712345678");
  assert.equal(bkash.eligibleForMatch, true);

  const nagad = classify(byId["nagad-in"].sender, byId["nagad-in"].body, BUILTIN_TEMPLATES);
  assert.equal(nagad.provider, "Nagad");
  assert.equal(nagad.txType, "CASH_IN");
  assert.equal(nagad.amountPaisa, 125050);
  assert.equal(nagad.trxId, "NAG8K2LQ9");
  assert.equal(nagad.eligibleForMatch, true);

  const rocket = classify(byId["rocket-in"].sender, byId["rocket-in"].body, BUILTIN_TEMPLATES);
  assert.equal(rocket.provider, "Rocket");
  assert.equal(rocket.txType, "RECEIVED");
  assert.equal(rocket.amountPaisa, 75000);
  assert.equal(rocket.trxId, "RKT44PQ81");
  assert.equal(rocket.counterparty, "01612345678");
  assert.equal(rocket.eligibleForMatch, true);
});

test("separates failed, refund, reversal, cash out, otp, and ordinary SMS", () => {
  const failed = classify(byId["bkash-fail"].sender, byId["bkash-fail"].body, BUILTIN_TEMPLATES);
  assert.equal(failed.status, "FAILED");
  assert.equal(failed.txType, "SEND_MONEY");
  assert.equal(failed.eligibleForMatch, false);

  const refund = classify(byId.refund.sender, byId.refund.body, BUILTIN_TEMPLATES);
  assert.equal(refund.status, "REFUND");
  assert.equal(refund.eligibleForMatch, false);

  const reversal = classify(byId.reversal.sender, byId.reversal.body, BUILTIN_TEMPLATES);
  assert.equal(reversal.status, "REVERSAL");

  const cashout = classify(byId["bkash-out"].sender, byId["bkash-out"].body, BUILTIN_TEMPLATES);
  assert.equal(cashout.status, "SUCCESS");
  assert.equal(cashout.txType, "CASH_OUT");
  assert.equal(cashout.eligibleForMatch, false);

  const otp = classify(byId.otp.sender, byId.otp.body, BUILTIN_TEMPLATES);
  assert.equal(otp.withheld, true);
  assert.equal(otp.financial, false);
  assert.equal(otp.trxId, null);

  const personal = classify(byId.personal.sender, byId.personal.body, BUILTIN_TEMPLATES);
  assert.equal(personal.financial, false);
  assert.equal(personal.withheld, false);

  const notice = classify(byId.notice.sender, byId.notice.body, BUILTIN_TEMPLATES);
  assert.equal(notice.financial, false);
});

test("custom template extracts fields and unsafe regex is rejected", () => {
  const custom = {
    ...BUILTIN_TEMPLATES[0],
    id: "custom-1",
    name: "Merchant pay",
    provider: "Custom" as const,
    senderIds: ["bKash"],
    requiredKeywords: ["FF Tournament"],
    priority: 80,
    txType: "PAYMENT" as const,
  };
  const parsed = classify(byId["bkash-pay"].sender, byId["bkash-pay"].body, [custom, ...BUILTIN_TEMPLATES]);
  assert.equal(parsed.templateId, "custom-1");
  assert.equal(parsed.txType, "PAYMENT");
  assert.equal(parsed.amountPaisa, 25000);
  assert.equal(parsed.trxId, "PAY77881");

  const bad = compileSafe("(a+)+");
  assert.equal(bad.ok, false);
});

test("duplicate fingerprints and assessment never treat SMS as a credit", () => {
  const body = byId["bkash-in"].body;
  assert.equal(fingerprint("bKash", body), fingerprint(" bkash ", body.replace("  ", " ")));
  const parsed = classify("bKash", body, BUILTIN_TEMPLATES);
  const ready = assess({
    parsed,
    request: {
      provider: "bKash",
      amountPaisa: 50000,
      submittedTrxId: "8HJK2LMN4P",
      status: "PENDING",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    },
    duplicateTrx: false,
    alreadyProcessed: false,
    deviceTrusted: true,
    source: "manual",
  });
  assert.equal(ready.outcome, "READY_FOR_REVIEW");
  assert.equal(ready.checks.find((c) => c.id === "sms_alone")?.pass, false);

  const mismatch = assess({
    ...{
      parsed,
      request: {
        provider: "Nagad",
        amountPaisa: 100,
        submittedTrxId: "OTHER",
        status: "PENDING",
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      },
      duplicateTrx: true,
      alreadyProcessed: false,
      deviceTrusted: false,
      source: "device" as const,
    },
  });
  assert.equal(mismatch.outcome, "REJECT");

  const sample = assess({
    parsed,
    request: {
      provider: "bKash",
      amountPaisa: 50000,
      submittedTrxId: "",
      status: "PENDING",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    },
    duplicateTrx: false,
    alreadyProcessed: false,
    deviceTrusted: true,
    source: "sample",
  });
  assert.equal(sample.outcome, "REJECT");
});
