import { useQuery } from "@tanstack/react-query";
import { Distribution, MonthlyBars } from "@/components/charts";
import { Loaded, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import type { Dashboard } from "@/lib/types";

export default function Analytics() {
  const query = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get<Dashboard>("/dashboard") });
  return (
    <>
      <Loaded query={query}>
        {(data) => (
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              {([
                ["Monthly revenue (estimate)", data.monthly_revenue],
                ["Collected to date", data.paid_amount],
                ["Unpaid invoices", data.unpaid_amount],
              ] as const).map(([label, value]) => (
                <div key={label} className="rounded-lg border border-border bg-card p-3.5 shadow-card">
                  <p className="text-[0.6875rem] font-medium text-muted-foreground">{label}</p>
                  <p className="mt-1 text-lg font-semibold tracking-tight">{money(value)}</p>
                </div>
              ))}
            </div>
            <div className="grid gap-4 xl:grid-cols-2">
              <Panel title="Collected per month">
                <MonthlyBars name="Collected" format={money} data={data.monthly.map((m) => ({ month: m.month, value: Number(m.collected) }))} />
              </Panel>
              <Panel title="New clients per month">
                <MonthlyBars name="New clients" data={data.monthly.map((m) => ({ month: m.month, value: m.new_clients }))} />
              </Panel>
              <Panel title="Clients by plan">
                <Distribution items={data.by_plan.map((p) => ({ label: p.name, value: p.clients }))} />
              </Panel>
              <Panel title="Clients by status">
                <Distribution items={[
                  { label: "Active", value: data.active_clients },
                  { label: "Trial", value: data.trial_clients },
                  { label: "Suspended", value: data.suspended_clients },
                ]} />
              </Panel>
            </div>
          </div>
        )}
      </Loaded>
    </>
  );
}
