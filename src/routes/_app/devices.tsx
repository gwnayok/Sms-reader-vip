import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { createDeviceFn, fetchDevices, setDeviceFn } from "@/lib/sms/api";
import { formatWhen } from "@/lib/sms/format";
import type { DeviceRow } from "@/lib/sms/types";
import { Banner, Button, Empty, errText, Field, Pill, SkeletonStack } from "@/components/ui";

export const Route = createFileRoute("/_app/devices")({ component: DevicesPage });

function DevicesPage() {
  const [rows, setRows] = useState<DeviceRow[] | null>(null);
  const [label, setLabel] = useState("");
  const [issued, setIssued] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void fetchDevices().then(setRows).catch((e) => setError(errText(e)));
  }, []);

  if (!rows) return error ? <Banner tone="danger">{error}</Banner> : <SkeletonStack />;

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-3xl font-semibold">Trusted devices</h1>
        <p className="text-sm text-muted">The free plan trusts one handset. A second device can be saved, but it cannot upload until the server marks the account VIP.</p>
      </div>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {issued ? <Banner tone="ok">Device key, shown once: <span className="mono break-all">{issued}</span></Banner> : null}
      <form className="card flex flex-wrap items-end gap-3 p-4" onSubmit={(event) => {
        event.preventDefault();
        void createDeviceFn({ data: { label } }).then((result) => {
          setRows(result.devices);
          setIssued(result.deviceKey);
          setLabel("");
        }).catch((e) => setError(errText(e)));
      }}>
        <Field label="Handset name">
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Office Pixel" />
        </Field>
        <Button type="submit">Register device</Button>
      </form>
      {rows.length === 0 ? <Empty title="No handsets" body="Register the phone that will run Smart SMS Reader. Put the key in the Android app." /> : null}
      <ul className="grid gap-3">
        {rows.map((row) => (
          <li key={row.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-semibold">{row.label}</p>
              <p className="text-sm text-muted">Seen {formatWhen(row.lastSeen)} · added {formatWhen(row.createdAt)}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={row.revoked ? "danger" : row.trusted ? "ok" : "warn"}>{row.revoked ? "Revoked" : row.trusted ? "Trusted" : "Not trusted"}</Pill>
              {!row.trusted && !row.revoked ? <Button variant="ghost" onClick={() => update(row.id, "trust")}>Trust</Button> : null}
              {row.trusted ? <Button variant="ghost" onClick={() => update(row.id, "untrust")}>Remove trust</Button> : null}
              {!row.revoked ? <Button variant="danger" onClick={() => update(row.id, "revoke")}>Revoke</Button> : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );

  function update(id: string, action: "trust" | "untrust" | "revoke") {
    void setDeviceFn({ data: { id, action } }).then(setRows).catch((e) => setError(errText(e)));
  }
}
