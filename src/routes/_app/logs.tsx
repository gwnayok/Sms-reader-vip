import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { fetchLogs, fetchQueue, retrySyncFn } from "@/lib/sms/api";
import { formatWhen } from "@/lib/sms/format";
import type { AuditRow, QueueRow } from "@/lib/sms/types";
import { Banner, Button, Empty, errText, Pill, SkeletonStack, toneFor } from "@/components/ui";

export const Route = createFileRoute("/_app/logs")({ component: LogsPage });

function LogsPage() {
  const [logs, setLogs] = useState<AuditRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  async function load(next = page) {
    try {
      const [logResult, queueResult] = await Promise.all([fetchLogs({ data: { page: next } }), fetchQueue()]);
      setLogs(logResult.rows);
      setTotal(logResult.total);
      setPage(next);
      setQueue(queueResult);
      setError("");
    } catch (e) {
      setError(errText(e));
    }
  }

  useEffect(() => { void load(0); }, []);

  if (!logs) return error ? <Banner tone="danger">{error}</Banner> : <SkeletonStack />;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">Logs and sync</h1>
          <p className="text-sm text-muted">Free accounts keep seven days of logs. Older rows stay in the database but are not listed.</p>
        </div>
        <Button onClick={() => {
          void retrySyncFn().then((result) => {
            setQueue(result.queue);
            setInfo(result.sent ? `Sent ${result.sent} evidence record${result.sent === 1 ? "" : "s"}. Wallets were not written.` : "Nothing was accepted by Firebase.");
          }).catch((e) => setError(errText(e)));
        }}>Retry sync</Button>
      </div>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {info ? <Banner tone="ok">{info}</Banner> : null}
      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Sync queue</h2>
        {queue.length === 0 ? <Empty title="Queue is empty" body="Eligible real messages are queued only when you ask. Samples never enter this queue." /> : null}
        {queue.map((item) => (
          <article key={item.id} className="card p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={toneFor(item.status)}>{item.status}</Pill>
              <span className="font-semibold">{item.kind}</span>
              <span className="text-muted">attempts {item.attempts}</span>
              <span className="ml-auto text-muted tabular-nums">{formatWhen(item.createdAt)}</span>
            </div>
            {item.lastError ? <p className="mt-2 text-danger">{item.lastError}</p> : null}
            <pre className="mono mt-2 overflow-x-auto text-xs text-muted">{item.payload}</pre>
          </article>
        ))}
      </section>
      <section className="grid gap-2">
        <h2 className="text-lg font-semibold">Audit log</h2>
        {logs.length === 0 ? <Empty title="No log lines" body="Processing, matches, and review decisions will show up here." /> : null}
        {logs.map((row) => (
          <article key={row.id} className="card px-4 py-3 text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="font-semibold">{row.action}</span>
              <span className="text-muted tabular-nums">{formatWhen(row.createdAt)}</span>
            </div>
            <p className="mt-1">{row.message}</p>
          </article>
        ))}
        <div className="flex justify-between text-sm">
          <span className="text-muted tabular-nums">{total} lines in range</span>
          <div className="flex gap-2">
            <Button variant="ghost" disabled={page === 0} onClick={() => void load(page - 1)}>Previous</Button>
            <Button variant="ghost" disabled={(page + 1) * 20 >= total} onClick={() => void load(page + 1)}>Next</Button>
          </div>
        </div>
      </section>
    </div>
  );
}
