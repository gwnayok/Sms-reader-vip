import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { disconnectFirebaseConfig, fetchOverview, saveFirebaseConfig, skipFirebaseSetup, testFirebaseConfig } from "@/lib/sms/api";
import type { Overview } from "@/lib/sms/types";
import { Banner, Button, errText, Field, Pill, SkeletonStack } from "@/components/ui";
import { formatWhen } from "@/lib/sms/format";

export const Route = createFileRoute("/_app/firebase")({ component: FirebasePage });

function FirebasePage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [databaseUrl, setDatabaseUrl] = useState("");
  const [projectId, setProjectId] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [appId, setAppId] = useState("");
  const [authDomain, setAuthDomain] = useState("");
  const [idToken, setIdToken] = useState("");
  const [paymentRequestsPath, setPaymentRequestsPath] = useState("");
  const [walletPath, setWalletPath] = useState("");
  const [balanceField, setBalanceField] = useState("");
  const [mappingAcknowledged, setMappingAcknowledged] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetchOverview().then((data) => {
      setOverview(data);
      const fb = data.firebase;
      setDatabaseUrl(fb.databaseUrl);
      setProjectId(fb.projectId);
      setApiKey(fb.apiKey);
      setAppId(fb.appId);
      setAuthDomain(fb.authDomain);
      setPaymentRequestsPath(fb.paymentRequestsPath);
      setWalletPath(fb.walletPath);
      setBalanceField(fb.balanceField);
      setMappingAcknowledged(fb.mappingAcknowledged);
    }).catch((e) => setError(errText(e)));
  }, []);

  if (!overview) return error ? <Banner tone="danger">{error}</Banner> : <SkeletonStack />;
  const fb = overview.firebase;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">Firebase</h1>
          <p className="text-sm text-muted">Use your existing project. A database URL alone is not a connection.</p>
        </div>
        <Pill tone={fb.connected ? "ok" : "warn"}>{fb.connected ? "Connected" : "Disconnected"}</Pill>
      </div>
      <Banner tone="warn">
        This workspace did not contain your tournament site or a google-services file. Do not paste a service account. Wallet nodes stay read-only to this console.
      </Banner>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {info ? <Banner tone="ok">{info}</Banner> : null}
      {fb.lastTestMessage ? <p className="text-sm text-muted">Last test {formatWhen(fb.lastTestAt)}: {fb.lastTestMessage}</p> : null}
      <form className="card grid gap-3 p-4 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void run("save"); }}>
        <Field label="Realtime Database URL">
          <input value={databaseUrl} onChange={(e) => setDatabaseUrl(e.target.value)} placeholder="https://your-project-default-rtdb.firebasedatabase.app" required />
        </Field>
        <Field label="Project ID"><input value={projectId} onChange={(e) => setProjectId(e.target.value)} required /></Field>
        <Field label="Web API key"><input value={apiKey} onChange={(e) => setApiKey(e.target.value)} required autoComplete="off" /></Field>
        <Field label="App ID"><input value={appId} onChange={(e) => setAppId(e.target.value)} placeholder="1:000:android:abcd" required /></Field>
        <Field label="Auth domain"><input value={authDomain} onChange={(e) => setAuthDomain(e.target.value)} placeholder="your-project.firebaseapp.com" /></Field>
        <Field label="Admin ID token (optional, expires)">
          <input value={idToken} onChange={(e) => setIdToken(e.target.value)} placeholder={fb.hasIdToken ? "Saved token kept if left blank" : "Paste a Firebase Auth ID token"} autoComplete="off" />
        </Field>
        <Field label="Existing payment-request path">
          <input value={paymentRequestsPath} onChange={(e) => setPaymentRequestsPath(e.target.value)} placeholder="paymentRequests" />
        </Field>
        <Field label="Existing wallet path, if you already know it">
          <input value={walletPath} onChange={(e) => setWalletPath(e.target.value)} placeholder="Leave blank if you have not inspected it" />
        </Field>
        <Field label="Existing balance field">
          <input value={balanceField} onChange={(e) => setBalanceField(e.target.value)} placeholder="Only if that field already exists" />
        </Field>
        <label className="flex items-start gap-2 text-sm md:col-span-2">
          <input type="checkbox" checked={mappingAcknowledged} onChange={(e) => setMappingAcknowledged(e.target.checked)} />
          I inspected my website and these paths already exist. I understand this app will not create wallets or credit them.
        </label>
        <div className="flex flex-wrap gap-2 md:col-span-2">
          <Button type="submit" disabled={busy}>Save configuration</Button>
          <Button type="button" variant="accent" disabled={busy} onClick={() => void run("test")}>Test connection</Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void run("disconnect")}>Disconnect</Button>
          {!overview.setupSeen ? <Button type="button" variant="ghost" disabled={busy} onClick={() => void run("skip")}>Continue without sync</Button> : null}
        </div>
      </form>
    </div>
  );

  async function run(action: "save" | "test" | "disconnect" | "skip") {
    setBusy(true);
    setError("");
    setInfo("");
    try {
      if (action === "save") {
        const next = await saveFirebaseConfig({
          data: { databaseUrl, projectId, apiKey, appId, authDomain, idToken, paymentRequestsPath, walletPath, balanceField, mappingAcknowledged },
        });
        setOverview(next);
        setIdToken("");
        setInfo("Saved. Connection stays off until the test passes.");
      } else if (action === "test") {
        const result = await testFirebaseConfig();
        setOverview(result.overview);
        setInfo(result.message);
      } else if (action === "disconnect") {
        setOverview(await disconnectFirebaseConfig());
        setInfo("Disconnected. The ID token was removed.");
      } else {
        setOverview(await skipFirebaseSetup());
        setInfo("You can keep classifying SMS locally. Sync remains off.");
      }
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }
}
