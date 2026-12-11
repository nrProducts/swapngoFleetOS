import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button, Notice } from "@/components/ui";
import { ADMIN_APP_URL } from "@/lib/adminApp";

/**
 * What to hand an administrator after Super Admin creates or resets their
 * account. The password is shown once: the server never keeps it, and the person
 * must replace it with their own at the first sign-in.
 */
export function SignInDetails({ email, password }: { email: string; password: string | null }) {
  const [copied, setCopied] = useState(false);

  if (!password) {
    return (
      <Notice>{email} already has an account, so their current password still works. Nothing was changed.</Notice>
    );
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(password!);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Not allowed (an insecure page, say): the password is selectable below.
    }
  }

  return (
    <div className="space-y-3 text-left">
      <div className="rounded-lg border border-border bg-secondary/40 p-4">
        <p className="text-xs font-medium text-muted-foreground">Email</p>
        <p className="break-all text-sm font-semibold">{email}</p>
        <p className="mt-3 text-xs font-medium text-muted-foreground">One-time password</p>
        <div className="mt-1 flex items-center gap-2">
          <code className="flex-1 select-all rounded-md border border-border bg-card px-3 py-2 font-mono text-base tracking-wider">
            {password}
          </code>
          <Button variant="soft" onClick={() => void copy()}>
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      </div>
      <Notice>
        This is the only time the password is shown. They must choose their own when they first sign in
        {ADMIN_APP_URL ? <> at <span className="font-medium break-all">{ADMIN_APP_URL}</span></> : ""}.
        Send it to them privately, not in a group chat.
      </Notice>
    </div>
  );
}
