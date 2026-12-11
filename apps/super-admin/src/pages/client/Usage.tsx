import { Notice, Panel } from "@/components/ui";
import { Meter } from "./parts";
import type { ClientDetail } from "@/lib/types";

export function Usage({ detail }: { detail: ClientDetail }) {
  const { client, plan, subscription } = detail;
  return (
    <div className="space-y-4">
      <Notice>Rider, staff and rental counts per client need client data to be separated first.</Notice>
      <div className="grid gap-4 md:grid-cols-3">
        <Panel title="Vehicles" description="Billable vehicles set on the subscription.">
          <Meter label="Billable" used={subscription.billable_vehicles} max={client.max_vehicles_override ?? plan.max_vehicles} />
        </Panel>
        <Panel title="Riders" description="People who rent from this client.">
          <Meter label="Riders" used={null} max={client.max_riders_override ?? plan.max_riders} />
        </Panel>
        <Panel title="Staff" description="People who work in their admin app.">
          <Meter label="Staff" used={null} max={client.max_staff_override ?? plan.max_staff} />
        </Panel>
      </div>
    </div>
  );
}
