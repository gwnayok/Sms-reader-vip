export type ProviderName = "bKash" | "Nagad" | "Rocket" | "Unknown";

export type TxType =
  | "CASH_IN"
  | "SEND_MONEY"
  | "PAYMENT"
  | "CASH_OUT"
  | "RECEIVED"
  | "OTHER";

export type TxStatus =
  | "SUCCESS"
  | "FAILED"
  | "REFUND"
  | "REVERSAL"
  | "NOTIFICATION"
  | "UNKNOWN";

export type TemplateProvider = "bKash" | "Nagad" | "Rocket" | "Custom";

export interface Template {
  id: string;
  name: string;
  provider: TemplateProvider;
  senderIds: string[];
  requiredKeywords: string[];
  excludedKeywords: string[];
  txType: TxType | "AUTO";
  amountRegex: string;
  trxRegex: string;
  senderRegex: string;
  dateRegex: string;
  timeRegex: string;
  successKeywords: string[];
  failureKeywords: string[];
  refundKeywords: string[];
  reversalKeywords: string[];
  validationRegex: string;
  priority: number;
  enabled: boolean;
}

export interface ParseResult {
  financial: boolean;
  withheld: boolean;
  withholdReason: string | null;
  provider: ProviderName;
  txType: TxType | null;
  status: TxStatus | "NON_FINANCIAL";
  amountPaisa: number | null;
  currency: "BDT" | null;
  trxId: string | null;
  counterparty: string | null;
  txDate: string | null;
  txTime: string | null;
  templateId: string | null;
  templateName: string | null;
  errors: string[];
  conflicts: string[];
  eligibleForMatch: boolean;
  badge: string;
}

const SECRET =
  /\b(otp|one[-\s]?time password|verification code|password|passcode)\b|\bpin\s*(is|:)?\s*\d{4,8}\b/i;

const MONEY =
  /\b(tk\.?|bdt|balance|cash\s*in|cash\s*out|send money|trx|txn|refund|credited|debited|payment)\b|৳/i;

const ELIGIBLE_TYPES = new Set<TxType>(["CASH_IN", "RECEIVED", "PAYMENT"]);

export function fingerprint(sender: string, body: string): string {
  const s = `${sender.trim().toLowerCase()}|${body.replace(/\s+/g, " ").trim()}`;
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i < s.length; i += 1) {
    h ^= BigInt(s.charCodeAt(i));
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, "0");
}

export function compileSafe(pattern: string): { ok: true; re: RegExp } | { ok: false; error: string } {
  const source = pattern.trim();
  if (!source) return { ok: false, error: "Empty pattern" };
  if (source.length > 180) return { ok: false, error: "Pattern exceeds 180 characters" };
  if (/[\r\n]/.test(source)) return { ok: false, error: "Pattern must be a single line" };
  if (/\\[1-9]/.test(source)) return { ok: false, error: "Backreferences are not allowed" };
  if (/\(\?[<!=]/.test(source)) return { ok: false, error: "Lookaround is not allowed" };
  if (/\([^)]*[+*][^)]*\)[+*{]/.test(source)) {
    return { ok: false, error: "Nested quantifiers are not allowed" };
  }
  try {
    const re = new RegExp(source, "i");
    re.test("");
    return { ok: true, re };
  } catch {
    return { ok: false, error: "Invalid regular expression" };
  }
}

export function detectProvider(sender: string, body: string): ProviderName {
  const blob = `${sender}\n${body}`.toLowerCase();
  if (blob.includes("bkash")) return "bKash";
  if (blob.includes("nagad")) return "Nagad";
  if (blob.includes("rocket") || blob.includes("dutch-bangla") || /\bdbbl\b/.test(blob)) {
    return "Rocket";
  }
  return "Unknown";
}

export function detectType(body: string): TxType {
  const s = body.toLowerCase();
  if (/cash\s*out/.test(s)) return "CASH_OUT";
  if (/cash\s*in/.test(s)) return "CASH_IN";
  if (/send money/.test(s)) return "SEND_MONEY";
  if (/\bpayment\b/.test(s)) return "PAYMENT";
  if (/\b(received|credited)\b/.test(s)) return "RECEIVED";
  return "OTHER";
}

