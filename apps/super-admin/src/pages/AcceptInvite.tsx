// Where a new client administrator lands from the invitation email.
import { FormEvent, useEffect, useState } from "react";
import { AuthCard } from "@/components/AuthCard";
import { Button, Field, Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { supabase } from "@/lib/supabase";

export default function AcceptInvite() {
  const [state, setState] = useState<"checking" | "ready" | "no-link" | "done">("checking");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // The client reads the session from the link before this resolves.
    void supabase.auth.getSession().then(({ data }) => setState(data.session ? "ready" : "no-link"));
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (password !== again) return setError("The two passwords do not match.");
    setBusy(true);
    setError(null);
    try {
      const updated = await supabase.auth.updateUser({ password });
      if (updated.error) throw updated.error;
      await api.post("/invitations/accept");
      await supabase.auth.signOut();
      setState("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not finish. Try again.");
    }
    setBusy(false);
  }

  return (
    <AuthCard>
        <h1 className="mb-6 text-2xl font-bold tracking-tight">Accept your invitation</h1>
        {state === "checking" && <Spinner className="mx-auto h-6 w-6" />}
        {state === "no-link" && (
          <Notice>This link has expired or was already used. Ask for a new invitation.</Notice>
        )}
        {state === "done" && <Notice>Your account is ready. You will be told where to sign in.</Notice>}
        {state === "ready" && (
          <form onSubmit={submit} className="space-y-4">
            {error && <Notice tone="danger">{error}</Notice>}
            <Field label="New password" hint="At least 8 characters.">
              {(p) => <input {...p} className="field" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />}
            </Field>
            <Field label="Type it again">
              {(p) => <input {...p} className="field" type="password" autoComplete="new-password" minLength={8} required value={again} onChange={(e) => setAgain(e.target.value)} />}
            </Field>
            <Button type="submit" className="w-full" busy={busy}>Set password</Button>
          </form>
        )}
    </AuthCard>
  );
}
