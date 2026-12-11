import { useState } from "react";
import { UserPlus } from "lucide-react";
import { Badge, Button, Dialog, DialogFooter, Empty, Field, Notice, Panel } from "@/components/ui";
import { SignInDetails } from "@/components/SignInDetails";
import { api } from "@/lib/api";
import { day } from "@/lib/format";
import { useFormErrors } from "@/lib/useSave";
import type { ClientDetail, ClientMember } from "@/lib/types";

export function Members({ detail }: { detail: ClientDetail }) {
  return (
    <div className="space-y-4">
      <Notice>Until each client's data is separated, only your first client's administrators can use the admin app.</Notice>
      <Panel
        title="Administrators"
        description={`${detail.members.length} ${detail.members.length === 1 ? "person" : "people"}`}
        action={
          <div className="flex flex-wrap justify-end gap-2">
            <AddAdmin clientId={detail.client.id} />
          </div>
        }
      >
        {detail.members.length === 0 ? (
          <Empty title="No administrators yet">Use Add admin to invite the first one.</Empty>
        ) : (
          <ul className="grid gap-3 xl:grid-cols-2">
            {detail.members.map((member) => (
              <li key={member.user_id} className="flex items-center gap-3 rounded-lg border border-border p-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold uppercase text-primary">
                  {(member.email ?? "?").slice(0, 1)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold" title={member.email ?? undefined}>{member.email}</p>
                  <p className="text-xs capitalize text-muted-foreground">{member.role.replace("_", " ")} · added {day(member.created_at)}</p>
                </div>
                <Badge value={member.status} />
                {member.role === "client_admin" && <ResetPassword clientId={detail.client.id} member={member} />}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

/** The only place an administrator can be added. */
function AddAdmin({ clientId }: { clientId: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const add = useFormErrors(() =>
    api.post<{ temporary_password: string | null }>(`/clients/${clientId}/admins`, {
      admin_name: name,
      admin_email: email,
    }),
    { failed: "Could not add the admin", saved: "Administrator added" },
  );

  const show = () => {
    add.reset();
    setName("");
    setEmail("");
    setOpen(true);
  };

  return (
    <>
      <Button onClick={show}><UserPlus className="h-4 w-4" /> Add admin</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Add admin" description="You get a one-time password to give them. They choose their own at the first sign-in.">
        {add.data ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">Added as an administrator.</p>
            <SignInDetails email={email} password={add.data.temporary_password} />
            <DialogFooter>
              <Button onClick={() => setOpen(false)}>Done</Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); add.mutate(undefined); }} className="space-y-4">
            {add.error && <Notice tone="danger">{add.error.message}</Notice>}
            <Field label="Name" error={add.fields.admin_name}>
              {(p) => <input {...p} className="field" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />}
            </Field>
            <Field label="Email" error={add.fields.admin_email}>
              {(p) => <input {...p} className="field" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}
            </Field>
            <DialogFooter>
              <Button variant="soft" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" busy={add.isPending}>Add admin</Button>
            </DialogFooter>
          </form>
        )}
      </Dialog>
    </>
  );
}

/** A new one-time password for an administrator who lost theirs. */
function ResetPassword({ clientId, member }: { clientId: string; member: ClientMember }) {
  const [open, setOpen] = useState(false);
  const reset = useFormErrors(() =>
    api.post<{ email: string; temporary_password: string }>(`/clients/${clientId}/admins/${member.user_id}/reset-password`),
    { failed: "Could not reset the password", saved: "New password issued" },
  );

  return (
    <>
      <Button variant="soft" size="sm" onClick={() => { reset.reset(); setOpen(true); }}>Reset password</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Reset password"
        description={reset.data ? undefined : `Make a new one-time password for ${member.email ?? "this administrator"}? Their current password stops working and they must choose a new one at the next sign-in.`}
      >
        {reset.data ? (
          <div className="space-y-4">
            <SignInDetails email={reset.data.email} password={reset.data.temporary_password} />
            <DialogFooter>
              <Button onClick={() => setOpen(false)}>Done</Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            {reset.error && <Notice tone="danger">{reset.error.message}</Notice>}
            <DialogFooter>
              <Button variant="soft" onClick={() => setOpen(false)}>Cancel</Button>
              <Button busy={reset.isPending} onClick={() => reset.mutate(undefined)}>Make new password</Button>
            </DialogFooter>
          </div>
        )}
      </Dialog>
    </>
  );
}
