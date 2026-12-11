import { useState } from "react";
import { UserPlus } from "lucide-react";
import { Badge, Button, Dialog, DialogFooter, Empty, Field, Notice, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { day } from "@/lib/format";
import { useFormErrors } from "@/lib/useSave";
import type { ClientDetail } from "@/lib/types";

export function Members({ detail }: { detail: ClientDetail }) {
  const resend = useFormErrors(() => api.post<{ invitation_sent: boolean }>(`/clients/${detail.client.id}/invite`), {
    failed: "Could not resend the invitation",
  });
  const pending = detail.members.some((m) => m.status === "invited");
  return (
    <div className="space-y-4">
      <Notice>Until each client's data is separated, only your first client's administrators can use the admin app.</Notice>
      {resend.error && <Notice tone="danger">{resend.error.message}</Notice>}
      {resend.data && (
        <Notice>{resend.data.invitation_sent ? "Invitation sent." : "The email could not be sent. Try again later."}</Notice>
      )}
      <Panel
        title="Administrators"
        description={`${detail.members.length} ${detail.members.length === 1 ? "person" : "people"}`}
        action={
          <div className="flex flex-wrap justify-end gap-2">
            {pending && <Button variant="soft" busy={resend.isPending} onClick={() => resend.mutate(undefined)}>Resend invitation</Button>}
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
    api.post<{ status: "invited" | "active"; invitation_sent: boolean }>(`/clients/${clientId}/admins`, {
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
      <Dialog open={open} onClose={() => setOpen(false)} title="Add admin" description="They confirm by email before the invitation becomes active.">
        {add.data ? (
          <div className="space-y-4">
            <Notice>
              {add.data.status === "active"
                ? "Added as an administrator."
                : add.data.invitation_sent
                  ? "Added. Invitation sent."
                  : "Added, but the email could not be sent. Use Resend invitation later."}
            </Notice>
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
