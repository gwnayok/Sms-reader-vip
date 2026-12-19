import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getSql, type Sql } from "@/lib/db";
import { BUILTIN_TEMPLATES } from "./defaults";
import { classify, compileSafe, fingerprint, idempotencyKey, type ParseResult, type Template, type TxType } from "./engine";
import type {
  AuditRow,
  DeviceRow,
  FirebasePublic,
  Overview,
  QueueRow,
  RequestRow,
  SmsRow,
  TemplateRow,
} from "./types";
import { assess } from "./verify";

type Row = Record<string, unknown>;

function asIso(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) return v.toISOString();
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? String(v) : d.toISOString();
}

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function bool(v: unknown) {
  return v === true || v === "t" || v === "true" || v === 1;
}

function arr(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v !== "string" || !v.trim()) return [];
  try {
    const parsed = JSON.parse(v) as unknown;
    return Array.isArray(parsed) ? parsed.map((x) => String(x).trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function text(v: unknown) {
  return v == null ? "" : String(v);
}

async function sql() {
  return getSql();
}

export async function bootstrap(userId: string) {
  const db = await sql();
  await db`insert into operator_settings (user_id) values (${userId}) on conflict (user_id) do nothing`;
  await db`insert into memberships (user_id, tier) values (${userId}, 'FREE') on conflict (user_id) do nothing`;
  await db`insert into firebase_config (user_id) values (${userId}) on conflict (user_id) do nothing`;
  const existing = await db<{ n: number }>`select count(*) as n from templates where user_id = ${userId} and builtin = true`;
  if (num(existing[0]?.n) === 0) {
    for (const t of BUILTIN_TEMPLATES) {
      await insertTemplate(db, userId, t, true);
    }
  }
}

async function insertTemplate(db: Sql, userId: string, t: Template, builtin: boolean) {
  await db`
    insert into templates (
      id, user_id, name, provider, sender_ids, required_keywords, excluded_keywords,
      tx_type, amount_regex, trx_regex, sender_regex, date_regex, time_regex,
      success_keywords, failure_keywords, refund_keywords, reversal_keywords,
      validation_regex, priority, enabled, builtin
    ) values (
      ${t.id}, ${userId}, ${t.name}, ${t.provider}, ${JSON.stringify(t.senderIds)},
      ${JSON.stringify(t.requiredKeywords)}, ${JSON.stringify(t.excludedKeywords)},
      ${t.txType}, ${t.amountRegex}, ${t.trxRegex}, ${t.senderRegex}, ${t.dateRegex},
      ${t.timeRegex}, ${JSON.stringify(t.successKeywords)}, ${JSON.stringify(t.failureKeywords)},
      ${JSON.stringify(t.refundKeywords)}, ${JSON.stringify(t.reversalKeywords)},
      ${t.validationRegex}, ${t.priority}, ${t.enabled}, ${builtin}
    )
  `;
}

async function log(db: Sql, userId: string, level: string, action: string, message: string, meta: unknown = {}) {
  await db`
    insert into audit_log (id, user_id, level, action, message, meta)
    values (${randomUUID()}, ${userId}, ${level}, ${action}, ${message}, ${JSON.stringify(meta)})
  `;
}

function mapTemplate(r: Row): Template {
  return {
    id: text(r.id),
    name: text(r.name),
    provider: text(r.provider) as Template["provider"],
    senderIds: arr(r.sender_ids),
    requiredKeywords: arr(r.required_keywords),
    excludedKeywords: arr(r.excluded_keywords),
    txType: text(r.tx_type) as Template["txType"],
    amountRegex: text(r.amount_regex),
    trxRegex: text(r.trx_regex),
    senderRegex: text(r.sender_regex),
    dateRegex: text(r.date_regex),
    timeRegex: text(r.time_regex),
    successKeywords: arr(r.success_keywords),
    failureKeywords: arr(r.failure_keywords),
    refundKeywords: arr(r.refund_keywords),
    reversalKeywords: arr(r.reversal_keywords),
    validationRegex: text(r.validation_regex),
    priority: num(r.priority),
    enabled: bool(r.enabled),
  };
}

function mapTemplateRow(r: Row): TemplateRow {
  return { ...mapTemplate(r), builtin: bool(r.builtin) };
}

function mapSms(r: Row): SmsRow {
  return {
    id: text(r.id),
    origin: text(r.origin),
    senderId: text(r.sender_id),
    body: r.body == null ? null : text(r.body),
    receivedAt: asIso(r.received_at) ?? "",
    financial: bool(r.financial),
    withheld: bool(r.withheld),
    provider: text(r.provider),
    txType: r.tx_type == null ? null : text(r.tx_type),
    status: text(r.status),
    amountPaisa: r.amount_paisa == null ? null : num(r.amount_paisa),
    trxId: r.trx_id == null ? null : text(r.trx_id),
    counterparty: r.counterparty == null ? null : text(r.counterparty),
    txDate: r.tx_date == null ? null : text(r.tx_date),
    txTime: r.tx_time == null ? null : text(r.tx_time),
    templateName: r.template_name == null ? null : text(r.template_name),
    errors: arr(r.errors),
    conflicts: arr(r.conflicts),
    eligible: bool(r.eligible),
    isDuplicate: bool(r.is_duplicate),
    duplicateOf: r.duplicate_of == null ? null : text(r.duplicate_of),
  };
}

function mapRequest(r: Row): RequestRow {
  return {
    id: text(r.id),
    externalId: text(r.external_id),
    websiteUserId: text(r.website_user_id),
    provider: text(r.provider),
    amountPaisa: num(r.amount_paisa),
    submittedTrxId: text(r.submitted_trx_id),
    reference: text(r.reference),
    status: text(r.status),
    expiresAt: asIso(r.expires_at) ?? "",
    matchedSmsId: r.matched_sms_id == null ? null : text(r.matched_sms_id),
    note: text(r.note),
    createdAt: asIso(r.created_at) ?? "",
  };
}

function emptyFirebase(): FirebasePublic {
  return {
    databaseUrl: "",
    projectId: "",
    apiKey: "",
    appId: "",
    authDomain: "",
    hasIdToken: false,
    connected: false,
    lastTestAt: null,
    lastTestOk: null,
    lastTestMessage: "",
    lastSyncAt: null,
    paymentRequestsPath: "",
    walletPath: "",
    balanceField: "",
    mappingAcknowledged: false,
  };
}

function mapFirebase(r: Row | undefined): FirebasePublic {
  if (!r) return emptyFirebase();
  return {
    databaseUrl: text(r.database_url),
    projectId: text(r.project_id),
    apiKey: text(r.api_key),
    appId: text(r.app_id),
    authDomain: text(r.auth_domain),
    hasIdToken: text(r.id_token).length > 0,
    connected: bool(r.connected),
    lastTestAt: asIso(r.last_test_at),
    lastTestOk: r.last_test_ok == null ? null : bool(r.last_test_ok),
    lastTestMessage: text(r.last_test_message),
    lastSyncAt: asIso(r.last_sync_at),
    paymentRequestsPath: text(r.payment_requests_path),
    walletPath: text(r.wallet_path),
    balanceField: text(r.balance_field),
    mappingAcknowledged: bool(r.mapping_acknowledged),
  };
}

async function tierOf(db: Sql, userId: string): Promise<"FREE" | "VIP"> {
  const rows = await db<Row>`select tier, vip_until from memberships where user_id = ${userId}`;
  const row = rows[0];
  if (!row || text(row.tier) !== "VIP") return "FREE";
  const until = asIso(row.vip_until);
  if (!until || new Date(until).getTime() <= Date.now()) return "FREE";
  return "VIP";
}

async function loadTemplates(db: Sql, userId: string) {
  const rows = await db<Row>`select * from templates where user_id = ${userId}`;
  return rows.map(mapTemplate);
}

export async function getOverview(userId: string): Promise<Overview> {
  await bootstrap(userId);
  const db = await sql();
  await expireRequests(db, userId);
  const settings = await db<Row>`select * from operator_settings where user_id = ${userId}`;
  const firebase = await db<Row>`select * from firebase_config where user_id = ${userId}`;
  const counts = await db<Row>`
    select
      count(*) as total,
      count(*) filter (where financial) as financial,
      count(*) filter (where eligible and not is_duplicate) as eligible,
      count(*) filter (where status = 'FAILED') as failed,
      count(*) filter (where status in ('REFUND','REVERSAL')) as refunds,
      count(*) filter (where withheld) as withheld,
      count(*) filter (where financial and not eligible and status not in ('FAILED','REFUND','REVERSAL')) as unknown_fin,
      count(*) filter (where is_duplicate) as duplicates
    from sms_messages where user_id = ${userId}
  `;
  const pending = await db<Row>`select count(*) as n from payment_requests where user_id = ${userId} and status in ('PENDING','MATCHED','HOLD_REVIEW')`;
  const intents = await db<Row>`select count(*) as n from payment_requests where user_id = ${userId} and status = 'APPROVAL_RECORDED'`;
  const queue = await db<Row>`select count(*) as n from sync_queue where user_id = ${userId} and status = 'PENDING'`;
  const devices = await db<Row>`select count(*) as n from devices where user_id = ${userId} and trusted = true and revoked = false`;
  const recent = await db<Row>`select * from audit_log where user_id = ${userId} order by created_at desc limit 8`;
  const c = counts[0] ?? {};
  return {
    setupSeen: bool(settings[0]?.setup_seen),
    monitoring: settings[0] ? bool(settings[0].monitoring) : true,
    tier: await tierOf(db, userId),
    firebase: mapFirebase(firebase[0]),
    counts: {
      total: num(c.total),
      financial: num(c.financial),
      eligible: num(c.eligible),
      failed: num(c.failed),
      refunds: num(c.refunds),
      withheld: num(c.withheld),
      unknownFinancial: num(c.unknown_fin),
      pendingRequests: num(pending[0]?.n),
      approvalIntents: num(intents[0]?.n),
      duplicates: num(c.duplicates),
      queuePending: num(queue[0]?.n),
      trustedDevices: num(devices[0]?.n),
    },
    recent: recent.map((r) => ({
      id: text(r.id),
      level: text(r.level),
      action: text(r.action),
      message: text(r.message),
      meta: text(r.meta),
      createdAt: asIso(r.created_at) ?? "",
    })),
  };
}

function rejectSecrets(blob: string) {
  const lower = blob.toLowerCase();
  if (lower.includes("private_key") || lower.includes("begin private") || lower.includes("service_account")) {
    throw new Error("Service account keys and private keys are not accepted. Use the Firebase web config and an ID token only.");
  }
}

function cleanPath(value: string, label: string) {
  const v = value.trim();
  if (!v) return "";
  if (!/^[A-Za-z0-9_./-]{1,160}$/.test(v) || v.includes("..")) {
    throw new Error(`${label} must be an existing database path you already use. This app will not invent one.`);
  }
  return v.replace(/^\/+|\/+$/g, "");
}

export function assertDatabaseUrl(raw: string) {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("Firebase Database URL is not a valid URL.");
  }
  if (url.protocol !== "https:") throw new Error("Database URL must use https.");
  if (url.username || url.password) throw new Error("Do not put credentials in the Database URL.");
  const host = url.hostname.toLowerCase();
  if (!host.endsWith(".firebaseio.com") && !host.endsWith(".firebasedatabase.app")) {
    throw new Error("Database URL must be a Firebase Realtime Database host.");
  }
  return url.origin;
}

function assertConfig(input: {
  databaseUrl: string;
  projectId: string;
  apiKey: string;
  appId: string;
  authDomain: string;
  idToken: string;
  paymentRequestsPath: string;
  walletPath: string;
  balanceField: string;
}) {
  const blob = JSON.stringify(input);
  rejectSecrets(blob);
  const databaseUrl = assertDatabaseUrl(input.databaseUrl);
  if (!/^[a-z0-9-]{4,60}$/.test(input.projectId.trim())) {
    throw new Error("Project ID looks invalid.");
  }
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(input.apiKey.trim())) {
    throw new Error("API key looks invalid. Paste the web API key, not a service account.");
  }
  if (!/^[0-9]+:[0-9]+:[a-z]+:[A-Za-z0-9]+$/i.test(input.appId.trim()) || input.appId.length > 120) {
    throw new Error("App ID should look like 1:123:android:abc.");
  }
  const authDomain = input.authDomain.trim();
  if (authDomain && !/^[a-z0-9.-]{4,120}$/i.test(authDomain)) {
    throw new Error("Auth domain looks invalid.");
  }
  const idToken = input.idToken.trim();
  if (idToken && !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(idToken)) {
    throw new Error("ID token must be a Firebase Auth ID token, not a refresh token or private key.");
  }
  return {
    databaseUrl,
    projectId: input.projectId.trim(),
    apiKey: input.apiKey.trim(),
    appId: input.appId.trim(),
    authDomain: authDomain || `${input.projectId.trim()}.firebaseapp.com`,
    idToken,
    paymentRequestsPath: cleanPath(input.paymentRequestsPath, "Payment request path"),
    walletPath: cleanPath(input.walletPath, "Wallet path"),
    balanceField: input.balanceField.trim(),
  };
}

