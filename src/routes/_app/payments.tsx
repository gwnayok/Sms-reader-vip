import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { createRequestFn, fetchRequests, matchRequestFn } from "@/lib/sms/api";
import { formatBdt, formatWhen, takaToPaisa } from "@/lib/sms/format";
import type { RequestRow } from "@/lib/sms/types";
import { Banner, Button, Empty, errText, Field, Pill, SkeletonStack, toneFor } from "@/components/ui";

export const Route = createFileRoute("/_app/payments")({ component: PaymentsPage });

function PaymentsPage() {
  const [rows, setRows] = useState<RequestRow[] | null>(null);
  const [externalId, setExternalId] = useState("");
  const [websiteUserId, setWebsiteUserId] = useState("");
  const [provider, setProvider] = useState("bKash");
  const [amount, setAmount] = useState("500");
  const [trx, setTrx] = useState("");
  const [reference, setReference] = useState("");
  const [hours, setHours] = useState("24");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  async function load() {
    try {
      setRows(await fetchRequests());
      setError("");
    } catch (e) {
      setError(errText(e));
    }
  }
  useEffect(() => { void load(); }, []);

  if (!rows) return error ? <Banner tone="danger">{error}</Banner> : <SkeletonStack />;

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-3xl font-semibold">Match a request</h1>
        <p className="text-sm text-muted">Record the pending Add Money request your website already created. Matching does not credit anyone.</p>
      </div>
      <Banner tone="warn">The website user ID is stored so a future Cloud Function can find the existing account. This form does not create a wallet.</Banner>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {info ? <Banner tone="ok">{info}</Banner> : null}
      <form
        className="card grid gap-3 p-4 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          const amountPaisa = takaToPaisa(amount);
          if (!amountPaisa) {
            setError("Enter a valid amount in taka.");
            return;
          }
          void createRequestFn({
            data: { externalId, websiteUserId, provider, amountPaisa, submittedTrxId: trx, reference, hours: Number(hours) },
          }).then((next) => {
            setRows(next);
            setInfo("Pending request recorded. Run Match after the SMS is in the inbox.");
          }).catch((e) => setError(errText(e)));
        }}
      >
        <Field label="Website request ID"><input value={externalId} onChange={(e) => setExternalId(e.target.value)} required /></Field>
        <Field label="Existing website user ID"><input value={websiteUserId} onChange={(e) => setWebsiteUserId(e.target.value)} required /></Field>
        <Field label="Provider">
          <select value={provider} onChange={(e) => setProvider(e.target.value)}>
            <option>bKash</option><option>Nagad</option><option>Rocket</option>
          </select>
        </Field>
        <Field label="Amount (BDT)"><input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" /></Field>
        <Field label="Player-submitted TrxID"><input value={trx} onChange={(e) => setTrx(e.target.value)} /></Field>
        <Field label="Expires in hours"><input value={hours} onChange={(e) => setHours(e.target.value)} inputMode="numeric" /></Field>
        <Field label="Reference"><input value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
        <div className="self-end"><Button type="submit">Record pending request</Button></div>
      </form>
      {rows.length === 0 ? <Empty title="No requests" body="When a player asks to add money, copy the request ID from your website into the form above." /> : null}
      <ul className="grid gap-3">
        {rows.map((row) => (
          <li key={row.id} className="card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={toneFor(row.status)}>{row.status}</Pill>
              <span className="font-semibold">{row.provider}</span>
              <span className="tabular-nums">{formatBdt(row.amountPaisa)}</span>
              <span className="mono text-sm">{row.submittedTrxId || "no claimed TrxID"}</span>
            </div>
            <p className="mt-2 text-sm text-muted">Request {row.externalId} · website user {row.websiteUserId} · expires {formatWhen(row.expiresAt)}</p>
            {row.note ? <p className="mt-1 text-sm">{row.note}</p> : null}
            {["PENDING", "MATCHED", "HOLD_REVIEW"].includes(row.status) ? (
              <Button className="mt-3" variant="ghost" onClick={() => {
                void matchRequestFn({ data: { id: row.id } }).then((result) => {
                  setRows(result.requests);
                  setInfo(result.summary);
                }).catch((e) => setError(errText(e)));
              }}>Match SMS evidence</Button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
