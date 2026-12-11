import { Building2, CalendarPlus, Clock3, FileText, IndianRupee, Layers, Mail, MapPin, Phone, Truck, User } from "lucide-react";
import { Notice, Panel } from "@/components/ui";
import { day, limit, money, trialDaysLeft } from "@/lib/format";
import { Meter, price, Stat } from "./parts";
import type { ClientDetail } from "@/lib/types";

export function Overview({ detail }: { detail: ClientDetail }) {
  const { client, subscription, plan } = detail;
  const unit = price(detail);
  const left = trialDaysLeft(client);
  const rows = [
    { icon: Building2, label: "Legal name", value: client.legal_name },
    { icon: FileText, label: "GSTIN", value: client.gstin },
    { icon: User, label: "Contact person", value: client.contact_name },
    { icon: Phone, label: "Phone", value: client.contact_phone },
    { icon: Mail, label: "Email", value: client.contact_email },
    { icon: MapPin, label: "Address", value: [client.address_line, client.city, client.state, client.pincode].filter(Boolean).join(", ") },
    { icon: CalendarPlus, label: "Added", value: day(client.created_at) },
  ];

  return (
    <div className="space-y-4">
      {client.status === "suspended" && <Notice tone="danger">Suspended: {client.suspended_reason}</Notice>}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat icon={Layers} label="Plan" value={plan.name} hint={unit === null ? "No price set" : `${money(unit)} per vehicle`} />
        <Stat icon={Truck} label="Billable vehicles" value={subscription.billable_vehicles.toLocaleString("en-IN")}
          hint={`Limit: ${limit(client.max_vehicles_override ?? plan.max_vehicles)}`} />
        <Stat icon={IndianRupee} label="Monthly estimate" value={unit === null ? "—" : money(unit * subscription.billable_vehicles)} hint="Before tax" />
        {left === null ? (
          <Stat icon={Clock3} label="Account" value={client.status === "active" ? "Paid" : "Trial"} hint={`Since ${day(subscription.started_on)}`} />
        ) : (
          <Stat icon={Clock3} label="Trial" value={left < 0 ? "Ended" : left === 0 ? "Ends today" : `${left} ${left === 1 ? "day" : "days"} left`}
            hint={`Last day ${day(client.trial_ends_on)}`} />
        )}
      </div>

      <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
        <Panel title="Business">
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            {rows.map(({ icon: Icon, label, value }) => (
              <div key={label} className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
                  <Icon className="h-4 w-4" strokeWidth={1.75} />
                </span>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="break-words text-sm font-medium">{value || "—"}</dd>
                </div>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel title="Limits">
          <div className="space-y-5">
            <Meter label="Vehicles" used={subscription.billable_vehicles} max={client.max_vehicles_override ?? plan.max_vehicles} />
            <Meter label="Riders" used={null} max={client.max_riders_override ?? plan.max_riders} />
            <Meter label="Staff" used={null} max={client.max_staff_override ?? plan.max_staff} />
          </div>
        </Panel>
      </div>
    </div>
  );
}