function hasWord(body: string, words: string[]) {
  const s = body.toLowerCase();
  return words.some((w) => w.trim() && s.includes(w.trim().toLowerCase()));
}

function hasAll(body: string, words: string[]) {
  const s = body.toLowerCase();
  return words.every((w) => !w.trim() || s.includes(w.trim().toLowerCase()));
}

function statusFrom(body: string, t: Template): TxStatus {
  if (hasWord(body, t.reversalKeywords)) return "REVERSAL";
  if (hasWord(body, t.refundKeywords)) return "REFUND";
  if (hasWord(body, t.failureKeywords)) return "FAILED";
  if (hasWord(body, t.successKeywords)) return "SUCCESS";
  return "UNKNOWN";
}

function providerMentioned(t: Template, sender: string, body: string) {
  const blob = `${sender}\n${body}`.toLowerCase();
  if (t.provider === "bKash") return blob.includes("bkash");
  if (t.provider === "Nagad") return blob.includes("nagad");
  if (t.provider === "Rocket") return blob.includes("rocket") || blob.includes("dbbl") || blob.includes("dutch-bangla");
  return true;
}

function templateMatches(t: Template, sender: string, body: string) {
  if (!t.enabled) return false;
  if (t.senderIds.length > 0) {
    const snd = sender.toLowerCase();
    const senderHit = t.senderIds.some((id) => id.trim() && snd.includes(id.trim().toLowerCase()));
    if (!senderHit && !providerMentioned(t, sender, body)) return false;
    if (!senderHit && t.provider === "Custom") return false;
  } else if (t.provider !== "Custom" && !providerMentioned(t, sender, body)) {
    return false;
  }
  if (!hasAll(body, t.requiredKeywords)) return false;
  if (hasWord(body, t.excludedKeywords)) return false;
  if (t.validationRegex.trim()) {
    const compiled = compileSafe(t.validationRegex);
    if (!compiled.ok || !compiled.re.test(body)) return false;
  }
  return true;
}

function group(pattern: string, text: string, errors: string[], label: string) {
  if (!pattern.trim()) return null;
  const compiled = compileSafe(pattern);
  if (!compiled.ok) {
    errors.push(`${label}: ${compiled.error}`);
    return null;
  }
  const match = compiled.re.exec(text.slice(0, 1500));
  return match?.[1]?.trim() ?? null;
}

export function toPaisa(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw.replace(/,/g, "").replace(/[^\d.]/g, ""));
  if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) return null;
  return Math.round(n * 100);
}

function badgeFor(r: Omit<ParseResult, "badge">): string {
  if (r.withheld) return "Withheld";
  if (!r.financial) return "Other";
  if (r.status === "FAILED") return "Failed";
  if (r.status === "REFUND") return "Refund";
  if (r.status === "REVERSAL") return "Reversal";
  if (!r.eligibleForMatch) return "Unknown";
  return r.provider;
}

function emptyResult(partial: Omit<ParseResult, "badge">): ParseResult {
  return { ...partial, badge: badgeFor(partial) };
}

