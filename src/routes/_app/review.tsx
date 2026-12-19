import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { fetchRequests, reviewRequestFn } from "@/lib/sms/api";
import { formatBdt, formatWhen } from "@/lib/sms/format";
import type { RequestRow } from "@/lib/sms/types";
import { Banner, Button, Empty, errText, Pill, SkeletonStack, toneFor } from "@/components/ui";

export const Route = createFileRoute("/_app/review")({ component: ReviewPage });

function ReviewPage() {
  const [rows, setRows] = useState<RequestRow[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  useEffect(() => {
    void fetchRequests().then(setRows).catch((e) => setError(errText(e)));
  }, []);

  if (!rows) return error ? <Banner tone="danger">{error}</Banner> : <SkeletonStack />;
  const queue = rows.filter((row) => row.status !== "PENDING");

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-3xl font-semibold">Manual review</h1>
        <p className="text-sm text-muted">Recording an intent writes an audit row and a sync payload. It does not change a balance.</p>
      </div>
      <Banner tone="warn">An intent is refused until the existing website payment-request path is mapped, the SMS is not a sample, and every fraud check passes.</Banner>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {info ? <Banner tone="ok">{info}</Banner> : null}
      {queue.length === 0 ? <Empty title="Review queue is clear" body="Match a pending request first. Unmatched requests stay on the Match screen." /> : null}
      <ul className="grid gap-3">
        {queue.map((row) => (
          <li key={row.id} className="card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={toneFor(row.status)}>{row.status}</Pill>
              <strong>{row.externalId}</strong>
              <span>{row.provider}</span>
              <span className="tabular-nums">{formatBdt(row.amountPaisa)}</span>
            </div>
            <p className="mt-2 text-sm text-muted">Website user {row.websiteUserId} · {formatWhen(row.createdAt)}</p>
            <p className="mt-1 text-sm">{row.note}</p>
            {row.status === "MATCHED" ? (
              <div className="mt-3 grid gap-2">
                <input className="min-h-11 rounded-xl border border-line bg-bg px-3" placeholder="Audit note" value={notes[row.id] ?? ""} onChange={(e) => setNotes({ ...notes, [row.id]: e.target.value })} />
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => act(row.id, "record_intent")}>Record approval intent</Button>
                  <Button variant="ghost" onClick={() => act(row.id, "hold")}>Keep on hold</Button>
                  <Button variant="danger" onClick={() => act(row.id, "reject")}>Reject</Button>
                </div>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );

  function act(id: string, action: string) {
    void reviewRequestFn({ data: { id, action, note: notes[id] ?? "" } })
      .then((next) => {
        setRows(next);
        setInfo(action === "record_intent" ? "Intent recorded. No wallet balance was modified." : "Decision saved in the audit log.");
      })
      .catch((e) => setError(errText(e)));
  }
}