export async function saveFirebase(userId: string, input: Parameters<typeof assertConfig>[0] & { mappingAcknowledged: boolean }) {
  const cfg = assertConfig(input);
  if (cfg.balanceField && !/^[A-Za-z0-9_]{1,40}$/.test(cfg.balanceField)) {
    throw new Error("Balance field name looks invalid.");
  }
  if ((cfg.walletPath || cfg.balanceField) && !input.mappingAcknowledged) {
    throw new Error("Confirm that these paths already exist on your website before saving them. This app will not create a wallet.");
  }
  await bootstrap(userId);
  const db = await sql();
  const current = await db<Row>`select id_token from firebase_config where user_id = ${userId}`;
  const token = cfg.idToken || text(current[0]?.id_token);
  await db`
    update firebase_config set
      database_url = ${cfg.databaseUrl},
      project_id = ${cfg.projectId},
      api_key = ${cfg.apiKey},
      app_id = ${cfg.appId},
      auth_domain = ${cfg.authDomain},
      id_token = ${token},
      payment_requests_path = ${cfg.paymentRequestsPath},
      wallet_path = ${cfg.walletPath},
      balance_field = ${cfg.balanceField},
      mapping_acknowledged = ${input.mappingAcknowledged},
      connected = false,
      updated_at = now()
    where user_id = ${userId}
  `;
  await db`update operator_settings set setup_seen = true where user_id = ${userId}`;
  await log(db, userId, "info", "firebase.save", "Firebase configuration saved. Connection is not active until the test passes.");
  return getOverview(userId);
}