export function classify(sender: string, body: string, templates: Template[]): ParseResult {
  const safeSender = sender.slice(0, 64);
  const safeBody = body.slice(0, 2000);
  const baseErrors: string[] = [];

  if (SECRET.test(safeBody)) {
    return emptyResult({
      financial: false,
      withheld: true,
      withholdReason: "OTP, password, or verification code",
      provider: detectProvider(safeSender, safeBody),
      txType: null,
      status: "NON_FINANCIAL",
      amountPaisa: null,
      currency: null,
      trxId: null,
      counterparty: null,
      txDate: null,
      txTime: null,
      templateId: null,
      templateName: null,
      errors: ["Secret message withheld. It was not stored or forwarded."],
      conflicts: [],
      eligibleForMatch: false,
    });
  }

  const ordered = templates
    .filter((t) => t.enabled)
    .slice()
    .sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name));

  const matched = ordered.filter((t) => templateMatches(t, safeSender, safeBody));
  const winner = matched[0];

  if (!winner) {
    const provider = detectProvider(safeSender, safeBody);
    const money = MONEY.test(safeBody);
    if (!money) {
      return emptyResult({
        financial: false,
        withheld: false,
        withholdReason: null,
        provider,
        txType: null,
        status: "NON_FINANCIAL",
        amountPaisa: null,
        currency: null,
        trxId: null,
        counterparty: null,
        txDate: null,
        txTime: null,
        templateId: null,
        templateName: null,
        errors: [],
        conflicts: [],
        eligibleForMatch: false,
      });
    }
    const amountPaisa = toPaisa(
      group(
        "(?:tk\\.?|bdt|৳)\\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\\.[0-9]{1,2})?|[0-9]+(?:\\.[0-9]{1,2})?)",
        safeBody,
        baseErrors,
        "Amount",
      ),
    );
    return emptyResult({
      financial: true,
      withheld: false,
      withholdReason: null,
      provider,
      txType: detectType(safeBody),
      status: "UNKNOWN",
      amountPaisa,
      currency: amountPaisa ? "BDT" : null,
      trxId: group(
        "(?:trx\\s*id|txn\\s*id|transaction\\s*id)\\s*[:#]?\\s*([A-Z0-9]{6,20})",
        safeBody,
        baseErrors,
        "TrxID",
      )?.toUpperCase() ?? null,
      counterparty: null,
      txDate: null,
      txTime: null,
      templateId: null,
      templateName: null,
      errors: ["No enabled template matched. Held as unknown financial SMS and not approved."],
      conflicts: [],
      eligibleForMatch: false,
    });
  }

  const conflicts = matched
    .slice(1)
    .filter((t) => t.priority === winner.priority)
    .map((t) => t.name);

  const errors = [...baseErrors];
  const amountRaw = group(winner.amountRegex, safeBody, errors, "Amount");
  const amountPaisa = toPaisa(amountRaw);
  if (winner.amountRegex.trim() && !amountPaisa) errors.push("Amount not found");
  const trxId = group(winner.trxRegex, safeBody, errors, "Transaction ID")?.toUpperCase() ?? null;
  if (winner.trxRegex.trim() && !trxId) errors.push("Transaction ID not found");
  const counterparty = group(winner.senderRegex, safeBody, errors, "Counterparty");
  const txDate = group(winner.dateRegex, safeBody, errors, "Date");
  const txTime = group(winner.timeRegex, safeBody, errors, "Time");
  const status = statusFrom(safeBody, winner);
  const txType = winner.txType === "AUTO" ? detectType(safeBody) : winner.txType;
  if (status === "UNKNOWN") errors.push("Status is not explicit (success, failure, refund, or reversal)");
  if (conflicts.length) errors.push(`Same-priority template conflict: ${conflicts.join(", ")}`);

  const provider: ProviderName =
    winner.provider === "Custom" ? detectProvider(safeSender, safeBody) : winner.provider;

  const bareNotice = status === "UNKNOWN" && amountPaisa == null && !trxId;
  const financial = !bareNotice;
  const eligible =
    financial &&
    status === "SUCCESS" &&
    amountPaisa != null &&
    !!trxId &&
    ELIGIBLE_TYPES.has(txType) &&
    conflicts.length === 0;

  if (financial && status === "SUCCESS" && !ELIGIBLE_TYPES.has(txType)) {
    errors.push("Outgoing or non-credit transaction. It cannot match an Add Money request.");
  }

  return emptyResult({
    financial,
    withheld: false,
    withholdReason: null,
    provider: financial || provider !== "Unknown" ? provider : provider,
    txType: financial ? txType : null,
    status: financial ? status : "NON_FINANCIAL",
    amountPaisa: financial ? amountPaisa : null,
    currency: amountPaisa ? "BDT" : null,
    trxId: financial ? trxId : null,
    counterparty,
    txDate,
    txTime,
    templateId: winner.id,
    templateName: winner.name,
    errors,
    conflicts,
    eligibleForMatch: eligible,
  });
}

export function idempotencyKey(provider: string, trxId: string) {
  return `${provider.trim().toLowerCase()}|${trxId.trim().toUpperCase()}`;
}
