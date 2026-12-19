import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { authClient, GROK_PROVIDERS, signIn } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { Banner, Button, Field } from "@/components/ui";

export const Route = createFileRoute("/login")({ component: Login });

function Login() {
  const { user, isPending } = useCurrentUserState();
  const router = useRouter();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isPending && user) void router.navigate({ to: "/" });
  }, [isPending, user, router]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result =
      mode === "up"
        ? await authClient.signUp.email({ email, password, name: name || "Operator", callbackURL: "/" })
        : await authClient.signIn.email({ email, password, callbackURL: "/" });
    setBusy(false);
    if (result.error) {
      setError(result.error.message ?? "Sign-in failed.");
      return;
    }
    await router.invalidate();
    await router.navigate({ to: "/" });
  }

  return (
    <main className="mx-auto grid min-h-screen max-w-6xl items-center gap-8 px-4 py-10 lg:grid-cols-2">
      <section>
        <p className="text-sm font-semibold text-primary">Smart SMS Reader</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">Payment evidence from bKash, Nagad, and Rocket.</h1>
        <p className="mt-4 max-w-xl text-muted">
          The handset reads payment SMS only after you allow it. This console classifies the message, matches it to a website request, and stops there. A text message is not a wallet credit.
        </p>
        <ul className="mt-6 grid gap-3 text-sm">
          <li className="card px-4 py-3">No existing tournament website was found here, so wallet paths are left blank until you map yours.</li>
          <li className="card px-4 py-3">OTP, passwords, and ordinary chats are withheld and never uploaded.</li>
          <li className="card px-4 py-3">The Android project and Cloud Function are included. They also refuse to invent a balance.</li>
        </ul>
      </section>
      <section className="card p-5 sm:p-7">
        <h2 className="text-xl font-semibold">{mode === "in" ? "Operator sign in" : "Create the operator account"}</h2>
        <p className="mt-1 text-sm text-muted">Google, X, or email. This is the admin session for the console, not a player login.</p>
        <form className="mt-5 grid gap-3" onSubmit={submit}>
          {mode === "up" ? (
            <Field label="Name">
              <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </Field>
          ) : null}
          <Field label="Email">
            <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" required />
          </Field>
          <Field label="Password">
            <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete={mode === "up" ? "new-password" : "current-password"} minLength={8} required />
          </Field>
          {error ? <Banner tone="danger">{error}</Banner> : null}
          <Button type="submit" disabled={busy}>{busy ? "Please wait…" : mode === "in" ? "Sign in" : "Create account"}</Button>
        </form>
        <button type="button" className="mt-3 text-sm font-semibold text-primary" onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {mode === "in" ? "Need an account? Create one" : "Already registered? Sign in"}
        </button>
        <div className="mt-5 grid gap-2">
          {GROK_PROVIDERS.map((provider) => (
            <Button key={provider.providerId} type="button" variant="ghost" onClick={() => signIn(provider.providerId, { callbackURL: "/" })}>
              Continue with {provider.label}
            </Button>
          ))}
        </div>
      </section>
    </main>
  );
}