export async function skipSetup(userId: string) {
  await bootstrap(userId);
  const db = await sql();
  await db`update operator_settings set setup_seen = true where user_id = ${userId}`;
  await log(db, userId, "warn", "firebase.skip", "Setup continued without a Firebase connection. Sync stays off.");
  return getOverview(userId);
}

export async function testFirebase(userId: string) {
  await bootstrap(userId);
  const db = await sql();
  const rows = await db<Row>`select * from firebase_config where user_id = ${userId}`;
  const row = rows[0];
  if (!row || !text(row.database_url)) throw new Error("Save a Database URL before testing.");
  const origin = assertDatabaseUrl(text(row.database_url));
  let message = "";
  let ok = false;
  let connected = false;
  try {
    const res = await fetch(`${origin}/.json?shallow=true`, { signal: AbortSignal.timeout(8000) });
    if (res.status === 401 || res.status === 403) {
      ok = true;
      connected = true;
      message = "Database is reachable and unauthenticated access is denied. That is the secure result. Wallet writes from this app stay disabled.";
    } else if (res.ok) {
      ok = false;
      connected = false;
      message = "Database answered without authentication. Rules look public. Sync stays off until rules refuse public reads and writes.";
    } else if (res.status === 404) {
      message = "Database URL was not found. Check the project and the Realtime Database instance.";
    } else {
      message = `Firebase returned HTTP ${res.status}.`;
    }
    const token = text(row.id_token);
    if (token && (res.status === 401 || res.status === 403 || res.ok)) {
      const authed = await fetch(`${origin}/smsReader/appSettings.json?auth=${encodeURIComponent(token)}`, {
        signal: AbortSignal.timeout(8000),
      });
      if (authed.status === 401 || authed.status === 403) {
        message += " The ID token cannot read smsReader/appSettings. Sign in as an admin user and check your rules.";
        ok = false;
        connected = false;
      } else if (authed.ok) {
        message += " ID token was accepted for smsReader/appSettings.";
      } else {
        message += ` Authenticated read returned HTTP ${authed.status}.`;
      }
    }
  } catch {
    message = "Could not reach Firebase. Check the URL and your connection.";
  }
  await db`
    update firebase_config set
      last_test_at = now(),
      last_test_ok = ${ok},
      last_test_message = ${message},
      connected = ${connected},
      updated_at = now()
    where user_id = ${userId}
  `;
  await log(db, userId, ok ? "info" : "error", "firebase.test", message);
  return { ok, connected, message, overview: await getOverview(userId) };
}

export async function disconnectFirebase(userId: string) {
  await bootstrap(userId);
  const db = await sql();
  await db`
    update firebase_config set
      connected = false,
      id_token = '',
      last_test_message = 'Disconnected. The ID token was removed. No wallet path was touched.',
      updated_at = now()
    where user_id = ${userId}
  `;
  await log(db, userId, "info", "firebase.disconnect", "Firebase disconnected and the ID token was removed.");
  return getOverview(userId);
}

async function rateLimit(db: Sql, userId: string) {
  const rows = await db<Row>`select count(*) as n from ingest_ticks where user_id = ${userId} and created_at > now() - interval '60 seconds'`;
  if (num(rows[0]?.n) >= 40) throw new Error("Rate limit reached. Wait a minute before processing more messages.");
  await db`insert into ingest_ticks (user_id) values (${userId})`;
}

function receivedAtOf(raw: string | undefined) {
  const d = raw ? new Date(raw) : new Date();
  if (Number.isNaN(d.getTime())) return new Date();
  const now = Date.now();
  if (d.getTime() > now + 86_400_000) return new Date();
  if (d.getTime() < Date.UTC(2020, 0, 1)) return new Date();
  return d;
}

