import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { fetchMessages, ingestManual, ingestSamples } from "@/lib/sms/api";
import { SAMPLE_MESSAGES } from "@/lib/sms/defaults";
import { formatBdt, formatWhen } from "@/lib/sms/format";
import type { SmsRow } from "@/lib/sms/types";
import { Banner, Button, Empty, errText, Field, Pill, SkeletonStack, toneFor } from "@/components/ui";

export const Route = createFileRoute("/_app/inbox")({ component: InboxPage });

const buckets = [
  ["all", "All"],
  ["payment", "Payment"],
  ["bkash", "bKash"],
  ["nagad", "Nagad"],
  ["rocket", "Rocket"],
  ["other", "Other"],
  ["unknown", "Unknown"],
  ["failed", "Failed"],
  ["refund", "Refunds"],
  ["withheld", "Withheld"],
] as const;

function InboxPage() {
  const [bucket, setBucket] = useState<string>("all");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<SmsRow[]>([]);
  const [total, setTotal] = useState(0);
  const [sender, setSender] = useState("bKash");
  const [body, setBody] = useState(SAMPLE_MESSAGES[0].body);
  const [queue, setQueue] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(true);

  async function load(nextPage = page) {
    setLoading(true);
    try {
      const result = await fetchMessages({ data: { bucket, q, from, to, sort, page: nextPage } });
      setRows(result.rows);
      setTotal(result.total);
      setPage(result.page);
      setError("");
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bucket, sort]);

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-3xl font-semibold">Inbox</h1>
        <p className="text-sm text-muted">Ordinary SMS bodies are not stored. Payment text stays collapsed until you open it.</p>
      </div>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {info ? <Banner tone="ok">{info}</Banner> : null}
      <section className="card grid gap-3 p-4">
        <h2 className="font-semibold">Process a message</h2>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {SAMPLE_MESSAGES.map((sample) => (
            <button key={sample.id} type="button" className="btn btn-ghost shrink-0" onClick={() => { setSender(sample.sender); setBody(sample.body); }}>
              {sample.title}
            </button>
          ))}
        </div>
        <div className="grid gap-3 md:grid-cols-[180px_1fr]">
          <Field label="Sender ID">
            <input value={sender} onChange={(e) => setSender(e.target.value)} />
          </Field>
          <Field label="SMS text">
            <textarea value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={queue} onChange={(e) => setQueue(e.target.checked)} />
          Queue this as real evidence for Firebase. Leave this off for samples. Samples are never synced.
        </label>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              void ingestManual({ data: { sender, body, queueEvidence: queue } })
                .then((result) => {
                  setInfo(result.duplicate ? "Already processed. The duplicate was not stored again." : `${result.parsed.provider} · ${result.parsed.status}${result.parsed.trxId ? ` · ${result.parsed.trxId}` : ""}`);
                  return load(0);
                })
                .catch((e) => setError(errText(e)));
            }}
          >
            Process message
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              void ingestSamples()
                .then((result) => {
                  setInfo(`Loaded ${result.added} sample messages. ${result.skipped} were already there. None were queued for Firebase.`);
                  return load(0);
                })
                .catch((e) => setError(errText(e)));
            }}
          >
            Load the test set
          </Button>
        </div>
      </section>
      <div className="flex gap-2 overflow-x-auto">
        {buckets.map(([id, label]) => (
          <button key={id} type="button" className={`btn ${bucket === id ? "btn-primary" : "btn-ghost"} shrink-0`} onClick={() => setBucket(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-4">
        <Field label="Search">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="TrxID, sender, amount" />
        </Field>
        <Field label="From">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To">
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field label="Sort">
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="amount">Amount</option>
          </select>
        </Field>
      </div>
      <Button variant="ghost" onClick={() => void load(0)}>Apply filters</Button>
      {loading && rows.length === 0 ? <SkeletonStack /> : null}
      {!loading && rows.length === 0 ? <Empty title="Nothing in this view" body="Process a sample or paste a payment SMS. Personal messages only leave a sender and a time." /> : null}
      <ul className="grid gap-3">
        {rows.map((row) => (
          <li key={row.id} className="card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={toneFor(badgeStatus(row))}>{row.provider}</Pill>
              <Pill tone={toneFor(row.status)}>{row.status}</Pill>
              {row.isDuplicate ? <Pill tone="danger">Duplicate</Pill> : null}
              {row.origin === "sample" ? <Pill>Sample</Pill> : null}
              <span className="ml-auto text-sm font-semibold tabular-nums">{formatBdt(row.amountPaisa)}</span>
            </div>
            <p className="mt-2 text-sm">
              <span className="mono">{row.trxId ?? "No TrxID"}</span>
              <span className="text-muted"> · {row.senderId} · {formatWhen(row.receivedAt)}</span>
            </p>
            {row.errors.length ? <p className="mt-1 text-sm text-warn">{row.errors[0]}</p> : null}
            {row.body ? (
              <button type="button" className="mt-2 text-sm font-semibold text-primary" onClick={() => setOpen(open === row.id ? null : row.id)}>
                {open === row.id ? "Hide payment text" : "Show payment text"}
              </button>
            ) : <p className="mt-2 text-sm text-muted">Message body was not stored.</p>}
            {open === row.id && row.body ? <p className="mt-2 rounded-lg bg-bg p-3 text-sm">{row.body}</p> : null}
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted tabular-nums">{total} records</span>
        <div className="flex gap-2">
          <Button variant="ghost" disabled={page === 0} onClick={() => void load(page - 1)}>Previous</Button>
          <Button variant="ghost" disabled={(page + 1) * 15 >= total} onClick={() => void load(page + 1)}>Next</Button>
        </div>
      </div>
    </div>
  );
}

function badgeStatus(row: SmsRow) {
  return row.withheld ? "Withheld" : row.status;
}

