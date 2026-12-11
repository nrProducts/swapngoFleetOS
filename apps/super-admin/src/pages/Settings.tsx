import { FormEvent, useState } from "react";
import { PaymentDetails } from "@/components/PaymentDetails";
import { Button, Field, Notice, Panel } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { ApiError } from "@/lib/api";
import { toastError, toastSuccess } from "@/lib/toast";
import { supabase } from "@/lib/supabase";

export default function Settings() {
  const { me, signOut } = useAuth();
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setMessage({ text: error ? error.message : "Password changed.", failed: !!error });
    if (error) toastError(new ApiError(error.message, 400), "Could not change the password");
    else {
      toastSuccess("Password changed");
      setPassword("");
    }
    setBusy(false);
  }

  return (
    <>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <PaymentDetails />
        <div className="space-y-4">
        <Panel title="Your account">
          <p className="font-medium">{me?.full_name || "Platform user"}</p>
          <p className="text-muted-foreground">{me?.email}</p>
          <p className="mt-3">Two-step verification: {me?.mfa_required ? "on" : "switched off on this server"}.</p>
          <p className="mt-3 text-muted-foreground">
            Platform access is given and removed in the database. See apps/super-admin/README.md.
          </p>
          <Button variant="soft" className="mt-5" onClick={() => void signOut()}>Sign out</Button>
        </Panel>
        <Panel title="Change password">
          <form onSubmit={changePassword} className="space-y-4">
            {message && <Notice tone={message.failed ? "danger" : "plain"}>{message.text}</Notice>}
            <Field label="New password" hint="At least 8 characters.">
              {(p) => <input {...p} className="field" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />}
            </Field>
            <Button type="submit" busy={busy}>Change password</Button>
          </form>
        </Panel>
        </div>
      </div>
    </>
  );
}
