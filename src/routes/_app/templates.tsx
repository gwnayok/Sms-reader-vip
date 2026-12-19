import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { deleteTemplateFn, duplicateTemplateFn, fetchTemplates, importTemplatesFn, previewTemplateFn, saveTemplateFn } from "@/lib/sms/api";
import { formatBdt } from "@/lib/sms/format";
import type { ParseResult } from "@/lib/sms/engine";
import type { TemplateRow } from "@/lib/sms/types";
import { Banner, Button, Empty, errText, Field, Pill, SkeletonStack } from "@/components/ui";

export const Route = createFileRoute("/_app/templates")({ component: TemplatesPage });

const blank = {
  id: "",
  name: "",
  provider: "Custom",
  senderIds: "",
  requiredKeywords: "",
  excludedKeywords: "otp, password",
  txType: "AUTO",
  amountRegex: "(?:tk\\.?|bdt|৳)\\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\\.[0-9]{1,2})?|[0-9]+(?:\\.[0-9]{1,2})?)",
  trxRegex: "(?:trx\\s*id|txn\\s*id|transaction\\s*id)\\s*[:#]?\\s*([A-Z0-9]{6,20})",
  senderRegex: "(?:from|to)\\s*:?\\s*((?:\\+?880|0)1[3-9]\\d{8})",
  dateRegex: "(\\d{1,2}[/\\-.]\\d{1,2}[/\\-.]\\d{2,4})",
  timeRegex: "(\\d{1,2}:\\d{2}(?::\\d{2})?(?:\\s*[ap]m)?)",
  successKeywords: "successful, received, credited",
  failureKeywords: "failed, unsuccessful, declined",
  refundKeywords: "refund",
  reversalKeywords: "reversed, reversal",
  validationRegex: "",
  priority: "40",
  enabled: true,
};

function join(values: string[]) {
  return values.join(", ");
}
function split(value: string) {
  return value.split(",").map((part) => part.trim()).filter(Boolean);
}

