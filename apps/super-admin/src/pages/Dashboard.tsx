import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Building2, CircleCheck, CirclePause, Clock3, IndianRupee, Truck } from "lucide-react";
import { Distribution, MonthlyBars } from "@/components/charts";
import { Avatar, Badge, Empty, Loaded, Notice, Panel, Table } from "@/components/ui";
import { api } from "@/lib/api";
import { actionName, day, dayTime, money } from "@/lib/format";
import type { AuditEntry, ClientRow, Dashboard as Data, Page, UpgradeRequest } from "@/lib/types";

export default function Dashboard() {
  const dashboard = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get<Data>("/dashboard") });
  const recent = useQuery({
    queryKey: ["clients", { recent: true }],
    queryFn: () => api.get<Page<ClientRow>>("/clients", { pageSize: 5 }),
  });
  const waiting = useQuery({
    queryKey: ["upgrades", "waiting"],
    queryFn: () => api.get<Page<UpgradeRequest>>("/upgrades", { status: "pending", pageSize: 1 }),
    refetchOnWindowFocus: true,
  });
  const payments = waiting.data?.pagination.total ?? 0;
  const activity = useQuery({
    queryKey: ["audit", { recent: true }],
    queryFn: () => api.get<Page<AuditEntry>>("/audit", { pageSize: 6 }),
  });

  return (
    <Loaded query={dashboard}>
      {(data) => {
        const stats = [
          { label: "Total clients", value: data.total_clients, icon: Building2, to: "/clients" },
          { label: "Active", value: data.active_clients, icon: CircleCheck, to: "/clients?status=active" },
          { label: "Trial", value: data.trial_clients, icon: Clock3, to: "/clients?status=trial" },
          { label: "Suspended", value: data.suspended_clients, icon: CirclePause, to: "/clients?status=suspended" },
          { label: "Billable vehicles", value: data.billable_vehicles.toLocaleString("en-IN"), icon: Truck, to: "/billing" },
          { label: "Monthly revenue", value: money(data.monthly_revenue), icon: IndianRupee, to: "/analytics" },
        ];
        // Clients at the end of each month, from the monthly additions.
        let running = data.total_clients - data.monthly.reduce((sum, m) => sum + m.new_clients, 0);
        const growth = data.monthly.map((m) => ({ month: m.month, value: (running += m.new_clients) }));

        return (
          <div className="space-y-4">
            {payments > 0 && (
              <Notice>
                {payments === 1 ? "1 upgrade payment is" : `${payments} upgrade payments are`} waiting for your approval.{" "}
                <Link to="/billing" className="font-semibold underline">Review</Link>
              </Notice>
            )}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
              {stats.map(({ label, value, icon: Icon, to }) => (
                <Link key={label} to={to} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card p-3.5 shadow-card transition-smooth hover:bg-card-hover">
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="truncate text-[0.6875rem] font-medium text-muted-foreground">{label}</span>
                    <span className="truncate text-lg font-semibold tracking-tight">{value}</span>
                  </span>
                  <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:flex">
                    <Icon className="h-4 w-4" strokeWidth={1.75} />
                  </span>
                </Link>
              ))}
            </div>

            <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
              <Panel title="Client growth">
                <MonthlyBars name="Clients" data={growth} />
              </Panel>
              <Panel title="Plans">
                <Distribution items={data.by_plan.map((p) => ({ label: p.name, value: p.clients }))} />
                <h3 className="mb-3 mt-6 text-sm font-semibold">Subscriptions</h3>
                <Distribution
                  items={[
                    { label: "Active", value: data.active_clients },
                    { label: "Trial", value: data.trial_clients },
                    { label: "Suspended", value: data.suspended_clients },
                  ]}
                />
              </Panel>
            </div>

            <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
              <Panel title="Recently added" flush>
                {recent.data?.data.length ? (
                  <Table head={["Client", "Plan", "Status", "Added"]}>
                    {recent.data.data.map((client) => (
                      <tr key={client.id}>
                        <td>
                          <Link to={`/clients/${client.id}`} className="flex items-center gap-3 font-medium hover:underline">
                            <Avatar name={client.name} color={client.primary_color} /> {client.name}
                          </Link>
                        </td>
                        <td>{client.plan_name}</td>
                        <td><Badge value={client.status} /></td>
                        <td>{day(client.created_at)}</td>
                      </tr>
                    ))}
                  </Table>
                ) : (
                  <Empty title={recent.isLoading ? "Loading…" : "No clients yet"}>
                    {!recent.isLoading && "Use Add client to create the first one."}
                  </Empty>
                )}
              </Panel>
              <Panel title="Recent activity">
                {activity.data?.data.length ? (
                  <ul className="space-y-4">
                    {activity.data.data.map((entry) => (
                      <li key={entry.id}>
                        <p className="font-medium">{actionName(entry.action)}{entry.client_name && ` · ${entry.client_name}`}</p>
                        <p className="text-xs text-muted-foreground">{dayTime(entry.at)} by {entry.actor_email}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty title={activity.isLoading ? "Loading…" : "Nothing yet"} />
                )}
              </Panel>
            </div>

            <p className="px-2 text-xs text-muted-foreground">
              Monthly revenue is an estimate: billable vehicles × price, for active clients. Vehicle, rider and rental
              totals will appear once client data is separated.
            </p>
          </div>
        );
      }}
    </Loaded>
  );
}
