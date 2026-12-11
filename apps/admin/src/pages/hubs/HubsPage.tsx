import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/common/DataTable";
import { FilterBar } from "@/components/common/FilterBar";
import { SearchBar } from "@/components/common/SearchBar";
import { StatusBadge } from "@/components/common/StatusBadge";
import { useHubs } from "@/hooks/useFleetSetup";
import { usePageSubtitle } from "@/hooks/usePageSubtitle";
import { useAuthStore } from "@/store/authStore";
import { hasAction } from "@/lib/permissions";
import type { Hub } from "@/services/api/fleetSetup";
import { HubFormDialog } from "./HubFormDialog";

export default function HubsPage() {
  const user = useAuthStore((s) => s.user);
  const canCreate = hasAction(user, "vehicles", "create");
  const canEdit = hasAction(user, "vehicles", "edit");
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Hub | null>(null);
  const { data = [], isLoading, isError, refetch } = useHubs();

  usePageSubtitle("Your pickup points. Riders of your company see the active ones.");

  const open = (hub: Hub | null) => {
    setEditTarget(hub);
    setFormOpen(true);
  };

  const term = search.trim().toLowerCase();
  const rows = term
    ? data.filter((h) => [h.name, h.code, h.city, h.address_line].some((v) => v?.toLowerCase().includes(term)))
    : data;

  const columns: DataTableColumn<Hub>[] = [
    {
      header: "Hub",
      key: "name",
      render: (h) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{h.name}</p>
          <p className="truncate text-xs text-muted-foreground">{h.code}</p>
        </div>
      ),
    },
    {
      header: "Address",
      key: "address",
      render: (h) => [h.address_line, h.city, h.postal_code].filter(Boolean).join(", ") || "—",
    },
    {
      header: "Location",
      key: "location",
      hideOnMobile: true,
      render: (h) => (h.latitude === null || h.longitude === null ? "—" : `${h.latitude}, ${h.longitude}`),
    },
    { header: "Status", key: "status", render: (h) => <StatusBadge status={h.is_active ? "active" : "inactive"} /> },
    ...(canEdit
      ? [{
          header: "Actions",
          key: "actions",
          render: (h: Hub) => (
            <Button variant="outline" size="sm" onClick={() => open(h)}>
              <Pencil className="h-4 w-4" /> Edit
            </Button>
          ),
        }]
      : []),
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 animate-fade-in">
      <Card className="flex min-h-[20rem] flex-1 flex-col overflow-hidden">
        <FilterBar
          trailing={
            canCreate ? (
              <Button onClick={() => open(null)}>
                <Plus className="h-4 w-4" /> Add hub
              </Button>
            ) : undefined
          }
          search={<SearchBar value={search} onChange={setSearch} placeholder="Search hubs…" className="w-full sm:max-w-xs" />}
        />
        <DataTable
          columns={columns}
          data={rows}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
          emptyTitle={term ? "No hubs match your search" : "No hubs yet"}
          fill
        />
      </Card>

      <HubFormDialog open={formOpen} onOpenChange={setFormOpen} hub={editTarget} />
    </div>
  );
}
