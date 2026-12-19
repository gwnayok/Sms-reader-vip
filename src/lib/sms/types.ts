export interface FirebasePublic {
  databaseUrl: string;
  projectId: string;
  apiKey: string;
  appId: string;
  authDomain: string;
  hasIdToken: boolean;
  connected: boolean;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string;
  lastSyncAt: string | null;
  paymentRequestsPath: string;
  walletPath: string;
  balanceField: string;
  mappingAcknowledged: boolean;
}

export interface Overview {
  setupSeen: boolean;
  monitoring: boolean;
  tier: "FREE" | "VIP";
  firebase: FirebasePublic;
  counts: {
    total: number;
    financial: number;
    eligible: number;
    failed: number;
    refunds: number;
    withheld: number;
    unknownFinancial: number;
    pendingRequests: number;
    approvalIntents: number;
    duplicates: number;
    queuePending: number;
    trustedDevices: number;
  };
  recent: AuditRow[];
}

export interface AuditRow {
  id: string;
  level: string;
  action: string;
  message: string;
  meta: string;
  createdAt: string;
}

export interface SmsRow {
  id: string;
  origin: string;
  senderId: string;
  body: string | null;
  receivedAt: string;
  financial: boolean;
  withheld: boolean;
  provider: string;
  txType: string | null;
  status: string;
  amountPaisa: number | null;
  trxId: string | null;
  counterparty: string | null;
  txDate: string | null;
  txTime: string | null;
  templateName: string | null;
  errors: string[];
  conflicts: string[];
  eligible: boolean;
  isDuplicate: boolean;
  duplicateOf: string | null;
}

export interface TemplateRow {
  id: string;
  name: string;
  provider: string;
  senderIds: string[];
  requiredKeywords: string[];
  excludedKeywords: string[];
  txType: string;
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
  builtin: boolean;
}

export interface RequestRow {
  id: string;
  externalId: string;
  websiteUserId: string;
  provider: string;
  amountPaisa: number;
  submittedTrxId: string;
  reference: string;
  status: string;
  expiresAt: string;
  matchedSmsId: string | null;
  note: string;
  createdAt: string;
}

export interface DeviceRow {
  id: string;
  label: string;
  trusted: boolean;
  revoked: boolean;
  lastSeen: string | null;
  createdAt: string;
}

export interface QueueRow {
  id: string;
  kind: string;
  status: string;
  attempts: number;
  lastError: string;
  createdAt: string;
  payload: string;
}