export async function ingestMessage(
  userId: string,
  input: { sender: string; body: string; receivedAt?: string; origin: "manual" | "sample" | "device"; deviceId?: string | null; queueEvidence: boolean },
) {
  await bootstrap(userId);
  const db = await sql();
  await rateLimit(db, userId);
  const settings = await db<Row>`select monitoring from operator_settings where user_id = ${userId}`;
  if (input.origin === "device" && !bool(settings[0]?.monitoring)) {
    await log(db, userId, "warn", "sms.blocked", "Device SMS ignored because monitoring is off.");
    throw new Error("SMS monitoring is turned off.");
  }
  const sender = input.sender.trim().slice(0, 64);
  const body = input.body.slice(0, 2000);
  if (!sender || !body.trim()) throw new Error("Sender and message are required.");
  const templates = await loadTemplates(db, userId);
  const parsed = classify(sender, body, templates);
  const fp = fingerprint(sender, body);
  const existing = await db<Row>`select id from sms_messages where user_id = ${userId} and fingerprint = ${fp} limit 1`;
  if (existing[0]) {
    await log(db, userId, "warn", "sms.duplicate", "The same SMS was already processed.", { id: text(existing[0].id) });
    return { duplicate: true, id: text(existing[0].id), parsed, queued: false };
  }
  let duplicateOf: string | null = null;
  if (parsed.trxId && parsed.provider !== "Unknown") {
    const prior = await db<Row>`
      select id from sms_messages
      where user_id = ${userId} and provider = ${parsed.provider} and trx_id = ${parsed.trxId} and is_duplicate = false
      limit 1
    `;
    if (prior[0]) duplicateOf = text(prior[0].id);
  }
  const id = randomUUID();
  const storeBody = parsed.financial && !parsed.withheld;
  const when = receivedAtOf(input.receivedAt);
  await db`
    insert into sms_messages (
      id, user_id, fingerprint, origin, device_id, sender_id, body, received_at,
      financial, withheld, provider, tx_type, status, amount_paisa, trx_id, counterparty,
      tx_date, tx_time, template_id, template_name, errors, conflicts, eligible, is_duplicate, duplicate_of
    ) values (
      ${id}, ${userId}, ${fp}, ${input.origin}, ${input.deviceId ?? null}, ${sender},
      ${storeBody ? body : null}, ${when.toISOString()}, ${parsed.financial}, ${parsed.withheld},
      ${parsed.provider}, ${parsed.txType}, ${parsed.status}, ${parsed.amountPaisa}, ${parsed.trxId},
      ${parsed.counterparty}, ${parsed.txDate}, ${parsed.txTime}, ${parsed.templateId}, ${parsed.templateName},
      ${JSON.stringify(parsed.errors)}, ${JSON.stringify(parsed.conflicts)}, ${parsed.eligibleForMatch && !duplicateOf},
      ${!!duplicateOf}, ${duplicateOf}
    )
  `;
  await log(
    db,
    userId,
    parsed.withheld ? "warn" : "info",
    parsed.withheld ? "sms.withheld" : "sms.ingest",
    parsed.withheld
      ? `Withheld a secret SMS from ${sender}. Body was not stored.`
      : parsed.financial
        ? `${parsed.provider} ${parsed.status} ${parsed.trxId ?? "without TrxID"} stored for review.`
        : `Non-payment SMS from ${sender} recorded without its body.`,
    { id, origin: input.origin, eligible: parsed.eligibleForMatch && !duplicateOf },
  );
  let queued = false;
  const shouldQueue =
    input.queueEvidence &&
    input.origin !== "sample" &&
    parsed.financial &&
    !parsed.withheld &&
    !duplicateOf;
  if (shouldQueue) {
    await enqueueEvidence(db, userId, id, parsed, input.origin, input.deviceId ?? null);
    queued = true;
  }
  return { duplicate: false, id, parsed, queued, duplicateOf };
}

async function enqueueEvidence(db: Sql, userId: string, smsId: string, parsed: ParseResult, origin: string, deviceId: string | null) {
  const status = parsed.eligibleForMatch ? "PENDING" : parsed.status;
  const payload = {
    provider: parsed.provider,
    transactionId: parsed.trxId,
    amount: parsed.amountPaisa == null ? null : parsed.amountPaisa / 100,
    currency: "BDT",
    transactionType: parsed.txType,
    status,
    source: origin === "device" ? "ANDROID_SMS" : "OPERATOR_CONSOLE",
    deviceId: deviceId ?? "OPERATOR",
    smsId,
    note: "Evidence only. Wallet credit is refused inside the Cloud Function unless every server check passes.",
    walletInstruction: "NONE",
  };
  await db`
    insert into sync_queue (id, user_id, kind, payload, status)
    values (${randomUUID()}, ${userId}, 'receivedTransaction', ${JSON.stringify(payload)}, 'PENDING')
  `;
}

