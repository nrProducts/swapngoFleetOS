// Sign-in, laid out and worded like the console's (apps/admin LoginPage).
import { FormEvent, ReactNode, useEffect, useState } from "react";
import { ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { AuthCard } from "@/components/AuthCard";
import { Button, Field, Notice, Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { toastError } from "@/lib/toast";
import { ApiError } from "@/lib/api";

const API = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api/v1";

/** Tells "no account" apart from "wrong password", which Supabase deliberately does not. */
async function accountExists(email: string): Promise<boolean> {
  try {
    const res = await fetch(`${API}/auth/account-exists?identifier=${encodeURIComponent(email)}`);
    const body = await res.json();
    return res.ok ? !!body.exists : true;
  } catch {
    return true;
  }
}

function Heading({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mb-6 space-y-1.5">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

export default function Login() {
  const { status, error } = useAuth();
  if (status === "needs-code") return <Code />;
  if (status === "needs-enrolment") return <Enrol />;
  return <Password initialError={error} />;
}

const ICON = "pointer-events-none absolute left-3.5 top-1/2 h-[1.05rem] w-[1.05rem] -translate-y-1/2 text-muted-foreground";

function Password({ initialError }: { initialError: string | null }) {
  const { refresh } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const address = email.trim().toLowerCase();
    const result = await supabase.auth.signInWithPassword({ email: address, password });
    if (result.error) {
      const message = (await accountExists(address))
        ? result.error.message
        : "No account found for this email. Ask your administrator to add you.";
      setError(message);
      toastError(new ApiError(message, 401), "Could not sign in");
    } else {
      await refresh();
    }
    setBusy(false);
  }

  return (
    <AuthCard>
      <Heading title="Welcome back">Sign in to access the Swapngo platform.</Heading>
      <form onSubmit={submit} className="space-y-5">
        <Field label="Email address">
          {(p) => (
            <div className="relative">
              <Mail className={ICON} />
              <input {...p} className="field h-12 pl-10" type="email" autoComplete="username" placeholder="Enter your email address" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          )}
        </Field>
        <Field label="Password">
          {(p) => (
            <div className="relative">
              <Lock className={ICON} />
              <input {...p} className="field h-12 pl-10 pr-10" type={show ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              <button
                type="button"
                onClick={() => setShow(!show)}
                aria-label={show ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-smooth hover:text-foreground"
              >
                {show ? <EyeOff className="h-[1.05rem] w-[1.05rem]" /> : <Eye className="h-[1.05rem] w-[1.05rem]" />}
              </button>
            </div>
          )}
        </Field>
        {(error ?? initialError) && <Notice tone="danger">{error ?? initialError}</Notice>}
        <Button type="submit" className="h-12 w-full" disabled={busy}>
          {busy ? (<><Spinner className="h-4 w-4" /> Signing in…</>) : (<>Sign in <ArrowRight className="h-4 w-4" /></>)}
        </Button>
      </form>
    </AuthCard>
  );
}

function CodeForm({ factorId }: { factorId: string }) {
  const { refresh, signOut } = useAuth();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
    if (result.error) {
      setError(result.error.message);
      toastError(new ApiError(result.error.message, 401), "Could not verify the code");
    } else {
      await refresh();
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Six-digit code">
        {(p) => <input {...p} className="field h-12 text-center tracking-[0.4em]" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value)} />}
      </Field>
      {error && <Notice tone="danger">{error}</Notice>}
      <Button type="submit" className="h-12 w-full" busy={busy}>Verify</Button>
      <Button variant="ghost" className="w-full" onClick={() => void signOut()}>Use another account</Button>
    </form>
  );
}

function Code() {
  const [factorId, setFactorId] = useState<string | null>(null);
  useEffect(() => {
    void supabase.auth.mfa.listFactors().then(({ data }) => setFactorId(data?.totp[0]?.id ?? null));
  }, []);
  return (
    <AuthCard>
      <Heading title="Two-step verification">Enter the code from your authenticator app.</Heading>
      {factorId ? <CodeForm factorId={factorId} /> : <Spinner className="mx-auto h-6 w-6" />}
    </AuthCard>
  );
}

function Enrol() {
  const [factor, setFactor] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function start() {
      // Clear a half-finished earlier attempt, which would block a new one.
      const { data: existing } = await supabase.auth.mfa.listFactors();
      for (const stale of existing?.all.filter((f) => f.status === "unverified") ?? []) {
        await supabase.auth.mfa.unenroll({ factorId: stale.id });
      }
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp" });
      if (cancelled) return;
      if (error) setError(error.message);
      else setFactor({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    }
    void start();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <AuthCard>
      <Heading title="Set up two-step verification">Scan this with an authenticator app, then enter the code it shows.</Heading>
      {error && <Notice tone="danger">{error}</Notice>}
      {!factor && !error && <Spinner className="mx-auto h-6 w-6" />}
      {factor && (
        <>
          <img src={factor.qr} alt="QR code for your authenticator app" className="mx-auto mb-3 h-44 w-44" />
          <p className="mb-4 break-all text-center text-xs text-muted-foreground">Or type this key: {factor.secret}</p>
          <CodeForm factorId={factor.id} />
        </>
      )}
    </AuthCard>
  );
}
