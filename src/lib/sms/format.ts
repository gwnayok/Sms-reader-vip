export function formatBdt(paisa: number | null | undefined) {
  if (paisa == null || !Number.isFinite(paisa)) return "—";
  const abs = Math.abs(paisa);
  const taka = Math.floor(abs / 100);
  const p = String(abs % 100).padStart(2, "0");
  return `${paisa < 0 ? "-" : ""}৳${taka.toLocaleString("en-US")}.${p}`;
}

export function formatWhen(value: string | null | undefined) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function takaToPaisa(raw: string) {
  const n = Number(raw.replace(/,/g, "").trim());
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100);
}
