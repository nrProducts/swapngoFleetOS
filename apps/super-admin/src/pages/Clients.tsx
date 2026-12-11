import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Search } from "lucide-react";
import { Avatar, Badge, buttonClass, Empty, Loaded, Pagination, Panel, Select, Table } from "@/components/ui";
import { api } from "@/lib/api";
import { day, money } from "@/lib/format";
import type { ClientRow, Page, Plan } from "@/lib/types";

export default function Clients() {
  const [params, setParams] = useSearchParams();
  const filters = {
    search: params.get("search") ?? "",
    status: params.get("status") ?? "",
    plan: params.get("plan") ?? "",
    sort: params.get("sort") ?? "newest",
    page: Number(params.get("page") ?? 1),
  };

  /** Filters live in the address bar, so a view can be bookmarked or shared. */
  const set = (key: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        if (key !== "page") next.delete("page");
        return next;
      },
      { replace: true },
    );

  const [search, setSearch] = useState(filters.search);
  useEffect(() => {
    if (search === filters.search) return;
    const timer = setTimeout(() => set("search", search), 300);
    return () => clearTimeout(timer);
  });

  const plans = useQuery({ queryKey: ["plans"], queryFn: () => api.get<Plan[]>("/plans") });
  const clients = useQuery({
    queryKey: ["clients", filters],
    queryFn: () => api.get<Page<ClientRow>>("/clients", filters),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <Panel flush>
        <div className="flex flex-col gap-2 border-b border-border p-3 sm:flex-row sm:flex-wrap sm:items-center sm:p-4">
          <label className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input className="field pl-9" placeholder="Search name, address or email" aria-label="Search clients" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <Select
            aria-label="Status"
            className="sm:w-44"
            value={filters.status}
            onChange={(value) => set("status", value)}
            options={[
              { value: "", label: "All statuses" },
              { value: "active", label: "Active" },
              { value: "trial", label: "Trial" },
              { value: "suspended", label: "Suspended" },
            ]}
          />
          <Select
            aria-label="Plan"
            className="sm:w-44"
            value={filters.plan}
            onChange={(value) => set("plan", value)}
            options={[{ value: "", label: "All plans" }, ...(plans.data ?? []).map((p) => ({ value: p.key, label: p.name }))]}
          />
          <Select
            aria-label="Sort by"
            className="sm:w-44"
            value={filters.sort}
            onChange={(value) => set("sort", value)}
            options={[
              { value: "newest", label: "Newest first" },
              { value: "oldest", label: "Oldest first" },
              { value: "name", label: "Name" },
              { value: "monthly", label: "Monthly revenue" },
            ]}
          />
        </div>

        <Loaded query={clients} bare>
          {(page) =>
            page.data.length === 0 ? (
              <Empty title="No clients found">
                {filters.search || filters.status || filters.plan ? "Try other filters." : "Use Add client to create the first one."}
              </Empty>
            ) : (
              <>
                <Table head={["Client", "Plan", "Status", "Vehicles", "Per month", "Added", ""]}>
                  {page.data.map((client) => (
                    <tr key={client.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <Avatar name={client.name} color={client.primary_color} />
                          <div>
                            <Link to={`/clients/${client.id}`} className="font-medium hover:underline">{client.name}</Link>
                            <p className="text-xs text-muted-foreground">{client.slug}</p>
                          </div>
                        </div>
                      </td>
                      <td>{client.plan_name}</td>
                      <td><Badge value={client.status} /></td>
                      <td>{client.billable_vehicles}</td>
                      <td>{client.price_per_vehicle === null ? "Not set" : money(client.price_per_vehicle * client.billable_vehicles)}</td>
                      <td>{day(client.created_at)}</td>
                      <td className="text-right">
                        <Link to={`/clients/${client.id}`} className={buttonClass("ghost", undefined, "icon")} aria-label={`Open ${client.name}`}>
                          <ArrowUpRight className="h-4 w-4" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </Table>
                <Pagination page={page.pagination} onChange={(next) => set("page", String(next))} />
              </>
            )
          }
        </Loaded>
      </Panel>
    </>
  );
}