function TemplatesPage() {
  const [rows, setRows] = useState<TemplateRow[] | null>(null);
  const [form, setForm] = useState(blank);
  const [sender, setSender] = useState("bKash");
  const [sample, setSample] = useState("You have received Tk 500.00 from 01712345678. TrxID TEST5001 at 19/12/2026 23:10");
  const [preview, setPreview] = useState<ParseResult | null>(null);
  const [error, setError] = useState("");

  async function load() {
    try {
      setRows(await fetchTemplates());
      setError("");
    } catch (e) {
      setError(errText(e));
    }
  }
  useEffect(() => { void load(); }, []);

  function edit(row: TemplateRow) {
    setForm({
      id: row.id,
      name: row.name,
      provider: row.provider,
      senderIds: join(row.senderIds),
      requiredKeywords: join(row.requiredKeywords),
      excludedKeywords: join(row.excludedKeywords),
      txType: row.txType,
      amountRegex: row.amountRegex,
      trxRegex: row.trxRegex,
      senderRegex: row.senderRegex,
      dateRegex: row.dateRegex,
      timeRegex: row.timeRegex,
      successKeywords: join(row.successKeywords),
      failureKeywords: join(row.failureKeywords),
      refundKeywords: join(row.refundKeywords),
      reversalKeywords: join(row.reversalKeywords),
      validationRegex: row.validationRegex,
      priority: String(row.priority),
      enabled: row.enabled,
    });
    setPreview(null);
  }

  function payload() {
    return {
      id: form.id,
      name: form.name,
      provider: form.provider,
      senderIds: split(form.senderIds),
      requiredKeywords: split(form.requiredKeywords),
      excludedKeywords: split(form.excludedKeywords),
      txType: form.txType,
      amountRegex: form.amountRegex,
      trxRegex: form.trxRegex,
      senderRegex: form.senderRegex,
      dateRegex: form.dateRegex,
      timeRegex: form.timeRegex,
      successKeywords: split(form.successKeywords),
      failureKeywords: split(form.failureKeywords),
      refundKeywords: split(form.refundKeywords),
      reversalKeywords: split(form.reversalKeywords),
      validationRegex: form.validationRegex,
      priority: Number(form.priority),
      enabled: form.enabled,
    };
  }

  if (!rows) return error ? <Banner tone="danger">{error}</Banner> : <SkeletonStack />;

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-3xl font-semibold">Parsing rules</h1>
        <p className="text-sm text-muted">Templates are data, not code. Higher priority wins. Same priority is a conflict and cannot be approved.</p>
      </div>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <div className="grid content-start gap-2">
          <Button variant="ghost" onClick={() => { setForm(blank); setPreview(null); }}>New template</Button>
          {rows.length === 0 ? <Empty title="No rules" body="Built-in bKash, Nagad, and Rocket rules appear after the first load." /> : null}
          {rows.map((row) => (
            <button key={row.id} type="button" className="card px-3 py-3 text-left" onClick={() => edit(row)}>
              <span className="flex items-center justify-between gap-2">
                <span className="font-semibold">{row.name}</span>
                <Pill tone={row.enabled ? "ok" : "neutral"}>{row.enabled ? "On" : "Off"}</Pill>
              </span>
              <span className="mt-1 block text-xs text-muted">{row.provider} · priority {row.priority}{row.builtin ? " · built-in" : ""}</span>
            </button>
          ))}
          <Button
            variant="ghost"
            onClick={() => {
              const blob = new Blob([JSON.stringify(rows.filter((row) => !row.builtin), null, 2)], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.download = "sms-templates.json";
              link.click();
              URL.revokeObjectURL(url);
            }}
          >
            Export custom rules
          </Button>
          <label className="btn btn-ghost">
            Import JSON
            <input
              className="sr-only"
              type="file"
              accept="application/json"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                void file.text().then(async (text) => {
                  const items = JSON.parse(text) as unknown;
                  setRows(await importTemplatesFn({ data: { items } }));
                }).catch((e) => setError(errText(e)));
              }}
            />
          </label>
        </div>
        <form
          className="card grid gap-3 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void saveTemplateFn({ data: payload() }).then(setRows).catch((e) => setError(errText(e)));
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Template name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
            <Field label="Provider">
              <select value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })}>
                {["bKash", "Nagad", "Rocket", "Custom"].map((p) => <option key={p}>{p}</option>)}
              </select>
            </Field>
            <Field label="Sender IDs"><input value={form.senderIds} onChange={(e) => setForm({ ...form, senderIds: e.target.value })} /></Field>
            <Field label="Transaction type">
              <select value={form.txType} onChange={(e) => setForm({ ...form, txType: e.target.value })}>
                {["AUTO", "CASH_IN", "SEND_MONEY", "PAYMENT", "CASH_OUT", "RECEIVED", "OTHER"].map((p) => <option key={p}>{p}</option>)}
              </select>
            </Field>
            <Field label="Required keywords"><input value={form.requiredKeywords} onChange={(e) => setForm({ ...form, requiredKeywords: e.target.value })} /></Field>
            <Field label="Excluded keywords"><input value={form.excludedKeywords} onChange={(e) => setForm({ ...form, excludedKeywords: e.target.value })} /></Field>
            <Field label="Success keywords"><input value={form.successKeywords} onChange={(e) => setForm({ ...form, successKeywords: e.target.value })} /></Field>
            <Field label="Failure keywords"><input value={form.failureKeywords} onChange={(e) => setForm({ ...form, failureKeywords: e.target.value })} /></Field>
            <Field label="Refund keywords"><input value={form.refundKeywords} onChange={(e) => setForm({ ...form, refundKeywords: e.target.value })} /></Field>
            <Field label="Reversal keywords"><input value={form.reversalKeywords} onChange={(e) => setForm({ ...form, reversalKeywords: e.target.value })} /></Field>
            <Field label="Priority"><input value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} inputMode="numeric" /></Field>
            <label className="flex items-center gap-2 self-end text-sm font-semibold">
              <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
              Enabled
            </label>
          </div>
          <Field label="Amount regex"><input className="mono" value={form.amountRegex} onChange={(e) => setForm({ ...form, amountRegex: e.target.value })} /></Field>
          <Field label="Transaction ID regex"><input className="mono" value={form.trxRegex} onChange={(e) => setForm({ ...form, trxRegex: e.target.value })} /></Field>
          <Field label="Counterparty regex"><input className="mono" value={form.senderRegex} onChange={(e) => setForm({ ...form, senderRegex: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date regex"><input className="mono" value={form.dateRegex} onChange={(e) => setForm({ ...form, dateRegex: e.target.value })} /></Field>
            <Field label="Time regex"><input className="mono" value={form.timeRegex} onChange={(e) => setForm({ ...form, timeRegex: e.target.value })} /></Field>
          </div>
          <Field label="Validation regex, must match the whole message">
            <input className="mono" value={form.validationRegex} onChange={(e) => setForm({ ...form, validationRegex: e.target.value })} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit">{form.id ? "Save template" : "Create template"}</Button>
            {form.id ? (
              <>
                <Button type="button" variant="ghost" onClick={() => void duplicateTemplateFn({ data: { id: form.id } }).then(setRows).catch((e) => setError(errText(e)))}>Duplicate</Button>
                <Button type="button" variant="danger" onClick={() => void deleteTemplateFn({ data: { id: form.id } }).then((next) => { setRows(next); setForm(blank); }).catch((e) => setError(errText(e)))}>Delete</Button>
              </>
            ) : null}
          </div>
          <h2 className="pt-2 font-semibold">Test against a sample</h2>
          <div className="grid gap-3 md:grid-cols-[160px_1fr]">
            <Field label="Sender"><input value={sender} onChange={(e) => setSender(e.target.value)} /></Field>
            <Field label="Sample SMS"><textarea value={sample} onChange={(e) => setSample(e.target.value)} /></Field>
          </div>
          <Button
            type="button"
            variant="accent"
            onClick={() => {
              void previewTemplateFn({ data: { template: payload(), sample: { sender, body: sample } } })
                .then(setPreview)
                .catch((e) => setError(errText(e)));
            }}
          >
            Test template
          </Button>
          {preview ? (
            <div className="grid gap-2 rounded-xl bg-bg p-3 text-sm">
              <p>{preview.templateName ?? "No template"} · {preview.provider} · {preview.status} · {preview.txType ?? "—"}</p>
              <p className="tabular-nums">{formatBdt(preview.amountPaisa)} · <span className="mono">{preview.trxId ?? "no TrxID"}</span> · {preview.counterparty ?? "no counterparty"}</p>
              <p>{preview.txDate ?? "no date"} {preview.txTime ?? ""}</p>
              <p>Eligible for matching: {preview.eligibleForMatch ? "yes" : "no"}</p>
              {preview.errors.map((item) => <p key={item} className="text-warn">{item}</p>)}
              {preview.conflicts.length ? <p>Conflicts: {preview.conflicts.join(", ")}</p> : null}
            </div>
          ) : null}
        </form>
      </div>
    </div>
  );
}
