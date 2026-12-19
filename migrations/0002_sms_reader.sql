create table if not exists operator_settings (
  user_id text primary key,
  monitoring boolean not null default true,
  setup_seen boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists firebase_config (
  user_id text primary key,
  database_url text not null default '',
  project_id text not null default '',
  api_key text not null default '',
  app_id text not null default '',
  auth_domain text not null default '',
  id_token text not null default '',
  connected boolean not null default false,
  last_test_at timestamptz,
  last_test_ok boolean,
  last_test_message text not null default '',
  last_sync_at timestamptz,
  payment_requests_path text not null default '',
  wallet_path text not null default '',
  balance_field text not null default '',
  mapping_acknowledged boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists memberships (
  user_id text primary key,
  tier text not null default 'FREE',
  vip_until timestamptz
);

create table if not exists devices (
  id text primary key,
  user_id text not null,
  label text not null,
  key_hash text not null unique,
  trusted boolean not null default false,
  revoked boolean not null default false,
  last_seen timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists devices_user_idx on devices (user_id);

create table if not exists templates (
  id text not null,
  user_id text not null,
  name text not null,
  provider text not null,
  sender_ids text not null default '[]',
  required_keywords text not null default '[]',
  excluded_keywords text not null default '[]',
  tx_type text not null default 'AUTO',
  amount_regex text not null default '',
  trx_regex text not null default '',
  sender_regex text not null default '',
  date_regex text not null default '',
  time_regex text not null default '',
  success_keywords text not null default '[]',
  failure_keywords text not null default '[]',
  refund_keywords text not null default '[]',
  reversal_keywords text not null default '[]',
  validation_regex text not null default '',
  priority integer not null default 10,
  enabled boolean not null default true,
  builtin boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists templates_user_idx on templates (user_id);

create table if not exists sms_messages (
  id text primary key,
  user_id text not null,
  fingerprint text not null,
  origin text not null,
  device_id text,
  sender_id text not null,
  body text,
  received_at timestamptz not null,
  financial boolean not null,
  withheld boolean not null,
  provider text not null,
  tx_type text,
  status text not null,
  amount_paisa integer,
  trx_id text,
  counterparty text,
  tx_date text,
  tx_time text,
  template_id text,
  template_name text,
  errors text not null default '[]',
  conflicts text not null default '[]',
  eligible boolean not null default false,
  is_duplicate boolean not null default false,
  duplicate_of text,
  created_at timestamptz not null default now()
);
create unique index if not exists sms_fp_uidx on sms_messages (user_id, fingerprint);
create index if not exists sms_user_time_idx on sms_messages (user_id, received_at desc);

create table if not exists payment_requests (
  id text primary key,
  user_id text not null,
  external_id text not null,
  website_user_id text not null,
  provider text not null,
  amount_paisa integer not null,
  submitted_trx_id text not null default '',
  reference text not null default '',
  status text not null default 'PENDING',
  expires_at timestamptz not null,
  matched_sms_id text,
  note text not null default '',
  created_at timestamptz not null default now()
);
create unique index if not exists payreq_ext_uidx on payment_requests (user_id, external_id);
create index if not exists payreq_user_idx on payment_requests (user_id, created_at desc);

create table if not exists audit_log (
  id text primary key,
  user_id text not null,
  level text not null,
  action text not null,
  message text not null,
  meta text not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists audit_user_idx on audit_log (user_id, created_at desc);

create table if not exists sync_queue (
  id text primary key,
  user_id text not null,
  kind text not null,
  payload text not null,
  status text not null default 'PENDING',
  attempts integer not null default 0,
  last_error text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sync_user_idx on sync_queue (user_id, created_at desc);

create table if not exists ingest_ticks (
  id bigserial primary key,
  user_id text not null,
  created_at timestamptz not null default now()
);

create table if not exists processed_keys (
  user_id text not null,
  idempotency_key text not null,
  sms_id text not null,
  request_id text,
  created_at timestamptz not null default now(),
  primary key (user_id, idempotency_key)
);
