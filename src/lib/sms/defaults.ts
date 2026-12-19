import type { Template } from "./engine";

const AMOUNT =
  "(?:tk\\.?|bdt|৳)\\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\\.[0-9]{1,2})?|[0-9]+(?:\\.[0-9]{1,2})?)";
const TRX = "(?:trx\\s*id|txn\\s*id|transaction\\s*id)\\s*[:#]?\\s*([A-Z0-9]{6,20})";
const PHONE = "(?:from|to)\\s*:?\\s*((?:\\+?880|0)1[3-9]\\d{8})";
const DATE = "(\\d{1,2}[/\\-.]\\d{1,2}[/\\-.]\\d{2,4})";
const TIME = "(\\d{1,2}:\\d{2}(?::\\d{2})?(?:\\s*[ap]m)?)";

function base(partial: Omit<Template, "amountRegex" | "trxRegex" | "senderRegex" | "dateRegex" | "timeRegex" | "successKeywords" | "failureKeywords" | "refundKeywords" | "reversalKeywords" | "validationRegex" | "txType" | "enabled"> & Partial<Template>): Template {
  return {
    txType: "AUTO",
    amountRegex: AMOUNT,
    trxRegex: TRX,
    senderRegex: PHONE,
    dateRegex: DATE,
    timeRegex: TIME,
    successKeywords: ["successful", "success", "received", "credited"],
    failureKeywords: ["failed", "unsuccessful", "declined", "cancelled", "insufficient"],
    refundKeywords: ["refund"],
    reversalKeywords: ["reversed", "reversal"],
    validationRegex: "",
    enabled: true,
    ...partial,
  };
}

export const BUILTIN_TEMPLATES: Template[] = [
  base({
    id: "builtin-bkash",
    name: "bKash default",
    provider: "bKash",
    senderIds: ["bkash", "16247"],
    requiredKeywords: [],
    excludedKeywords: ["otp", "one-time", "password", "verification code"],
    priority: 30,
  }),
  base({
    id: "builtin-nagad",
    name: "Nagad default",
    provider: "Nagad",
    senderIds: ["nagad"],
    requiredKeywords: [],
    excludedKeywords: ["otp", "one-time", "password", "verification code"],
    priority: 30,
  }),
  base({
    id: "builtin-rocket",
    name: "Rocket default",
    provider: "Rocket",
    senderIds: ["rocket", "16216"],
    requiredKeywords: [],
    excludedKeywords: ["otp", "one-time", "password", "verification code"],
    priority: 30,
  }),
];

export interface SampleMessage {
  id: string;
  title: string;
  sender: string;
  body: string;
}

export const SAMPLE_MESSAGES: SampleMessage[] = [
  {
    id: "bkash-in",
    title: "bKash received",
    sender: "bKash",
    body: "You have received Tk 500.00 from 01712345678. Fee Tk 0.00. Balance Tk 2,500.50. TrxID 8HJK2LMN4P at 19/12/2026 23:10",
  },
  {
    id: "nagad-in",
    title: "Nagad cash in",
    sender: "NAGAD",
    body: "Cash In Received. Amount: Tk 1,250.50 TxnID: NAG8K2LQ9 From: 01819876543 Date: 19/12/2026 22:41",
  },
  {
    id: "rocket-in",
    title: "Rocket credit",
    sender: "16216",
    body: "Dear Customer, your Rocket A/C has been credited by Tk.750.00 from 01612345678. TxnId: RKT44PQ81. Date: 19-12-2026 Time: 21:05. Thank you.",
  },
  {
    id: "bkash-pay",
    title: "bKash payment",
    sender: "bKash",
    body: "Payment of Tk 250.00 to FF Tournament is successful. TrxID PAY77881 at 19/12/2026 19:44",
  },
  {
    id: "bkash-fail",
    title: "bKash failed",
    sender: "bKash",
    body: "Send Money Tk 300.00 to 01912345678 failed. Insufficient balance. TrxID FAIL9981 at 19/12/2026 20:01",
  },
  {
    id: "bkash-out",
    title: "bKash cash out",
    sender: "bKash",
    body: "Cash Out Tk 1,000.00 from Agent successful. Fee Tk 18.50. Balance Tk 400.00. TrxID CASHOT11 at 19/12/2026 18:00",
  },
  {
    id: "refund",
    title: "Refund",
    sender: "bKash",
    body: "Refund of Tk 200.00 has been processed. TrxID RFND2200. Your bKash balance is updated.",
  },
  {
    id: "reversal",
    title: "Reversal",
    sender: "bKash",
    body: "Transaction reversed. TrxID 8HJK2LMN4P amount Tk 500.00 has been reversed.",
  },
  {
    id: "otp",
    title: "OTP (must be withheld)",
    sender: "bKash",
    body: "Your bKash verification code is 482193. Do not share this OTP with anyone.",
  },
  {
    id: "notice",
    title: "Provider notice",
    sender: "bKash",
    body: "bKash: Please update your app to continue using the service.",
  },
  {
    id: "personal",
    title: "Ordinary SMS",
    sender: "01700000000",
    body: "See you at practice tomorrow. Bring the jerseys.",
  },
];
