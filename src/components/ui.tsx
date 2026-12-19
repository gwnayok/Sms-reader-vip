import type { ButtonHTMLAttributes, ReactNode } from "react";

export function errText(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong.";
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "accent" | "ghost" | "danger" }) {
  return <button className={`btn btn-${variant} ${className}`} {...props} />;
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Banner({
  tone = "warn",
  children,
}: {
  tone?: "warn" | "danger" | "ok";
  children: ReactNode;
}) {
  return <div className={`banner banner-${tone} text-sm`}>{children}</div>;
}

export function Pill({
  tone = "neutral",
  children,
}: {
  tone?: "ok" | "warn" | "danger" | "info" | "neutral";
  children: ReactNode;
}) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

export function toneFor(status: string) {
  if (status === "SUCCESS" || status === "MATCHED" || status === "APPROVAL_RECORDED" || status === "SENT") return "ok" as const;
  if (status === "FAILED" || status === "REJECTED" || status === "EXPIRED" || status === "Withheld") return "danger" as const;
  if (status === "REFUND" || status === "REVERSAL" || status === "HOLD" || status === "HOLD_REVIEW" || status === "UNKNOWN" || status === "PENDING") return "warn" as const;
  return "info" as const;
}

export function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="card px-5 py-8 text-center">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted">{body}</p>
    </div>
  );
}

export function SkeletonStack() {
  return (
    <div className="grid gap-3">
      <div className="skel h-8 w-48" />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="skel h-24" />
        <div className="skel h-24" />
        <div className="skel h-24" />
      </div>
      <div className="skel h-40" />
    </div>
  );
}
