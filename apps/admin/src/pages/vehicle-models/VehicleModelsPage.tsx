import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/common/DataTable";
import { FilterBar } from "@/components/common/FilterBar";
import { SearchBar } from "@/components/common/SearchBar";
import { StatusBadge } from "@/components/common/StatusBadge";
import { useFleetModels } from "@/hooks/useFleetSetup";
import { usePageSubtitle } from "@/hooks/usePageSubtitle";
import { useAuthStore } from "@/store/authStore";
import { hasAction } from "@/lib/permissions";
import type { FleetModel } from "@/services/api/fleetSetup";
import { VehicleModelFormDialog } from "./VehicleModelFormDialog";

const withUnit = (value: number | null, unit: string) => (value === null ? "—" : `${value} ${unit}`);

export default function VehicleModelsPage() {
  const user = useAuthStore((s) => s.user);
  const canCreate = hasAction(user, "vehicles", "create");
  const canEdit = hasAction(user, "vehicles", "edit");
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<FleetModel | null>(null);
  const { data = [], isLoading, isError, refetch } = useFleetModels();

  usePageSubtitle("The models in your fleet. Active ones can be picked in Add vehicle.");

  const open = (model: FleetModel | null) => {
    setEditTarget(model);
    setFormOpen(true);
  };

  const term = search.trim().toLowerCase();
  const rows = term ? data.filter((m) => m.name.toLowerCase().includes(term)) : data;

  const columns: DataTableColumn<FleetModel>[] = [
    {
      header: "Model",
      key: "name",
      render: (m) => (
        <div className="flex min-w-0 items-center gap-3">
          {m.photo_url && <img src={m.photo_url} alt="" className="h-10 w-14 shrink-0 rounded-md object-cover" />}
          <div className="min-w-0">
            <p className="truncate font-medium">{m.name}</p>
            {m.tagline && <p className="truncate text-xs text-muted-foreground">{m.tagline}</p>}
          </div>
        </div>
      ),
    },
    { header: "Type", key: "category", render: (m) => <span className="capitalize">{m.category}</span> },
    { header: "Range", key: "range", hideOnMobile: true, render: (m) => withUnit(m.battery_range_km, "km") },
    { header: "Top speed", key: "speed", hideOnMobile: true, render: (m) => withUnit(m.top_speed_kmph, "km/h") },
    { header: "Charging", key: "charging", hideOnMobile: true, render: (m) => withUnit(m.charging_time_hours, "h") },
    { header: "Status", key: "status", render: (m) => <StatusBadge status={m.is_active ? "active" : "inactive"} /> },
    ...(canEdit
      ? [{
          header: "Actions",
          key: "actions",
          render: (m: FleetModel) => (
            <Button variant="outline" size="sm" onClick={() => open(m)}>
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
                <Plus className="h-4 w-4" /> Add model
              </Button>
            ) : undefined
          }
          search={<SearchBar value={search} onChange={setSearch} placeholder="Search models…" className="w-full sm:max-w-xs" />}
        />
        <DataTable
          columns={columns}
          data={rows}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
          emptyTitle={term ? "No models match your search" : "No vehicle models yet"}
          fill
        />
      </Card>

      <VehicleModelFormDialog open={formOpen} onOpenChange={setFormOpen} model={editTarget} />
    </div>
  );
}