export async function listMessages(
  userId: string,
  filter: { bucket: string; q: string; from: string; to: string; sort: string; page: number },
) {
  await bootstrap(userId);
  const db = await sql();
  const params: unknown[] = [userId];
  const where = ["user_id = $1"];
  const bucket = filter.bucket;
  if (bucket === "payment") where.push("eligible = true and is_duplicate = false");
  else if (bucket === "bkash") where.push("provider = 'bKash'");
  else if (bucket === "nagad") where.push("provider = 'Nagad'");
  else if (bucket === "rocket") where.push("provider = 'Rocket'");
  else if (bucket === "other") where.push("financial = false and withheld = false");
  else if (bucket === "unknown") where.push("financial = true and eligible = false and status not in ('FAILED','REFUND','REVERSAL')");
  else if (bucket === "failed") where.push("status = 'FAILED'");
  else if (bucket === "refund") where.push("status in ('REFUND','REVERSAL')");
  else if (bucket === "withheld") where.push("withheld = true");
  const q = filter.q.trim().slice(0, 80);
  if (q) {
    params.push(`%${q}%`);
    const i = params.length;
    where.push(`(coalesce(trx_id,'') ilike $${i} or sender_id ilike $${i} or provider ilike $${i} or coalesce(counterparty,'') ilike $${i} or coalesce(body,'') ilike $${i})`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(filter.from)) {
    params.push(filter.from);
    where.push(`received_at >= $${params.length}::date`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(filter.to)) {
    params.push(filter.to);
    where.push(`received_at < ($${params.length}::date + interval '1 day')`);
  }
  const order = filter.sort === "oldest" ? "received_at asc" : filter.sort === "amount" ? "amount_paisa desc nulls last" : "received_at desc";
  const page = Math.max(0, Math.min(500, Math.floor(filter.page || 0)));
  const limit = 15;
  const count = await db.query<Row>(`select count(*) as n from sms_messages where ${where.join(" and ")}`, params);
  const rows = await db.query<Row>(
    `select * from sms_messages where ${where.join(" and ")} order by ${order} limit ${limit} offset ${page * limit}`,
    params,
  );
  return { total: num(count[0]?.n), page, pageSize: limit, rows: rows.map(mapSms) };
}

function cleanList(values: unknown, max: number) {
  if (!Array.isArray(values)) return [];
  return values.map((v) => String(v).trim()).filter(Boolean).slice(0, max).map((v) => v.slice(0, 40));
}

function validateTemplate(input: Template) {
  const providers = new Set(["bKash", "Nagad", "Rocket", "Custom"]);
  if (!providers.has(input.provider)) throw new Error("Provider is not supported.");
  if (!input.name.trim() || input.name.length > 60) throw new Error("Template name is required.");
  const types = new Set(["AUTO", "CASH_IN", "SEND_MONEY", "PAYMENT", "CASH_OUT", "RECEIVED", "OTHER"]);
  if (!types.has(input.txType)) throw new Error("Transaction type is not supported.");
  if (input.provider === "Custom" && input.senderIds.length === 0 && input.requiredKeywords.length === 0) {
    throw new Error("A custom template needs a sender ID or a required keyword.");
  }
  for (const [label, pattern] of [
    ["Amount", input.amountRegex],
    ["Transaction ID", input.trxRegex],
    ["Counterparty", input.senderRegex],
    ["Date", input.dateRegex],
    ["Time", input.timeRegex],
    ["Validation", input.validationRegex],
  ] as const) {
    if (!pattern.trim()) continue;
    const compiled = compileSafe(pattern);
    if (!compiled.ok) throw new Error(`${label} regex: ${compiled.error}`);
    if (!pattern.includes("(")) throw new Error(`${label} regex needs one capture group.`);
  }
  if (input.priority < 0 || input.priority > 100) throw new Error("Priority must be from 0 to 100.");
}

function templateFromInput(id: string, raw: Record<string, unknown>): Template {
  const t: Template = {
    id,
    name: text(raw.name).trim(),
    provider: text(raw.provider) as Template["provider"],
    senderIds: cleanList(raw.senderIds, 12),
    requiredKeywords: cleanList(raw.requiredKeywords, 12),
    excludedKeywords: cleanList(raw.excludedKeywords, 12),
    txType: text(raw.txType || "AUTO") as Template["txType"],
    amountRegex: text(raw.amountRegex).slice(0, 180),
    trxRegex: text(raw.trxRegex).slice(0, 180),
    senderRegex: text(raw.senderRegex).slice(0, 180),
    dateRegex: text(raw.dateRegex).slice(0, 180),
    timeRegex: text(raw.timeRegex).slice(0, 180),
    successKeywords: cleanList(raw.successKeywords, 12),
    failureKeywords: cleanList(raw.failureKeywords, 12),
    refundKeywords: cleanList(raw.refundKeywords, 12),
    reversalKeywords: cleanList(raw.reversalKeywords, 12),
    validationRegex: text(raw.validationRegex).slice(0, 180),
    priority: Math.round(num(raw.priority ?? 10)),
    enabled: raw.enabled !== false,
  };
  validateTemplate(t);
  return t;
}

export async function listTemplates(userId: string) {
  await bootstrap(userId);
  const db = await sql();
  const rows = await db<Row>`select * from templates where user_id = ${userId} order by builtin desc, priority desc, name asc`;
  return rows.map(mapTemplateRow);
}

export async function saveTemplate(userId: string, raw: Record<string, unknown>) {
  await bootstrap(userId);
  const db = await sql();
  const tier = await tierOf(db, userId);
  const id = text(raw.id);
  if (id) {
    const rows = await db<Row>`select * from templates where user_id = ${userId} and id = ${id}`;
    if (!rows[0]) throw new Error("Template was not found.");
    const next = templateFromInput(id, raw);
    await db`
      update templates set
        name = ${next.name}, provider = ${next.provider}, sender_ids = ${JSON.stringify(next.senderIds)},
        required_keywords = ${JSON.stringify(next.requiredKeywords)}, excluded_keywords = ${JSON.stringify(next.excludedKeywords)},
        tx_type = ${next.txType}, amount_regex = ${next.amountRegex}, trx_regex = ${next.trxRegex},
        sender_regex = ${next.senderRegex}, date_regex = ${next.dateRegex}, time_regex = ${next.timeRegex},
        success_keywords = ${JSON.stringify(next.successKeywords)}, failure_keywords = ${JSON.stringify(next.failureKeywords)},
        refund_keywords = ${JSON.stringify(next.refundKeywords)}, reversal_keywords = ${JSON.stringify(next.reversalKeywords)},
        validation_regex = ${next.validationRegex}, priority = ${next.priority}, enabled = ${next.enabled},
        updated_at = now()
      where user_id = ${userId} and id = ${id}
    `;
    await log(db, userId, "info", "template.save", `Updated template ${next.name}.`);
  } else {
    const count = await db<Row>`select count(*) as n from templates where user_id = ${userId} and builtin = false`;
    const cap = tier === "VIP" ? 40 : 3;
    if (num(count[0]?.n) >= cap) {
      throw new Error(tier === "VIP" ? "Template limit reached." : "Free plan includes 3 custom templates. VIP is not enabled on this server.");
    }
    const next = templateFromInput(randomUUID(), raw);
    await insertTemplate(db, userId, next, false);
    await log(db, userId, "info", "template.create", `Created template ${next.name}.`);
  }
  return listTemplates(userId);
}

export async function deleteTemplate(userId: string, id: string) {
  await bootstrap(userId);
  const db = await sql();
  const rows = await db<Row>`select builtin, name from templates where user_id = ${userId} and id = ${id}`;
  if (!rows[0]) throw new Error("Template was not found.");
  if (bool(rows[0].builtin)) throw new Error("Built-in templates can be disabled, not deleted.");
  await db`delete from templates where user_id = ${userId} and id = ${id}`;
  await log(db, userId, "info", "template.delete", `Deleted template ${text(rows[0].name)}.`);
  return listTemplates(userId);
}

export async function duplicateTemplate(userId: string, id: string) {
  await bootstrap(userId);
  const db = await sql();
  const tier = await tierOf(db, userId);
  const count = await db<Row>`select count(*) as n from templates where user_id = ${userId} and builtin = false`;
  if (num(count[0]?.n) >= (tier === "VIP" ? 40 : 3)) {
    throw new Error("Custom template limit reached.");
  }
  const rows = await db<Row>`select * from templates where user_id = ${userId} and id = ${id}`;
  if (!rows[0]) throw new Error("Template was not found.");
  const copy = mapTemplate(rows[0]);
  copy.id = randomUUID();
  copy.name = `Copy of ${copy.name}`.slice(0, 60);
  copy.enabled = false;
  await insertTemplate(db, userId, copy, false);
  await log(db, userId, "info", "template.duplicate", `Duplicated ${text(rows[0].name)}.`);
  return listTemplates(userId);
}

export async function importTemplates(userId: string, items: unknown) {
  if (!Array.isArray(items) || items.length === 0) throw new Error("Import a JSON array of templates.");
  if (items.length > 20) throw new Error("Import up to 20 templates at a time.");
  await bootstrap(userId);
  const db = await sql();
  const tier = await tierOf(db, userId);
  const count = await db<Row>`select count(*) as n from templates where user_id = ${userId} and builtin = false`;
  const room = (tier === "VIP" ? 40 : 3) - num(count[0]?.n);
  if (room <= 0) throw new Error("Custom template limit reached.");
  const slice = items.slice(0, room);
  for (const item of slice) {
    if (!item || typeof item !== "object") throw new Error("A template in the file is not an object.");
    const next = templateFromInput(randomUUID(), item as Record<string, unknown>);
    await insertTemplate(db, userId, next, false);
  }
  await log(db, userId, "info", "template.import", `Imported ${slice.length} template${slice.length === 1 ? "" : "s"}.`);
  return listTemplates(userId);
}

export async function previewTemplate(userId: string, raw: Record<string, unknown>, sample: { sender: string; body: string }) {
  await bootstrap(userId);
  const draft = templateFromInput(text(raw.id) || "preview", raw);
  const db = await sql();
  const others = (await loadTemplates(db, userId)).filter((t) => t.id !== draft.id);
  return classify(sample.sender || "preview", sample.body || "", [draft, ...others]);
}

async function expireRequests(db: Sql, userId: string) {
  await db`
    update payment_requests set status = 'EXPIRED'
    where user_id = ${userId} and status in ('PENDING','MATCHED','HOLD_REVIEW') and expires_at < now()
  `;
}

export async function listRequests(userId: string) {
  await bootstrap(userId);
  const db = await sql();
  await expireRequests(db, userId);
  const rows = await db<Row>`select * from payment_requests where user_id = ${userId} order by created_at desc limit 100`;
  return rows.map(mapRequest);
}

export async function createRequest(userId: string, raw: Record<string, unknown>) {
  await bootstrap(userId);
  const externalId = text(raw.externalId).trim().slice(0, 64);
  const websiteUserId = text(raw.websiteUserId).trim().slice(0, 80);
  const provider = text(raw.provider);
  const amountPaisa = Math.round(num(raw.amountPaisa));
  const hours = Math.round(num(raw.hours || 24));
  if (!/^[A-Za-z0-9_-]{3,64}$/.test(externalId)) throw new Error("Use the website request ID (letters, numbers, _ or -).");
  if (!websiteUserId) throw new Error("The website user ID is required so a later credit can target the existing account.");
  if (!["bKash", "Nagad", "Rocket"].includes(provider)) throw new Error("Choose bKash, Nagad, or Rocket.");
  if (amountPaisa <= 0 || amountPaisa > 100_000_000) throw new Error("Amount must be a positive BDT value.");
  if (hours < 1 || hours > 72) throw new Error("Expiry must be between 1 and 72 hours.");
  const db = await sql();
  const id = randomUUID();
  try {
    await db`
      insert into payment_requests (
        id, user_id, external_id, website_user_id, provider, amount_paisa, submitted_trx_id, reference, expires_at, note
      ) values (
        ${id}, ${userId}, ${externalId}, ${websiteUserId}, ${provider}, ${amountPaisa},
        ${text(raw.submittedTrxId).trim().toUpperCase().slice(0, 20)},
        ${text(raw.reference).trim().slice(0, 80)},
        ${new Date(Date.now() + hours * 3600_000).toISOString()},
        ${"Recorded from the operator console. This does not credit a wallet."}
      )
    `;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("unique") || message.includes("payreq_ext")) {
      throw new Error("That website request ID is already recorded.");
    }
    throw error;
  }
  await log(db, userId, "info", "request.create", `Recorded pending request ${externalId} for website user ${websiteUserId}. No balance was changed.`);
  return listRequests(userId);
}

export async function matchRequest(userId: string, requestId: string) {
  await bootstrap(userId);
  const db = await sql();
  await expireRequests(db, userId);
  const requests = await db<Row>`select * from payment_requests where user_id = ${userId} and id = ${requestId}`;
  const request = requests[0];
  if (!request) throw new Error("Payment request was not found.");
  if (!["PENDING", "MATCHED", "HOLD_REVIEW"].includes(text(request.status))) {
    throw new Error(`Request is ${text(request.status)} and cannot be matched again.`);
  }
  const claimed = text(request.submitted_trx_id).trim();
  const candidates = await db<Row>`
    select * from sms_messages
    where user_id = ${userId}
      and is_duplicate = false
      and provider = ${text(request.provider)}
      and amount_paisa = ${num(request.amount_paisa)}
      and financial = true
    order by received_at desc
    limit 20
  `;
  const filtered = candidates.filter((row) => {
    if (!claimed) return true;
    return text(row.trx_id).toUpperCase() === claimed.toUpperCase();
  });
  if (filtered.length === 0) {
    await db`update payment_requests set status = 'HOLD_REVIEW', note = ${"No SMS evidence matched provider and amount."} where id = ${requestId} and user_id = ${userId}`;
    await log(db, userId, "warn", "match.none", `No SMS matched request ${text(request.external_id)}. Left in review.`);
    return { outcome: "HOLD", summary: "No SMS matched this request.", requests: await listRequests(userId) };
  }
  if (filtered.length > 1 && !claimed) {
    await db`update payment_requests set status = 'HOLD_REVIEW', note = ${"More than one SMS has this provider and amount. Ask for the TrxID."} where id = ${requestId} and user_id = ${userId}`;
    await log(db, userId, "warn", "match.ambiguous", `Request ${text(request.external_id)} matches ${filtered.length} messages.`);
    return { outcome: "HOLD", summary: "Several messages match. It stays on hold.", requests: await listRequests(userId) };
  }
  const sms = filtered[0];
  const processed = await db<Row>`
    select sms_id from processed_keys where user_id = ${userId} and idempotency_key = ${idempotencyKey(text(sms.provider), text(sms.trx_id))}
  `;
  const assessment = assess({
    parsed: {
      financial: bool(sms.financial),
      withheld: bool(sms.withheld),
      provider: text(sms.provider) as ParseResult["provider"],
      txType: (sms.tx_type == null ? null : text(sms.tx_type)) as TxType | null,
      status: text(sms.status) as ParseResult["status"],
      amountPaisa: sms.amount_paisa == null ? null : num(sms.amount_paisa),
      trxId: sms.trx_id == null ? null : text(sms.trx_id),
      eligibleForMatch: bool(sms.eligible),
    },
    request: {
      provider: text(request.provider),
      amountPaisa: num(request.amount_paisa),
      submittedTrxId: claimed,
      status: "PENDING",
      expiresAt: asIso(request.expires_at) ?? "",
    },
    duplicateTrx: bool(sms.is_duplicate),
    alreadyProcessed: processed.length > 0,
    deviceTrusted: true,
    source: text(sms.origin) === "sample" ? "sample" : text(sms.origin) === "device" ? "device" : "manual",
  });
  const nextStatus = assessment.outcome === "READY_FOR_REVIEW" ? "MATCHED" : assessment.outcome === "HOLD" ? "HOLD_REVIEW" : "REJECTED";
  await db`
    update payment_requests set status = ${nextStatus}, matched_sms_id = ${text(sms.id)}, note = ${assessment.summary}
    where id = ${requestId} and user_id = ${userId}
  `;
  await log(db, userId, assessment.outcome === "REJECT" ? "error" : "info", "match.run", `${text(request.external_id)}: ${assessment.summary}`, {
    outcome: assessment.outcome,
    checks: assessment.checks,
  });
  return { outcome: assessment.outcome, summary: assessment.summary, checks: assessment.checks, requests: await listRequests(userId) };
}

export async function reviewRequest(userId: string, requestId: string, action: string, note: string) {
  await bootstrap(userId);
  const db = await sql();
  await expireRequests(db, userId);
  const requests = await db<Row>`select * from payment_requests where user_id = ${userId} and id = ${requestId}`;
  const request = requests[0];
  if (!request) throw new Error("Payment request was not found.");
  const safeNote = note.trim().slice(0, 240);
  if (action === "reject") {
    await db`update payment_requests set status = 'REJECTED', note = ${safeNote || "Rejected by operator."} where id = ${requestId} and user_id = ${userId}`;
    await log(db, userId, "warn", "review.reject", `Rejected ${text(request.external_id)}. No balance was changed.`, { note: safeNote });
    return listRequests(userId);
  }
  if (action === "hold") {
    await db`update payment_requests set status = 'HOLD_REVIEW', note = ${safeNote || "Held for manual review."} where id = ${requestId} and user_id = ${userId}`;
    await log(db, userId, "info", "review.hold", `Held ${text(request.external_id)}.`);
    return listRequests(userId);
  }
  if (action !== "record_intent") throw new Error("Unknown review action.");
  if (!request.matched_sms_id) throw new Error("Match an SMS before recording an approval intent.");
  const smsRows = await db<Row>`select * from sms_messages where user_id = ${userId} and id = ${text(request.matched_sms_id)}`;
  const sms = smsRows[0];
  if (!sms) throw new Error("Matched SMS is missing.");
  if (text(sms.origin) === "sample") throw new Error("Sample messages cannot be approved.");
  if (!text(sms.trx_id)) throw new Error("Refusing to record an intent without a transaction ID.");
  const key = idempotencyKey(text(sms.provider), text(sms.trx_id));
  const existing = await db<Row>`select sms_id from processed_keys where user_id = ${userId} and idempotency_key = ${key}`;
  if (existing.length) throw new Error("This TrxID was already processed. A second credit is refused.");
  const firebase = await db<Row>`select * from firebase_config where user_id = ${userId}`;
  if (!bool(firebase[0]?.mapping_acknowledged) || !text(firebase[0]?.payment_requests_path)) {
    throw new Error("Map your existing website payment-request path before recording an intent. No wallet was changed.");
  }
  const assessment = assess({
    parsed: {
      financial: bool(sms.financial),
      withheld: bool(sms.withheld),
      provider: text(sms.provider) as ParseResult["provider"],
      txType: text(sms.tx_type) as TxType,
      status: text(sms.status) as ParseResult["status"],
      amountPaisa: num(sms.amount_paisa),
      trxId: text(sms.trx_id),
      eligibleForMatch: bool(sms.eligible),
    },
    request: {
      provider: text(request.provider),
      amountPaisa: num(request.amount_paisa),
      submittedTrxId: text(request.submitted_trx_id),
      status: "PENDING",
      expiresAt: asIso(request.expires_at) ?? "",
    },
    duplicateTrx: false,
    alreadyProcessed: false,
    deviceTrusted: true,
    source: text(sms.origin) === "device" ? "device" : "manual",
  });
  if (assessment.outcome !== "READY_FOR_REVIEW") {
    throw new Error(assessment.summary);
  }
  await db`
    insert into processed_keys (user_id, idempotency_key, sms_id, request_id)
    values (${userId}, ${key}, ${text(sms.id)}, ${requestId})
  `;
  await db`
    update payment_requests set status = 'APPROVAL_RECORDED', note = ${safeNote || assessment.summary}
    where id = ${requestId} and user_id = ${userId}
  `;
  const payload = {
    provider: text(request.provider),
    transactionId: text(sms.trx_id),
    amount: num(request.amount_paisa) / 100,
    currency: "BDT",
    transactionType: text(sms.tx_type),
    status: "APPROVAL_RECORDED",
    websiteUserId: text(request.website_user_id),
    externalRequestId: text(request.external_id),
    source: "OPERATOR_REVIEW",
    walletInstruction: "NONE",
  };
  await db`
    insert into sync_queue (id, user_id, kind, payload, status)
    values (${randomUUID()}, ${userId}, 'verificationDecision', ${JSON.stringify(payload)}, 'PENDING')
  `;
  await log(db, userId, "info", "review.intent", `Recorded an approval intent for ${text(request.external_id)}. Wallet balance was not modified.`, {
    key,
    checks: assessment.checks,
  });
  return listRequests(userId);
}

function hashKey(raw: string) {
  return createHash("sha256").update(raw).digest("hex");
}

export async function listDevices(userId: string): Promise<DeviceRow[]> {
  await bootstrap(userId);
  const db = await sql();
  const rows = await db<Row>`select * from devices where user_id = ${userId} order by created_at desc`;
  return rows.map((r) => ({
    id: text(r.id),
    label: text(r.label),
    trusted: bool(r.trusted),
    revoked: bool(r.revoked),
    lastSeen: asIso(r.last_seen),
    createdAt: asIso(r.created_at) ?? "",
  }));
}

export async function createDevice(userId: string, label: string) {
  await bootstrap(userId);
  const name = label.trim().slice(0, 40);
  if (name.length < 2) throw new Error("Name the handset.");
  const db = await sql();
  const tier = await tierOf(db, userId);
  const trustedCount = await db<Row>`select count(*) as n from devices where user_id = ${userId} and trusted = true and revoked = false`;
  const cap = tier === "VIP" ? 5 : 1;
  const trusted = num(trustedCount[0]?.n) < cap;
  const rawKey = `sms_${randomBytes(24).toString("base64url")}`;
  const id = randomUUID();
  await db`
    insert into devices (id, user_id, label, key_hash, trusted)
    values (${id}, ${userId}, ${name}, ${hashKey(rawKey)}, ${trusted})
  `;
  await log(db, userId, "info", "device.create", trusted ? `Trusted device ${name} registered.` : `Device ${name} saved as untrusted. Free plan allows one trusted handset.`);
  return { id, label: name, trusted, deviceKey: rawKey, devices: await listDevices(userId) };
}

export async function setDevice(userId: string, id: string, action: "trust" | "untrust" | "revoke") {
  await bootstrap(userId);
  const db = await sql();
  const rows = await db<Row>`select * from devices where user_id = ${userId} and id = ${id}`;
  if (!rows[0]) throw new Error("Device was not found.");
  if (action === "revoke") {
    await db`update devices set revoked = true, trusted = false where user_id = ${userId} and id = ${id}`;
  } else if (action === "untrust") {
    await db`update devices set trusted = false where user_id = ${userId} and id = ${id}`;
  } else {
    const tier = await tierOf(db, userId);
    const trustedCount = await db<Row>`select count(*) as n from devices where user_id = ${userId} and trusted = true and revoked = false and id <> ${id}`;
    const cap = tier === "VIP" ? 5 : 1;
    if (num(trustedCount[0]?.n) >= cap) {
      throw new Error(tier === "VIP" ? "Trusted device limit reached." : "Free plan allows one trusted device. VIP is enforced on the server and is not enabled.");
    }
    await db`update devices set trusted = true, revoked = false where user_id = ${userId} and id = ${id}`;
  }
  await log(db, userId, "info", "device.update", `Device ${text(rows[0].label)} set to ${action}.`);
  return listDevices(userId);
}

export async function listLogs(userId: string, page: number): Promise<{ rows: AuditRow[]; total: number }> {
  await bootstrap(userId);
  const db = await sql();
  const tier = await tierOf(db, userId);
  const since = tier === "VIP" ? "2000-01-01" : new Date(Date.now() - 7 * 86_400_000).toISOString();
  const safePage = Math.max(0, Math.min(200, Math.floor(page || 0)));
  const total = await db<Row>`select count(*) as n from audit_log where user_id = ${userId} and created_at >= ${since}`;
  const rows = await db<Row>`
    select * from audit_log where user_id = ${userId} and created_at >= ${since}
    order by created_at desc limit 20 offset ${safePage * 20}
  `;
  return {
    total: num(total[0]?.n),
    rows: rows.map((r) => ({
      id: text(r.id),
      level: text(r.level),
      action: text(r.action),
      message: text(r.message),
      meta: text(r.meta),
      createdAt: asIso(r.created_at) ?? "",
    })),
  };
}

export async function listQueue(userId: string): Promise<QueueRow[]> {
  await bootstrap(userId);
  const db = await sql();
  const rows = await db<Row>`select * from sync_queue where user_id = ${userId} order by created_at desc limit 40`;
  return rows.map((r) => ({
    id: text(r.id),
    kind: text(r.kind),
    status: text(r.status),
    attempts: num(r.attempts),
    lastError: text(r.last_error),
    createdAt: asIso(r.created_at) ?? "",
    payload: text(r.payload),
  }));
}

export async function retrySync(userId: string) {
  await bootstrap(userId);
  const db = await sql();
  const cfgRows = await db<Row>`select * from firebase_config where user_id = ${userId}`;
  const cfg = cfgRows[0];
  const pending = await db<Row>`select * from sync_queue where user_id = ${userId} and status in ('PENDING','FAILED') order by created_at asc limit 10`;
  if (!cfg || !bool(cfg.connected) || !text(cfg.database_url)) {
    throw new Error("Firebase is not connected. Nothing was sent.");
  }
  const token = text(cfg.id_token);
  if (!token) throw new Error("An ID token is required to push evidence. No wallet call was made.");
  const origin = assertDatabaseUrl(text(cfg.database_url));
  let sent = 0;
  for (const item of pending) {
    const kind = text(item.kind) === "verificationDecision" ? "verificationDecisions" : "receivedTransactions";
    try {
      const payload = JSON.parse(text(item.payload)) as Record<string, unknown>;
      if (payload.walletInstruction && payload.walletInstruction !== "NONE") {
        throw new Error("Refusing a payload that tries to instruct a wallet write.");
      }
      const res = await fetch(`${origin}/smsReader/${kind}.json?auth=${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...payload, clientQueuedAt: new Date().toISOString() }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        const attempts = num(item.attempts) + 1;
        await db`
          update sync_queue set status = ${attempts >= 5 ? "FAILED" : "PENDING"}, attempts = ${attempts},
          last_error = ${`HTTP ${res.status}`}, updated_at = now() where id = ${text(item.id)} and user_id = ${userId}
        `;
        continue;
      }
      await db`update sync_queue set status = 'SENT', last_error = '', updated_at = now() where id = ${text(item.id)} and user_id = ${userId}`;
      sent += 1;
    } catch (error) {
      const attempts = num(item.attempts) + 1;
      await db`
        update sync_queue set status = ${attempts >= 5 ? "FAILED" : "PENDING"}, attempts = ${attempts},
        last_error = ${error instanceof Error ? error.message : "Sync failed"}, updated_at = now()
        where id = ${text(item.id)} and user_id = ${userId}
      `;
    }
  }
  if (sent > 0) {
    await db`update firebase_config set last_sync_at = now() where user_id = ${userId}`;
  }
  await log(db, userId, sent ? "info" : "warn", "sync.retry", sent ? `Pushed ${sent} evidence record${sent === 1 ? "" : "s"} to smsReader. Wallets were not written.` : "Sync attempted. No record was accepted.");
  return { sent, queue: await listQueue(userId), overview: await getOverview(userId) };
}

export async function setMonitoring(userId: string, enabled: boolean) {
  await bootstrap(userId);
  const db = await sql();
  await db`update operator_settings set monitoring = ${enabled} where user_id = ${userId}`;
  await log(db, userId, "info", "monitoring", enabled ? "SMS monitoring enabled." : "SMS monitoring disabled.");
  return getOverview(userId);
}

export async function loadSamples(userId: string) {
  const { SAMPLE_MESSAGES } = await import("./defaults");
  let added = 0;
  let skipped = 0;
  for (const sample of SAMPLE_MESSAGES) {
    const result = await ingestMessage(userId, {
      sender: sample.sender,
      body: sample.body,
      origin: "sample",
      queueEvidence: false,
    });
    if (result.duplicate) skipped += 1;
    else added += 1;
  }
  return { added, skipped };
}

export async function ingestDevice(authorization: string | null, body: unknown) {
  const token = authorization?.replace(/^Bearer\s+/i, "").trim() ?? "";
  if (!token.startsWith("sms_")) {
    return { status: 401, body: { error: "A device key is required." } };
  }
  const db = await sql();
  const rows = await db<Row>`select * from devices where key_hash = ${hashKey(token)} limit 1`;
  const device = rows[0];
  if (!device || bool(device.revoked)) {
    return { status: 401, body: { error: "Device key is unknown or revoked." } };
  }
  const userId = text(device.user_id);
  await bootstrap(userId);
  if (!bool(device.trusted)) {
    await log(db, userId, "error", "device.rejected", `Untrusted device ${text(device.label)} was rejected.`);
    return { status: 403, body: { error: "This device is not trusted. The message was not stored." } };
  }
  if (!body || typeof body !== "object") return { status: 400, body: { error: "JSON body is required." } };
  const raw = body as Record<string, unknown>;
  await db`update devices set last_seen = now() where id = ${text(device.id)}`;
  try {
    const result = await ingestMessage(userId, {
      sender: text(raw.sender),
      body: text(raw.body),
      receivedAt: text(raw.receivedAt),
      origin: "device",
      deviceId: text(device.id),
      queueEvidence: true,
    });
    return { status: 200, body: { ok: true, id: result.id, duplicate: result.duplicate, queued: result.queued, provider: result.parsed.provider, status: result.parsed.status, eligible: result.parsed.eligibleForMatch } };
  } catch (error) {
    return { status: 400, body: { error: error instanceof Error ? error.message : "Could not process SMS." } };
  }
}
