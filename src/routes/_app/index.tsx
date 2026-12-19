import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { fetchOverview, setMonitoringEnabled } from "@/lib/sms/api";
import type { Overview } from "@/lib/sms/types";
import { Banner, Button, errText, Pill, SkeletonStack } from "@/components/ui";
import { formatWhen } from "@/lib/sms/format";

export const Route = createFileRoute("/_app/")({ component: Home });

function Home() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      setData(await fetchOverview());
      setError("");
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  if (loading && !data) return <SkeletonStack />;
  if (!data) return <Banner tone="danger">{error || "The console could not load."}</Banner>;

  const stats = [
    ["SMS recorded", data.counts.total],
    ["Financial", data.counts.financial],
    ["Ready to review", data.counts.eligible],
    ["Pending requests", data.counts.pendingRequests],
    ["Rejected or failed", data.counts.failed],
    ["Refunds / reversals", data.counts.refunds],
    ["Unknown financial", data.counts.unknownFinancial],
    ["Duplicates", data.counts.duplicates],
  ];

  return (
    <div className="grid gap-4">
      {!data.setupSeen ? (
        <Banner tone="warn">
          Firebase is not configured yet. <Link className="font-semibold" to="/firebase">Open the configuration screen</Link>
        </Banner>
      ) : null}
      <Banner tone="warn">
        No tournament website or Firebase project was attached to this workspace. Wallet fields are not guessed. Approval here records an intent only.
      </Banner>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">Desk</h1>
          <p className="text-sm text-muted">Plan {data.tier}. Monitoring is {data.monitoring ? "on" : "off"}.</p>
        </div>
        <Button
          variant="ghost"
          onClick={() => {
            void setMonitoringEnabled({ data: { enabled: !data.monitoring } })
              .then(setData)
              .catch((e) => setError(errText(e)));
          }}
        >
          {data.monitoring ? "Disable SMS monitoring" : "Enable SMS monitoring"}
        </Button>
      </section>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <article className="card p-4">
          <p className="text-sm text-muted">Firebase</p>
          <div className="mt-2"><Pill tone={data.firebase.connected ? "ok" : "warn"}>{data.firebase.connected ? "Connected" : "Not connected"}</Pill></div>
          <p className="mt-2 text-xs text-muted">{data.firebase.lastTestMessage || "No connection test yet."}</p>
        </article>
        <article className="card p-4">
          <p className="text-sm text-muted">Last sync</p>
          <p className="mt-2 font-semibold tabular-nums">{formatWhen(data.firebase.lastSyncAt)}</p>
          <p className="text-xs text-muted">{data.counts.queuePending} evidence records waiting</p>
        </article>
        <article className="card p-4">
          <p className="text-sm text-muted">Trusted devices</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">{data.counts.trustedDevices}</p>
        </article>
        <article className="card p-4">
          <p className="text-sm text-muted">Approval intents</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">{data.counts.approvalIntents}</p>
          <p className="text-xs text-muted">Not wallet credits</p>
        </article>
      </section>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map(([label, value]) => (
          <article key={label} className="card px-4 py-3">
            <p className="text-xs text-muted">{label}</p>
            <p className="text-2xl font-semibold tabular-nums">{value}</p>
          </article>
        ))}
      </section>
      <section className="card p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Processing history</h2>
          <Link className="text-sm font-semibold text-primary" to="/logs">All logs</Link>
        </div>
        {data.recent.length === 0 ? <p className="mt-3 text-sm text-muted">Nothing processed yet. Open Inbox and run a sample message.</p> : (
          <ul className="mt-3 grid gap-2">
            {data.recent.map((row) => (
              <li key={row.id} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line py-2 text-sm last:border-0">
                <span>{row.message}</span>
                <span className="text-xs text-muted tabular-nums">{formatWhen(row.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
