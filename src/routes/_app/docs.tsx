import { createFileRoute } from "@tanstack/react-router";
import { classify } from "@/lib/sms/engine";
import { BUILTIN_TEMPLATES, SAMPLE_MESSAGES } from "@/lib/sms/defaults";
import { useMemo, useState } from "react";
import { Banner, Pill } from "@/components/ui";

export const Route = createFileRoute("/_app/docs")({ component: DocsPage });

const cases = [
  ["bKash received", "bkash-in", "bKash", "SUCCESS", true],
  ["Nagad cash in", "nagad-in", "Nagad", "SUCCESS", true],
  ["Rocket credit", "rocket-in", "Rocket", "SUCCESS", true],
  ["Failed send", "bkash-fail", "bKash", "FAILED", false],
  ["Cash out", "bkash-out", "bKash", "SUCCESS", false],
  ["Refund", "refund", "bKash", "REFUND", false],
  ["Reversal", "reversal", "bKash", "REVERSAL", false],
  ["OTP withheld", "otp", "bKash", "NON_FINANCIAL", false],
] as const;

function DocsPage() {
  const [ran, setRan] = useState(false);
  const results = useMemo(() => {
    if (!ran) return [];
    return cases.map(([title, id, provider, status, eligible]) => {
      const sample = SAMPLE_MESSAGES.find((item) => item.id === id);
      const parsed = classify(sample?.sender ?? "", sample?.body ?? "", BUILTIN_TEMPLATES);
      const pass = parsed.provider === provider && parsed.status === status && parsed.eligibleForMatch === eligible && (id !== "otp" || parsed.withheld);
      return { title, pass, detail: `${parsed.provider} · ${parsed.status} · eligible ${parsed.eligibleForMatch ? "yes" : "no"}` };
    });
  }, [ran]);

  return (
    <div className="grid max-w-3xl gap-4">
      <div>
        <h1 className="text-3xl font-semibold">Setup</h1>
        <p className="text-sm text-muted">What is running here, what is missing, and how to build the phone app.</p>
      </div>
      <Banner tone="danger">
        Missing from this workspace: your Firebase project files, google-services.json, and the tournament website source. Because of that, no wallet path was invented and no live balance can be updated.
      </Banner>
      <section className="card grid gap-2 p-4 text-sm">
        <h2 className="text-lg font-semibold">What this console does</h2>
        <p>It classifies SMS, withholds secrets, blocks duplicate TrxIDs, and matches a pending request. An approval intent is an audit record plus an evidence payload under <span className="mono">smsReader/</span>.</p>
        <p>The Cloud Function in the download is the only place a wallet write is even possible, and it refuses unless you set the path after reading your own database.</p>
      </section>
      <section className="card grid gap-2 p-4 text-sm">
        <h2 className="text-lg font-semibold">Nodes the function expects</h2>
        <p><span className="mono">smsReader/receivedTransactions</span> evidence from the phone or this console.</p>
        <p><span className="mono">smsReader/verificationDecisions</span> operator intents. Not credits.</p>
        <p><span className="mono">smsReader/processedTransactions</span> idempotency lock, written only by the Admin SDK.</p>
        <p><span className="mono">smsReader/adminUsers</span> and <span className="mono">smsReader/trustedDevices</span>.</p>
        <p>Your existing payment requests and wallets stay on the paths you type in Firebase setup. Client rules cannot write them.</p>
      </section>
      <section className="card grid gap-2 p-4 text-sm">
        <h2 className="text-lg font-semibold">Phone app</h2>
        <p>A browser cannot read device SMS. The Android Studio project is in the download. Open it, let Gradle sync, paste your Firebase web config on first launch, sign in as an admin, and allow SMS when asked. Monitoring can be turned off in the app and here.</p>
        <p>Build a debug APK with Android Studio: Build, Build Bundle(s) / APK(s), Build APK(s). A release build needs your own signing key. This preview cannot install an APK.</p>
        <a className="btn btn-primary mt-2 w-fit" href="/smart-sms-reader-source.zip">Download Android and Cloud Functions source</a>
      </section>
      <section className="card grid gap-3 p-4">
        <h2 className="text-lg font-semibold">Parser checks</h2>
        <button type="button" className="btn btn-accent w-fit" onClick={() => setRan(true)}>Run sample classification</button>
        {results.map((result) => (
          <p key={result.title} className="flex flex-wrap items-center gap-2 text-sm">
            <Pill tone={result.pass ? "ok" : "danger"}>{result.pass ? "Pass" : "Fail"}</Pill>
            <span>{result.title}</span>
            <span className="text-muted">{result.detail}</span>
          </p>
        ))}
      </section>
      <section className="card grid gap-2 p-4 text-sm">
        <h2 className="text-lg font-semibold">Before any real money</h2>
        <p>Deploy the rules under <span className="mono">smsReader</span> without replacing your website rules. Deploy the function. Confirm a failed SMS, a duplicate TrxID, an amount mismatch, and an expired request all stay uncredited. Then map the real request path.</p>
      </section>
    </div>
  );
}
