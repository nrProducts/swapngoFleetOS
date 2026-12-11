// One client: who they are on the left with the sections under them, the
// chosen section on the right. Each section is a file in ./client.
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Mail, MapPin, Pencil } from "lucide-react";
import { Badge, Button, Dialog, DialogFooter, Field, Loaded, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { cn, trialDaysLeft, trialOver } from "@/lib/format";
import { toastError, toastSuccess } from "@/lib/toast";
import { Activity } from "./client/Activity";
import { Branding } from "./client/Branding";
import { Features } from "./client/Features";
import { Members } from "./client/Members";
import { Overview } from "./client/Overview";
import { Profile } from "./client/Profile";
import { Subscription } from "./client/Subscription";
import { CLIENT_TABS, clientTab } from "./client/tabs";
import { Usage } from "./client/Usage";
import type { ClientDetail } from "@/lib/types";

export default function ClientDetails() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = clientTab(params.get("tab"));
  const query = useQuery({ queryKey: ["client", id], queryFn: () => api.get<ClientDetail>(`/clients/${id}`) });

  return (
    <Loaded query={query}>
      {(detail) => (
        <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4 lg:sticky lg:top-0">
            <ProfileCard detail={detail} onEdit={() => setParams({ tab: "Settings" })} />
            <nav className="scrollbar-thin flex gap-1 overflow-x-auto rounded-lg border border-border bg-card p-2 shadow-card lg:flex-col" aria-label="Client sections">
              {CLIENT_TABS.map(({ name, icon: Icon }) => (
                <button
                  key={name}
                  aria-current={tab.name === name ? "page" : undefined}
                  onClick={() => setParams({ tab: name }, { replace: true })}
                  className={cn("flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition-smooth", tab.name === name ? "bg-primary text-primary-foreground shadow-soft" : "text-muted-foreground hover:bg-secondary hover:text-foreground")}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                  {name}
                </button>
              ))}
            </nav>
          </div>

          {/* Keyed so a form starts from the saved values of the client shown. */}
          <div key={`${detail.client.id}:${tab.name}`} className="min-w-0 animate-fade-in">
              {tab.name === "Overview" && <Overview detail={detail} />}
              {tab.name === "Branding" && <Branding detail={detail} />}
              {tab.name === "Subscription" && <Subscription detail={detail} />}
              {tab.name === "Features" && <Features detail={detail} />}
              {tab.name === "Users and memberships" && <Members detail={detail} />}
              {tab.name === "Usage analytics" && <Usage detail={detail} />}
              {tab.name === "Audit logs" && <Activity id={detail.client.id} />}
              {tab.name === "Settings" && <Profile detail={detail} />}
          </div>
        </div>
      )}
    </Loaded>
  );
}

function ProfileCard({ detail, onEdit }: { detail: ClientDetail; onEdit: () => void }) {
  const { client, plan } = detail;
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const suspended = client.status === "suspended";
  const left = trialDaysLeft(client);
  const change = useMutation({
    mutationFn: () =>
      suspended
        ? api.post(`/clients/${client.id}/reactivate`)
        : api.post(`/clients/${client.id}/suspend`, { reason }),
    onSuccess: async () => {
      toastSuccess(suspended ? "Client reactivated" : "Client suspended");
      await queryClient.invalidateQueries();
      setOpen(false);
      setReason("");
    },
    onError: (err) => toastError(err, suspended ? "Could not reactivate the client" : "Could not suspend the client"),
  });

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card shadow-card">
      {/* A band in the client's own colour. */}
      <div className="h-14" style={{ backgroundColor: client.primary_color }} />
      <div className="px-4 pb-4">
        <div className="-mt-8 mb-3">
          <span
            className="grid h-16 w-16 place-items-center overflow-hidden rounded-2xl border-4 border-card bg-card text-2xl font-semibold shadow-card"
            style={{ color: client.primary_color }}
          >
            {client.logo_url ? <img src={client.logo_url} alt="" className="h-full w-full object-contain" /> : client.name.slice(0, 1).toUpperCase()}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          <Link to="/clients" className="hover:underline">Clients</Link> / {client.slug}
        </p>
        <h2 className="break-words text-xl font-semibold tracking-tight">{client.name}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <Badge value={client.status} />
          <Badge value={plan.name} />
          {trialOver(client) ? <Badge value="trial ended" /> : left !== null && (
            <span className="text-xs text-muted-foreground">{left === 0 ? "ends today" : `${left} ${left === 1 ? "day" : "days"} left`}</span>
          )}
        </div>
        <ul className="mt-3 space-y-1.5 text-xs text-muted-foreground">
          <li className="flex items-center gap-2"><Mail className="h-3.5 w-3.5 shrink-0" /><span className="truncate" title={client.contact_email}>{client.contact_email}</span></li>
          {client.city && <li className="flex items-center gap-2"><MapPin className="h-3.5 w-3.5 shrink-0" />{[client.city, client.state].filter(Boolean).join(", ")}</li>}
        </ul>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="soft" onClick={onEdit}><Pencil className="h-4 w-4" /> Edit</Button>
          <Button variant={suspended ? "solid" : "danger"} onClick={() => { change.reset(); setOpen(true); }}>
            {suspended ? "Reactivate" : "Suspend"}
          </Button>
          <Button variant="soft" className="col-span-2" disabled title="Available once client data is separated">
            <Eye className="h-4 w-4" /> View as client
          </Button>
        </div>
      </div>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={suspended ? `Reactivate ${client.name}?` : `Suspend ${client.name}?`}
        description={
          suspended
            ? "The client goes back to trial or active."
            : "The client is marked suspended. Access is not blocked yet: that arrives when client data is separated."
        }
      >
        <form onSubmit={(e) => { e.preventDefault(); change.mutate(); }} className="space-y-4">
          {change.error && <Notice tone="danger">{change.error.message}</Notice>}
          {!suspended && (
            <Field label="Reason">
              {(p) => <textarea {...p} className="field h-24" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
            </Field>
          )}
          <DialogFooter>
            <Button variant="soft" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant={suspended ? "solid" : "destructive"} disabled={change.isPending}>
              {change.isPending ? "Please wait..." : suspended ? "Reactivate" : "Suspend client"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>
    </section>
  );
}
